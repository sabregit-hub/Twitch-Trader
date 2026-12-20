import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { script, providerScript } from './twitch.fixture.ts'
import { start, checkFeed } from './local.ts'
import { callback,extensionId } from './extension/config.ts'
import { rankings,fallback } from './roster.ts'
import { Twitch, Audience, playback, sampleVideo, type TwitchConfig } from './twitch.ts'

const cfg: TwitchConfig = { client: 'test-client', secret: 'fixture-secret',
  redirect: 'http://127.0.0.1:8787/oauth/callback', listings: { MINTARC: '123' },
  rewards: true, publicNames: true }

test('Helix discovery, app renewal, zero viewers, complete offline result and stale failures', async t => {
  t.mock.timers.enable({apis:['Date'], now: 1000000})
  let attempts = 0
  let grants = 0
  const transport: typeof fetch = async (input, init) => {
    const url = new URL(String(input))
    if (url.pathname === '/oauth2/token') {
      assert.equal((init!.body as URLSearchParams).get('grant_type'), 'client_credentials')
      return Response.json({ access_token: 'app' + ++grants, expires_in: 3600 })
    }
    const headers = new Headers(init?.headers)
    assert.equal(headers.get('client-id'), cfg.client)
    assert.equal(headers.get('Authorization'), 'Bearer app' + grants)
    if (grants === 1) return new Response(null, {status:401})
    if (url.pathname.endsWith('/users')) return Response.json({data: [
      {id:'456', login:'two', display_name:'Two'}, {id:'123', login:'one', display_name:'One'}
    ]})
    assert.deepEqual(url.searchParams.getAll('user_id'), ['123','456'])
    assert.equal(url.searchParams.get('first'), '100')
    const row = {user_id:'123', type:'live', viewer_count:0}
    if(url.searchParams.get('after')==='partial') return new Response(null,{status:503})
    switch (++attempts) {
      case 1: return Response.json({data:[row], pagination:{}})
      case 2: return Response.json({data:[row], pagination:{cursor:'partial'}})
      case 3: return Response.json({data:[{...row, viewer_count:-1}]})
      case 4: return new Response(null, {status:429})
      default: return Response.json({data:[], pagination:{}})
    }
  }
  const api = new Twitch(cfg, transport)
  const audience = new Audience(api, { A:'123', B:'456' })
  const first = await audience.refresh()
  assert.equal(first?.A.live, true)
  assert.equal(first?.A.viewers, 0)
  assert.equal(first?.B.live, false)
  assert.equal(await audience.refresh(), undefined)
  assert.equal(attempts, 1)
  assert.equal(grants, 2)
  for (let i=0; i<3; i++) {
    t.mock.timers.tick(60000)
    await audience.refresh()
    assert.equal(audience.current, undefined)
  }
  t.mock.timers.tick(60000)
  assert.equal((await audience.refresh())?.A.live, false)
  t.mock.timers.tick(120000)
  assert.equal(audience.current, undefined)
  await assert.rejects(api.users([]))
  await assert.rejects(api.streams(['123','123']))
})

test('token requests use form encoding and reject redirects without following them',async()=>{
  let calls=0
  const api=new Twitch(cfg,async(input,init)=>{
    calls++
    assert.equal(String(input),'https://id.twitch.tv/oauth2/token')
    assert.equal(init?.redirect,'manual')
    assert.equal(new Headers(init?.headers).get('content-type'),'application/x-www-form-urlencoded')
    return Response.redirect('https://example.invalid/',307)
  })
  await assert.rejects(api.exchange('mock'),/Twitch unavailable/)
  assert.equal(calls,1)
})

