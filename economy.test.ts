import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import { Economy, economy } from './economy.ts'
import { flow, initial, price } from './market.ts'
import { random } from './simulate.ts'

const day = 86400000, minute = 60000, start = Date.UTC(2026, 0, 5, 19, 35)
const ticker = 'MINTARC'
const buy = (shares: number) => ({ ticker, side: 'buy' as const, shares })
const sell = (shares: number) => ({ ticker, side: 'sell' as const, shares })

function setup(t: import('node:test').TestContext, disk = false, rules = economy) {
  const dir = disk ? mkdtempSync(join(tmpdir(), 'market-')) : ''
  const path = disk ? join(dir, 'local.sqlite') : ':memory:'
  const time = { now: start }
  const open = () => new Economy(path, () => time.now, rules)
  const e = open()
  e.create('a')
  t.after(() => {
    e.close()
    if (disk) rmSync(dir, { recursive: true, force: true })
  })
  return { e, time, path, open }
}

test('invalid or failed orders leave no anchor, balance change or market impact', t => {
  const { e, time } = setup(t)
  const before = e.portfolio('a'), mark = e.estimate(buy(5))
  assert.equal(before.resetAt, null)
  assert.throws(() => e.create('a'))
  for (const order of [sell(1), buy(100), buy(0), buy(-1), buy(NaN), buy(0.5),
    { ...buy(1), ticker: 'unknown' }, { ticker, side: 'buy' as const, budget: 1 }])
    assert.throws(() => e.trade('a', 'failed', order))
  assert.deepEqual(e.portfolio('a'), before)
  assert.deepEqual(e.estimate(buy(5)), mark)
  assert.deepEqual(e.history('a'), [])
  time.now += 1234
  const budget = { ticker, side: 'buy' as const, budget: mark.total }
  const receipt = e.trade('a', 'first', budget)
  assert.equal(receipt.shares, 5)
  assert.equal(receipt.unitCents, mark.total / 5)
  assert.equal(e.portfolio('a').anchor, time.now)
  assert.equal(e.portfolio('a').remainingMs, day)
  assert.deepEqual(e.trade('a', 'first', budget), receipt)
  assert.throws(() => e.trade('a', 'first', buy(1)), /conflict/)
})

test('average basis, partial disposal and liquidation reconcile to cents', t => {
  const { e } = setup(t)
  const cost = e.trade('a', '1', buy(7)).total + e.trade('a', '2', buy(10)).total
  assert.equal(e.portfolio('a').positions[0].averageCents, cost / 17)
  for (let i = 0; i < 100; i++) e.advance(ticker, 1)
  const sold = e.trade('a', '3', sell(6))
  const p = e.portfolio('a')
  assert.equal(sold.realised, sold.total - Math.round(cost * 6 / 17))
  assert.equal(p.realised, sold.realised)
  assert.equal(p.unrealised, p.positions[0].pnl)
  assert.equal(p.allTime, p.realised + p.unrealised)
  assert.ok(p.daily > 0)
  assert.throws(() => e.trade('a', '4', sell(12)), /holdings/)
  const rest = e.trade('a', '5', sell(11))
  const end = e.portfolio('a')
  assert.deepEqual(end.positions, [])
  assert.equal(end.cash, p.equity)
  assert.equal(end.realised, rest.total + sold.total - cost)
  assert.equal(end.unrealised, 0)
})

test('personal cycle skips midnight, values holdings before exact boundary events and survives sale', t => {
  const { e, time } = setup(t)
  e.trade('a', '1', buy(20))
  time.now = start + day - 1
  e.advance(ticker, 1)
  const previous = e.portfolio('a')
  assert.equal(previous.remainingMs, 1)
  time.now++
  const reset = e.portfolio('a')
  assert.equal(reset.daily, 0)
  assert.equal(reset.allTime, previous.allTime)
  assert.equal(reset.opening, previous.equity)
  assert.equal(reset.resetAt, start + 2 * day)
  e.advance(ticker, -1)
  e.trade('a', '2', sell(20))
  const next = e.portfolio('a')
  assert.equal(next.daily, next.cash - previous.equity)
  assert.ok(next.daily < 0)
  assert.equal(next.dailyPercent, next.daily / previous.equity * 100)
})

