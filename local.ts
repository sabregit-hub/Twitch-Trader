import { Miniflare } from 'miniflare'
import { buildSync } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import type { TwitchConfig } from './twitch.ts'

export function bundle() {
  return buildSync({
    entryPoints: [fileURLToPath(new URL('./worker.ts', import.meta.url))],
    bundle: true, write: false, format: 'esm', target: 'es2024'
  }).outputFiles[0].text
}

function preview() {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const js = buildSync({ entryPoints: [fileURLToPath(new URL('./ui/app.ts', import.meta.url))],
    bundle: true, minify: true, write: false, target: 'es2024' }).outputFiles[0].text
  const font = readFileSync(new URL('./node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', import.meta.url)).toString('base64')
  return { html: read('./ui/index.html'), js, css: read('./ui/style.css').replace('FONT_DATA',font),
    licenses: read('./node_modules/lightweight-charts/LICENSE') + '\n' + read('./node_modules/@fontsource-variable/inter/LICENSE') }
}

export function start(users: Record<string,string>, path: string, paused = false, port = 0, script = bundle(), twitch?: TwitchConfig, demo = false) {
  return new Miniflare({
    host: '127.0.0.1', port, resourcePersistencePath: path, cf: false,
    logRequests: false, telemetry: { enabled: false },
    workers: [{ config: {
      name: 'local-market', compatibilityDate: '2026-01-01',
      manifest: { mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm', contents: script } } },
      env: {
        ...(demo && !twitch ? { DEMO: { type:'json' as const, value: preview() } } : {}),
        USERS: { type: 'json', value: users }, PAUSED: { type: 'json', value: paused },
        ...(twitch ? { TWITCH: { type: 'json' as const, value: twitch } } : {}),
        MARKET: { type: 'durable-object', worker: 'local-market', exportName: 'Market' }
      },
      exports: { Market: { type: 'durable-object', storage: 'sqlite' } }
    } }]
  })
}

if (import.meta.main) {
  const users = { Luna: randomUUID(), Moss: randomUUID() }
  const env = process.env
  let twitch: TwitchConfig | undefined
  if (env.TWITCH_ENABLED === '1') {
    if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) throw Error('Missing Twitch credentials')
    twitch = { client: env.TWITCH_CLIENT_ID, secret: env.TWITCH_CLIENT_SECRET,
      redirect: 'http://127.0.0.1:8787/oauth/callback',
      ...(env.TWITCH_LISTINGS ? { listings: JSON.parse(env.TWITCH_LISTINGS) } : {}),
      rewards: env.TWITCH_REWARDS === '1', publicNames: env.TWITCH_PUBLIC_NAMES === '1' }
  }
  const server = start(twitch ? {} : users, twitch ? '.local/twitch' : '.local/preview', env.PAUSED === '1', 8787, bundle(), twitch, !twitch)
  console.log('Local market', (await server.ready).origin)
  if (!twitch) console.log('Temporary local tokens', users)
  process.once('SIGINT', async () => { await server.dispose() })
}