test('only progressing live playback can be sampled, including muted video', () => {
  const sample = { channel:'123', seconds:1, muted:true, readyState:3, paused:false, ended:false }
  const video = { ...sample, currentTime:1, seeking:false, duration:Infinity }
  assert.deepEqual(playback(sampleVideo('123', video)), {channel:'123',seconds:1})
  assert.equal(playback(sampleVideo('123', {...video, seeking:true})), undefined)
  assert.equal(playback(sampleVideo('123', {...video, duration:120})), undefined)
  assert.deepEqual(playback(sample), {channel:'123',seconds:1})
  for (const bad of [{paused:true},{ended:true},{readyState:2},{seconds:NaN},{channel:'x'}])
    assert.equal(playback({...sample, ...bad}), undefined)
})

test('ranking uses summary rank across offline and live candidates, rejects incomplete or rate-limited refreshes',async()=>{
  const pool=[...fallback,'player21']
  const provider:typeof fetch=async input=>{
    const name=String(input).split('/').pop()!
    return Response.json({rank:pool.length-pool.indexOf(name)})
  }
  const top=await rankings([...pool,pool[0]],provider)
  assert.equal(top.length,20)
  assert.equal(top[0].login,'player21')
  assert.equal(top[19].login,pool[1])
  await assert.rejects(rankings(['solo'],provider))
  await assert.rejects(rankings(pool,async()=>new Response(null,{status:429})))
})

test('extension-bound sign-in, ID-based ranking changes, candle continuity and offline exits',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ranked-'))
  const roster=Array.from({length:20},(_,i)=>'u'+(123+i))
  const launch=(channels:string[],ms:number)=>start({},dir,false,0,
    'globalThis.fixtureStart='+ms+';\n'+script,{client:cfg.client,secret:cfg.secret,redirect:callback},false,channels)
  let server=launch(roster,1900000000000)
  t.after(async()=>{await server.dispose();rmSync(dir,{recursive:true,force:true,maxRetries:4})})
  let session=''
  async function request(path:string,body?:string,headers:Record<string,string>={}) {
    return fetch(new URL(path,await server.ready),{headers:{origin:'chrome-extension://'+extensionId,
      authorization:'Bearer '+session,...headers},...(body===undefined?{}:{method:'POST',body})})
  }
  async function signIn() {
    assert.equal((await request('/extension-session','',{origin:'https://www.twitch.tv'})).status,403)
    assert.ok((await (await request('/extension-session','')).json()).oauth)
    const {state,binding,url}=await (await request('/oauth/extension/start','')).json()
    assert.equal(new URL(url).searchParams.get('redirect_uri'),callback)
    const params=new URLSearchParams({state,binding,code:'test'}).toString()
    const endpoint='/oauth/extension/finish'
    assert.equal((await request(endpoint,params.replace(binding,'wrong'))).status,403)
    const grant=await (await request(endpoint,params)).json()
    assert.ok(grant.session)
    assert.equal((await request(endpoint,params)).status,403)
    session=grant.session
    return (await request('/market',undefined,{'test-tick':'1'})).json()
  }
  const before=await signIn()
  assert.equal(before.stocks[0].ticker,'T123')
  assert.equal(before.channels.T123.live,true)
  assert.equal(before.channels.T124.live,false)
  const trade=(side:string,ticker:string,key:string)=>request('/trade',JSON.stringify({order:{ticker,side,shares:2},request:key}))
  assert.equal((await trade('buy','T124','one')).status,200)
  assert.equal((await trade('buy','T123','two')).status,200)
  await server.dispose()
  server=launch([...roster.slice(1).reverse(),'u999'],1900000060000)
  const after=await signIn()
  assert.equal(after.stocks.filter((s:{exitOnly:boolean})=>!s.exitOnly).length,20)
  assert.equal(after.stocks.at(-1).ticker,'T123')
  assert.equal(after.stocks.at(-1).exitOnly,true)
  assert.equal((await (await request('/candles?ticker=T124')).json())[0].volume,2)
  assert.equal((await (await request('/candles?ticker=T999')).json()).length,1)
  assert.equal((await trade('buy','T123','blocked')).status,409)
  assert.equal((await trade('sell','T123','exit')).status,200)
  const p=await (await request('/portfolio')).json()
  assert.equal(p.positions.length,1)
  assert.equal(p.positions[0].ticker,'T124')
})

