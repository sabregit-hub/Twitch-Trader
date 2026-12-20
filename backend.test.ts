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

async function fixture(t: TestContext, count = 3, beta = false, capped=false, open=false) {
  const dir = mkdtempSync(join(tmpdir(), 'trader-local-'))
  const ids = Array.from({ length: count }, (_, i) => 'user' + i)
  const users = Object.fromEntries(ids.map(id => [id, randomUUID()]))
  const sockets: WebSocket[] = []
  // Diagnostics are injected only into the isolated load-test bundle.
  const script=beta?bundle().replace('this.requests++;', `
    ${open ? "this.env.OPEN_BETA=true;" : ""}
    if(new URL(req.url).pathname==='/day') {
      let at=this.frames.latest().frame.at;
      const {reads,writes}=this.sql;
      for(let hour=0;hour<24;hour++) this.ctx.storage.transactionSync(()=>{
        for(let i=0;i<360;i++) this.frames.advance(at+=10000);
      });
      return Response.json({reads:this.sql.reads-reads,writes:this.sql.writes-writes,
        bytes:this.sql.databaseSize,history:this.frames.history('MINTARC').length});
    }
    if(new URL(req.url).pathname==='/metrics') return Response.json({
      requests:this.requests, sockets:this.ctx.getWebSockets().length,
      reads:this.sql.reads,writes:this.sql.writes,bytes:this.sql.databaseSize
    });
    this.requests++;
  `):undefined
  let server = start(users, dir,false,0,script,undefined,beta,undefined,capped)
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

test('slippage protects fractional buys and sells, validates bounds and preserves retries',async t=>{
  const {api}=await fixture(t)
  let owned=0
  for(const side of ['buy','sell']){
    const protectedOrder=side==='buy'?{ticker,side,tbCents:10000}:{ticker,side,lots:owned}
    const q=await api(0,'estimate',{order:protectedOrder})
    const lots=Math.round(q.shares*1e6)
    const send=(bps:number,total:number,status=409)=>api(0,'trade',{
      request:'guard-'+side,protectedOrder,protection:{bps,total,lots}
    },status)
    const before=await api(0,'portfolio')
    if(side==='buy')for(const bad of [-1,0.1,5001])assert.match((await send(bad,q.total)).error,/Invalid slippage/)
    const adverse=side==='buy'?0.9:1.1
    assert.match((await send(100,Math.round(q.total*adverse))).error,/Slippage exceeded/)
    assert.equal((await api(0,'portfolio')).cash,before.cash)
    assert.equal((await api(0,'history')).length,side==='buy'?0:1)
    const receipt=await send(0,q.total,200)
    owned=Math.round(receipt.shares*1e6)
    assert.deepEqual(await send(0,q.total,200),receipt)
    assert.match((await send(1,q.total)).error,/Request conflict/)
  }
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

for(const size of [4,24,50,64]) test('beta load: '+size+' sockets, shared fills and Trade views', async t => {
  const { api, connect, ids } = await fixture(t, size, true, size===50, size===50)
  const clients = await Promise.all(ids.map((_, i) => connect(i)))
  const metrics=()=>api(0,'metrics')
  const baseline=await metrics()
  assert.equal(baseline.sockets,size)
  const view='view?tab=Trade&ticker='+ticker+'&trends=1'
  const initial=await api(0,view)
  assert.ok(initial.series.length>=121)
  const cold=await metrics()
  await api(0,view)
  const warm=await metrics()
  assert.ok(cold.reads-baseline.reads>=120)
  assert.ok(warm.reads-cold.reads<30)
  const baselineVersion=(await api(0,"market")).version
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
    const versions=(messages:Snapshot[])=>messages.filter(m=>m.version>baselineVersion&&m.version<=last.version).map(m=>m.version)
    assert.deepEqual(versions(c.messages), versions(clients[0].messages))
    assert.ok(versions(c.messages).length >= size*3)
  }
  await Promise.all(ids.map(async (_, i) => {
    const {p,series,recent}=await api(i,view)
    assert.equal(recent.trades.length,Math.min(40,size*3))
    assert.equal(series.reduce((sum:number,b:{volume:number})=>sum+b.volume,0),size*3)
    assert.equal(p.positions[0].shares, 1)
    assert.ok(p.cash >= 0)
    assert.equal((await api(i, 'history')).length, 3)
  }))
  const bars = await api(0, 'candles?ticker=' + ticker)
  assert.equal(bars.reduce((v: number, c: {volume:number}) => v + c.volume, 0), size*3)
  latencies.sort((a,b) => a-b)
  const end=await metrics()
  assert.ok(end.writes>warm.writes)
  t.diagnostic(JSON.stringify({...end,orders:latencies.length,ms:Math.round(elapsed),
    p95:Math.round(latencies[Math.ceil(latencies.length*.95)-1]),coldReads:cold.reads-baseline.reads,warmReads:warm.reads-cold.reads}))
  if(size===64 || size===50) await assert.rejects(connect(0),/Socket failed/)
})

test('beta admission and write limits preserve confirmed balances',async t=>{
  const {connect,api}=await fixture(t,3,true,true)
  await connect(0)
  await connect(1)
  await assert.rejects(connect(2),/Socket failed/)
  for(let i=0;i<3;i++) await api(i%2,'trade',order('ok'+i))
  const before=await api(0,'portfolio')
  assert.ok((await api(0,'metrics')).writes>=32)
  await api(0,'trade',order('blocked'),429)
  const after=await api(0,'portfolio')
  assert.equal(after.cash,before.cash)
  assert.deepEqual(after.positions,before.positions)
  assert.equal((await api(0,'history')).length,2)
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

if(process.env.BETA_SOAK==='1') test('beta soak over a usage window and candle rollover',{timeout:100000},async t=>{
  const {connect,api}=await fixture(t,2,true,true)
  const clients=await Promise.all([connect(0),connect(1)])
  const start=await api(0,'market')
  let version=start.version
  const view='view?tab=Trade&ticker='+ticker
  await api(0,'trade',order('opening'))
  version=(await api(0,'market')).version
  for(let i=1;i<=7;i++){
    const [a,b]=await Promise.all(clients.map(c=>c.next(version,15000)))
    assert.deepEqual(a,b)
    version=a.version
    const [left,right]=await Promise.all([0,1].map(async id=>{
      const tab=await api(id,view)
      await api(id,'estimate',order('estimate'))
      return tab.series
    }))
    assert.deepEqual(left,right)
    assert.equal(left.at(-1).at,a.minute)
    if(i===5||i===7) t.diagnostic(JSON.stringify(await api(0,'metrics')))
    if(i===7) assert.ok(a.minute>start.minute)
  }
  await api(0,'trade',order('close',1,'sell'))
  assert.equal((await api(0,'portfolio')).positions.length,0)
})

if(process.env.BETA_SOAK==='1') test('beta two days of idle ticks including pruning',{timeout:120000},async t=>{
  const {api}=await fixture(t,1,true)
  const first=await api(0,'day')
  const second=await api(0,'day')
  t.diagnostic(JSON.stringify({first,second}))
  assert.equal(second.history,241)
  assert.ok(second.bytes<first.bytes*1.1)
  assert.ok(second.writes>first.writes)
  assert.ok(second.writes+8640<100000)
  assert.ok(second.reads<5000000)
})

test('per-stock rankings exclude private peers, include closed trades and value only the requested ticker',async t=>{
  const {api}=await fixture(t)
  const list=async(i:number,section:string)=>(await api(i,'view?tab=Trade&ticker=MINTARC&stockBoard='+section)).board
  await api(0,'trade',order('entry',5))
  await api(1,'trade',order('entry',3))
  assert.deepEqual(await list(2,'holders'),[])
  assert.equal((await list(0,'traders'))[0].private,true)
  for(const i of [0,1]) await api(i,'participation',{enabled:true})
  assert.deepEqual((await list(2,'holders')).map((p:{shares:number})=>p.shares),[5,3])
  const exit=await api(0,'trade',order('exit',5,'sell'))
  await api(0,'trade',{...order('other'),order:{ticker:'PIXELFIN',shares:1,side:'buy'}})
  const rows=await list(2,'traders')
  assert.equal(rows.length,2)
  assert.ok(rows[0].pnl>=rows[1].pnl)
  const closed=rows.find((r:{name:string})=>r.name==='user0')
  assert.equal(closed.pnl,exit.realised)
  assert.equal(closed.fills,2)
  assert.equal(closed.value,0)
  assert.equal((await list(2,'holders')).length,1)
  await api(1,'participation',{enabled:false})
  assert.equal((await list(2,'traders')).length,1)
  assert.deepEqual(await list(2,'holders'),[])
})

test('market-wide TB volume, ATH, fast bars and per-holder callout cooldown survive restart',async t=>{
  const {api,restart,connect}=await fixture(t)
  const call={ticker,message:'<b>Live now</b>'}
  const view='view?tab=Trade&fast=1&ticker='+ticker
  await api(0,'callout',call,403)
  await api(0,'trade',{request:'small',order:{side:'buy',ticker,tbCents:100000}})
  await api(0,'callout',call,403)
  const large=await api(0,'trade',order('big',30))
  const peer=await api(1,'trade',order('peer',25))
  const top=await api(2,'market')
  const stock=top.stocks[0]
  assert.equal(stock.ath,stock.price)
  assert.equal(stock.marketCap,stock.price*1000000)
  assert.equal(top.volumes[ticker].players,100000+large.total+peer.total)
  assert.deepEqual((await api(1,'market')).volumes,top.volumes)
  await api(0,'callout',call)
  await api(0,'callout',call,429)
  await api(1,'callout',call)
  const both=await api(2,view)
  assert.equal(both.callouts.length,2)
  assert.equal(both.fast.at(-1).close,stock.price)
  assert.equal(both.fast.at(-1).at%10000,0)
  await api(0,'callout',{ticker,message:'x'.repeat(161)},400)
  await api(0,'trade',{request:'other',order:{side:'buy',ticker:'PIXELFIN',shares:12}})
  await api(0,'callout',{...call,ticker:'PIXELFIN'})
  await api(1,'trade',order('exit',25,'sell'))
  await restart()
  const after=await api(2,'market')
  assert.ok(after.stocks[0].price<stock.price)
  assert.equal(after.stocks[0].ath,stock.price)
  assert.ok(after.volumes[ticker].players>top.volumes[ticker].players)
  await api(0,'callout',call,429)
  const at=both.callouts.find((c:{name:string})=>c.name==='user0').at
  await restart(false,'Date.now=()=>'+(at+300000)+';\n'+bundle())
  const client=await api(0,'market')
  assert.equal(client.status,'stale')
  await api(0,'callout',call,409)
  const socket=await connect(0)
  if(socket.first.status==='stale') await socket.next(client.version,17000)
  await api(0,'callout',call)
})
