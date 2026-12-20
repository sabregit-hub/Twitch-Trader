import { createChart } from './chart.ts'
import type { Ledger } from '../ledger.ts'
import { lotsPerShare } from '../market.ts'
import { embedded, origin, authorizeFrame, extensionSession, forgetLogin, rememberChannels } from '../extension/session.ts'
import { icon, avatar, spark } from './art.ts'

type Candle = { at:number, open:number, high:number, low:number, close:number, volume:number,botVolume?:number }
type Stock = { ticker:string, price:number, ath:number, marketCap:number, candle:Omit<Candle,'at'>,exitOnly?:boolean }
type Snapshot = { at:number,volumes:Record<string,{players:number,bots:number}>,version:number, status:string, validUntil:number, minute:number, stocks:Stock[],ranked:boolean,simulation:boolean,bots?:boolean,
  channels:Record<string,{display:string,live:boolean,viewers:number,login:string,id:string,picture?:string}> }
type Trade = ReturnType<Ledger['trade']> & {bot?:string,picture?:string}
type Activity = { trades:Trade[], totals:{side:string,amount:number,shares:number}[] }
type Ranking = { id:string, rank:number, equity:number, allTime:number, daily:number }
type Board = { netWorth:Ranking[], tradingProfit:Ranking[] }
const $ = <T extends HTMLElement = HTMLElement>(selector:string) => document.querySelector<T>(selector)!
const html = (id:string, content:string) => { $('#'+id).innerHTML = content }
const escape = (v:string) => v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const decimal = new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const price = (v:number) => decimal.format(v)+' TB'
const money = (c:number) => price(c/100)
const sign = (v:number) => v>0?'+':''
const tone = (v:number) => v>0?'up':v<0?'down':'neutral'
const change = (v:number,pct=false) => `<strong class="${tone(v)}">${sign(v)}${pct?v.toFixed(2)+'%':money(v)}</strong>`
const row = (label:string,value:string) => `<div class="line"><span>${label}</span><b>${value}</b></div>`
const empty = (text:string) => `<p class="empty">${text}</p>`
const grid = (heads:string[], rows:string[][], none:string) => rows.length ?
  `<div class="scroll"><table><thead><tr>${heads.map(v=>'<th>'+v+'</th>').join('')}</tr></thead><tbody>${
  rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table></div>` : empty(none)
const time = (at:number) => new Date(at).toLocaleTimeString('en-GB')
const tabs = ['Market','Trade','Portfolio','Leaderboard']
let tab = 'Market', ticker = 'MINTARC', token = '', player = '', frame: Snapshot | undefined
let portfolio: ReturnType<Ledger['portfolio']> | undefined
let trends:Record<string,number[]> = {}, trendsAt = 0, board:Board | undefined
let linked = false, closed = false, generation = 0, rankBy:keyof Board = 'netWorth'
let socket:WebSocket | undefined, reconnect = 500, retryTimer = 0, refreshTimer = 0
const amount = $<HTMLInputElement>('#amount'), unit = $<HTMLButtonElement>('#unit')
let percentage=false
const submit = $<HTMLButtonElement>('#submit'), join = $<HTMLInputElement>('#join')
let sell = false, submitting = false, quoteID = 0, quoteTimer = 0
type Estimate=Pick<Trade,'unitCents'|'total'|'shares'>
type Ticket=ReturnType<typeof order>
let displayed:{input:Ticket,q:Estimate}|undefined
let pending: {request:string,protectedOrder:Ticket,protection:{total:number,lots:number,bps:number}}|undefined
let tolerance=100
try {
  const stored=localStorage.getItem('slippageBps')
  if(stored && /^\d+$/.test(stored) && Number(stored)<=5000)tolerance=Number(stored)
} catch { /* Storage can be disabled in an embedded panel. */ }
function slippageLabels(){
  for(const b of document.querySelectorAll<HTMLButtonElement>('.slip')){
    b.textContent=(b.id==='slip'?'Slippage  ':'')+(tolerance/100)+'%  ⚙'
    b.onclick=slippageSettings
  }
}
slippageLabels()
function slippageSettings(){
  if(submitting||pending)return
  const panel=document.createElement('dialog')
  panel.id='slippage'
  panel.innerHTML='<form><strong>Slippage tolerance</strong><p>Reject buys above or sells below the estimated price by more than this percentage. Quick Buy uses a fresh estimate on click.</p>'+
    '<div>'+[0.5,1,2,5].map(n=>'<button type="button" data-rate="'+n+'">'+n+'%</button>').join('')+'</div>'+
    '<label>Custom % (0–50)<input required type="number" min="0" max="50" step="0.01" inputmode="decimal"></label>'+
    '<footer><button type="button">Cancel</button><button>Save</button></footer></form>'
  const input=panel.querySelector('input')!
  const buttons=panel.querySelectorAll<HTMLButtonElement>('[data-rate]')
  function highlight(){
    for(const b of buttons)b.setAttribute('aria-pressed',String(input.valueAsNumber===Number(b.dataset.rate)))
  }
  input.value=String(tolerance/100)
  input.oninput=highlight
  for(const b of buttons)b.onclick=()=>{input.value=b.dataset.rate!;highlight()}
  highlight()
  panel.querySelector('footer button')!.addEventListener('click',()=>panel.close())
  panel.querySelector('form')!.onsubmit=e=>{
    e.preventDefault()
    tolerance=Math.round(input.valueAsNumber*100)
    try{localStorage.setItem('slippageBps',String(tolerance))}catch{}
    slippageLabels()
    panel.close()
  }
  panel.onclose=()=>panel.remove()
  document.body.append(panel)
  panel.showModal()
}
let bars:Candle[] = [], fastBars:Candle[]=[], seconds=embedded?10:60,
 lastChart = '', feed='Trades', showMarkers=true