test('login-only configuration cannot publish names or claim viewing income', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'twitch-private-'))
  const {client, secret, redirect} = cfg
  const server = start({}, dir, false, 0, 'globalThis.fixtureStart=1900000000000;\n' + script,
    {client, secret, redirect})
  t.after(async () => {
    await server.dispose()
    rmSync(dir, { recursive:true, force:true, maxRetries:4 })
  })
  const base = (await server.ready).origin
  const response = await fetch(base+'/oauth/start',{redirect:'manual'})
  const state = new URL(response.headers.get('location')!).searchParams.get('state')
  const cookie = response.headers.get('set-cookie')!.split(';')[0]
  const result = await fetch(base+'/oauth/callback?code=mock&state='+state,{headers:{cookie}})
  const headers = {Authorization:'Bearer '+(await result.json()).session}
  const post = {method:'POST',headers,body:JSON.stringify({enabled:true})}
  assert.equal((await fetch(base+'/participation',post)).status,403)
  assert.equal((await fetch(base+'/playback',post)).status,404)
  assert.equal((await (await fetch(base+'/market',{headers})).json()).channels,undefined)
  assert.equal((await fetch(base+'/portfolio',{headers:{...headers,'test-ms':'3000001'}})).status,401)
})

test('Worker OAuth, verified account recovery, feed, rewards, privacy and revocation', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'twitch-local-'))
  const launch = (offset=0) => start({}, dir, false, 0, 'globalThis.fixtureStart=' + (1900000000000+offset) + ';\n' + script, cfg)
  let server = launch()
  t.after(async () => {
    await server.dispose()
    rmSync(dir, { recursive:true, force:true, maxRetries:4 })
  })
  let bearer = ''
  async function call(path:string, status=200, headers:Record<string,string>={}, body?:unknown) {
    const response = await fetch(new URL(path, await server.ready), {
      redirect:'manual', headers:{ ...headers, Authorization:'Bearer '+bearer },
      ...(body === undefined ? {} : {method:'POST',body:JSON.stringify(body)})
    })
    assert.equal(response.status,status,path)
    return response
  }
  async function begin() {
    const response = await call('/oauth/start',302)
    const url = new URL(response.headers.get('location')!)
    assert.equal(url.origin, 'https://id.twitch.tv')
    assert.equal(url.searchParams.get('scope'),'')
    assert.equal(url.searchParams.get('redirect_uri'),cfg.redirect)
    assert.ok(!url.href.includes(cfg.secret))
    const cookie = response.headers.get('set-cookie')!.split(';')[0]
    return { cookie, url:'/oauth/callback?code=mock&state=' + url.searchParams.get('state') }
  }
  async function signIn(mode='') {
    const {url,cookie} = await begin()
    const res = await call(url,200,{cookie,'test-mode':mode})
    assert.match(res.headers.get('cache-control')!,/no-store/)
    const result = await res.text()
    for (const s of [cfg.secret,'provider-token','777"']) assert.ok(!result.includes(s))
    const user = JSON.parse(result)
    bearer = user.session
    assert.ok(bearer)
    await call(url,403,{cookie})
    return user
  }
  const challenge = await begin()
  await call(challenge.url,403,{cookie:'trader_flow=wrong'})
  await call(challenge.url,403,{cookie:challenge.cookie,'test-ms':'300001'})
  for (const mode of ['wrong','extra','mismatch']) {
    const c = await begin()
    await call(c.url,502,{cookie:c.cookie,'test-mode':mode})
  }
  await signIn()
  const order = {request:'buy',order:{side:'buy',ticker:'MINTARC',shares:3}}
  await call('/trade',503,{},order)
  const m = await (await call('/market',200,{'test-tick':'1'})).json()
  assert.equal(m.channels.MINTARC.viewers,5000)
  assert.equal(m.status,'open')
  await call('/trade',200,{},order)
  assert.deepEqual((await (await call('/leaderboard')).json()).netWorth,[])
  await call('/participation',200,{}, {enabled:true})
  assert.equal((await (await call('/leaderboard')).json()).netWorth[0].id,'tester')
  const sample = {channel:'123', seconds:0, muted:true, readyState:4, paused:false, ended:false}
  for (let i=0;i<=10;i++) {
    const input = {...sample,seconds:60*i,request:'v'+i}
    const r = await (await call('/playback',200,{'test-ms':'60000','test-tick':'1'},input)).json()
    assert.equal(r.income,i===10?10000:0)
    assert.deepEqual(await (await call('/playback',200,{},input)).json(),r)
  }
  const stalled = await (await call('/playback',200,{'test-ms':'60000','test-tick':'1'},
    {...sample, seconds:601, request:'stalled'})).json()
  assert.equal(stalled.progressMs,0)
  const stale = await (await call('/market',200,{'test-ms':'60000','test-tick':'1','test-mode':'error'})).json()
  assert.equal(stale.status,'stale')
  assert.equal(stale.channels,undefined)
  await call('/trade',503,{},order)
  const p = await (await call('/portfolio')).json()
  assert.equal(p.income,10000)
  await server.dispose()
  server = launch(1200000)
  await call('/portfolio',401)
  assert.equal((await signIn('rename')).login,'updated')
  const restored = await (await call('/portfolio')).json()
  assert.equal(restored.cash,p.cash)
  assert.equal(restored.anchor,p.anchor)
  await call('/portfolio',401,{'test-ms':'300001','test-mode':'revoked'})
  await call('/portfolio',401)
  await signIn()
  await call('/disconnect',200,{}, {})
  await call('/portfolio',401)
})

