export const config = {
  tickSeconds: 10, refreshSeconds: 60,
  referenceShares: 1_000_000, opening: 100, depth: [500, 1500, 5000],
  noise: 0.00115, liveNoise: 1.25, reversion: 0.00012,
  baselineWeight: 0.003, surprise: 0.00032, momentum: 0.008, audienceSensitivity: 7.5,
  maxImpact: 0.20, halfSpread: 0.001,
} as const

export type Stock = Readonly<{
  ticker: string
  depth: number
  normal: number
  viewers: number // zero means offline in this fictional feed
  logMove: number
  netShares: number
}>

export function initial(): Stock[] {
  return 'MINTARC PIXELFIN DUSKOWL NOVABUN FOGBYTE KITEFOX ZENMOON RUBYRAM LUMALOOP COBALTJAY ECHOPAW VELVETCPU PRISMINK NEONFIG SAGEWISP WAVEYAK RAINBOT PLUMJET EMBERKOI QUILLPOP'
    .split(' ').map((ticker, i) => ({
      ticker, depth: config.depth[i % config.depth.length],
      normal: 500 * (i + 1), viewers: 0, logMove: 0, netShares: 0,
    }))
}

// One independent innovation per tick. Only fresh live samples update the
// historical audience. Never interpret an offline gap as a viewer collapse.
export function tick(s: Stock, shock: number, sample?: number): Stock {
  const viewers = sample ?? s.viewers
  if (!Number.isSafeInteger(viewers) || viewers < 0 ||
      !Number.isFinite(shock) || Math.abs(shock) > 1) throw RangeError('Invalid tick')
  const live = viewers > 0
  const fresh = live && sample !== undefined
  const surprise = fresh ? Math.tanh(Math.log(viewers / s.normal)) : 0
  const change = fresh && s.viewers ? Math.tanh(config.audienceSensitivity * Math.log(viewers / s.viewers)) : 0
  const innovation = config.noise * (live ? config.liveNoise : 1) * shock
  return {
    ...s, viewers,
    normal: fresh ? s.normal + config.baselineWeight * (viewers - s.normal) : s.normal,
    logMove: (1 - config.reversion) * s.logMove + innovation
      + config.surprise * surprise + config.momentum * change,
  }
}

function reference(s: Stock) {
  return config.opening * Math.exp(s.logMove)
}

export function price(s: Stock) {
  const x = s.netShares / s.depth
  return reference(s) * (1 + config.maxImpact * x / Math.hypot(1, x))
}

// Signed hypothetical flow only. Integrate the marginal price over the whole
// order, using the rationalised difference of sqrt(1+x²) at its endpoints.
// At a fixed reference, splitting an order cannot improve its execution.
export const lotsPerShare = 1_000_000
export function flow(s: Stock, shares: number) {
  return execute(s, shares, 1)
}

export function flowLots(s: Stock, lots: number) {
  return execute(s, lots, lotsPerShare)
}

function execute(s: Stock, lots: number, scale: number) {
  const net = Math.round(s.netShares * scale) + lots
  const netShares = net / scale
  if (!lots || !Number.isSafeInteger(lots) || !Number.isSafeInteger(net) || Math.round(netShares*scale)!==net)
    throw RangeError('Invalid share flow')
  const a = s.netShares / s.depth
  const b = netShares / s.depth
  const average = (a + b) / (Math.hypot(1, a) + Math.hypot(1, b))
  const execution = reference(s) * (1 + config.maxImpact * average)
    * (1 + Math.sign(lots) * config.halfSpread)
  return { stock: { ...s, netShares }, execution }
}
