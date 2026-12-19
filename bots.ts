import type { Ledger, Order } from './ledger.ts'
import { lotsPerShare } from './market.ts'

type Quote={ticker:string,price:number,candle:{open:number},exitOnly?:boolean}
export const bots=[
  {id:'bot-Piper',style:'momentum',budget:22000,delay:60},
  {id:'bot-Rowan',style:'dip',budget:45000,delay:110},
  {id:'bot-Kit',style:'casual',budget:8500,delay:85},
] as const

// No order-book or private player data. Each agent sees quotes and its own portfolio.
export function decision(bot:typeof bots[number],p:ReturnType<Ledger['portfolio']>,
  quotes:Quote[],random=Math.random):Order|undefined{
  const owned=p.positions
  const pick=<T>(items:T[])=>items[Math.floor(random()*items.length)]
  const active=quotes.filter(q=>!q.exitOnly)
  const closing=owned.find(o=>!active.some(q=>q.ticker===o.ticker))
  if(owned.length && (closing||owned.length>=4||p.cash<bot.budget||random()<0.34)){
    const pos=closing??pick(owned)
    const full=Math.round(pos.shares*lotsPerShare)
    const lots=closing||pos.value<2000||random()<.5?full:Math.floor(full/2)
    return {ticker:pos.ticker,side:'sell',lots}
  }
  if(!active.length||p.cash<1000) return
  const move=(q:Quote)=>q.price/q.candle.open-1
  const sign=bot.style==='dip'?-1:1
  if(bot.style!=='casual') active.sort((a,b)=>sign*(move(b)-move(a)))
  const pool=bot.style==='casual'||random()<.2?active:active.slice(0,4)
  const tbCents=Math.min(p.cash,100*Math.max(1,Math.floor(bot.budget*(.25+random()*.75)/100)))
  return {ticker:pick(pool).ticker,side:'buy',tbCents}
}
