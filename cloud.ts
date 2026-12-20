/// <reference path="./store-pages.d.ts" />
import privacy from './store/Privacy.html'
import support from './store/Support.html'
import worker,{ Market,type Env } from './worker.ts'
import { callback,allowedExtension } from './extension/config.ts'
import { fallback } from './roster.ts'

type Cloud={MARKET:DurableObjectNamespace,MARKET_ROUND?:string,BETA_AUTH?:string,PAUSE:string,TEST_BOTS:string,OPEN_BETA?:string}

function settings(env:Cloud):Env|undefined{
  try{
    const round=env.MARKET_ROUND??'shared'
    if(!/^[a-z0-9-]{1,40}$/.test(round))return
    const {client,secret,ids,roster=fallback}=JSON.parse(env.BETA_AUTH??'{}')
    if(!/^[a-z0-9]{30}$/.test(client)||!/^[a-z0-9]{30}$/.test(secret)||
      !Array.isArray(ids)||!ids.length||!ids.every(i=>typeof i==='string'&&/^[1-9]\d{0,24}$/.test(i))||
      !Array.isArray(roster)||roster.length!==20||new Set(roster).size!==20||
      !roster.every(n=>/^[a-z0-9_]{1,25}$/.test(n)))return
    return {MARKET:env.MARKET,ROUND:round,USERS:{},BETA:true,PAUSED:env.PAUSE!=='0',ROSTER:roster,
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
    const cfg=settings(env)
    if(!cfg)return new Response(null,{status:503})
    if(url.pathname.startsWith('/oauth/')&&!['/oauth/extension/start','/oauth/extension/finish'].includes(url.pathname))
      return new Response(null,{status:403})
    return worker.fetch(req,cfg)
  }
}

// A separate class and namespace keep beta balances, bots and history out of release.
export class BetaMarket extends Market {
  constructor(ctx:DurableObjectState,env:Cloud){
    const cfg=settings(env)
    if(!cfg)throw Error('Beta disabled')
    // Old databases keep their ledger, but must not keep scheduling ten-second ticks.
    if(!ctx.id.equals(env.MARKET.idFromName(cfg.ROUND!))) cfg.PAUSED=true
    super(ctx,cfg)
  }
}
