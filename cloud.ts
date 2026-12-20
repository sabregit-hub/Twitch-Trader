/// <reference path="./store-pages.d.ts" />
import privacy from './store/Privacy.html'
import support from './store/Support.html'
import worker,{ Market,type Env } from './worker.ts'
import { callback,allowedExtension,storeId } from './extension/config.ts'
import { fallback } from './roster.ts'

const demoName="@review"
type Cloud={ARCHIVED_ROUNDS?:string,REVIEW_DEMO?:string,MARKET:DurableObjectNamespace,MARKET_ROUND?:string,BETA_AUTH?:string,PAUSE:string,TEST_BOTS:string,OPEN_BETA?:string}

function settings(env:Cloud):Env|undefined{
  try{
    const round=env.MARKET_ROUND??'shared'
    if(!/^[a-z0-9-]{1,40}$/.test(round))return
    const archives=[...new Set(['shared',...(env.ARCHIVED_ROUNDS?.split(',')??[])])].filter(name=>name!==round)
    if(archives.some(name=>!/^[a-z0-9-]{1,40}$/.test(name)))return
    const {client,secret,ids,roster=fallback}=JSON.parse(env.BETA_AUTH??'{}')
    if(!/^[a-z0-9]{30}$/.test(client)||!/^[a-z0-9]{30}$/.test(secret)||
      !Array.isArray(ids)||!ids.length||!ids.every(i=>typeof i==='string'&&/^[1-9]\d{0,24}$/.test(i))||
      !Array.isArray(roster)||roster.length!==20||new Set(roster).size!==20||
      !roster.every(n=>/^[a-z0-9_]{1,25}$/.test(n)))return
    return {MARKET:env.MARKET,ROUND:round,ARCHIVES:archives,USERS:{},BETA:true,PAUSED:env.PAUSE!=='0',ROSTER:roster,
      INVITES:ids,OPEN_BETA:env.OPEN_BETA==='1',BOTS:env.TEST_BOTS==='1',TWITCH:{client,secret,redirect:callback,publicNames:true}}
  }catch{return}
}

export default {
  fetch(req:Request,env:Cloud){
    const url=new URL(req.url)
    if(url.protocol!=='https:'||url.hostname==='internal.invalid')return new Response(null,{status:403})
    // Public documents never enter the game or touch its database.
    if(url.pathname==='/privacy'||url.pathname==='/support'){
      if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
      const body=url.pathname==='/privacy'?privacy:support
      return new Response(req.method==='HEAD'?null:body,{headers:{
        'Content-Type':'text/html; charset=utf-8',
        'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'no-referrer',
        'Cache-Control':'public, max-age=300'
      }})
    }
    if(req.headers.has('Origin')&&!allowedExtension(req.headers.get('Origin'),true))
      return new Response(null,{status:403})
    const store=req.headers.get('Origin')==='chrome-extension://'+storeId
    if(url.pathname.startsWith('/demo/')){
      // Chromium can omit Origin on extension GETs. A guest bearer is still required.
      const read=req.method==='GET'&&!req.headers.has('Origin')&&req.headers.has('Authorization')
      if((!store&&!read)||env.REVIEW_DEMO!=='1')return new Response(null,{status:403})
      return env.MARKET.get(env.MARKET.idFromName(demoName)).fetch(req)
    }
    const cfg=settings(env)
    if(!cfg)return new Response(null,{status:503})
    if(url.pathname.startsWith('/oauth/')&&!['/oauth/extension/start','/oauth/extension/finish'].includes(url.pathname))
      return new Response(null,{status:403})
    if(store && env.REVIEW_DEMO==='1' && req.method==='POST' && url.pathname==='/extension-session')
      return Response.json({oauth:true,publicNames:true,rewards:false,demo:true},{headers:{'Cache-Control':'no-store'}})
    return worker.fetch(req,cfg)
  }
}

// A separate class and namespace keep beta balances, bots and history out of release.
export class BetaMarket extends Market {
  constructor(ctx:DurableObjectState,env:Cloud){
    if(ctx.id.equals(env.MARKET.idFromName(demoName))){
      super(ctx,{MARKET:env.MARKET,USERS:{},BETA:true,PAUSED:false,BOTS:true,REVIEW:true,DEMO:{html:'',css:'',js:'',licenses:''}})
      return
    }
    const cfg=settings(env)
    if(!cfg)throw Error('Beta disabled')
    // Old databases keep their ledger, but must not keep scheduling ten-second ticks.
    if(!ctx.id.equals(env.MARKET.idFromName(cfg.ROUND!))) cfg.PAUSED=true
    super(ctx,cfg)
  }