test('private feed check reports successful and invalid app credentials without exposing secrets',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'check-feed-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:4}))
  const roster=Array.from({length:20},(_,i)=>'u'+(123+i))
  for(const secret of ['wrong-secret',cfg.secret]){
    const server=start({},dir,false,0,'globalThis.fixtureStart=1900000000000;\n'+script,
      {client:cfg.client,secret,redirect:callback},false,roster)
    try{
      const result=await checkFeed(server)
      if(secret===cfg.secret) assert.deepEqual(result,{count:20,live:1})
      else assert.deepEqual(result,{error:'Twitch rejected the credentials. Check the Client ID and current Client Secret.'})
      assert.equal((await fetch(new URL('/check-feed',await server.ready))).status,401)
    } finally {await server.dispose()}
  }
})

test('temporary live listing refreshes alongside all 20 stocks and expires without a restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'temporary-feed-'))
  const roster=Array.from({length:20},(_,i)=>'u'+(124+i))
  const now=1900000000000
  const server=start({user:'local-test'},dir,false,0,'globalThis.fixtureStart='+now+';\n'+script,
    {client:cfg.client,secret:cfg.secret,redirect:callback},false,roster,false,{login:'u123',until:now+900000})
  t.after(async()=>{await server.dispose();rmSync(dir,{recursive:true,force:true,maxRetries:4})})
  assert.deepEqual(await checkFeed(server),{count:21,live:1})
  const base=await server.ready
  const poll=async(ms:number)=>{
    const r=await fetch(new URL('/market',base),{headers:{authorization:'Bearer local-test',
      'test-ms':String(ms),'test-tick':'1','test-mode':'audience-rise'}})
    return r.json()
  }
  const first=await poll(0)
  assert.equal(first.channels.T123.viewers,5000)
  const next=await poll(60000)
  assert.equal(next.channels.T123.viewers,7500)
  assert.ok(Number.isFinite(next.stocks[20].price))
  const end=await poll(840000)
  assert.equal(end.stocks.length,20)
  assert.equal(end.channels.T123,undefined)
  assert.deepEqual(end.stocks.map((s:{ticker:string})=>s.ticker),roster.map(s=>'T'+s.slice(1)))
})