test('reopen file after multiple missed resets and intervening external trades', t => {
  const { e, time, open } = setup(t, true)
  e.create('b')
  const first = e.trade('a', 'one', buy(20))
  time.now += 4 * day - 1
  e.trade('b', 'one', buy(50))
  const boundary = first.cash + e.estimate(sell(20)).total
  time.now += 123
  e.trade('b', 'two', sell(30))
  e.close()
  const restored = open()
  try {
    assert.deepEqual(restored.trade('a', 'one', buy(20)), first)
    const p = restored.portfolio('a')
    assert.equal(p.anchor, start)
    assert.equal(p.boundary, start + 4 * day)
    assert.equal(p.opening, boundary)
    assert.equal(p.daily, p.equity - boundary)
    assert.ok(p.daily < 0)
    assert.equal(restored.history('a').length, 1)
    assert.equal(restored.history('b').length, 2)
  } finally { restored.close() }
})

test('viewing before and after first trade never counts as gain, duplicate tabs and retries', t => {
  const { e, time } = setup(t)
  for (let i = 0; i <= 20; i++) {
    time.now = start + i * minute
    const r = e.heartbeat('a', 'a' + i, true)
    assert.deepEqual(e.heartbeat('a', 'a' + i, true), r)
    e.heartbeat('a', 'b' + i, true)
    if (i === 10) {
      assert.equal(e.portfolio('a').daily, 0)
      assert.equal(e.portfolio('a').anchor, null)
      e.trade('a', 'buy', buy(50))
    }
  }
  const p = e.portfolio('a')
  assert.equal(p.income, 20000)
  assert.equal(p.opening, 1010000)
  assert.equal(p.daily, p.equity - 1020000)
  assert.equal(p.dailyPercent, p.daily / 1020000 * 100)
  assert.equal(p.daily, p.allTime)
  assert.equal(e.history('a').length, 3)
})

test('reward as first mutation after reset uses pre-credit opening and persisted progress', t => {
  const { e, time, open } = setup(t, true)
  e.trade('a', 'buy', buy(5))
  const opening = e.portfolio('a').equity
  for (let i = 0; i < 10; i++) {
    time.now = start + day - (10 - i) * minute
    e.heartbeat('a', String(i), true)
  }
  e.close()
  time.now += minute
  const next = open()
  try {
    assert.equal(next.heartbeat('a', '10', true).amount, 10000)
    const p = next.portfolio('a')
    assert.equal(p.opening, opening)
    assert.equal(p.daily, 0)
    assert.equal(p.dailyPercent, 0)
    assert.ok(p.allTime < 0)
  } finally { next.close() }
})

test('gaps, stopped playback and UTC reward limit independent of trading day', t => {
  const { e, time } = setup(t, false, { ...economy, rewardMs: minute, capCents: 20000 })
  e.heartbeat('a', '1', true)
  time.now += 2 * minute
  assert.equal(e.heartbeat('a', '2', true).amount, 0)
  time.now += minute
  e.heartbeat('a', '3', false)
  for (let i = 0; i < 6; i++) {
    time.now += minute
    e.heartbeat('a', 'v' + i, true)
  }
  assert.equal(e.portfolio('a').income, 20000)
  time.now = Math.ceil(start / day) * day
  e.heartbeat('a', 'new', true)
  time.now += minute
  assert.equal(e.heartbeat('a', 'next', true).income, 30000)
})

test('rollback on failure between market/account updates and receipt persistence', t => {
  const { e, path } = setup(t, true)
  const db = new DatabaseSync(path)
  db.exec("CREATE TRIGGER fault BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'fault'); END")
  const before = e.estimate(buy(90))
  assert.throws(() => e.trade('a', 'x', buy(90)), /fault/)
  db.exec('DROP TRIGGER fault')
  db.close()
  assert.equal(e.portfolio('a').anchor, null)
  assert.deepEqual(e.estimate(buy(90)), before)
  assert.equal(e.trade('a', 'x', buy(90)).total, before.total)
})

test('rate limit counts confirmed orders only and permits receipt replay', t => {
  const { e, time } = setup(t)
  for (let i = 0; i < 5; i++) e.trade('a', String(i), buy(1))
  assert.throws(() => e.trade('a', '5', buy(1)), /rate/)
  e.trade('a', '0', buy(1))
  time.now += 1000
  e.trade('a', '5', buy(1))
  assert.equal(e.history('a').length, 6)
})

