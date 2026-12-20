import { buildSync } from 'esbuild'
// Virtual time and provider controls exist only in this test entry point.
// Every outbound fetch is intercepted before the Worker starts.
export function providerScript(beta=false){return buildSync({ bundle:true, write:false, format:'esm', target:'es2024', loader:{'.html':'text'},
  stdin: { resolveDir:process.cwd(), loader:'ts', contents: `
    ${beta?`
    import cloud, { BetaMarket as Live } from './cloud.ts'
    const settings=env=>({MARKET:env.MARKET,PAUSE:'0',REVIEW_DEMO:'1',ARCHIVED_ROUNDS:env.USERS.archives,TEST_BOTS:'1',OPEN_BETA:env.USERS.open,MARKET_ROUND:env.USERS.round,BETA_AUTH:env.USERS.fixture})
    class Base extends Live {constructor(ctx,env){super(ctx,settings(env))}}
    export default {fetch(req,env){
      const forwarded=new Request(req.url.replace('http:','https:'),req)
      if(env.USERS.testStore && (req.headers.get('Upgrade')==='websocket'||req.headers.get('origin')==='chrome-extension://cbgjdmjgokagefbcbnlmpjiapelbokib' && env.USERS.testStore==='chrome'))
        forwarded.headers.set('origin','chrome-extension://nkiophgiipichpccejbjepknlfnebaej')
      return cloud.fetch(forwarded,settings(env))
    }}
    `:`
    import worker, { Market as Base } from './worker.ts'
    export default worker
    `}
    let now = globalThis.fixtureStart, mode = ''
    Date.now = () => now
    globalThis.fetch = async (input, init) => {
      const url = new URL(input)
      const data = value => Response.json(value)
      if (url.origin === 'https://id.twitch.tv') {
        if (url.pathname === '/oauth2/token') {
          if(mode==='store' && init.body.get('code') && init.body.get('redirect_uri')!=='https://nkiophgiipichpccejbjepknlfnebaej.chromiumapp.org/twitch')return new Response(null,{status:400})
          if(globalThis.overlap) await new Promise(resolve=>setTimeout(resolve,75))
          if (init.body.get('client_secret') !== (globalThis.betaTest?'s'.repeat(30):'fixture-secret')) return new Response(null,{status:400})
          return data({access_token:init.body.get('code')==='alternate'?'other-token':'provider-token',expires_in:3600})
        }
        if (url.pathname === '/oauth2/revoke') return data({})
        if (url.pathname === '/oauth2/validate') {
          if (mode === 'revoked') return new Response(null,{status:401})
          return data({user_id:new Headers(init.headers).get('Authorization')==='OAuth other-token'?'778':'777',login:'tester',client_id:mode==='wrong'?'other':globalThis.betaTest?'c'.repeat(30):'test-client',
            scopes:mode==='extra'?['user:read:email']:[],expires_in:3600})
        }
      }
      if (url.origin === 'https://api.twitch.tv') {
        if (url.pathname === '/helix/users') {
          if(url.searchParams.has('login')) return data({data:url.searchParams.getAll('login').map(login=>({
            id:login.slice(1),login,display_name:login
          })).reverse()})
          const id = url.searchParams.get('id')
          return data({data:[{id:mode==='mismatch'?'999':id,login:mode==='rename'?'updated':'tester',display_name:'Tester'}]})
        }
        if (url.pathname === '/helix/streams') {
          if (mode === 'error') return new Response(null,{status:503})
          if(!url.searchParams.getAll('user_id').includes('123')) return data({data:[],pagination:{}})
          return data({data:[{user_id:'123',type:'live',viewer_count:mode==='audience-rise'?7500:5000}],pagination:{}})
        }
      }
      throw Error('Unexpected request')
    }
    export class Market extends Base {
      async fetch(req) {
        now += Number(req.headers.get('test-ms'))
        mode = req.headers.get('test-mode') || ''
        if(mode==='seed99')this.ctx.storage.sql.exec("WITH RECURSIVE ids(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM ids WHERE n<99) INSERT INTO links SELECT 'seed'||n,'tw-seed'||n FROM ids")
        if(globalThis.overlap && req.url==='https://internal.invalid/check-feed'){
          const scheduled=this.alarm()
          const check=await super.fetch(req)
          await scheduled
          return check
        }
        if (req.headers.has('test-tick')) await this.alarm()
        return super.fetch(req)
      }
    }
  ` }
}).outputFiles[0].text}
export const script=providerScript()
