import { config, initial, price, tick, type Stock } from './market.ts'
import { economy, type MarketStore } from './ledger.ts'
import type { Channel } from './twitch.ts'
import { channels } from './demo.ts'

export const interval = config.tickSeconds * 1000
const minute = 60000
type Candle = { open: number, high: number, low: number, close: number, volume: number,botVolume?:number }
type Frame = { highs?:Record<string,number>, at: number, lastTick: number, stocks: Stock[], candles: Candle[], listed?:string[] }
function packed(stocks:Stock[],candles:Candle[]) {
  return JSON.stringify(Object.fromEntries(stocks.map((s,i)=>[s.ticker,candles[i]])))
}
// Count completed SQL operations locally. Cursor read counters advance on consumption.
export class MarketSql {
  reads=0
  writes=0
  raw:SqlStorage
  constructor(raw:SqlStorage){ this.raw=raw }
  get databaseSize(){return this.raw.databaseSize}
  exec(statement:string,...args:SqlStorageValue[]){
    const cursor=this.raw.exec(statement,...args)
    const record=()=>{
      this.reads+=cursor.rowsRead
      this.writes+=cursor.rowsWritten
    }
    if(!cursor.columnNames.length) record()
    return {
      one:()=>{const row=cursor.one();record();return row},
      toArray:()=>{const rows=cursor.toArray();record();return rows}
    }
  }
}
const bar = (at: number) => Math.floor(at / minute) * minute
function open(s: Stock): Candle {
  const p = price(s)
  return { open: p, high: p, low: p, close: p, volume: 0 }
}

// One packed row per tick or trade. Trade frames are written inside the
// ledger transaction. Always read from SQLite so rollbacks cannot leak prices.
export class Frames implements MarketStore {
  #sql: MarketSql
  constructor(sql: MarketSql, now: number, demo = false, roster?:string[], warmupMinutes=120) {
    this.#sql = sql
    sql.exec('CREATE TABLE IF NOT EXISTS frames(seq INTEGER PRIMARY KEY, at INTEGER, data TEXT)')
    sql.exec('CREATE INDEX IF NOT EXISTS by_time ON frames(at,seq)')
    sql.exec('CREATE TABLE IF NOT EXISTS bars(at INTEGER PRIMARY KEY, data TEXT)')
    if (!sql.exec('SELECT 1 FROM frames LIMIT 1').toArray().length) {
      const stocks = roster ? (demo?initial().map((s,i)=>({...s,ticker:roster[i].toUpperCase()})):[]) : initial()
      if (demo) {
        // Warm up only the fictional preview using the same pricing model. No orders.
        const first = bar(now) - warmupMinutes * minute
        const noise = crypto.getRandomValues(new Uint32Array(warmupMinutes * stocks.length * (minute / interval)))
        let k = 0
        for (let at = first; at < bar(now); at += minute) {
          const feed = channels(stocks, at)
          const candles = stocks.map(open)
          for (let dt = 0; dt < minute; dt += interval) {
            stocks.forEach((s,i) => {
              stocks[i] = tick(s, noise[k++] / 2147483648 - 1, dt ? undefined : feed[s.ticker].viewers)
              const c = candles[i]
              c.close = price(stocks[i])
              c.high = Math.max(c.close, c.high)
              c.low = Math.min(c.close, c.low)
            })
          }
          sql.exec('INSERT INTO bars VALUES(?,?)', at, packed(stocks,candles))
        }
      }
      this.#save({ at: now, lastTick: now, stocks, candles: stocks.map(open),listed:roster?stocks.map(s=>s.ticker):undefined })
    }
  }

  latest(before = Number.MAX_SAFE_INTEGER) {
    const row = this.#sql.exec('SELECT seq,data FROM frames WHERE at<? ORDER BY at DESC,seq DESC LIMIT 1', before).one()
    return { version: Number(row.seq), frame: JSON.parse(String(row.data)) as Frame }
  }