test('launcher waits for an overlapping scheduled Helix refresh and preserves provider errors',async t=>{
  const roster=Array.from({length:20},(_,i)=>'u'+(123+i))
  for(const secret of [cfg.secret,'wrong-secret']){
    const dir=mkdtempSync(join(tmpdir(),'check-overlap-'))
    const server=start({},dir,false,0,'globalThis.overlap=true;globalThis.fixtureStart=1900000000000;\n'+script,
      {client:cfg.client,secret,redirect:callback},false,roster)
    try{
      const result=await checkFeed(server)
      if(secret===cfg.secret) assert.deepEqual(result,{count:20,live:1})
      else assert.match(result.error??'',/rejected the credentials/)
    }finally{await server.dispose();rmSync(dir,{recursive:true,force:true,maxRetries:4})}
  }
})

test('filtered live streams follow short pages including an empty last page, reject looping cursors',async()=>{
  const seen:string[]=[]
  let loop=false
  const api=new Twitch(cfg,async input=>{
    const url=new URL(String(input))
    if(url.pathname==='/oauth2/token') return Response.json({access_token:'app',expires_in:3600})
    assert.deepEqual(url.searchParams.getAll('user_id'),['123','456','789'])
    const cursor=url.searchParams.get('after')??''
    seen.push(cursor)
    if(!cursor) return Response.json({data:[{user_id:'123',type:'live',viewer_count:7539}],pagination:{cursor:'next+/='}})
    if(cursor==='next+/=') return Response.json({data:[{user_id:'456',type:'live',viewer_count:60}],
      pagination:{cursor:loop?cursor:'last'}})
    return Response.json({data:[],pagination:{}})
  })
  const ids=['123','456','789']
  assert.deepEqual([...(await api.streams(ids))],[['123',7539],['456',60]])
  assert.deepEqual(seen,['','next+/=','last'])
  loop=true
  await assert.rejects(api.streams(ids),/Invalid Twitch response/)
})

