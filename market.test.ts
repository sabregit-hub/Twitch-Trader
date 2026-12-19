import test from 'node:test'
import assert from 'node:assert/strict'
import { config, initial, price, tick, flow } from './market.ts'
import { simulate, random } from './simulate.ts'

const [base, , deep] = initial()
const close = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(b)), `${a} vs ${b}`)

test('24h without orders has reproducible movement and gentle transitions', () => {
  const rows = simulate()
  assert.equal(new Set(rows.map(r => r.ticker)).size, 20)
  assert.deepEqual(rows, simulate())
  assert.notDeepEqual(rows, simulate(1, false, 43))
  for (const r of rows) {
    assert.equal(r.buys + r.sells, 0)
    assert.ok(r.starts && r.stops && r.maxTransition < 0.005)
    assert.ok(r.high / r.low > 1.02 && r.maxTick < 0.01)
    assert.ok(r.dailyRms > 0.02 && r.dailyRms < 0.15)
  }
})

test('30 days with mixed pressure remain positive with bounded simulated volatility', () => {
  for (const r of simulate(30, true)) {
    assert.ok(r.starts >= 30 && r.stops >= 30 && r.buys && r.sells)
    assert.ok(r.low > 0 && r.maxTick < 0.03 && r.dailyRms < 0.20)
  }
})

test('audience level relative to baseline, changes and fresh samples matter', () => {
  const steady = { ...base, viewers: base.normal }
  const viral = tick(steady, 0, 5000)
  assert.ok(price(viral) > price(steady))
  assert.ok(viral.normal > base.normal && viral.normal < 5000)
  assert.ok(price(tick({ ...steady, normal: 1000 }, 0, 500)) < price(steady))
  assert.ok(price(tick({ ...steady, viewers: 100 }, 0, 500)) > price(steady))
  assert.equal(tick(viral, 0).normal, viral.normal)
  assert.equal(tick(viral, 0, 0).normal, viral.normal)
  assert.equal(price(tick(steady, 0, 0)), price(steady))
  assert.ok(price(tick(base, -1, 5000)) < price(base))
  assert.ok(price(tick(base, 1, 5000)) > price(base))
})

test('offline liquidity, directional impact, depth and saturation', () => {
  const impact = (q: number) => price(flow(base, q).stock) / price(base) - 1
  assert.ok(impact(-100) < impact(-1) && impact(-1) < 0)
  assert.ok(impact(1) > 0 && impact(1) < 0.001 && impact(100) > impact(1))
  assert.ok(price(flow(deep, 100).stock) < price(flow(base, 100).stock))
  for (const q of [-1e9, 1e9]) assert.ok(Math.abs(impact(q)) <= config.maxImpact)
})

test('splitting and reversing a pump cannot extract value at a fixed reference', () => {
  for (const start of initial()) {
    for (const direction of [-1, 1]) {
      const single = flow(start, 1000 * direction)
      let s = start, total = 0
      for (let i = 0; i < 100; i++) {
        const part = flow(s, 10 * direction)
        total += part.execution * 10
        s = part.stock
      }
      close(total, single.execution * 1000)
      assert.deepEqual(s, single.stock)
      const reverse = flow(s, -1000 * direction)
      assert.ok(direction * (reverse.execution * 1000 - total) < 0)
      assert.deepEqual(reverse.stock, start)
    }
  }
})

test('randomised wash sequences lose spread across different starting imbalances', () => {
  const draw = random(938)
  for (let n = 0; n < 500; n++) {
    const start = flow(base, n + 1).stock
    let s = start, cash = 0
    for (let i = 0; i <= 40; i++) {
      const q = i === 40 ? start.netShares - s.netShares : Math.floor(draw() * 401) - 200
      if (!q) continue
      const order = flow(s, q)
      cash -= order.execution * q
      s = order.stock
    }
    assert.ok(cash < 0)
    assert.deepEqual(s, start)
  }
})

test('buying at launch and selling after ten minutes has both winning and losing paths', () => {
  const draw = random(171)
  const entry = flow(base, 50)
  const results = Array.from({length: 500}, () => {
    let s = entry.stock
    for (let t = 0; t < 600; t += config.tickSeconds)
      s = tick(s, draw() * 2 - 1, t % config.refreshSeconds === 0 ? 1000 : undefined)
    return flow(s, -50).execution - entry.execution
  })
  assert.ok(Math.min(...results) < 0 && Math.max(...results) > 0)
})

test('invalid inputs and share overflow are rejected', () => {
  for (const bad of [NaN, Infinity, -1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => flow(base, bad), RangeError)
    assert.throws(() => tick(base, bad), RangeError)
    assert.throws(() => tick(base, 0, bad), RangeError)
  }
  assert.throws(() => flow(base, 0), RangeError)
  assert.throws(() => flow(flow(base, Number.MAX_SAFE_INTEGER).stock, 1), RangeError)
})

test('viewer movement materially affects the next quote in either direction and stays bounded',()=>{
  const s={...base,viewers:10000,normal:10000}
  const impact=(v:number)=>price(tick(s,0,v))/price(s)-1
  assert.ok(impact(10500)>.0025)
  assert.ok(impact(9500)<-.0025)
  assert.ok(impact(1000000)<.009)
  assert.ok(impact(1)>-.009)
  assert.equal(impact(0),0)
})
