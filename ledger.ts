type Value = string | number
type Row = Record<string, unknown>
export interface Store {
  exec(sql: string): void
  prepare(sql: string): {
    get(...args: Value[]): Row | undefined
    all(...args: Value[]): Row[]
    run(...args: Value[]): unknown
  }
  atomic<T>(fn: () => T): T
}
export interface MarketStore {
  stock(ticker: string, before: number): Stock
  mark(s: Stock, at: number, bot?:boolean): void
}
import { initial, flowLots, lotsPerShare, tick, type Stock } from './market.ts'

const day = 86_400_000
export const economy = {
  startingCents: 1_000_000, cycleMs: day, rewardMs: 600_000,
  rewardCents: 10_000, capCents: 300_000, maxGapMs: 75_000,
  tradesPerSecond: 5,
}

type Position = { shares: number, cost: number }
type Account = {
  created: number, starting: number, cash: number, income: number,
  positions: Record<string, Position>, anchor: number | null,
  boundary: number | null, opening: number, openingIncome: number,
  lastLive: number | null, progress: number, rewardDay: number, earned: number
}
export type Order = { ticker: string, protection?: { bps:number, total:number, lots:number } } & (
  { side: 'buy' | 'sell', shares: number, budget?: never, tbCents?:never, lots?:never } |
  { side: 'buy', budget: number, shares?: never, tbCents?:never, lots?:never } |
  { side:'buy'|'sell', tbCents:number, shares?:never, budget?:never, lots?:never } |
  { side:'sell', lots:number, shares?:never, budget?:never, tbCents?:never }
)

function safe(n: number) {
  if (!Number.isSafeInteger(n) || n < 0) throw RangeError('Invalid amount')
  return n
}

function key(s: string) {
  if (typeof s !== 'string' || !s.length || s.length > 128 || s.includes('\0'))
    throw Error('Invalid identifier')
  return s
}

// Round the whole fill once, against the trader, never a rounded unit price.
function toLots(shares:number) { return safe(Math.round(shares*lotsPerShare)) }
function fromLots(lots:number) {
  const shares = safe(lots)/lotsPerShare
  if (toLots(shares)!==lots) throw RangeError('Invalid quantity')
  return shares
}
function fill(stock: Stock, signed: number) {
  const result = flowLots(stock, signed)
  const cents = result.execution * (Math.abs(signed)/lotsPerShare) * 100
  const total = safe(signed > 0 ? Math.ceil(cents) : Math.floor(cents))
  return { stock: result.stock, total }
}

function quote(stock: Stock, order: Order) {
  if (order.side !== 'buy' && order.side !== 'sell') throw Error('Invalid side')
  if ([order.shares,order.budget,order.tbCents,order.lots].filter(n=>n!==undefined).length!==1)
    throw Error('Invalid order')
  const buy=order.side==='buy'
  let lots:number
  if (order.budget !== undefined || order.tbCents !== undefined) {
    const budget = safe(order.tbCents ?? order.budget!)
    if (!budget) throw Error('Invalid amount')
    // Whole-share legacy budgets and TBuck orders use the same price curve.
    // Buy the largest affordable lot count, or sell the fewest to reach the requested proceeds.
    const step=order.budget===undefined ? 1 : lotsPerShare
    const below = (q:number) => buy ? fill(stock,q*step).total<=budget : fill(stock,-q*step).total<budget
    let lo = 0, hi = 1
    while (below(hi)) hi *= 2
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2)
      if (below(mid)) lo = mid
      else hi = mid
    }
    lots=(buy?lo:hi)*step
  } else lots=order.lots ?? safe(order.shares!) * lotsPerShare
  if (!lots) throw RangeError('Invalid quantity')
  const shares=fromLots(lots)
  const { total, stock: next } = fill(stock, buy ? lots : -lots)
  if (order.tbCents!==undefined && total!==order.tbCents) throw Error('Below currency precision')
  if (!total) throw Error('Below currency precision')
  if (buy && !fill(next,-lots).total) throw Error('Below currency precision')
  return { next, shares, total, unitCents: total / shares }
}

// Local trusted engine. Times come from the host clock, never from an order.
export class Ledger {
  #db: Store
  #market?: MarketStore
  #clock: () => number
  #rules: typeof economy