test('hosted beta fails closed, checks Twitch ID, and runs simulated accounts through the real ledger',async t=>{
  const script='globalThis.fixtureStart=1900000000000;globalThis.betaTest=true;\n'+providerScript(true)
  for(const ids of [[],['888'],['777']]){
    const dir=mkdtempSync(join(tmpdir(),'beta-auth-'))
    const roster=Array.from({length:20},(_,i)=>'u'+(123+i))
    const fixture=JSON.stringify({client:'c'.repeat(30),secret:'s'.repeat(30),roster,ids})
    const server=start({fixture},dir,false,0,script)
    let socket:WebSocket|undefined
    try{
      const base=await server.ready
      let token=''
      const req=(path:string,body?:string,extra={})=>fetch(new URL(path,base),{
        headers:{origin:'chrome-extension://'+extensionId,'x-player':'bot-Kit',
          ...(token?{authorization:'Bearer '+token}:{}),...extra},...(body===undefined?{}:{method:'POST',body})})
      assert.equal((await req('/market')).status,ids.length?401:503)
      if(!ids.length){
        for(const path of ['/privacy','/support']){
          const url=new URL(path,base)
          const page=await fetch(url)
          assert.equal(page.status,200)
          assert.match(page.headers.get('content-type')??'',/^text\/html/)
          assert.match(await page.text(),/mailto:sabregit@gmail.com/)
          assert.equal((await fetch(url,{method:'HEAD'})).status,200)
          assert.equal((await fetch(url,{method:'POST'})).status,405)
        }
        assert.equal((await fetch(new URL('/privacy/market',base))).status,503)
        continue
      }
      assert.equal((await req('/oauth/start')).status,403)
      const startFlow=await req('/oauth/extension/start','')
      const {state,binding}=await startFlow.json()
      const finish=await req('/oauth/extension/finish',new URLSearchParams({state,binding,code:'test'}).toString())
      if(ids[0]!=='777'){
        assert.equal(finish.status,403)
        assert.deepEqual(await finish.json(),{error:'Invite required'})
        continue
      }
      token=(await finish.json()).session
      assert.ok(token)
      const market=async()=> (await req('/market',undefined,{'test-tick':'1','test-ms':'10000'})).json()
      const empty=await market()
      assert.equal(empty.bots,true)
      assert.equal(empty.stocks.length,20)
      assert.deepEqual((await (await req('/leaderboard')).json()).netWorth,[])
      socket=new WebSocket(base.origin.replace('http:','ws:')+'/socket',['market',token])
      await new Promise<void>((res,rej)=>{socket!.onmessage=()=>res();socket!.onerror=()=>rej(Error('socket'))})
      await market()
      await market()
      const tick=await market()
      const bots=(await (await req('/leaderboard')).json()).netWorth
      assert.equal(bots.length,3)
      assert.ok(bots.every((p:{id:string})=>p.id.endsWith('[BOT]')))
      const bar=tick.stocks.find((s:{candle:{botVolume:number}})=>s.candle.botVolume)
      assert.ok(bar)
      assert.equal(bar.candle.volume,0)
      const view=await (await req('/view?tab=Trade&stockBoard=holders&ticker='+bar.ticker)).json()
      assert.ok(view.board.length && view.recent.trades[0].bot)
      assert.equal(view.p.cash,1000000)
      assert.deepEqual(view.recent.totals,[])
      assert.equal((await req('/trade',JSON.stringify({request:'human',order:{side:'buy',ticker:bar.ticker,tbCents:1000}}))).status,200)
    }finally{
      socket?.close()
      await server.dispose()
      rmSync(dir,{recursive:true,force:true,maxRetries:4})
    }
  }
})

test('operator round switch isolates balances, invalidates sessions, and preserves rollback',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'market-rounds-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:4}))
  const fixture=JSON.stringify({client:'c'.repeat(30),secret:'s'.repeat(30),ids:['777'],
    roster:Array.from({length:20},(_,i)=>'u'+(123+i))})
  const script='globalThis.fixtureStart=1900000000000;globalThis.betaTest=true;\n'+providerScript(true)
  let previous=''
  for(const round of ['shared','fresh','shared']){
    const server=start({fixture,round},dir,false,0,script)
    try{
      const base=await server.ready
      const req=(path:string,body?:object)=>fetch(new URL(path,base),{
        headers:{origin:'chrome-extension://'+extensionId,authorization:'Bearer '+previous,'test-tick':'1'},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})})
      assert.equal((await req('/portfolio')).status,401)
      const {state,binding}=await (await req('/oauth/extension/start',{})).json()
      const result=await fetch(new URL('/oauth/extension/finish',base),{method:'POST',
        headers:{origin:'chrome-extension://'+extensionId},body:new URLSearchParams({state,binding,code:'test'})})
      const first=!previous
      previous=(await result.json()).session
      assert.ok(previous)
      if(first) assert.equal((await req('/trade',{request:'first',order:{side:'buy',ticker:'T123',tbCents:1000}})).status,200)
      const portfolio=await (await req('/portfolio?round=fresh')).json()
      assert.equal(portfolio.cash,round==='shared'?999000:1000000)
      assert.equal(portfolio.positions.length,round==='shared'?1:0)
    }finally{await server.dispose()}
  }
})

