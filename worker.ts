import { Frames, interval } from './frames.ts'
import { Ledger, type Store, type Order } from './ledger.ts'

type Env = { MARKET: DurableObjectNamespace, USERS: Record<string,string>, PAUSED: boolean }
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status: number, error: string) => json({ error }, status)

export default {
  fetch(req: Request, env: Env) {
    const url = new URL(req.url)
    if (url.hostname !== '127.0.0.1') return fail(403, 'Local only')
    const auth = req.headers.get('Authorization')
    const protocol = req.headers.get('Sec-WebSocket-Protocol')
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : protocol?.match(/^market,\s*([\w-]+)$/)?.[1]
    const id = Object.entries(env.USERS).find(([, secret]) => secret === token)?.[0]
    if (!id) return fail(401, 'Unauthorised')
    const forwarded = new Request(req)
    forwarded.headers.set('x-player', id)
    forwarded.headers.delete('Authorization')
    if (protocol) forwarded.headers.set('Sec-WebSocket-Protocol', 'market')
    return env.MARKET.get(env.MARKET.idFromName('shared')).fetch(forwarded)
  }
}

function adapter(storage: DurableObjectStorage): Store {
  const sql = storage.sql
  return {
    exec(statement) { sql.exec(statement) },
    prepare(statement) {
      return {
        get: (...args) => sql.exec(statement, ...args).toArray()[0],
        all: (...args) => sql.exec(statement, ...args).toArray(),
        run: (...args) => sql.exec(statement, ...args)
      }
    },
    atomic: fn => storage.transactionSync(fn)
  }
}

function orderOf(input: unknown): Order {
  if (!input || typeof input !== 'object') throw Error('Invalid order')
  const { ticker, side, shares, budget } = input as Order
  if (typeof ticker !== 'string' || !/^[A-Z]{1,16}$/.test(ticker) ||
      (side !== 'buy' && side !== 'sell')) throw Error('Invalid order')
  if (side === 'buy' && budget !== undefined && shares === undefined && Number.isSafeInteger(budget))
    return { ticker, side, budget }
  if (budget !== undefined || shares === undefined || !Number.isSafeInteger(shares))
    throw Error('Invalid order')
  return { ticker, side, shares }
}

