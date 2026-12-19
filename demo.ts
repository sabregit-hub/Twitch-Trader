import type { Stock } from './market.ts'
import type { Channel } from './twitch.ts'

const names = 'MintArc PixelFin DuskOwl NovaBun FogByte KiteFox ZenMoon RubyRam LumaLoop CobaltJay EchoPaw VelvetCPU PrismInk NeonFig SageWisp WaveYak RainBot PlumJet EmberKoi QuillPop'.split(' ')

export function channels(stocks: Stock[], now: number) {
  const minute = Math.floor(now / 60000)
  return Object.fromEntries(stocks.map((s,i) => {
    const phase = minute + i * 163
    const live = phase % 240 < 150
    const viewers = live ? Math.round(500 * (i + 1) * (1 + .34 * Math.sin(phase / 15) + .06 * Math.sin(phase / 2))) : 0
    const login=s.ticker.toLowerCase()
    const info: Channel = {id:String(i+1),login,display:names[i]?.toLowerCase()===login?names[i]:login,viewers,live}
    return [s.ticker, info]
  }))
}