test('active Helix refresh uses one shared ten-second stream poll and caches profile images',async t=>{
  t.mock.timers.enable({apis:['Date'],now:1000000})
  let profiles=0,polls=0
  const api=new Twitch(cfg,async input=>{
    const path=new URL(String(input)).pathname
    if(path==='/oauth2/token')return Response.json({access_token:'app',expires_in:3600})
    if(path==='/helix/users'){
      profiles++
      return Response.json({data:[{id:'123',login:'sample',display_name:'Sample',profile_image_url:'https://static-cdn.jtvnw.net/jtv_user_pictures/sample-300x300.png'}]})
    }
    polls++
    return Response.json({data:[{user_id:'123',type:'live',viewer_count:polls===1?1000:1050}]})
  })
  const audience=new Audience(api,{A:'123'})
  assert.equal((await audience.refresh(undefined,true))?.A.picture,'https://static-cdn.jtvnw.net/jtv_user_pictures/sample-70x70.png')
  t.mock.timers.tick(9999)
  assert.equal(await audience.refresh(undefined,true),undefined)
  t.mock.timers.tick(1)
  assert.equal((await audience.refresh(undefined,true))?.A.viewers,1050)
  t.mock.timers.tick(10000)
  assert.equal(await audience.refresh(undefined,true),undefined)
  assert.equal(audience.current?.A.viewers,1050)
  assert.equal(profiles,1)
  assert.equal(polls,3)
})

test('store redirects, origin binding and concurrent beta seats survive restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'beta-cap-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:4}))
  const fixture=JSON.stringify({client:'c'.repeat(30),secret:'s'.repeat(30),ids:['999'],
    roster:Array.from({length:20},(_,i)=>'u'+(123+i))})
  const script='globalThis.fixtureStart=1900000000000;globalThis.betaTest=true;\n'+providerScript(true)
  const store='nkiophgiipichpccejbjepknlfnebaej'
  let winner=''
  for(const open of ['0','1','1']){
    const server=start({fixture,open},dir,false,0,script)
    try{
      const base=await server.ready
      const request=(id:string,path:string,body:string,mode='store')=>fetch(new URL('/oauth/extension/'+path,base),{
        method:'POST',body,headers:{origin:'chrome-extension://'+id,'test-mode':mode}})
      const begin=async(mode='store')=>{
        const {state,binding,url}=await (await request(store,'start','',mode)).json()
        assert.equal(new URL(url).searchParams.get('redirect_uri'),'https://'+store+'.chromiumapp.org/twitch')
        return (code:string,id=store)=>request(id,'finish',new URLSearchParams({state,binding,code}).toString())
      }
      if(open==='0'){
        assert.equal((await request(store+'x','start','')).status,403)
        const finish=await begin()
        assert.equal((await finish('test',extensionId)).status,403)
        assert.equal((await finish('test')).status,403)
        assert.deepEqual(await (await (await begin())('test')).json(),{error:'Invite required'})
      }else if(!winner){
        const a=await begin('seed49'),b=await begin()
        const results=await Promise.all([a('test'),b('alternate')])
        assert.deepEqual(results.map(r=>r.status).sort(),[200,403])
        winner=results[0].ok?'test':'alternate'
        assert.deepEqual(await results.find(r=>!r.ok)!.json(),{error:'Beta full'})
      }else{
        assert.equal((await (await begin())(winner)).status,200)
        assert.equal((await (await begin())(winner==='test'?'alternate':'test')).status,403)
      }
    }finally{await server.dispose()}
  }
})

