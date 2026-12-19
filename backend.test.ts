import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { bundle, start } from './local.ts'

const ticker = 'MINTARC'
const order = (request: string, shares = 1, side = 'buy') => ({ request, order: { ticker, shares, side } })
type Snapshot = { version: number, minute: number, status: string,
  stocks: { ticker: string, price: number, candle: { volume: number, close: number } }[] }

async function fixture(t: TestContext, count = 3) {
  const dir = mkdtempSync(join(tmpdir(), 'trader-local-'))
  const ids = Array.from({ length: count }, (_, i) => 'user' + i)
  const users = Object.fromEntries(ids.map(id => [id, randomUUID()]))
  const sockets: WebSocket[] = []
  let server = start(users, dir)
  let origin = (await server.ready).origin
  async function stop() {
    for (const socket of sockets.splice(0)) socket.close()
    await server.dispose()
  }
  t.after(async () => {
    await stop()
    rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
  })
  async function restart(paused = false, script?: string) {
    await stop()
    server = start(users, dir, paused, 0, script)
    origin = (await server.ready).origin
  }
  async function api(i: number, path: string, data?: unknown, status = 200) {
    const r = await fetch(origin + '/' + path, {
      headers: { Authorization: 'Bearer ' + users[ids[i]], 'x-player': 'spoof' },
      ...(data === undefined ? {} : { method: 'POST', body: JSON.stringify(data) })
    })
    const text = await r.text()
    assert.equal(r.status, status, path + ' ' + text.slice(0, 150))
    return JSON.parse(text)
  }
  async function connect(i: number) {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/socket', ['market', users[ids[i]]])
    sockets.push(ws)
    const messages: Snapshot[] = []
    let error = false
    ws.onerror = () => { error = true }
    ws.onmessage = e => messages.push(JSON.parse(e.data))
    async function next(version = 0, timeout = 5000): Promise<Snapshot> {
      const end = Date.now() + timeout
      while (!error && Date.now() < end) {
        const found = messages.find(m => m.version > version)
        if (found) return found
        await delay(10)
      }
      throw Error('Socket failed or timed out at version ' + version)
    }
    const first = await next()
    return { ws, first, next, messages }
  }
  return { api, connect, restart, ids }
}

test('auth, real sockets, shared OHLCV, reconnect, opt-in rankings and private state', async t => {
  const { api, connect } = await fixture(t)
  await api(-1, 'portfolio', undefined, 401)
  const a = await connect(0), b = await connect(1)
  assert.deepEqual(a.first, b.first)
  assert.equal(a.first.stocks.length, 20)
  assert.equal(a.ws.protocol, 'market')
  const estimate = await api(0, 'estimate', order('one', 90))
  const receipt = await api(0, 'trade', order('one', 90))
  assert.equal(receipt.total, estimate.total)
  const after = await a.next(a.first.version)
  assert.deepEqual(after, await b.next(b.first.version))
  assert.equal(after.stocks[0].candle.volume, 90)
  assert.equal(after.stocks[0].candle.close, after.stocks[0].price)
  assert.deepEqual(await api(0, 'trade', order('one', 90)), receipt)
  assert.equal((await api(0, 'history')).length, 1)
  assert.deepEqual(await api(1, 'history'), [])
  assert.equal((await api(1, 'portfolio')).cash, 1000000)
  assert.deepEqual((await api(1, 'leaderboard')).netWorth, [])
  a.ws.close()
  await api(1, 'trade', order('one', 90))
  const reconnect = await connect(0)
  assert.deepEqual(reconnect.first, await b.next(after.version))
  const candles = await api(0, 'candles?ticker=' + ticker)
  assert.deepEqual(candles, await api(1, 'candles?ticker=' + ticker))
  assert.equal(candles.reduce((v: number, c: {volume:number}) => v + c.volume, 0), 180)
  for (const i of [0, 1]) await api(i, 'participation', { enabled: true })
  const board = await api(2, 'leaderboard')
  assert.equal(board.netWorth.length, 2)
  assert.equal(board.netWorth[0].id, 'user0')
  assert.equal(board.tradingProfit[0].allTime, (await api(0, 'portfolio')).allTime)
  await api(0, 'participation', { enabled: false })
  assert.equal((await api(2, 'leaderboard')).netWorth.length, 1)
})

test('persistent SQLite restart, replay, pause and conflicting concurrent transactions', async t => {
  const { api, restart, connect } = await fixture(t)
  await api(0, 'trade', order('bad', -1), 409)
  await api(0, 'trade', order('bad', 200), 409)
  assert.equal((await api(0, 'portfolio')).anchor, null)
  const receipts = await Promise.all(Array.from({ length: 8 }, () => api(0, 'trade', order('buy', 80))))
  for (const r of receipts) assert.deepEqual(r, receipts[0])
  await api(0, 'trade', order('buy', 40), 409)
  const before = await api(0, 'portfolio')
  const market = await api(0, 'market')
  await api(0, 'participation', { enabled: true })
  await restart(true)
  assert.equal((await connect(1)).first.status, 'paused')
  await api(0, 'trade', order('blocked'), 503)
  await restart()
  const restored = await api(0, 'portfolio')
  for (const key of ['positions','cash','daily','anchor','resetAt','allTime'])
    assert.deepEqual(restored[key], before[key])
  assert.deepEqual((await connect(0)).first, market)
  assert.equal((await api(1, 'leaderboard')).netWorth.length, 1)
  assert.deepEqual(await api(0, 'trade', order('buy', 80)), receipts[0])
  const results = await Promise.allSettled([1,2].map(n => api(0, 'trade', order('sell' + n, 80, 'sell'))))
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.match(String((results.find(r => r.status === 'rejected') as PromiseRejectedResult).reason), /Insufficient holdings/)
  assert.equal((await api(0, 'history')).length, 2)
  assert.deepEqual((await api(0, 'portfolio')).positions, [])
})