test('actual worker threads compete for cash, idempotency keys and shares', async t => {
  const { e, path } = setup(t, true)
  const run = (request: string, order: ReturnType<typeof buy> | ReturnType<typeof sell>) =>
    new Promise<string>((resolve, reject) => {
      const w = new Worker(`
        const { workerData: d, parentPort } = require('node:worker_threads')
        import(d.url).then(({Economy}) => {
          const db = new Economy(d.path, () => d.start)
          try { db.trade('a', d.request, d.order); parentPort.postMessage('ok') }
          catch (err) { parentPort.postMessage(err.message) }
          finally { db.close() }
        })
      `, { eval: true, workerData: { path, request, order, start, url: new URL('./economy.ts', import.meta.url).href } })
      let result = ''
      w.on('message', v => result = v)
      w.on('error', reject)
      w.on('exit', () => resolve(result))
    })
  assert.deepEqual(await Promise.all([run('1', buy(80)), run('1', buy(80))]), ['ok', 'ok'])
  assert.equal(e.history('a').length, 1)
  const sales = await Promise.all([run('2', sell(80)), run('3', sell(80))])
  assert.deepEqual(sales.sort(), ['Insufficient holdings', 'ok'])
  const purchases = await Promise.all([run('4', buy(80)), run('5', buy(80))])
  assert.deepEqual(purchases.sort(), ['Insufficient cash', 'ok'])
  assert.equal(e.portfolio('a').positions[0].shares, 80)
})

test('full exit valuation prevents self-pumping and split-order mark gains', t => {
  const { e, time } = setup(t)
  const naive = price(flow(initial()[0], 97).stock) * 97 * 100 - e.estimate(buy(97)).total
  assert.ok(naive > 17300)
  e.trade('a', 'pump', buy(97))
  assert.equal(e.portfolio('a').allTime, -1978)
  e.trade('a', 'exit', sell(97))
  assert.equal(e.portfolio('a').allTime, -1978)
  for (const s of initial()) {
    for (const side of ['buy','sell'] as const) {
      for (let i = 0; i < 10; i++) {
        time.now += 1000
        const before = e.portfolio('a').equity
        e.trade('a', String(time.now), { ticker: s.ticker, side, shares: 8 })
        assert.ok(e.portfolio('a').equity <= before)
      }
    }
  }
})

test('coordinated exits transfer wealth but aggregate cash falls by execution costs', t => {
  const { e } = setup(t)
  e.create('b')
  for (const id of ['a','b']) e.trade(id, 'buy', buy(90))
  const marked = e.portfolio('a').allTime
  for (const id of ['a','b']) e.trade(id, 'sell', sell(90))
  const first = e.portfolio('a'), second = e.portfolio('b')
  assert.equal(first.allTime, marked)
  assert.ok(first.allTime > 0 && second.allTime < 0)
  assert.ok(first.cash + second.cash < 2 * economy.startingCents)
})

test('default cap pays 30 times, drops excess time and resumes after UTC midnight', t => {
  const { e, time } = setup(t)
  const midnight = Math.ceil(start / day) * day
  for (let i = 0; i <= 320; i++) {
    time.now = midnight + i * minute
    e.heartbeat('a', 'h' + i, true)
  }
  assert.equal(e.history('a').length, 30)
  assert.equal(e.portfolio('a').income, 300000)
  for (let i = -1; i <= 10; i++) {
    time.now = midnight + day + i * minute
    const r = e.heartbeat('a', 'next' + i, true)
    assert.equal(r.amount, i === 10 ? 10000 : 0)
  }
  assert.equal(e.portfolio('a').allTime, 0)
})