test('review demo has its own market, temporary credentials and no live access',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'review-test-'))
  const script='globalThis.fixtureStart=1900000000000;globalThis.betaTest=true;\n'+providerScript(true)
  const fixture=JSON.stringify({client:'c'.repeat(30),secret:'s'.repeat(30),ids:['777']})
  const server=start({fixture,testStore:'socket'},dir,false,0,script)
  t.after(async()=>{await server.dispose();rmSync(dir,{recursive:true,force:true,maxRetries:4})})
  const base=await server.ready
  const origin='chrome-extension://nkiophgiipichpccejbjepknlfnebaej'
  const post=(path:string,body?:object,token='',extra={})=>fetch(new URL(path,base),{
    headers:{origin,authorization:'Bearer '+token,'x-player':'bot-Kit',...extra},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  assert.equal((await post('/demo/session',{},'',{origin:'https://example.org'})).status,403)
  assert.equal((await post('/demo/session',{},'',{origin:'chrome-extension://'+extensionId})).status,403)
  assert.equal((await (await post('/extension-session',{})).json()).demo,true)
  const {token,player}=await (await post('/demo/session',{})).json()
  assert.match(player,/^Guest-/)
  assert.equal((await post('/portfolio',undefined,token)).status,401)
  assert.equal((await post('/demo/portfolio')).status,401)
  const market=await (await post('/demo/market',undefined,token)).json()
  assert.equal(market.simulation,true)
  assert.equal(market.stocks[0].ticker,'MINTARC')
  const ws=new WebSocket(base.origin.replace('http:','ws:')+'/demo/socket',['market',token])
  t.after(()=>ws.close())
  await new Promise<void>((resolve,reject)=>{ws.onmessage=()=>resolve();ws.onerror=()=>reject(Error('Demo socket failed'))})
  assert.equal((await post('/demo/trade',{request:'buy',order:{side:'buy',ticker:'MINTARC',tbCents:5000}},token)).status,200)
  assert.equal((await (await post('/demo/portfolio',undefined,token)).json()).cash,995000)
  assert.equal((await post('/demo/end',{},token)).status,200)
  assert.equal((await post('/demo/portfolio',undefined,token)).status,401)
  const next=await (await post('/demo/session',{})).json()
  assert.equal((await (await post('/demo/portfolio',undefined,next.token)).json()).cash,1000000)
  assert.equal((await post('/demo/portfolio',undefined,next.token,{'test-ms':'1800001'})).status,401)
})

test('confirmed erasure removes active and archived records without touching another player',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'erase-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:4}))
  const fixture=JSON.stringify({client:'c'.repeat(30),secret:'s'.repeat(30),ids:['777','778'],
    roster:Array.from({length:20},(_,i)=>'u'+(123+i))})
  const script='globalThis.fixtureStart=1900000000000;globalThis.betaTest=true;\n'+providerScript(true)
  for(const round of ['shared','second','shared-check','second-check']){
    const server=start({fixture,round:round.split('-')[0],archives:round.startsWith('shared')?'second':'shared'},dir,false,0,script)
    try{
      const base=await server.ready
      let token=''
      const req=(path:string,body?:object,confirm=false)=>fetch(new URL('/'+path,base),{
        headers:{origin:'chrome-extension://'+extensionId,authorization:'Bearer '+token,'test-tick':'1',
          ...(confirm?{'x-confirm-deletion':'DELETE'}:{})},
        ...(body?{method:'POST',body:body instanceof URLSearchParams?body:JSON.stringify(body)}:{})})
      for(const code of ['alternate','test']){
        const {state,binding}=await (await req('oauth/extension/start',{})).json()
        token=(await (await req('oauth/extension/finish',new URLSearchParams({state,binding,code}))).json()).session
        assert.ok(token)
        if(round.includes('check')){
          const p=await (await req('portfolio')).json()
          assert.equal(p.cash,code==='test'?1000000:800000)
          const view=await (await req('view?tab=Trade&ticker=T123')).json()
          assert.equal(view.callouts.length,1)
          assert.equal(view.recent.trades.length,1)
          assert.equal(view.callouts[0].body,'alternate')
        }else{
          assert.equal((await req('trade',{request:'buy',order:{ticker:'T123',side:'buy',tbCents:200000}})).status,200)
          assert.equal((await req('callout',{ticker:'T123',message:code})).status,200)
          assert.equal((await req('participation',{enabled:true})).status,200)
        }
      }
      if(round==='second'){
        assert.equal((await req('delete-account',{})).status,400)
        assert.equal((await req('erase-archived',{},true)).status,404)
        assert.equal((await req('delete-account',{},true)).status,200)
        assert.equal((await req('portfolio')).status,401)
      }
    }finally{await server.dispose()}
  }
})