  // Demo sessions live only in this isolated object's memory. Never accept a
  // caller-selected account or forward a demo credential to the live market.
  #guests=new Map<string,{player:string,expires:number}>()
  #cleaned=false
  #started:number[]=[]
  #cleanup(){
    if(!this.#cleaned){
      const old=this.sql.exec("SELECT id FROM accounts WHERE id LIKE 'Guest-%'").toArray()
      for(const row of old)this.#forget(String(row.id))
      this.#cleaned=true
    }
    for(const [key,guest] of this.#guests){
      if(guest.expires>Date.now())continue
      this.#forget(guest.player)
      this.#guests.delete(key)
    }
  }
  #forget(player:string){
    this.ctx.storage.transactionSync(()=>{
      this.sql.exec('DELETE FROM participants WHERE id=?',player)
      this.sql.exec('DELETE FROM callouts WHERE author=?',player)
      this.sql.exec('DELETE FROM events WHERE id=?',player)
      this.sql.exec('DELETE FROM accounts WHERE id=?',player)
    })
    this.clearPlayerCache(player)
    for(const ws of this.ctx.getWebSockets(player))ws.close(4001,'Demo ended')
  }

  override async alarm(){
    if(this.env.REVIEW){
      this.#cleanup()
      if(!this.#guests.size)return
      if(!this.ctx.getWebSockets().length){
        await this.ctx.storage.setAlarm(Math.min(...[...this.#guests.values()].map(g=>g.expires)))
        return
      }
    }
    await super.alarm()
  }

  override async fetch(req:Request){
    if(!this.env.REVIEW){
      if(req.url==='https://internal.invalid/erase-archived' && req.method==='POST' && this.identity &&
         !this.ctx.id.equals(this.env.MARKET.idFromName(this.env.ROUND!))){
        await this.identity.eraseArchived(await req.text())
        return new Response(null,{status:204})
      }
      return super.fetch(req)
    }
    this.#cleanup()
    const url=new URL(req.url)
    const headers={'Cache-Control':'no-store'}
    if(url.pathname==='/demo/session' && req.method==='POST'){
      this.#started=this.#started.filter(t=>Date.now()-t<60000)
      if(this.#started.length>=6||this.#guests.size>=4||this.ctx.getWebSockets().length>=2)return Response.json({error:'Demo busy'},{status:429,headers})
      this.#started.push(Date.now())
      const token=crypto.randomUUID(),player='Guest-'+crypto.randomUUID().slice(0,12)
      const expires=Date.now()+30*60000
      this.#guests.set(token,{player,expires})
      await this.ctx.storage.setAlarm(Date.now()+10000)
      return Response.json({player,token,expires,watch:false},{headers})
    }
    const protocol=req.headers.get('Sec-WebSocket-Protocol')
    const token=protocol?.match(/^market,\s*([\w-]+)$/)?.[1]??req.headers.get('Authorization')?.match(/^Bearer ([\w-]+)$/)?.[1]
    if(!token)return new Response(null,{status:401,headers})
    const guest=this.#guests.get(token)
    if(!guest)return new Response(null,{status:401,headers})
    if(url.pathname==='/demo/end' && req.method==='POST'){
      this.#forget(guest.player)
      this.#guests.delete(token)
      return Response.json({deleted:true},{headers})
    }
    if(!/^\/demo\/(market|view|portfolio|history|estimate|trade|participation|leaderboard|callout|socket)$/.test(url.pathname))
      return new Response(null,{status:404,headers})
    url.pathname=url.pathname.slice(5)
    const forwarded=new Request(url,req)
    forwarded.headers.delete('x-session')
    forwarded.headers.delete('Authorization')
    forwarded.headers.set('x-player',guest.player)
    if(protocol)forwarded.headers.set('Sec-WebSocket-Protocol','market')
    if(url.pathname==='/socket'){
      if(this.snapshot().status==='stale')await super.alarm()
      else await this.ctx.storage.setAlarm(Date.now()+10000)
    }
    return super.fetch(forwarded)
  }
}