export class Market {
  ctx: DurableObjectState
  env: Env
  frames: Frames
  ledger: Ledger
  limits = new Map<string, { until: number, count: number }>()
  requests = 0
  reportedAt = Date.now()
  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx
    this.env = env
    this.frames = new Frames(ctx.storage.sql, Date.now())
    this.ledger = new Ledger(adapter(ctx.storage), Date.now, undefined, this.frames)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS participants(id TEXT PRIMARY KEY)')
    ctx.blockConcurrencyWhile(async () => {
      if (!env.PAUSED && await ctx.storage.getAlarm() === null)
        await ctx.storage.setAlarm(Date.now() + interval)
    })
  }

  broadcast() {
    const sockets = this.ctx.getWebSockets()
    if (!sockets.length) return
    const data = JSON.stringify(this.frames.snapshot(this.env.PAUSED))
    for (const socket of sockets) {
      try { socket.send(data) } catch { socket.close(1011, 'Reconnect') }
    }
  }

  async alarm() {
    if (this.env.PAUSED) return
    const now = Date.now()
    await this.ctx.storage.setAlarm(now + interval)
    this.ctx.storage.transactionSync(() => this.frames.advance(Date.now()))
    this.broadcast()
    if (now - this.reportedAt >= 60000) {
      console.log('Market usage', { elapsedMs: now - this.reportedAt, requests: this.requests,
        sockets: this.ctx.getWebSockets().length, bytes: this.ctx.storage.sql.databaseSize })
      this.requests = 0
      this.reportedAt = now
    }
  }

  webSocketMessage(ws: WebSocket) { ws.close(1008, 'Read only') }
  webSocketClose(ws: WebSocket) { ws.close(1000) }
  webSocketError(ws: WebSocket) { ws.close(1011) }

  rankings() {
    const entries = this.ctx.storage.sql.exec('SELECT id FROM participants ORDER BY id').toArray()
      .map(({ id }) => {
        const p = this.ledger.portfolio(String(id))
        return { id, equity: p.equity, allTime: p.allTime, daily: p.daily }
      })
    const rank = (key: 'equity' | 'allTime') => [...entries]
      .sort((a, b) => b[key] - a[key]).map((p, i) => ({ ...p, rank: i + 1 }))
    return { netWorth: rank('equity'), tradingProfit: rank('allTime') }
  }

  async fetch(req: Request) {
    this.requests++
    const id = req.headers.get('x-player')!
    const now = Date.now()
    const url = new URL(req.url)
    const sql = this.ctx.storage.sql
    let limit = this.limits.get(id)
    if (!limit || limit.until <= now) {
      limit = { until: now + 1000, count: 0 }
      this.limits.set(id, limit)
    }
    if (++limit.count > 20) return fail(429, 'Slow down')
    const full = sql.databaseSize >= 900_000_000
    if (!sql.exec('SELECT 1 FROM accounts WHERE id=?', id).toArray().length) {
      if (full) return fail(503, 'Storage limit')
      this.ledger.create(id)
    }
    const snapshot = () => this.frames.snapshot(this.env.PAUSED)
    try {
      if (req.method === 'GET') {
        switch (url.pathname) {
          case '/market': return json(snapshot())
          case '/portfolio': return json(this.ledger.portfolio(id))
          case '/history': return json(this.ledger.history(id, 100))
          case '/candles': return json(this.frames.history(url.searchParams.get('ticker') ?? ''))
          case '/leaderboard': return json(this.rankings())
          case '/socket': {
            if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return fail(426, 'Upgrade required')
            if (this.ctx.getWebSockets().length >= 64 || this.ctx.getWebSockets(id).length >= 2)
              return fail(429, 'Connection limit')
            const [client, server] = Object.values(new WebSocketPair())
            this.ctx.acceptWebSocket(server, [id])
            server.send(JSON.stringify(snapshot()))
            const headers = new Headers()
            const protocol = req.headers.get('Sec-WebSocket-Protocol')
            if (protocol) headers.set('Sec-WebSocket-Protocol', protocol)
            return new Response(null, { status: 101, webSocket: client, headers })
          }
          default: return fail(404, 'Unknown route')
        }
      }
      if (req.method !== 'POST') return fail(405, 'Method')
      if (full) return fail(503, 'Storage limit')
      if (!req.headers.has('content-length') || Number(req.headers.get('content-length')) > 2048)
        return fail(413, 'Body limit')
      const body = await req.json<Record<string, unknown>>()
      if (!body || typeof body !== 'object') return fail(400, 'Invalid body')
      if (url.pathname === '/participation') {
        if (typeof body.enabled !== 'boolean') return fail(400, 'Expected boolean')
        sql.exec(body.enabled ? 'INSERT OR IGNORE INTO participants VALUES(?)' : 'DELETE FROM participants WHERE id=?', id)
        return json({ enabled: body.enabled })
      }
      if (!['/estimate','/trade'].includes(url.pathname)) return fail(404, 'Unknown route')
      const order = orderOf(body.order)
      const current = snapshot()
      if (current.status !== 'open') return fail(503, current.status)
      if (url.pathname === '/estimate') return json(this.ledger.estimate(order))
      if (typeof body.request !== 'string') return fail(400, 'Request ID required')
      const receipt = this.ledger.trade(id, body.request, order)
      if (this.frames.latest().version !== current.version) this.broadcast()
      return json(receipt)
    } catch (error) {
      if (error instanceof SyntaxError) return fail(400, 'Invalid JSON')
      if (error instanceof Error && /^(Invalid|Unknown stock|Insufficient|Trade rate|Request conflict|Below currency)/.test(error.message))
        return fail(409, error.message)
      console.error('Local market operation failed', error)
      return fail(503, 'Market unavailable')
    }
  }
}