let recentTrades:Trade[] = [], mine:Trade[] = []
const chart=createChart($('#chart'),ohlc,$<HTMLInputElement>('#timeline'))
const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2})
const compactTB=(v:number)=>compact.format(v)+' TB'
function volume(s:Stock){
  const {players=0,bots=0}=frame?.volumes?.[s.ticker]??{}
  return '<span class="turnover" title="Players '+money(players)+' · Bots '+money(bots)+'">'+compactTB((players+bots)/100)+
    (bots?'<small>incl. '+compactTB(bots/100)+' bots</small>':'')+'</span>'
}
function portrait(picture:string|undefined,i:number){
  if(!picture||!/^https:\/\/static-cdn\.jtvnw\.net\/[a-z0-9_./%-]+$/i.test(picture))return avatar(i)
  return '<img class="avatar" alt="" referrerpolicy="no-referrer" data-index="'+i+'" src="'+picture+'">'
}
document.addEventListener('error',e=>{
  if(e.target instanceof HTMLImageElement && e.target.matches('.avatar')) e.target.outerHTML=avatar(Number(e.target.dataset.index))
},true)

class Rejected extends Error {}
async function api<T>(path:string, data?:unknown, retry=true):Promise<T> {
  const r = await fetch(origin+'/'+path,{redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    signal:AbortSignal.timeout(7000),...(data?{method:'POST',body:JSON.stringify(data)}:{})})
  const result = await r.json()
  if (!r.ok) {
    if (retry && r.status===429 && (!data || path==='estimate')) {
      await new Promise(resolve=>setTimeout(resolve,1050))
      return api<T>(path,data,false)
    }
    if(r.status===401) socket?.close()
    throw new Rejected(result.error || 'Request rejected')
  }
  return result
}
const active = () => linked && frame?.status === 'open' && frame.validUntil>Date.now()
function status() {
  if(feed==='Callouts')callStatus()
  const text = !linked ? 'Disconnected' : frame?.status==='paused'?'Paused':active()?'Connected':'Stale prices'
  $('#connection').textContent = text
  $('#connection').className = active()?'up':'down'
  if(!active()) submit.disabled = true
  for(const b of document.querySelectorAll<HTMLButtonElement>('#qbuy button')){
    b.disabled=submitting||!!pending||!active()||!!frame?.stocks.find(s=>s.ticker===ticker)?.exitOnly
  }
  const left = portfolio?.resetAt
  const seconds = left ? Math.max(0,Math.ceil((left-Date.now())/1000)) : 0
  document.querySelectorAll('.clock').forEach(el => el.textContent = left ?
    'Resets in '+[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':') :
    'Starts on first trade')
}
function info(s:Stock) {
  const i = frame!.stocks.indexOf(s), channel = frame!.channels[s.ticker]??{display:s.ticker,live:false,viewers:0}
  const points = [...(trends[s.ticker]??[]),s.price]
  const pct = (s.price/points[0]-1)*100
  const name = `<span class="name">${portrait(channel.picture,i)}<span><b>${escape(channel.display)}</b><small>${s.ticker}</small></span></span>`
  const live = `<span class="live ${channel.live?'on':''}">${s.exitOnly?'Sell only':!frame!.channels[s.ticker]?'Unavailable':channel.live?'Live':'Offline'}</span>`
  return {i,channel,points,pct,name,live}
}
function market() {
  if(!frame) return
  $('#source').textContent=frame.ranked?'English pool · TwitchTracker 30-day ranks'+(frame.simulation?' · Simulated viewers':''):''
  const all = frame.stocks.filter(s=>!s.exitOnly).map(s=>({s,...info(s)}))
  if(!all.length) { html('stocks',empty('Waiting for verified channel data…'));html('movers','');return }
  const sorted = [...all].sort((a,b)=>b.pct-a.pct)
  html('movers',[sorted[0],sorted.at(-1)!].map(({s,points,pct,name},i)=>{
    const dir = i?'down':'up'
    if((i && pct>=0)||(!i && pct<=0)) return empty(i?'No decliners this hour':'No gainers this hour')
    return `<button class="panel mover ${dir}" data-stock="${s.ticker}">
      <span class="kicker">${icon(dir)} Top ${i?'loser':'gainer'} <span>1h</span></span>
      ${name}<span class="spot">${price(s.price)} ${change(pct,true)}</span>
      ${spark(points,'hero'+i,true)}</button>`
  }).join(''))
  const query = $<HTMLInputElement>('#search').value.trim().toLowerCase()
  const filtered = all.filter(({s,channel})=>(channel.display+' '+s.ticker).toLowerCase().includes(query))
  $('#count').textContent = String(filtered.length)
  html('stocks',filtered.map(({s,i,channel,live,name,pct,points})=>
    `<button class="marketRow" data-stock="${s.ticker}">${name}<span>${live}</span>
    <b>${price(s.price)}</b>${change(pct,true)}
    <span class="${tone(pct)}">${spark(points,'trend'+i)}</span>
    <span>${channel.live?channel.viewers.toLocaleString('en-US'):'—'}</span><b>${compactTB(s.marketCap)}</b>${volume(s)}${icon('arrow')}</button>`
  ).join('')||empty('No matching streamers'))
}
function daily() {
  const p = portfolio!
  return `<div class="daily"><span>Daily P&amp;L</span><div>${change(p.daily)} ${p.dailyPercent===null?'':change(p.dailyPercent,true)}</div><small class="clock"></small></div>`
}
function account() {
  if(!portfolio) return
  const p = portfolio
  $('#balance').textContent = money(p.cash)
  if(tab==='Portfolio') {
    html('summary',`<div class="panel totals"><div><span>Portfolio value</span><div>${money(p.equity)}</div><small>Cash ${money(p.cash)}</small></div>${daily()}
    <div>${row('All-time P&L',change(p.allTime))}${row('Realised',change(p.realised))}${row('Unrealised',change(p.unrealised))}${row('Viewing income',money(p.income))}</div></div>`)
    html('positions',grid(['Stock','Shares','Avg. entry','Exit value','Position P&L'],p.positions.map(x=>[
      `<button class="link" data-stock="${x.ticker}">${x.ticker}</button>`,String(x.shares),money(x.averageCents),money(x.value),change(x.pnl)
    ]),'No holdings yet. Select a streamer in Market to trade.'))
  }
  if(tab==='Trade') {
    const position = p.positions.find(x=>x.ticker===ticker)
    html('available',money(p.cash))
    const metrics = stat('Shares',String(position?.shares??0))+stat('Avg. entry',position?money(position.averageCents):'—')+
      stat('Holding',money(position?.value??0))+stat('P&L',change(position?.pnl??0))
    html('holding','<div class="metrics">'+metrics+'</div>'+daily()+row('Portfolio value',money(p.equity))+row('All-time P&L',change(p.allTime)))
    html('qstats',metrics)
    html('qcash',money(p.cash)); html('qheld',(position?.shares??0)+' '+ticker)
    presets()
    activity()
  }
  status()
}
const stat = (label:string,value:string) => '<div><small>'+label+'</small><b>'+value+'</b></div>'
function flow(data:Activity) {
  const buy=data.totals.find(x=>x.side==='buy'), sale=data.totals.find(x=>x.side==='sell')
  const b=buy?.amount??0, s=sale?.amount??0
  html('flow',stat(frame?.bots?'5m players':'5m vol',money(b+s))+stat('Buys','<span class="up">'+money(b)+'</span>')+
    stat('Sells','<span class="down">'+money(s)+'</span>')+stat('Net vol',change(b-s))+
    '<div class="ratio" style="--split:'+(b+s?100*b/(b+s):50)+'%"></div>')
}
type StockRank={name:string,private:boolean,fills:number,bought:number,sold:number,shares:number,
  average:number,value:number,unrealised:number,pnl:number}
