import { Miniflare } from 'miniflare'
import { buildSync } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import type { TwitchConfig } from './twitch.ts'
import { callback } from './extension/config.ts'
import { fallback, type Ranked } from './roster.ts'
import { updateRoster } from './update-roster.ts'

export function bundle() {
  return buildSync({
    entryPoints: [fileURLToPath(new URL('./worker.ts', import.meta.url))],
    bundle: true, write: false, format: 'esm', target: 'es2024'
  }).outputFiles[0].text
}

export function preview() {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const js = buildSync({ entryPoints: [fileURLToPath(new URL('./ui/app.ts', import.meta.url))],
    bundle: true, minify: true, write: false, target: 'es2024' }).outputFiles[0].text
  const font = readFileSync(new URL('./node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', import.meta.url)).toString('base64')
  return { html: read('./ui/index.html'), js, css: read('./ui/style.css').replace('FONT_DATA',font),
    licenses: read('./node_modules/@fontsource-variable/inter/LICENSE') }
}

function options(users: Record<string,string>, path: string, paused = false, port = 0, script = bundle(), twitch?: TwitchConfig, demo = false, roster?:string[], beta=false, probe?:{login:string,until:number}):ConstructorParameters<typeof Miniflare>[0] {
  return {
    host: '127.0.0.1', port, resourcePersistencePath: path, cf: false,
    logRequests: false, telemetry: { enabled: false },
    workers: [{ config: {
      name: 'local-market', compatibilityDate: '2026-01-01',
      manifest: { mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm', contents: script } } },
      env: {
        ...(probe ? { PROBE:{type:'json' as const,value:probe} } : {}),
        ...(roster ? { ROSTER: {type:'json' as const,value:roster} } : {}),
        ...(demo && !twitch ? { DEMO: { type:'json' as const, value: preview() } } : {}),
        BETA: {type:'json',value:beta}, USERS: { type: 'json', value: users }, PAUSED: { type: 'json', value: paused },
        ...(twitch ? { TWITCH: { type: 'json' as const, value: twitch } } : {}),
        MARKET: { type: 'durable-object', worker: 'local-market', exportName: 'Market' }
      },
      exports: { Market: { type: 'durable-object', storage: 'sqlite' } }
    } }]
  }
}

export function start(...args:Parameters<typeof options>) {
  return new Miniflare(options(...args))
}

// The loopback Worker rejects this hostname. Only the server uses the direct object binding.
export async function checkFeed(server:Miniflare) {
  const market=await server.getDurableObjectNamespace('MARKET')
  const response=await market.get(market.idFromName('shared')).fetch('https://internal.invalid/check-feed')
  return await response.json() as {count?:number,live?:number,error?:string}
}

async function main() {
  const users = { Luna: randomUUID(), Moss: randomUUID() }
  const env = process.env
  let twitch: TwitchConfig | undefined
  if (process.argv.includes('--twitch')) {
    const fields=readFileSync(0,'utf8').trim().split(/\r?\n/).map(v=>v.trim())
    if(fields.length!==2 || fields.some(v=>!v || /\s/.test(v))){
      console.error('Enter both a Twitch Client ID and a Client Secret.')
      process.exitCode=1
      return
    }
    twitch={client:fields[0],secret:fields[1],redirect:callback}
  } else if (env.TWITCH_ENABLED === '1') {
    if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) throw Error('Missing Twitch credentials')
    twitch = { client: env.TWITCH_CLIENT_ID, secret: env.TWITCH_CLIENT_SECRET,
      redirect: env.TWITCH_EXTENSION==='1' ? callback : 'http://127.0.0.1:8787/oauth/callback',
      ...(env.TWITCH_LISTINGS ? { listings: JSON.parse(env.TWITCH_LISTINGS) } : {}),
      rewards: env.TWITCH_REWARDS === '1', publicNames: env.TWITCH_PUBLIC_NAMES === '1' }
  }
  const ranked=!twitch?.listings && (twitch ? twitch.redirect===callback : env.FICTIONAL_ONLY!=='1')
  let roster=ranked?fallback:undefined, updated=0
  if(ranked) try {
    const cache=JSON.parse(readFileSync('.local/roster.json','utf8')) as {at:number,top:Ranked[]}
    const logins=cache.top.map(r=>r.login)
    if(logins.length===20 && new Set(logins).size===20 && logins.every(n=>/^[a-z0-9_]{1,25}$/.test(n))) {
      roster=logins; updated=cache.at
    }
  } catch { /* first run uses the offline seed */ }
  const path=(twitch?'.local/twitch':'.local/preview')+(ranked?'-ranked':'')
  const marker='.local/test-channel'
  const login=twitch && ranked && existsSync(marker)?readFileSync(marker,'utf8').trim():''
  const probe=/^[a-z0-9_]{1,25}$/.test(login) && !roster?.includes(login)
    ? {login,until:Date.now()+15*60000} : undefined
  const script=bundle()
  const settings=()=>options(twitch?{}:users,path,env.PAUSED==='1',8787,script,twitch,!twitch,roster,env.BETA_LIMITS==='1',probe)
  const server=new Miniflare(settings())
  const base=(await server.ready).origin
  if (twitch && ranked) {
    console.log('Checking Twitch app credentials and ranked channels...')
    const result=await checkFeed(server)
    if(result.error || result.count!==(probe?21:20)) {
      console.error(result.error || 'Incomplete Twitch roster. Check the ranked channels.')
      await server.dispose()
      process.exitCode=1
      return
    }
    if(login) unlinkSync(marker)
    if(probe) console.log('Temporary listing for 15 minutes:',probe.login)
    console.log('Helix ready.',result.count,'channels,',result.live,'live. Open Twitch Trader in Chrome and connect your account.')
  }
  console.log('Local market',base)
  if (!twitch) console.log('Temporary local tokens', users)
  async function refresh() {
    if(!ranked || Date.now()-updated<86400000) return
    try {
      const next=(await updateRoster()).map(r=>r.login)
      updated=Date.now()
      if(next.join()!==roster?.join()) { roster=next; await server.setOptions(settings()) }
    } catch { console.warn('Ranking refresh failed. Keeping the previous roster.') }
  }
  void refresh()
  const timer=setInterval(refresh,3600000)
  process.once('SIGINT', async () => { clearInterval(timer);await server.dispose() })
}

if (import.meta.main) main().catch(error=>{
  if(!process.argv.includes('--twitch')) throw error
  // Do not print runtime configuration or credentials on startup failure.
  console.error('Could not start Twitch Trader. Stop other previews on port 8787 and check your network.')
  process.exit(1)
})
