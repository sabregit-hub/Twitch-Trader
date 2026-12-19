import { config, initial, price, tick, flow } from './market.ts'

export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function simulate(days = 1, active = false, seed = 42) {
  const noise = random(seed), feed = random(seed + 1), orders = random(seed + 2)
  const count = days * 86400 / config.tickSeconds
  return initial().map((start, i) => {
    let s = start, low = price(s), high = low, squares = 0
    let maxTick = 0, maxTransition = 0, starts = 0, stops = 0, buys = 0, sells = 0
    for (let n = 0; n < count; n++) {
      const before = price(s)
      const seconds = n * config.tickSeconds
      let sample: number | undefined
      if (seconds % config.refreshSeconds === 0) {
        const minute = (seconds / 60 + i * 71) % 1440
        const viral = minute >= 180 && minute < 200 ? 3 : 1
        sample = minute < 420 ? Math.round(start.normal * viral *
          (1 + 0.32 * Math.sin(minute / 45) + 0.12 * (feed() - 0.5))) : 0
      }
      const wasLive = s.viewers > 0
      s = tick(s, 2 * noise() - 1, sample)
      if (wasLive !== (s.viewers > 0)) {
        if (wasLive) stops++
        else starts++
        maxTransition = Math.max(maxTransition, Math.abs(price(s) / before - 1))
      }
      // Synthetic pressure in alternating bursts, with quiet periods.
      if (active && n % 120 < 40 && orders() < 0.08) {
        const size = 1 + Math.floor(orders() * 30)
        const buy = orders() < (n % 240 < 120 ? 0.75 : 0.25)
        s = flow(s, buy ? size : -size).stock
        if (buy) buys++
        else sells++
      }
      const mark = price(s)
      if (!(mark > 0 && Number.isFinite(mark))) throw Error(s.ticker + ' invalid price')
      low = Math.min(low, mark)
      high = Math.max(high, mark)
      const move = mark / before - 1
      maxTick = Math.max(maxTick, Math.abs(move))
      squares += move ** 2
    }
    return { ticker: s.ticker, low, high, close: price(s), maxTick, maxTransition,
      dailyRms: Math.sqrt(squares / days), starts, stops, buys, sells }
  })
}

if (import.meta.main) {
  for (const active of [false, true]) {
    console.log(active ? '30 days with synthetic pressure' : '24 hours without orders')
    const rows = simulate(active ? 30 : 1, active)
    console.table(rows.map(row => Object.fromEntries(Object.entries(row).map(
      ([key, value]) => [key, typeof value === 'number' ? +value.toFixed(5) : value]
    ))))
  }
}