let stockRows:StockRank[]|undefined
const stockSection=()=>feed==='Holders'?'holders':feed==='Top traders'?'traders':''
type Callout={name:string,at:number,body:string,holding:number}
let calls:Callout[]=[], nextCall=0,posting=false
const callForm=$<HTMLFormElement>('#callout'),message=$<HTMLInputElement>('#message')
function callStatus(){
  const value=portfolio?.positions.find(p=>p.ticker===ticker)?.value??0
  const wait=Math.ceil((nextCall-Date.now())/1000)
  $('#eligibility').textContent=value<=100000?'Hold more than 1,000 TB in this stock to post.':wait>0?'Next callout in '+wait+'s':'Your name and holding value will be visible for 24h.'
  $<HTMLButtonElement>('#callout button').disabled=posting||!active()||value<=100000||wait>0
}
callForm.onsubmit=async e=>{
  e.preventDefault()
  if(posting||!message.value.trim())return
  const symbol=ticker
  posting=true;callStatus();$('#callError').textContent=''
  try{
    const result=await api<{nextCall:number}>('callout',{ticker,message:message.value.trim()})
    if(symbol===ticker){nextCall=result.nextCall;message.value='';await refresh()}
  }catch(error){if(symbol===ticker)$('#callError').textContent=error instanceof Error?error.message:'Post failed'}
  finally{posting=false;callStatus()}
}
function activity() {
  callForm.hidden=feed!=='Callouts'
  if(!callForm.hidden){
    callStatus()
    html('recent',grid(['Time','Trader','Holding','Callout'],calls.map(c=>[time(c.at),escape(c.name),money(c.holding),'<span class="callText">'+escape(c.body)+'</span>']),'No callouts on '+ticker+' yet.'))
    return
  }
  if(stockSection()){
    const holders=feed==='Holders'
    if(!stockRows){html('recent',empty('Loading '+ticker+'…'));return}
    const heads=holders?['#','Holder','Shares','Avg. entry','Exit value','Position P&L']:
      ['#','Trader','Bought','Sold','Holding','Total P&L','Fills']
    html('recent',grid(heads,stockRows.map((r,i)=>[
      r.private?'—':String(i+1),'<b>'+escape(r.name)+'</b>',
      ...(holders?[String(r.shares),money(r.average),money(r.value),change(r.unrealised)]:
        [money(r.bought),money(r.sold),money(r.value),change(r.pnl),String(r.fills)])
    ]),'No '+(holders?'holders':'traders')+' to show for '+ticker+' yet. Only opt-in accounts appear publicly.'))
    return
  }
  if(feed==='Positions') {
    html('recent',grid(['Stock','Shares','Avg. entry','Exit value','Position P&L'],(portfolio?.positions??[]).map(p=>[
      `<button class="link" data-stock="${p.ticker}">${p.ticker}</button>`,String(p.shares),money(p.averageCents),money(p.value),change(p.pnl)
    ]),'No positions yet.'))
    return
  }
  const trades=feed==='Trades'?recentTrades:mine
  html('recent',grid(['Time','Stock','Side','Fill price','Shares','Total'],trades.map(r=>[time(r.at),ticker+(r.bot?' · '+escape(r.bot)+' [BOT]':''),
    `<b class="${r.side==='buy'?'up':'down'}">${r.side}</b>`,money(r.unitCents),String(r.shares),money(r.total)]),
    'No '+(feed==='Trades'?'player trades':'fills')+' for '+ticker+' yet.'))
}
function ohlc(c?:Omit<Candle,'at'|'volume'>) {
  if(!c) return
  html('ohlc',ticker+' / TB · '+(seconds===10?'10s':seconds/60+'m')+'  <span class="'+(c.close>=c.open?'up':'down')+'">'+
    ['O','H','L','C'].map((x,i)=>x+' '+[c.open,c.high,c.low,c.close][i].toFixed(2)).join('  ')+'</span>')
}
function draw() {
  if(!bars.length) return
  const grouped = new Map<number,Candle>()
  for(const b of seconds===10?fastBars:bars) {
    const at = Math.floor(b.at/(seconds*1000))*seconds
    const c = grouped.get(at)
    if (!c) grouped.set(at,{...b})
    else { c.high = Math.max(c.high,b.high); c.low = Math.min(c.low,b.low); c.close = b.close }
  }
  const key=ticker+':'+seconds
  const data=[...grouped].map(([time,c])=>({...c,time,buy:false,sell:false,pictures:[] as string[]}))
  if(showMarkers) {
    const byTime=new Map(data.map(c=>[c.time,c]))
    for(const r of recentTrades){
      if(r.bot)continue
      const bar=byTime.get(Math.floor(r.at/(seconds*1000))*seconds)
      if(bar){
        bar[r.side==='buy'?'buy':'sell']=true
        if(r.side==='buy'&&r.picture&&!bar.pictures.includes(r.picture))bar.pictures.push(r.picture)
      }
    }
  }
  chart.update(data,lastChart!==key)
  lastChart=key
  const v=frame?.volumes?.[ticker]
  $('#volume').textContent='1h · '+compactTB(((v?.players??0)+(v?.bots??0))/100)
}
function trade() {
  const s = frame?.stocks.find(x=>x.ticker===ticker)
  if(!s) return
  const {name,live,pct} = info(s)
  const hour=bars.filter(b=>b.at>frame!.minute-3600000)
  const hi=hour.length?price(Math.max(...hour.map(c=>c.high))):'—'
  const lo=hour.length?price(Math.min(...hour.map(c=>c.low))):'—'
  html('instrument',name+live+'<b class="price">'+price(s.price)+'</b>'+stat('1h change',change(pct,true))+
    stat('ATH',price(s.ath))+stat('Market cap',compactTB(s.marketCap))+stat('1h volume',volume(s))+stat('1h high',hi)+stat('1h low',lo)+stat('Viewers',frame!.channels[ticker]?.viewers.toLocaleString('en-US')??'—'))
  if(bars.length) {
    const at=Math.floor(frame!.at/10000)*10000
    const last=fastBars.at(-1)
    if(!last||last.at<at){
      const open=last?.close??s.price
      fastBars.push({at,open,low:Math.min(open,s.price),high:Math.max(open,s.price),close:s.price,volume:0})
    }else if(last.at===at){
      last.close=s.price;last.high=Math.max(last.high,s.price);last.low=Math.min(last.low,s.price)
    }
    const current = {at:frame!.minute,...s.candle}
    if(bars.at(-1)!.at===current.at) bars[bars.length-1]=current
    else if(bars.at(-1)!.at<current.at) bars.push(current)
    draw()
  }
}
function order() {
  const v = amount.value.trim()
  if(sell && percentage) {
    const held=portfolio?.positions.find(p=>p.ticker===ticker)?.shares??0
    if(!/^\d+$/.test(v)||Number(v)<1||Number(v)>100) throw Error('Enter 1–100%.')
    const lots=Math.floor(Math.round(held*lotsPerShare)*Number(v)/100)
    if(!lots) throw Error('No holdings to sell.')
    return { ticker,side:'sell',lots }
  }
  const tbCents=Math.round(Number(v)*100)
  if(!/^\d+(\.\d{1,2})?$/.test(v)||!Number.isSafeInteger(tbCents)||tbCents<1) throw Error('Enter a positive TBuck amount.')
  const position=portfolio?.positions.find(p=>p.ticker===ticker)
  if (sell && position?.value===tbCents) return {ticker,side:'sell',lots:Math.round(position.shares*lotsPerShare)}
  return {ticker,side:sell?'sell':'buy',tbCents}
}
function quote(delay=0) {
  displayed=undefined
  const id = ++quoteID
  clearTimeout(quoteTimer)
  submit.disabled = true
  submit.className = sell?'sell':''
  if(submitting) return
  if(pending) {
    submit.textContent='Retry '+pending.protectedOrder.side+' · '+pending.protectedOrder.ticker
    submit.disabled=!active()
    return
  }
  submit.textContent = (sell?'Sell ':'Buy ')+ticker
  html('estimate',row('Est. price','—')+row(sell?'Est. proceeds':'Est. cost','—'))
  if(!active() || tab!=='Trade') return
  quoteTimer = window.setTimeout(async()=>{
    try {
      const input = order()
      const q = await api<Estimate>('estimate',{order:input})
      if(id!==quoteID) return
      const held = portfolio?.positions.find(p=>p.ticker===ticker)?.shares??0
      const reason = sell ? q.shares>held?'Insufficient shares':'':q.total>(portfolio?.cash??0)?'Insufficient cash':''
      html('estimate',row('Est. price',money(q.unitCents))+row(q.shares+(q.shares===1?' share':' shares')+' · '+(sell?'proceeds':'cost'),money(q.total))+
        (reason?'<small class="down">'+reason+'</small>':''))
      if(!reason)displayed={input,q}
      submit.disabled = !!reason || !active() || submitting
    } catch (e) {
      if(id===quoteID) $('#estimate').textContent=e instanceof Error?e.message:'Quote unavailable'
    }
  },delay)
}
function ranking() {
  if(!board) return
  html('leaders',grid(['Rank','Player',rankBy==='netWorth'?'Net worth':'Trading profit','Daily P&L'],board[rankBy].map(p=>[
    '#'+p.rank,`<span class="name">${avatar(p.id==='Luna'?19:2)}${escape(p.id)}${p.id===player?' (you)':''}</span>`,
    rankBy==='netWorth'?money(p.equity):change(p.allTime),change(p.daily)
  ]),'No players have opted in yet.'))
}