test('capacity, invalid payloads and untrusted player fields', async t => {
  const { api, connect } = await fixture(t)
  await connect(0)
  await connect(0)
  await api(0, 'socket', undefined, 426)
  await api(0, 'trade', { ...order('no'), extra: 'a'.repeat(2049) }, 413)
  await api(0, 'trade', { ...order('valid'), id: 'user1', cash: 100, price: 0 })
  assert.equal((await api(1, 'portfolio')).cash, 1000000)
  assert.equal((await api(0, 'portfolio')).positions[0].shares, 1)
  await api(0, 'trade', { order: { ticker, side: 'buy', shares: 1, budget: 123 } }, 409)
  const receipts = await Promise.allSettled(Array.from({length: 50}, () => api(2, 'market')))
  const failed = receipts.filter(r => r.status === 'rejected')
  assert.ok(failed.length > 0)
  for (const r of failed) assert.match(String(r.reason), /Slow down/)
})

test('basic load: 24 sockets receive identical versions through 72 concurrent orders', async t => {
  const { api, connect, ids } = await fixture(t, 24)
  const clients = await Promise.all(ids.map((_, i) => connect(i)))
  const latencies: number[] = []
  const start = performance.now()
  for (let round = 0; round < 3; round++) {
    await Promise.all(ids.map(async (_, i) => {
      const at = performance.now()
      await api(i, 'trade', order('r' + round, 1, round === 2 ? 'sell' : 'buy'))
      latencies.push(performance.now() - at)
    }))
  }
  const elapsed = performance.now() - start
  const last = await api(0, 'market')
  for (const c of clients) {
    assert.deepEqual(await c.next(last.version - 1), last)
    assert.deepEqual(c.messages.map(m => m.version), clients[0].messages.map(m => m.version))
    assert.ok(c.messages.length >= 73)
  }
  await Promise.all(ids.map(async (_, i) => {
    const p = await api(i, 'portfolio')
    assert.equal(p.positions[0].shares, 1)
    assert.ok(p.cash >= 0)
    assert.equal((await api(i, 'history')).length, 3)
  }))
  const bars = await api(0, 'candles?ticker=' + ticker)
  assert.equal(bars.reduce((v: number, c: {volume:number}) => v + c.volume, 0), 72)
  latencies.sort((a,b) => a-b)
  t.diagnostic(`72 orders in ${elapsed.toFixed(0)} ms, p95 ${latencies[68].toFixed(0)} ms`)
})

test('offline recovery rejects stale trades, advances four personal cycles and retains boundary pricing', async t => {
  const { api, restart, connect } = await fixture(t)
  await api(0, 'trade', order('open', 40))
  await api(1, 'trade', order('other', 10))
  const p = await api(0, 'portfolio')
  // Only the test bundle advances the Worker clock. The persisted first
  // alarm still runs on workerd's actual scheduler.
  const future = p.anchor + 4 * 86400000 + 10000
  await restart(false, 'Date.now = () => ' + future + ';\n' + bundle())
  const client = await connect(0)
  assert.equal(client.first.status, 'stale')
  await api(0, 'trade', order('blocked'), 503)
  const reset = await api(0, 'portfolio')
  assert.equal(reset.opening, p.equity)
  assert.equal(reset.daily, 0)
  assert.equal(reset.remainingMs, 86400000 - 10000)
  assert.equal(reset.allTime, p.allTime)
  const next = await client.next(client.first.version, 17000)
  assert.equal(next.status, 'open')
  const restored = await api(0, 'portfolio')
  assert.equal(restored.daily, restored.equity - p.equity)
  const bars = await api(0, 'candles?ticker=' + ticker)
  assert.equal(bars.length, 1)
  assert.equal(bars[0].open, client.first.stocks[0].price)
  assert.equal(bars[0].volume, 0)
  await api(0, 'trade', order('close', 40, 'sell'))
  assert.equal((await api(0, 'history')).length, 2)
})

test('scheduled alarm advances the entire market without adding player volume', async t => {
  const { connect } = await fixture(t)
  const a = await connect(0), b = await connect(1)
  const next = await a.next(a.first.version, 18000)
  assert.deepEqual(next, await b.next(b.first.version))
  assert.notEqual(next.stocks[0].price, a.first.stocks[0].price)
  assert.ok(next.stocks.every(s => s.candle.volume === 0))
})
