import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildSync } from 'esbuild'
import { start } from './local.ts'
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

// Virtual time and provider controls exist only in this test entry point.
// Every outbound fetch is intercepted before the Worker starts.
const script = buildSync({ bundle:true, write:false, format:'esm', target:'es2024',
  stdin: { resolveDir:process.cwd(), loader:'ts', contents: `
    import worker, { Market as Base } from './worker.ts'
    export default worker
    let now = globalThis.fixtureStart, mode = ''
    Date.now = () => now
    globalThis.fetch = async (input, init) => {
      const url = new URL(input)
      const data = value => Response.json(value)
      if (url.origin === 'https://id.twitch.tv') {
        if (url.pathname === '/oauth2/token') {
          if (init.body.get('client_secret') !== 'fixture-secret') return new Response(null,{status:400})
          return data({access_token:'provider-token',expires_in:3600})
        }
        if (url.pathname === '/oauth2/revoke') return data({})
        if (url.pathname === '/oauth2/validate') {
          if (mode === 'revoked') return new Response(null,{status:401})
          return data({user_id:'777',login:'tester',client_id:mode==='wrong'?'other':'test-client',
            scopes:mode==='extra'?['user:read:email']:[],expires_in:3600})
        }
      }
      if (url.origin === 'https://api.twitch.tv') {
        if (url.pathname === '/helix/users') {
          const id = url.searchParams.get('id')
          return data({data:[{id:mode==='mismatch'?'999':id,login:mode==='rename'?'updated':'tester',display_name:'Tester'}]})
        }
        if (url.pathname === '/helix/streams') {
          if (mode === 'error') return new Response(null,{status:503})
          return data({data:[{user_id:'123',type:'live',viewer_count:5000}],pagination:{}})
        }
      }
      throw Error('Unexpected request')
    }
    export class Market extends Base {
      async fetch(req) {
        now += Number(req.headers.get('test-ms'))
        mode = req.headers.get('test-mode') || ''
        if (req.headers.has('test-tick')) await this.alarm()
        return super.fetch(req)
      }
    }
  ` }
}).outputFiles[0].text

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