test('seeded mixed ledger reconciles realised gains, basis, cash and positions across days', t => {
  const { e, time } = setup(t)
  const draw = random(224)
  const names = initial().slice(0, 4).map(s => s.ticker)
  const held = new Map(names.map(name => [name, 0]))
  let cash = economy.startingCents, realised = 0, trades = 0
  for (let i = 0; i < 1000; i++) {
    time.now += 7 * minute
    const name = names[Math.floor(draw() * names.length)]
    e.advance(name, draw() * 2 - 1)
    const quantity = held.get(name)!
    const side = quantity && draw() < 0.5 ? 'sell' : 'buy'
    const shares = 1 + Math.floor(draw() * (side === 'sell' ? quantity : 8))
    const order = { ticker: name, side, shares } as const
    if (side === 'buy' && cash < e.estimate(order).total) continue
    const r = e.trade('a', String(i), order)
    trades++
    realised += r.realised
    cash += side === 'buy' ? -r.total : r.total
    held.set(name, quantity + (side === 'buy' ? shares : -shares))
    const p = e.portfolio('a')
    assert.equal(p.cash, cash)
    assert.ok(cash >= 0)
    assert.equal(p.realised, realised)
    assert.equal(p.allTime, realised + p.unrealised)
    assert.equal(p.daily, p.equity - p.opening)
    assert.equal(p.positions.length, [...held.values()].filter(n => n > 0).length)
    for (const position of p.positions) {
      assert.equal(position.shares, held.get(position.ticker))
      assert.ok(position.shares > 0 && position.cost > 0)
    }
  }
  assert.equal(e.history('a').length, trades)
})

test('TBuck orders settle exact cents, fractional holdings and full exits', t => {
  const { e, time } = setup(t)
  const order = (tbCents:number, side:'buy'|'sell'='buy') => ({ ticker, side, tbCents })
  for (const invalid of [-1, 0, 1, 1.23, NaN, Infinity, Number.MAX_SAFE_INTEGER])
    assert.throws(() => e.trade('a','invalid',order(invalid)))
  assert.equal(e.portfolio('a').anchor,null)
  for (const cents of [100,1000,10000]) {
    const q=e.estimate(order(cents))
    assert.equal(q.total,cents)
    assert.ok(q.shares>0 && q.shares<1)
    const r=e.trade('a','buy'+cents,order(cents))
    assert.equal(r.shares,q.shares)
    assert.deepEqual(e.trade('a','buy'+cents,order(cents)),r)
    assert.throws(()=>e.trade('a','buy'+cents,order(cents+1)),/conflict/)
  }
  const before=e.portfolio('a')
  assert.equal(before.cash,988900)
  assert.equal(before.positions[0].cost,11100)
  assert.ok(before.equity<1000000)
  assert.throws(()=>e.trade('a','too much',order(11100,'sell')),/holdings/)
  const sold=e.trade('a','sell',order(1000,'sell'))
  assert.equal(sold.total,1000)
  const p=e.portfolio('a')
  assert.equal(p.cash,989900)
  assert.equal(p.realised,sold.realised)
  assert.equal(p.realised+p.unrealised,p.allTime)
  const lots=Math.round(p.positions[0].shares*1e6)
  assert.throws(()=>e.trade('a','too many',{ticker,side:'sell',lots:lots+1}),/holdings/)
  e.trade('a','all',{ticker,side:'sell',lots})
  assert.equal(e.portfolio('a').cash,p.equity)
  assert.deepEqual(e.portfolio('a').positions,[])
  time.now+=1000
  assert.deepEqual(e.estimate(order(100)),setup(t).e.estimate(order(100)))
})

test('fractional round trips and split sales never increase equity at a fixed reference', t => {
  const {e,time}=setup(t)
  for (const s of initial()) {
    for(const tbCents of [2,99,100,1001,10000,12345]) {
      time.now+=1000
      const before=e.portfolio('a').cash
      e.trade('a','b'+time.now,{ticker:s.ticker,side:'buy',tbCents})
      const p=e.portfolio('a')
      assert.ok(p.equity<=before)
      if(p.positions[0].value>5) {
        const lots=Math.floor(p.positions[0].shares*500000)
        e.trade('a','half'+time.now,{ticker:s.ticker,side:'sell',lots})
        assert.ok(e.portfolio('a').equity<=p.equity)
      }
      const left=e.portfolio('a').positions[0]
      if(left.value) e.trade('a','exit'+time.now,{ticker:s.ticker,side:'sell',lots:Math.round(left.shares*1e6)})
      assert.ok(e.portfolio('a').equity<=before)
    }
  }
})