async function refresh() {
  const id=++generation, snapshot=frame
  if(!snapshot) return
  try {
    const {p,lines,history,series,fast,callouts,nextCall:until,recent,ranks,pref,board:stockRanks}=await api<{
      p:NonNullable<typeof portfolio>,lines?:typeof trends,history?:(Trade & {kind:string,amount:number})[],
      series?:Candle[],fast?:Candle[],callouts?:Callout[],nextCall?:number,recent?:Activity,board?:StockRank[],ranks?:Board,pref?:{enabled:boolean}
    }>('view?fast=1&tab='+tab+'&ticker='+ticker+(stockSection()?'&stockBoard='+stockSection():'')+(trendsAt!==snapshot.minute?'&trends=1':''))
    if(id!==generation) return
    $('#error').textContent=''
    portfolio=p
    if(lines) { trends=lines; trendsAt=snapshot.minute }
    if(tab==='Market') market()
    if(history && tab==='Portfolio') html('history',grid(['Date and time','Action','Stock','Shares','Fill price','Total'],history.reverse().map(h=>[
      new Date(h.at).toLocaleString('en-GB'),h.kind==='trade'?h.side:'Viewing reward',h.ticker??'—',String(h.shares??'—'),
      h.unitCents?money(h.unitCents):'—',money(h.total??h.amount)
    ]),'No transactions yet.'))
    if(series && recent) {
      stockRows=stockRanks
      bars=series
      fastBars=fast??[]
      calls=callouts??[];nextCall=until??0
      recentTrades=recent.trades
      mine=(history??[]).filter(h=>h.ticker===ticker).reverse()
      flow(recent)
      trade()
      quote()
    }
    if(ranks && pref) { board=ranks; ranking(); join.checked=pref.enabled; join.disabled=false }
    account()
  } catch {
    if(id===generation) { $('#error').textContent='Unable to refresh account data. Retrying…'; submit.disabled=true; schedule(2200) }
  }
}
function schedule(ms=180) {
  clearTimeout(refreshTimer)
  refreshTimer=window.setTimeout(refresh,ms)
}
function select(group:string, label:string) {
  document.querySelectorAll(group+' button').forEach(b=>{
    const selected=b.textContent===label
    b.classList.toggle('active',selected)
    b.setAttribute('aria-pressed',String(selected))
  })
}
function navigate(dest:string, stock?:string) {
  if(submitting || (pending && dest==='Trade' && stock && stock!==ticker)) return
  if(dest==='Trade' && !frame?.stocks.length) return
  if(stock && stock!==ticker) {
    stockRows=undefined; recentTrades=[]; mine=[]; chart.update([],true); $('#ohlc').textContent=''; $('#flow').textContent=''
    ticker=stock; bars=[];fastBars=[];calls=[];nextCall=0;message.value='';$('#callError').textContent=''; lastChart=''; amount.value='10'
    sell=false; percentage=false; unit.textContent='TBucks'; select('#sides','Buy')
    $('#recent').textContent=''; $('#feedback').textContent=''; $('#volume').textContent=''
  }
  tab=dest
  document.body.classList.toggle('terminal',tab==='Trade')
  document.body.classList.remove('expanded')
  tabs.forEach(t=>$('#'+t).hidden=t!==tab)
  $('h1').textContent=tab==='Market'?'Market overview':tab
  select('nav',tab)
  if(tab==='Trade') {
    if(frame?.stocks.find(s=>s.ticker===ticker)?.exitOnly) {
      sell=percentage=true; amount.value='100'; unit.textContent='% held'; select('#sides','Sell')
    }
    trade(); quote(300)
  }
  if(tab==='Market') market()
  account()
  clearTimeout(refreshTimer)
  void refresh()
  window.scrollTo(0,0)
}
$('nav').innerHTML=tabs.map(t=>`<button>${icon(t)}${t}</button>`).join('')
select('nav','Market')
html('periods',['10s','1m','5m','15m'].map(n=>`<button>${n}</button>`).join(''))
select('#periods',seconds===10?'10s':'1m')
document.addEventListener('click',e=>{
  const button=(e.target as Element).closest('button')
  if(!button) return
  const label=button.textContent!
  if(button.dataset.stock) navigate('Trade',button.dataset.stock)
  if(button.closest('nav')) navigate(label)
  if(button.closest('#periods')) { seconds=label==='10s'?10:60*parseInt(label); select('#periods',label); draw() }
  if(button.closest('#feeds')) {
    feed=label; select('#feeds',label); stockRows=undefined; activity()
    if(stockSection()) void refresh()
  }
  if(button.closest('#ranking')) { rankBy=label==='Net worth'?'netWorth':'tradingProfit'; select('#ranking',label); ranking() }
  if(button.closest('#sides') && !submitting && !pending) {
    sell=label==='Sell'; percentage=sell; unit.textContent=sell?'% held':'TBucks'; amount.value=sell?'100':'10'
    select('#sides',label); $('#feedback').textContent=''; presets(); quote()
  }
})
$('#search').oninput=market
amount.oninput=()=>{ $('#feedback').textContent='';quote(200) }
unit.onclick=()=>{
  if(!sell||pending||submitting) return
  percentage=!percentage; unit.textContent=percentage?'% held':'TBucks'
  amount.value=percentage?'100':'10'; quote()
}
$('#ticket').onsubmit=e=>{e.preventDefault();if(!submit.disabled)void execute()}
async function execute(instant=false){
  if(!active()||submitting) return
  const original=displayed
  if(!pending&&!instant&&(!original||JSON.stringify(original.input)!==JSON.stringify(order())))return quote()
  submitting=true
  status()
  ++quoteID
  submit.disabled=amount.disabled=true
  submit.textContent='Submitting…'
  try {
    if(!pending){
      const input=instant?order():original!.input
      const q=instant?await api<Estimate>('estimate',{order:input},false):original!.q
      if(!active()||tab!=='Trade'||ticker!==input.ticker)throw new Rejected('Order cancelled. Check market connection.')
      pending={request:crypto.randomUUID(),protectedOrder:input,
        protection:{bps:tolerance,total:q.total,lots:Math.round(q.shares*lotsPerShare)}}
    }
    const fill=await api<Trade>('trade',pending)
    pending=undefined
    $('#feedback').textContent=(fill.side==='buy'?'Bought ':'Sold ')+fill.shares+' '+fill.ticker+' at '+money(fill.unitCents)+' · '+money(fill.total)
  } catch(e) {
    if(!pending) $('#feedback').textContent=e instanceof Rejected?e.message:'Quote unavailable. No order sent.'
    else if(e instanceof Rejected && e.message!=='Market unavailable') { pending=undefined; $('#feedback').textContent=e.message }
    else $('#feedback').textContent='Confirmation lost. Retry this same order to check the fill.'
  } finally {
    submitting=false
    amount.disabled=!!pending
    // A lost response must expose the idempotent retry even if refresh is delayed.
    if(pending)quote()
    schedule(0)
  }
}
join.onchange=async()=>{
  join.disabled=true
  try { await api('participation',{enabled:join.checked}); await refresh() }
  catch { join.checked=!join.checked; $('#error').textContent='Participation change failed.' }
  finally { join.disabled=false }
}
let requested:string|undefined
function chooseChannel(slug:string) {
  requested=slug
  if(!frame) return
  const selected=frame.stocks.find(s=>frame!.channels[s.ticker]?.login===slug)
  if(slug && !selected && !Object.keys(frame.channels).length && frame.status==='stale') return
  if(pending || submitting) return
  requested=undefined
  navigate(selected?'Trade':'Market',selected?.ticker)
}
async function demoSession() {
  const r=await fetch('/demo-session'+location.search,{method:'POST',headers:{'x-preview':'1'}})
  if(!r.ok) throw Error()
  return r.json()
}
const erase=document.querySelector<HTMLButtonElement>('#erase')!
erase.onclick=()=>{
  if(pending||submitting||!linked||!embedded)return
  const demo=origin.endsWith('/demo')
  const dialog=document.createElement('dialog')
  dialog.innerHTML=demo?'<h2>End demo?</h2><p>Remove this guest portfolio, trades and callouts. Live accounts are unaffected.</p>':
    '<h2>Delete game account?</h2><p>This permanently erases your portfolio, trade and reward history, rankings and callouts in the current and configured archived rounds. Shared price history, invitations and your Twitch account remain. Contact support for invite removal.</p><label>Type DELETE to confirm <input autocomplete="off"></label>'
  dialog.innerHTML+='<p role="alert"></p><button>Cancel</button> <button class="danger">'+(demo?'End demo':'Delete permanently')+'</button>'
  const [cancel,confirm]=dialog.querySelectorAll('button')
  const input=dialog.querySelector('input')
  if(input){
    confirm.disabled=true
    input.oninput=()=>{confirm.disabled=input.value!=='DELETE'}
  }
  cancel.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
  const accountToken=token
  confirm.onclick=async()=>{
    if(input && input.value!=='DELETE'||accountToken!==token||!linked)return
    confirm.disabled=cancel.disabled=true
    dialog.oncancel=e=>e.preventDefault()
    closed=true
    try{
      const res=await fetch(origin+(demo?'/end':'/delete-account'),{method:'POST',redirect:'error',
        headers:{Authorization:'Bearer '+accountToken,'x-confirm-deletion':'DELETE'},signal:AbortSignal.timeout(15000)})
      if(!res.ok)throw Error()
      const result=await res.json()
      if(!result.deleted)throw Error()
      socket?.close()
      if(!demo)await forgetLogin()
      if(result.revoked===false){
        document.body.textContent='Game records deleted. Revoke access in Twitch Connections. Close and reopen the panel to continue.'
        return
      }
      location.reload()
    }catch{
      dialog.querySelector('[role=alert]')!.textContent='Could not confirm removal. Close and reopen the panel or contact support.'
      cancel.disabled=false
      closed=false
      if(!linked)retry()
    }
  }
}
async function connect() {
  if(closed) return
  try {
    const session=await (embedded?extensionSession():demoSession())
    if(token && token!==session.token){location.reload();return}
    if(!token && origin.endsWith('/demo')){seconds=60;select('#periods','1m')}
    token=session.token; player=session.player
    erase.hidden=!embedded || !session.expires
    erase.textContent=origin.endsWith('/demo')?'End demo':'Delete game account'
    html('me',avatar(player==='Luna'?19:2)+escape(player))
    if(closed) return
    const ws=new WebSocket(origin.replace(/^http/,'ws')+'/socket',['market',token])
    socket=ws
    ws.onmessage=e=>{
      if(ws!==socket) return
      const first=!linked
      frame=JSON.parse(e.data) as Snapshot
      frame.channels??={}
      $('.status span+span').textContent=frame.simulation?'Simulation':frame.status==='open'?'Twitch data':'Waiting for Twitch'
      $('#sim').hidden=!(frame.bots || frame.ranked && frame.simulation)
      $('#sim').textContent=origin.endsWith('/demo')?'DEMO · BOTS':frame.bots?'BETA · BOTS':'SIM'
      if(frame.stocks.length && !frame.stocks.some(s=>s.ticker===ticker) && !submitting && !pending) {
        ticker=frame.stocks[0].ticker
        if(tab==='Trade') navigate('Market')
      }
      if(embedded) void rememberChannels(frame.channels)
      linked=true; reconnect=500; status()
      if(requested!==undefined) { chooseChannel(requested); if(requested===undefined) return }
      if(first) { trendsAt=0; void refresh() }
      else {
        if(tab==='Trade') trade()
        if(tab==='Market') market()
        schedule()
      }
    }
    ws.onclose=()=>{ if(ws===socket) retry() }
  } catch { retry() }
}
function retry() {
  if(closed){linked=false;return}
  linked=false; status()
  if(embedded) $('#error').textContent='Market busy or disconnected. Retrying…'
  clearTimeout(retryTimer)
  if(!closed) retryTimer=window.setTimeout(connect,reconnect)
  reconnect=Math.min(10000,reconnect*2)
}
window.onpagehide=()=>{ closed=true; clearTimeout(retryTimer); socket?.close() }
window.onpageshow=e=>{ if(e.persisted) {closed=false;connect()} }
setInterval(status,1000)
void authorizeFrame(chooseChannel).then(ok=>{
  if(ok) void connect()
  else document.body.textContent='Open Twitch Trader from the Twitch navigation or player.'
})
function presets() {
  const held=portfolio?.positions.find(p=>p.ticker===ticker)?.shares??0
  const options=(values:string[],side:string)=>values.map(label=>{
    return '<button type="button" data-size="'+parseInt(label)+'" data-side="'+side+'" '+(side==='Sell'&&!held?'disabled':'')+'>'+label+'</button>'
  }).join('')
  unit.disabled=!sell||submitting||!!pending
  const values=['1','10','100','500'], percentages=['10%','25%','50%','100%']
  html('qbuy',options([...values,'1000','2000','5000','10000'],'Buy'))
  html('qsell',options([...values,...percentages],'Sell'))
  html('sizes',sell?options(percentages,'Sell'):options(values,'Buy'))
}
document.addEventListener('click',e=>{
  const b=(e.target as Element).closest<HTMLButtonElement>('button[data-size]')
  if(!b||pending||submitting) return
  sell=b.dataset.side==='Sell'
  select('#sides',b.dataset.side!)
  percentage=b.textContent?.endsWith('%')??false
  unit.textContent=percentage?'% held':'TBucks'
  amount.value=b.dataset.size!
  $('#feedback').textContent=''
  const instant=b.closest('#qbuy') && $<HTMLInputElement>('#instant').checked
  presets()
  if(instant && active() && !pending && !sell) void execute(true)
  else quote()
})
const quick=$('#quick'), grip=$('#grip')
function toggle(id:string,apply:(enabled:boolean)=>void) {
  $(id).onclick=()=>{
    const on=$(id).getAttribute('aria-pressed')!=='true'
    $(id).setAttribute('aria-pressed',String(on))
    apply(on)
  }
}
function quickVisibility(on:boolean) {
  quick.hidden=!on
  quick.style.left=quick.style.top=''
  $('#toggle').setAttribute('aria-pressed',String(on))
}
const narrow=matchMedia('(max-width:960px)')
quickVisibility(!narrow.matches)
narrow.onchange=()=>quickVisibility(!narrow.matches)
toggle('#toggle',quickVisibility)
$('#grip [aria-label="Close Quick Buy"]').onclick=()=>$('#toggle').click()
toggle('#markers',on=>{showMarkers=on;draw()})
toggle('#log',chart.log)
toggle('#cursor',chart.cursor)
const fit=chart.fit
$('#fit').onclick=fit
$('#auto').onclick=fit
$('#expand').onclick=()=>{document.body.classList.toggle('expanded');requestAnimationFrame(fit)}
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.body.classList.remove('expanded')})
for(const [key,offset] of [['plus',1.35],['minus',.75]] as const) {
  $('#'+key).onclick=()=>chart.zoom(offset)
}
grip.onpointerdown=e=>{
  if((e.target as HTMLElement).closest('button,label,input')) return
  const x=e.clientX-quick.offsetLeft, y=e.clientY-quick.offsetTop
  grip.setPointerCapture(e.pointerId)
  grip.onpointermove=p=>{
    quick.style.left=Math.max(0,Math.min($('#canvas').clientWidth-quick.offsetWidth,p.clientX-x))+'px'
    quick.style.top=Math.max(0,Math.min($('#canvas').clientHeight-quick.offsetHeight,p.clientY-y))+'px'
  }
  grip.onlostpointercapture=()=>{grip.onpointermove=null}
}
setInterval(()=>{ $('#utc').textContent=new Date().toISOString().slice(11,19)+' UTC' },1000)