  stock(ticker: string, before: number) {
    const stock = this.latest(before).frame.stocks.find(s => s.ticker === ticker)
    if (!stock) throw Error('Unknown stock')
    return stock
  }

  #save(f: Frame) {
    if(!f.highs){
      // One-time backfill for markets created before durable ATH tracking.
      const highs:Record<string,number>={}
      for(const row of this.#sql.exec('SELECT data FROM bars').toArray()){
        const data=JSON.parse(String(row.data))
        for(const [k,candle] of Object.entries(data)){
          const key=Array.isArray(data)?f.stocks[Number(k)]?.ticker:k
          if(key) highs[key]=Math.max(highs[key]??0,(candle as Candle).high)
        }
      }
      f.highs=highs
    }
    f.stocks.forEach((s,i)=>{f.highs![s.ticker]=Math.max(f.highs![s.ticker]??0,f.candles[i].high)})
    this.#sql.exec('INSERT INTO frames(at,data) VALUES(?,?)', f.at, JSON.stringify(f))
  }

  #update(now: number, trade?: Stock, samples?: Record<string,Channel>, probe?:string, bot=false) {
    const { frame: f } = this.latest()
    if (now < f.at) throw Error('Clock moved backwards')
    if (bar(now) !== bar(f.at)) {
      this.#sql.exec('INSERT INTO bars VALUES(?,?)', bar(f.at), packed(f.stocks,f.candles))
      f.candles = f.stocks.map(open)
      // Preserve the last frame before the earliest possible personal reset.
      this.#sql.exec('DELETE FROM frames WHERE seq < (SELECT seq FROM frames WHERE at < ? ORDER BY at DESC,seq DESC LIMIT 1)', now - economy.cycleMs)
      this.#sql.exec('DELETE FROM bars WHERE at < ?', bar(now) - economy.cycleMs)
    }
    if(f.listed && samples) {
      // Reorder by permanent ticker. Keep a sellable exit for any displaced holding.
      const existing=new Map(f.stocks.map((s,i)=>[s.ticker,{s,c:f.candles[i]}]))
      const templates=initial()
      f.listed=Object.keys(samples)
      const active=f.listed.map((ticker,i)=>existing.get(ticker)?.s??{
        ...templates[i%templates.length],ticker,normal:samples[ticker].viewers||templates[i%templates.length].normal
      })
      f.stocks=[...active,...f.stocks.filter(s=>s.netShares>0&&!f.listed!.includes(s.ticker))]
      f.candles=f.stocks.map(s=>existing.get(s.ticker)?.c??open(s))
    }
    let comparison:{login:string,viewers:number,price:number,previousViewers:number,viewerEffectTB:number|null}|undefined
    const random = crypto.getRandomValues(new Uint32Array(f.stocks.length))
    f.stocks = f.stocks.map((s, i) => {
      if (trade && s.ticker !== trade.ticker) return s
      const channel = samples?.[s.ticker]
      // The pricing model reserves zero for offline. Keep the actual count in the feed.
      const viewers = channel ? (channel.live ? Math.max(1, channel.viewers) : 0) : undefined
      const shock=random[i] / 2147483648 - 1
      const next = trade ?? tick(s,shock,viewers)
      if(probe && channel?.login===probe){
        // Same starting position, noise and baseline, changing only the new audience sample.
        const effect=channel.live && s.viewers>0 ? price(next)-price(tick(s,shock,s.viewers)) : null
        comparison={login:probe,viewers:channel.viewers,previousViewers:s.viewers,price:price(next),
          viewerEffectTB:effect}
      }
      const c = f.candles[i]
      c.close = price(next)
      c.high = Math.max(c.high, c.close)
      c.low = Math.min(c.low, c.close)
      const size=Math.abs(next.netShares-s.netShares)
      if(bot) c.botVolume=(c.botVolume??0)+size
      else c.volume+=size
      return next
    })
    f.at = now
    if (!trade) f.lastTick = now
    this.#save(f)
    return comparison
  }

  mark(s: Stock, now: number,bot=false) { this.#update(now,s,undefined,undefined,bot) }
  advance(now: number, samples?: Record<string,Channel>,probe?:string) { return this.#update(now, undefined, samples,probe) }

  // Only closed candles are immutable. Always read the live frame from SQLite.
  #closed?:{minute:number,rows:{at:number,data:Record<string,Candle>|Candle[]}[]}
  #completed(frame:Frame){
    const current=bar(frame.at)
    if(this.#closed?.minute!==current){
      const rows=this.#sql.exec('SELECT at,data FROM bars WHERE at<? ORDER BY at DESC LIMIT 240',current)
        .toArray().reverse().map(r=>({at:Number(r.at),data:JSON.parse(String(r.data))}))
      this.#closed={minute:current,rows}
    }
    return this.#closed.rows
  }

  trends() {
    const { frame } = this.latest()
    const rows=this.#completed(frame).filter(r=>r.at>=bar(frame.at)-60*minute)
    return Object.fromEntries(frame.stocks.map((s,i) => [s.ticker, rows.flatMap(({data})=>{
      const c=Array.isArray(data)?data[i]:data[s.ticker]
      return c?[c.close]:[]
    })]))
  }

  history(ticker: string) {
    const { frame } = this.latest()
    const index = frame.stocks.findIndex(s => s.ticker === ticker)
    if (index < 0) throw Error('Unknown stock')
    return [...this.#completed(frame).flatMap(({at,data}) => {
      const c=Array.isArray(data)?data[index]:data[ticker]
      return c?[{at,...c}]:[]
    }), { at: bar(frame.at), ...frame.candles[index] }]
  }

  // Rebuild from committed frames after a restart, then consume only new ticks and fills.
  #fastSeq=0
  #fast=new Map<string,(Candle & {at:number})[]>()
  fastHistory(ticker:string){
    const cutoff=Math.floor(Date.now()/interval)*interval-interval*360
    const rows=this.#sql.exec(`SELECT seq,data FROM frames ${this.#fastSeq?'':'INDEXED BY by_time'} WHERE seq>? AND at>=? ORDER BY seq`,this.#fastSeq,cutoff).toArray()
    for(const row of rows){
      const frame=JSON.parse(String(row.data)) as Frame
      const at=Math.floor(frame.at/interval)*interval
      for(const stock of frame.stocks){
        let series=this.#fast.get(stock.ticker)
        if(!series){series=[];this.#fast.set(stock.ticker,series)}
        const previous=series.at(-1)
        const p=price(stock)
        if(previous?.at===at){
          previous.high=Math.max(previous.high,p)
          previous.low=Math.min(previous.low,p)
          previous.close=p
        }else{
          const first=previous && at-previous.at<=interval*2?previous.close:p
          series.push({at,open:first,high:Math.max(first,p),low:Math.min(first,p),close:p,volume:0})
          if(series.length>361)series.shift()
        }
      }
      this.#fastSeq=Number(row.seq)
    }
    return (this.#fast.get(ticker)??[]).filter(c=>c.at>cutoff)
  }

  snapshot(paused: boolean) {
    const { version, frame: f } = this.latest()
    const validUntil = f.lastTick + 3 * interval
    return { version, at: f.at, minute: bar(f.at), validUntil,
      status: paused ? 'paused' : Date.now() >= validUntil ? 'stale' : 'open',
      stocks: f.stocks.map((s, i) => ({ ticker: s.ticker, price: price(s), ath:f.highs?.[s.ticker]??f.candles[i].high, marketCap:price(s)*config.referenceShares,candle: f.candles[i],
        exitOnly:f.listed&&!f.listed.includes(s.ticker) })) }
  }
}
