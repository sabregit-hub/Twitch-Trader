import { Miniflare } from 'miniflare'
import { buildSync } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export function bundle() {
  return buildSync({
    entryPoints: [fileURLToPath(new URL('./worker.ts', import.meta.url))],
    bundle: true, write: false, format: 'esm', target: 'es2024'
  }).outputFiles[0].text
}

export function start(users: Record<string,string>, path: string, paused = false, port = 0, script = bundle()) {
  return new Miniflare({
    host: '127.0.0.1', port, resourcePersistencePath: path, cf: false,
    logRequests: false, telemetry: { enabled: false },
    workers: [{ config: {
      name: 'local-market', compatibilityDate: '2026-01-01',
      manifest: { mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm', contents: script } } },
      env: {
        USERS: { type: 'json', value: users }, PAUSED: { type: 'json', value: paused },
        MARKET: { type: 'durable-object', worker: 'local-market', exportName: 'Market' }
      },
      exports: { Market: { type: 'durable-object', storage: 'sqlite' } }
    } }]
  })
}

if (import.meta.main) {
  const users = { Luna: randomUUID(), Moss: randomUUID() }
  const server = start(users, '.local', process.env.PAUSED === '1', 8787)
  console.log('Local market', (await server.ready).origin)
  console.log('Temporary local tokens', users)
  process.once('SIGINT', async () => { await server.dispose() })
}
