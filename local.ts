import { Miniflare } from 'miniflare'
import { buildSync } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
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

function options(users: Record<string,string>, path: string, paused = false, port = 0, script = bundle(), twitch?: TwitchConfig, demo = false, roster?:string[], beta=false):ConstructorParameters<typeof Miniflare>[0] {
  return {
    host: '127.0.0.1', port, resourcePersistencePath: path, cf: false,
    logRequests: false, telemetry: { enabled: false },
    workers: [{ config: {
      name: 'local-market', compatibilityDate: '2026-01-01',
      manifest: { mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm', contents: script } } },
      env: {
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

if (import.meta.main) {
  const users = { Luna: randomUUID(), Moss: randomUUID() }
  const env = process.env
  let twitch: TwitchConfig | undefined
  if (env.TWITCH_ENABLED === '1') {
    if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) throw Error('Missing Twitch credentials')
    twitch = { client: env.TWITCH_CLIENT_ID, secret: env.TWITCH_CLIENT_SECRET,
      redirect: env.TWITCH_EXTENSION==='1' ? callback : 'http://127.0.0.1:8787/oauth/callback',
      ...(env.TWITCH_LISTINGS ? { listings: JSON.parse(env.TWITCH_LISTINGS) } : {}),
      rewards: env.TWITCH_REWARDS === '1', publicNames: env.TWITCH_PUBLIC_NAMES === '1' }
  }
  const ranked=!twitch?.listings && (twitch ? env.TWITCH_EXTENSION==='1' : env.FICTIONAL_ONLY!=='1')
  let roster=ranked?fallback:undefined, updated=0
  if(ranked) try {
    const cache=JSON.parse(readFileSync('.local/roster.json','utf8')) as {at:number,top:Ranked[]}
    const logins=cache.top.map(r=>r.login)
    if(logins.length===20 && new Set(logins).size===20 && logins.every(n=>/^[a-z0-9_]{1,25}$/.test(n))) {
      roster=logins; updated=cache.at
    }
  } catch { /* first run uses the offline seed */ }
  const path=(twitch?'.local/twitch':'.local/preview')+(ranked?'-ranked':'')
  const script=bundle()
  const settings=()=>options(twitch?{}:users,path,env.PAUSED==='1',8787,script,twitch,!twitch,roster,env.BETA_LIMITS==='1')
  const server=new Miniflare(settings())
  console.log('Local market', (await server.ready).origin)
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