  constructor(db: Store, clock = Date.now, rules = economy, market?: MarketStore) {
    this.#rules = { ...rules }
    for (const n of Object.values(rules)) if (!safe(n)) throw Error('Invalid rules')
    this.#clock = clock
    this.#db = db
    this.#market = market
    this.#db.exec(`
      CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS marks(seq INTEGER PRIMARY KEY, ticker TEXT, at INTEGER, data TEXT);
      CREATE INDEX IF NOT EXISTS lookup ON marks(ticker,at,seq);
      CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, id TEXT, request TEXT,
        at INTEGER, kind TEXT, payload TEXT, receipt TEXT, UNIQUE(id,request));
      CREATE INDEX IF NOT EXISTS recent ON events(id,kind,at);
      CREATE INDEX IF NOT EXISTS fills_by_symbol ON events(json_extract(receipt,'$.ticker'),seq) WHERE kind='trade';
      CREATE INDEX IF NOT EXISTS flow_by_symbol ON events(json_extract(receipt,'$.ticker'),at) WHERE kind='trade';
      CREATE INDEX IF NOT EXISTS user_activity ON events(id,seq) WHERE kind='trade' OR json_extract(receipt,'$.amount')>0;
      CREATE TABLE IF NOT EXISTS timeline(id INTEGER PRIMARY KEY, at INTEGER);
      INSERT OR IGNORE INTO timeline VALUES(1,0);
    `)
    this.#atomic(() => {
      if (!market && !this.#db.prepare('SELECT 1 FROM marks LIMIT 1').get())
        for (const s of initial()) this.#mark(s, -1)
    })
  }

  #atomic<T>(fn: (now: number) => T, read = false): T {
    return this.#db.atomic(() => {
      const now = safe(this.#clock())
      const last = this.#db.prepare('SELECT at FROM timeline').get()!
      if (now < Number(last.at)) throw Error('Clock moved backwards')
      if (!read && now > Number(last.at)) this.#db.prepare('UPDATE timeline SET at=?').run(now)
      return fn(now)
    })
  }

  create(id: string) {
    this.#atomic(now => {
      const starting = this.#rules.startingCents
      const account: Account = {
        created: now, starting, cash: starting, income: 0, positions: {},
        anchor: null, boundary: null, opening: starting, openingIncome: 0,
        lastLive: null, progress: 0, rewardDay: -1, earned: 0
      }
      this.#db.prepare('INSERT INTO accounts VALUES(?,?)').run(key(id), JSON.stringify(account))
    })
  }

  #mark(s: Stock, at: number, bot=false) {
    if (this.#market) return this.#market.mark(s, at,bot)
    this.#db.prepare('INSERT INTO marks(ticker,at,data) VALUES(?,?,?)')
      .run(s.ticker, at, JSON.stringify(s))
  }

  #stock(ticker: string, before = Number.MAX_SAFE_INTEGER): Stock {
    if (this.#market) return this.#market.stock(key(ticker), before)
    const row = this.#db.prepare(`SELECT data FROM marks WHERE ticker=? AND at<?
      ORDER BY at DESC,seq DESC LIMIT 1`).get(key(ticker), before)
    if (!row) throw Error('Unknown stock')
    return JSON.parse(String(row.data))
  }

  // Local simulation input only.
  advance(ticker: string, shock: number, viewers?: number) {
    this.#atomic(now => this.#mark(tick(this.#stock(ticker), shock, viewers), now))
  }

  estimate(order: Order) {
    const { shares, total, unitCents } = quote(this.#stock(order.ticker), order)
    return { shares, total, unitCents }
  }

  #positions(a: Account, before?: number) {
    return Object.entries(a.positions).map(([ticker, p]) => {
      const value = fill(this.#stock(ticker, before), -toLots(p.shares)).total
      return { ticker, ...p, averageCents: p.cost / p.shares, value, pnl: value - p.cost }
    })
  }

  #account(id: string, now: number): Account {
    const row = this.#db.prepare('SELECT data FROM accounts WHERE id=?').get(key(id))
    if (!row) throw Error('Unknown account')
    const a: Account = JSON.parse(String(row.data))
    if (a.anchor !== null) {
      const boundary = now - ((now - a.anchor) % this.#rules.cycleMs)
      // Every mutation loads the account first. Until that first mutation
      // cash and holdings still equal the values at the latest boundary.
      if (boundary !== a.boundary) {
        a.boundary = boundary
        a.openingIncome = a.income
        a.opening = safe(this.#positions(a, boundary).reduce((v, p) => v + p.value, a.cash))
      }
    }
    return a
  }

  portfolio(id: string) {
    return this.#atomic(now => {
      const a = this.#account(id, now)
      const positions = this.#positions(a)
      const equity = safe(positions.reduce((v, p) => v + p.value, a.cash))
      const unrealised = positions.reduce((v, p) => v + p.pnl, 0)
      const allTime = equity - safe(a.starting + a.income)
      const capital = safe(a.opening + (a.income - a.openingIncome))
      const daily = equity - capital
      const resetAt = a.boundary === null ? null : a.boundary + this.#rules.cycleMs
      return { created: a.created, cash: a.cash, income: a.income, positions, equity,
        realised: allTime - unrealised, unrealised, allTime, daily,
        dailyPercent: capital ? daily / capital * 100 : null,
        anchor: a.anchor, boundary: a.boundary, opening: a.opening,
        resetAt, remainingMs: resetAt === null ? null : resetAt - now }
    }, true)
  }

  #apply<T>(id: string, request: string, kind: string, payload: string,
            fn: (a: Account, now: number) => T): T {
    return this.#atomic(now => {
      const old = this.#db.prepare('SELECT * FROM events WHERE id=? AND request=?')
        .get(key(id), key(request))
      if (old) {
        if (old.kind !== kind || old.payload !== payload) throw Error('Request conflict')
        return JSON.parse(String(old.receipt))
      }
      const account = this.#account(id, now)
      const receipt = fn(account, now)
      this.#db.prepare('UPDATE accounts SET data=? WHERE id=?').run(JSON.stringify(account), id)
      this.#db.prepare('INSERT INTO events(id,request,at,kind,payload,receipt) VALUES(?,?,?,?,?,?)')
        .run(id, request, now, kind, payload, JSON.stringify(receipt))
      return receipt
    })
  }

  trade(id: string, request: string, order: Order) {
    const { ticker, side, shares, budget } = order
    const fields = order.tbCents!==undefined || order.lots!==undefined ?
      [ticker,side,'fractional',order.tbCents,order.lots] : [ticker, side, shares, budget]
    const guard=order.protection
    if(guard!==undefined) {
      if(!guard || !Number.isSafeInteger(guard.bps) || guard.bps<0 || guard.bps>5000 ||
        !Number.isSafeInteger(guard.total) || guard.total<1 || !Number.isSafeInteger(guard.lots) || guard.lots<1)
        throw Error('Invalid slippage settings')
      fields.push('slippage',guard.bps,guard.total,guard.lots)
    }
    const payload=JSON.stringify(fields)
    return this.#apply(id, request, 'trade', payload, (a, now) => {
      const recent = this.#db.prepare("SELECT count(*) AS n FROM events WHERE id=? AND kind='trade' AND at>?")
        .get(id, now - 1000)!
      if (Number(recent.n) >= this.#rules.tradesPerSecond) throw Error('Trade rate exceeded')
      const q = quote(this.#stock(ticker), order)
      if(guard) {
        // Compare average unit prices exactly, including cent rounding and fractional fills.
        const actual=BigInt(q.total)*BigInt(guard.lots)*10000n
        const limit=BigInt(guard.total)*BigInt(toLots(q.shares))*BigInt(10000+(side==='buy'?guard.bps:-guard.bps))
        if(side==='buy'?actual>limit:actual<limit) throw Error('Slippage exceeded. Review the new quote.')
      }
      const p = a.positions[ticker] ?? { shares: 0, cost: 0 }
      if (a.anchor === null) {
        a.anchor = a.boundary = now
        a.opening = a.cash
        a.openingIncome = a.income
      }
      let realised = 0
      if (side === 'buy') {
        if (a.cash < q.total) throw Error('Insufficient cash')
        a.cash -= q.total
        p.shares = fromLots(toLots(p.shares) + toLots(q.shares))
        p.cost = safe(p.cost + q.total)
        a.positions[ticker] = p
      } else {
        if (p.shares < q.shares) throw Error('Insufficient holdings')
        // Allocate nearest cent from pooled cost. The final sale consumes all residual basis.
        const held=BigInt(toLots(p.shares)), sold=BigInt(toLots(q.shares))
        const basis = Number((BigInt(p.cost) * sold + held / 2n) / held)
        realised = q.total - basis
        p.cost -= basis
        p.shares = fromLots(Number(held-sold))
        if (p.shares && !fill(q.next,-toLots(p.shares)).total)
          throw Error('Below currency precision. Sell 100% instead.')
        if (!p.shares) delete a.positions[ticker]
        a.cash = safe(a.cash + q.total)
      }
      this.#mark(q.next, now,id.startsWith('bot-'))
      return { request, at: now, ticker, side, shares: q.shares, total: q.total,
        unitCents: q.unitCents, realised, cash: a.cash }
    })
  }

  // Trusted eligibility samples for one account, shared across playback tabs.
  heartbeat(id: string, request: string, livePlaying: boolean, continuous = true) {
    if (typeof livePlaying !== 'boolean') throw Error('Invalid playback')
    return this.#apply(id, request, 'view', String(livePlaying), (a, now) => {
      const r = this.#rules
      const today = Math.floor(now / day)
      const cappedYesterday = today !== a.rewardDay && a.earned >= r.capCents
      if (today !== a.rewardDay) {
        a.rewardDay = today
        a.earned = 0
      }
      const elapsed = a.lastLive === null ? 0 : now - Math.max(a.lastLive, cappedYesterday ? today * day : 0)
      if (continuous && livePlaying && a.lastLive !== null && now - a.lastLive <= r.maxGapMs)
        a.progress = safe(a.progress + elapsed)
      a.lastLive = livePlaying ? now : null
      const amount = Math.min(Math.floor(a.progress / r.rewardMs) * r.rewardCents, r.capCents - a.earned)
      a.progress = a.earned + amount >= r.capCents ? 0 : a.progress % r.rewardMs
      a.earned += amount
      a.income = safe(a.income + amount)
      a.cash = safe(a.cash + amount)
      return { at: now, amount, income: a.income, progressMs: a.progress }
    })
  }

  history(id: string, limit = -1) {
    return this.#db.prepare(`SELECT kind,request,receipt FROM events WHERE id=?
      AND (kind='trade' OR json_extract(receipt,'$.amount')>0) ORDER BY seq DESC LIMIT ?`)
      .all(key(id), limit).reverse()
      .map(row => ({ kind: row.kind, request: row.request, ...JSON.parse(String(row.receipt)) }))
  }
}
