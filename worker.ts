import { bots, decision } from './bots.ts'
import { Frames, MarketSql, interval } from './frames.ts'
import { Ledger, type Store, type Order } from './ledger.ts'
import { Audience, Twitch, playback, period, type TwitchConfig } from './twitch.ts'
import { Identity, betaLimit } from './identity.ts'
import { initial } from './market.ts'
import { channels } from './demo.ts'
import { allowedExtension, callback } from './extension/config.ts'

export type Env = { ROUND?:string,ARCHIVES?:string[],REVIEW?:boolean,INVITES?:string[],OPEN_BETA?:boolean,BOTS?:boolean, MARKET: DurableObjectNamespace, USERS: Record<string,string>, PAUSED: boolean, BETA?: boolean, TWITCH?: TwitchConfig, ROSTER?:string[], PROBE?:{login:string,until:number},
  DEMO?: { html:string, js:string, css:string, licenses:string } }
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status: number, error: string) => json({ error }, status)

export default {
  fetch(req: Request, env: Env) {
    const url = new URL(req.url)
    if (!env.INVITES && url.hostname !== '127.0.0.1') return fail(403, 'Local only')
    if (url.pathname==='/extension-session' || url.pathname.startsWith('/oauth/extension/')) {
      if (req.method!=='POST' || !allowedExtension(req.headers.get('origin'),!!env.INVITES))
        return fail(403,'Extension only')
      if (url.pathname==='/extension-session') {
        if (env.DEMO && !env.TWITCH) return json({player:'Luna',token:env.USERS.Luna})
        if (env.TWITCH?.redirect===callback)
          return json({oauth:true,rewards:!!env.TWITCH.rewards,publicNames:!!env.TWITCH.publicNames})
      }
      if (env.TWITCH?.redirect!==callback) return fail(403,'Extension sign-in disabled')
    }
    if (env.TWITCH?.redirect===callback && ['/oauth/start','/oauth/callback'].includes(url.pathname))
      return fail(403,'Use extension sign-in')
    if (env.DEMO && !env.TWITCH) {
      const headers = { 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src data:; connect-src 'self' ws://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'" }
      const asset = (body:string, type:string) => new Response(body, { headers:{ ...headers, 'Content-Type':type+'; charset=utf-8' } })
      if (url.pathname === '/') return asset(env.DEMO.html,'text/html')
      if (url.pathname === '/app.js') return asset(env.DEMO.js,'text/javascript')
      if (url.pathname === '/style.css') return asset(env.DEMO.css,'text/css')
      if (url.pathname === '/licenses') return asset(env.DEMO.licenses,'text/plain')
      if (url.pathname === '/demo-session' && req.method === 'POST' && req.headers.get('origin') === url.origin &&
          req.headers.get('x-preview') === '1') {
        const player = url.searchParams.get('player') === 'Moss' ? 'Moss' : 'Luna'
        return json({ player, token: env.USERS[player] })
      }
    }
    const auth = req.headers.get('Authorization')
    const protocol = req.headers.get('Sec-WebSocket-Protocol')
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : protocol?.match(/^market,\s*([\w-]+)$/)?.[1]
    const id = Object.entries(env.USERS).find(([, secret]) => secret === token)?.[0]
    if (!id && (!env.TWITCH || (!token && !url.pathname.startsWith('/oauth/')))) return fail(401, 'Unauthorised')
    const forwarded = new Request(req)
    forwarded.headers.delete('x-player')
    forwarded.headers.delete('x-session')
    if (id) forwarded.headers.set('x-player', id)
    else if (token) forwarded.headers.set('x-session', token)
    forwarded.headers.delete('Authorization')
    if (protocol) forwarded.headers.set('Sec-WebSocket-Protocol', 'market')
    return env.MARKET.get(env.MARKET.idFromName(env.ROUND??'shared')).fetch(forwarded)
  }
}

function adapter(storage: DurableObjectStorage, sql:MarketSql): Store {
  return {
    exec(statement) { sql.exec(statement) },
    prepare(statement) {
      return {
        get: (...args) => sql.exec(statement, ...args).toArray()[0],
        all: (...args) => sql.exec(statement, ...args).toArray(),
        run: (...args) => sql.exec(statement, ...args)
      }
    },
    atomic: fn => storage.transactionSync(fn)
  }
}

function orderOf(input: unknown): Order {
  if (!input || typeof input !== 'object') throw Error('Invalid order')
  const { ticker, side, shares, budget, tbCents, lots } = input as Order
  if (typeof ticker !== 'string' || !/^[A-Z0-9_]{1,26}$/.test(ticker) ||
      (side !== 'buy' && side !== 'sell')) throw Error('Invalid order')
  if ([shares,budget,tbCents,lots].filter(n=>n!==undefined).length!==1) throw Error('Invalid order')
  if (tbCents!==undefined && Number.isSafeInteger(tbCents)) return {ticker,side,tbCents}
  if (side==='sell' && lots!==undefined && Number.isSafeInteger(lots)) return {ticker,side,lots}
  if (side === 'buy' && budget !== undefined && shares === undefined && Number.isSafeInteger(budget))
    return { ticker, side, budget }
  if (budget !== undefined || shares === undefined || !Number.isSafeInteger(shares))
    throw Error('Invalid order')
  return { ticker, side, shares }
}

export class Market {
  ctx: DurableObjectState
  env: Env
  sql: MarketSql
  frames: Frames
  ledger: Ledger
  identity?: Identity
  provider?: Twitch
  audience?: Audience
  viewing = new Map<string, { channel: string, seconds: number, at: number }>()
  live = new Map<string, { at: number, live: boolean }>()
  limits = new Map<string, { until: number, count: number }>()
  // Carry excess hosted usage across minute windows. A brief burst is allowed
  // while automated orders yield first when the shared budget is under pressure.
  #excess={requests:0,reads:0,writes:0}
  // Soft limits per resident reporting window. Rejected requests still count at the edge.
  constrained(write=false) {
    // Open beta permits bursts of simultaneous sign-ins, reads and fills.
    if(this.env.OPEN_BETA) return this.requests>1200 || this.sql.reads>=150000 || (write && this.sql.writes>=3600)
    if(this.env.INVITES) return this.requests+this.#excess.requests>120 ||
      this.sql.reads+this.#excess.reads>=7500 || (write && this.sql.writes+this.#excess.writes>=220)
    return this.env.BETA && (this.requests>48 || this.sql.reads>=2500 || (write && this.sql.writes>=32))
  }
  requests = 0
  reportedAt = Date.now()
  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx
    this.env = env
    this.sql=new MarketSql(ctx.storage.sql)
    this.frames = ctx.storage.transactionSync(() => new Frames(this.sql, Date.now(), !!env.DEMO,env.ROSTER,env.REVIEW?20:120))
    this.ledger = new Ledger(adapter(ctx.storage,this.sql), Date.now, undefined, this.frames)
    this.sql.exec("CREATE INDEX IF NOT EXISTS fills_by_time ON events(at) WHERE kind='trade'")
    this.sql.exec('CREATE TABLE IF NOT EXISTS callouts(ticker TEXT,author TEXT,at INTEGER,body TEXT,holding INTEGER,PRIMARY KEY(ticker,author))')
    this.sql.exec('CREATE TABLE IF NOT EXISTS participants(id TEXT PRIMARY KEY)')
    if (env.TWITCH) {
      this.provider = new Twitch(env.TWITCH)
      let key=env.TWITCH.secret
      if(env.INVITES){
        this.sql.exec('CREATE TABLE IF NOT EXISTS identity_key(id INTEGER PRIMARY KEY, value TEXT)')
        this.sql.exec('INSERT OR IGNORE INTO identity_key VALUES(1,?)',crypto.randomUUID())
        key=String(this.sql.exec('SELECT value FROM identity_key WHERE id=1').one().value)
      }
      this.identity = new Identity(ctx, this.provider, key,env.INVITES,env.OPEN_BETA)
      this.identity.onErase=id=>this.clearPlayerCache(id)
      const listings = env.TWITCH.listings
      if (env.ROSTER) this.audience=new Audience(this.provider,{})
      else if (listings) {
        const symbols = new Set(initial().map(s => s.ticker))
        if (!Object.keys(listings).length || Object.keys(listings).some(k => !symbols.has(k)))
          throw Error('Invalid ticker mapping')
        this.audience = new Audience(this.provider, listings)
      }
    }
    this.sql.reads=this.sql.writes=0 // exclude schema setup and demo seed
    ctx.blockConcurrencyWhile(async () => {
      if (!env.REVIEW && !env.PAUSED && await ctx.storage.getAlarm() === null)
        await ctx.storage.setAlarm(Date.now() + interval)
    })
  }

  simulated(at:number) {
    const stocks=initial()
    if(this.env.ROSTER) return channels(stocks.map((s,i)=>({...s,ticker:this.env.ROSTER![i].toUpperCase()})),at)
    return channels(stocks,at)
  }

  #fills:{at:number,ticker:string,total:number,bot:boolean}[]=[]
  #lastFill=0
  clearPlayerCache(id:string){
    this.viewing.delete(id)
    this.limits.delete(id)
    // A deleted highest SQLite rowid can be reused by the next trade.
    this.#lastFill=0
    this.#fills=[]
  }
  #volume(at:number){
    const since=at-3600000
    for(const r of this.sql.exec(`SELECT seq,at,id,json_extract(receipt,'$.ticker') ticker,
      json_extract(receipt,'$.total') total FROM events ${this.#lastFill?'':'INDEXED BY fills_by_time'}
      WHERE kind='trade' AND seq>? AND at>? ORDER BY seq`,this.#lastFill,since).toArray()){
      this.#fills.push({at:Number(r.at),ticker:String(r.ticker),total:Number(r.total),bot:String(r.id).startsWith('bot-')})
      this.#lastFill=Number(r.seq)
    }
    this.#fills=this.#fills.filter(f=>f.at>since)
    const totals:Record<string,{players:number,bots:number}>={}
    for(const fill of this.#fills){
      const row=totals[fill.ticker]??={players:0,bots:0}
      row[fill.bot?'bots':'players']+=fill.total
    }
    return totals
  }

  snapshot() {
    const state = this.frames.snapshot(this.env.PAUSED)
    const feed = this.env.DEMO ? this.simulated(state.at) : this.audience?.current
    if (this.audience && !feed && !this.env.PAUSED) state.status = 'stale'
    return { ...state, volumes:this.#volume(state.at), channels:feed,ranked:!!this.env.ROSTER,simulation:!!this.env.DEMO,bots:!!this.env.BOTS }
  }

  broadcast() {
    const sockets = this.ctx.getWebSockets()
    if (!sockets.length) return
    const data = JSON.stringify(this.snapshot())
    for (const socket of sockets) {
      try { socket.send(data) } catch { socket.close(1011, 'Reconnect') }
    }
  }

  #due=new Map<string,number>()
  runBots(now:number){
    if(!this.env.BOTS || !this.ctx.getWebSockets().length || this.sql.databaseSize>=900_000_000 ||
      this.constrained(true)||this.sql.writes+this.#excess.writes>=95) return
    const state=this.snapshot()
    if(state.status!=='open'||!state.stocks.length)return
    const due=(id:string)=>this.#due.get(id)??0
    for(const bot of [...bots].sort((a,b)=>due(a.id)-due(b.id))){
      if((this.#due.get(bot.id)??0)>now) continue
      this.#due.set(bot.id,now+Math.round(bot.delay*(0.65+Math.random()*.9))*1000)
      if(!this.sql.exec('SELECT 1 FROM accounts WHERE id=?',bot.id).toArray().length){
        this.ledger.create(bot.id)
        this.sql.exec('INSERT OR IGNORE INTO participants VALUES(?)',bot.id)
      }
      const order=decision(bot,this.ledger.portfolio(bot.id),state.stocks)
      if(order){
        try{
          this.ledger.trade(bot.id,'tick-'+Math.floor(now/interval),order)
        }catch(error){
          if(!(error instanceof Error && /^(Insufficient|Below currency|Trade rate|Request conflict)/.test(error.message))) throw error
        }
      }
      break
    }
  }

  #refreshing?:Promise<void>
  async alarm() {
    if (this.env.PAUSED) return
    const now = Date.now()
    await this.ctx.storage.setAlarm(now + interval)
    // An overdue alarm can race the launcher's first feed check after a restart.
    // Schedule the next tick even if this invocation joins an existing refresh.
    return this.#refreshing ??= this.#refreshMarket(now).finally(()=>{this.#refreshing=undefined})
  }

  async #refreshMarket(now:number) {
    const {PROBE,ROSTER}=this.env
    const extra=PROBE && now<PROBE.until && ROSTER && !ROSTER.includes(PROBE.login)?PROBE.login:undefined
    const samples = this.env.DEMO && this.frames.latest().frame.at < Math.floor(now/60000)*60000
      ? this.simulated(now) : await this.audience?.refresh(extra?[...ROSTER!,extra]:ROSTER,this.ctx.getWebSockets().length>0)
    if (!this.audience || this.audience.current) {
      const comparison=this.ctx.storage.transactionSync(() => this.frames.advance(Date.now(), samples,extra))
      if(comparison) console.log('Helix price check',comparison)
    }
    this.runBots(Date.now())
    this.broadcast()
    await this.identity?.sweep()
    if (now - this.reportedAt >= 60000) {
      if(new Date(now).getUTCMinutes()===0)this.sql.exec('DELETE FROM callouts WHERE at<=?',now-86400000)
      console.log('Market usage', { elapsedMs: now - this.reportedAt, requests: this.requests,
        marketRowsRead:this.sql.reads, marketRowsWritten:this.sql.writes,
        sockets: this.ctx.getWebSockets().length, bytes: this.sql.databaseSize })
      if(this.env.INVITES && !this.env.OPEN_BETA){
        const excess=this.#excess
        excess.requests=Math.max(0,excess.requests+Math.min(120,this.requests)-48)
        excess.reads=Math.max(0,excess.reads+this.sql.reads-2500)
        excess.writes=Math.max(0,excess.writes+this.sql.writes-46)
      }
      this.sql.reads=this.sql.writes=0
      this.requests = 0
      this.reportedAt = now
    }
  }

  webSocketMessage(ws: WebSocket) { ws.close(1008, 'Read only') }
  webSocketClose(ws: WebSocket) { ws.close(1000) }
  webSocketError(ws: WebSocket) { ws.close(1011) }

  async observe(id: string, session: string, body: Record<string,unknown>) {
    if (typeof body.request !== 'string' || !/^[\w-]{1,100}$/.test(body.request))
      return fail(400, 'Invalid request')
    const input = playback(body)
    let playing = false
    if (input) {
      const listed = Object.entries(this.env.TWITCH?.listings ?? {}).find(([,v]) => v === input.channel)
      if (listed) playing = this.audience?.current?.[listed[0]]?.live === true
      else {
        const now = Date.now()
        for (const [key, value] of this.live) if (now - value.at >= period) this.live.delete(key)
        if (!this.live.has(input.channel)) {
          if (this.live.size >= 100) return fail(429, 'Channel limit')
          this.live.set(input.channel, { at: now, live: false })
          try {
            const streams = await this.provider!.streams([input.channel])
            this.live.set(input.channel, { at: now, live: streams.has(input.channel) })
          } catch { return fail(503, 'Live status unavailable') }
        }
        playing = this.live.get(input.channel)?.live === true
      }
    }
    if (await this.identity?.resolve(session) !== id) return fail(401, 'Unauthorised')
    const last = this.viewing.get(id)
    const now = Date.now()
    const delta = input && last?.channel === input.channel ? (input.seconds - last.seconds) * 1000 : 0
    const elapsed = last ? now - last.at : 0
    const advancing = elapsed > 0 && delta >= elapsed * 0.8 && delta <= elapsed + 5000
    if(this.constrained(true)) return fail(429,'Beta capacity reached. Try again in a minute.')
    const receipt = this.ledger.heartbeat(id, body.request, playing && !!input, advancing)
    if (receipt.at === now) {
      if (playing && input) this.viewing.set(id, { ...input, at: now })
      else this.viewing.delete(id)
    }
    return json(receipt)
  }

  publicName(id:string){
    if(id.startsWith('bot-')) return id.slice(4)+' [BOT]'
    if(!id.startsWith('tw-')) return id
    if(this.env.TWITCH?.publicNames) return this.identity?.name(id)
  }

  stockBoard(ticker:string, viewer:string, holders:boolean) {
    const totals=this.sql.exec(`SELECT e.id, p.id AS opted, count(*) fills,
      sum(json_extract(e.receipt,'$.realised')) realised,
      sum(CASE WHEN json_extract(e.receipt,'$.side')='buy' THEN json_extract(e.receipt,'$.total') ELSE 0 END) bought,
      sum(CASE WHEN json_extract(e.receipt,'$.side')='sell' THEN json_extract(e.receipt,'$.total') ELSE 0 END) sold
      FROM events e LEFT JOIN participants p ON p.id=e.id
      WHERE e.kind='trade' AND json_extract(e.receipt,'$.ticker')=? AND (p.id IS NOT NULL OR e.id=?)
      GROUP BY e.id`,ticker,viewer).toArray()
    const rows=totals.flatMap(r=>{
      const id=String(r.id), name=r.opted?this.publicName(id):undefined
      if(!name && id!==viewer) return []
      const pos=this.ledger.portfolio(id).positions.find(p=>p.ticker===ticker)
      if(holders && !pos) return []
      return [{name:name??'You (private)',private:!name,fills:Number(r.fills),
        bought:Number(r.bought),sold:Number(r.sold),shares:pos?.shares??0,value:pos?.value??0,
        average:pos?.averageCents??0,unrealised:pos?.pnl??0,pnl:Number(r.realised)+(pos?.pnl??0)}]
    })
    const key=holders?'shares':'pnl'
    return rows.sort((a,b)=>Number(a.private)-Number(b.private)||b[key]-a[key]||a.name.localeCompare(b.name))
  }

  rankings() {
    const entries = this.sql.exec('SELECT id FROM participants ORDER BY id').toArray()
      .flatMap(({ id }) => {
        const name=this.publicName(String(id))
        if (!name) return []
        const p = this.ledger.portfolio(String(id))
        return [{ id: name, equity: p.equity, allTime: p.allTime, daily: p.daily }]
      })
    const rank = (key: 'equity' | 'allTime') => [...entries]
      .sort((a, b) => b[key] - a[key]).map((p, i) => ({ ...p, rank: i + 1 }))
    return { netWorth: rank('equity'), tradingProfit: rank('allTime') }
  }

  async fetch(req: Request) {
    if(req.url==='https://internal.invalid/check-feed' && this.audience && this.env.ROSTER){
      if(this.env.PAUSED) return fail(503,'Market is paused.')
      await this.alarm()
      const feed=this.audience.current
      if(!feed) return fail(503,this.audience.failure??'Twitch feed unavailable.')
      const channels=Object.values(feed)
      return json({count:channels.length,live:channels.filter(c=>c.live).length})
    }
    this.requests++
    const url = new URL(req.url)
    if (url.pathname!=='/disconnect' && url.pathname!=='/delete-account' && this.constrained(req.method==='POST' && url.pathname!=='/estimate'))
      return fail(429,'Beta capacity reached. Try again in a minute.')
    if (this.identity && url.pathname.startsWith('/oauth/')) return this.identity.route(req)
    const session = req.headers.get('x-session')
    const id = req.headers.get('x-player') ?? (session && await this.identity?.resolve(session))
    if (!id) return fail(401, 'Unauthorised')
    if (url.pathname==='/delete-account' && session && this.identity && req.method==='POST'){
      if(req.headers.get('x-confirm-deletion')!=='DELETE')return fail(400,'Confirmation required')
      try{
        const revoked=await this.identity.disconnect(id,async twitchId=>{
          // Archive erasure is idempotent. Keep the active link for retries on failure.
          for(const round of this.env.ARCHIVES??[]){
            const result=await this.env.MARKET.get(this.env.MARKET.idFromName(round)).fetch(
              'https://internal.invalid/erase-archived',{method:'POST',body:twitchId})
            if(!result.ok)throw Error('Archive unavailable')
          }
        })
        return json({deleted:true,revoked})
      }catch{return fail(503,'Could not confirm deletion. Sign in and retry.')}
    }
    const now = Date.now()
    const sql = this.sql
    let limit = this.limits.get(id)
    if (!limit || limit.until <= now) {
      limit = { until: now + 1000, count: 0 }
      this.limits.set(id, limit)
    }
    if (++limit.count > 20) return fail(429, 'Slow down')
    const full = sql.databaseSize >= 900_000_000
    if (!sql.exec('SELECT 1 FROM accounts WHERE id=?', id).toArray().length) {
      if (full) return fail(503, 'Storage limit')
      if(this.constrained(true)) return fail(429,'Beta capacity reached. Try again in a minute.')
      this.ledger.create(id)
    }
    const snapshot = () => this.snapshot()
    try {
      if (req.method === 'GET') {
        switch (url.pathname) {
          case '/market': return json(snapshot())
          case '/portfolio': return json(this.ledger.portfolio(id))
          case '/history': return json(this.ledger.history(id, 100))
          case '/view': {
            const tab=url.searchParams.get('tab')
            const p=this.ledger.portfolio(id)
            const lines=url.searchParams.has('trends')?this.frames.trends():undefined
            if(tab==='Market') return json({p,lines})
            if(tab==='Leaderboard') return json({p,lines,ranks:this.rankings(),
              pref:{enabled:!!sql.exec('SELECT 1 FROM participants WHERE id=?',id).toArray().length}})
            const history=this.ledger.history(id,100)
            if(tab==='Portfolio') return json({p,lines,history})
            if(tab!=='Trade') return fail(400,'Unknown view')
            const ticker = url.searchParams.get('ticker') ?? ''
            const series=this.frames.history(ticker)
            const fast=url.searchParams.has('fast')?this.frames.fastHistory(ticker):undefined
            const trades = sql.exec(`SELECT at,id,CASE WHEN id LIKE 'bot-%' THEN substr(id,5) END bot,json_extract(receipt,'$.side') side, json_extract(receipt,'$.total') total,
              json_extract(receipt,'$.shares') shares,json_extract(receipt,'$.unitCents') unitCents
              FROM events WHERE kind='trade' AND json_extract(receipt,'$.ticker')=? ORDER BY seq DESC LIMIT 40`,ticker).toArray().map(({id:buyer,...trade})=>{
                const picture=this.identity && trade.side==='buy' && String(buyer).startsWith('tw-') && (buyer===id || this.sql.exec('SELECT 1 FROM participants WHERE id=?',buyer).toArray().length)
                  ? this.identity?.picture(String(buyer)) : undefined
                return {...trade,picture}
              })
            const totals = sql.exec(`SELECT json_extract(receipt,'$.side') side,
              sum(json_extract(receipt,'$.total')) amount, sum(json_extract(receipt,'$.shares')) shares
              FROM events WHERE kind='trade' AND id NOT LIKE 'bot-%' AND at>? AND json_extract(receipt,'$.ticker')=? GROUP BY side`,
              now-300000,ticker).toArray()
            const section=url.searchParams.get('stockBoard')
            const board=section==='traders'||section==='holders'?this.stockBoard(ticker,id,section==='holders'):undefined
            const calls=sql.exec('SELECT * FROM callouts WHERE ticker=? AND at>? ORDER BY at DESC',ticker,now-86400000).toArray()
            const nextCall=Number(calls.find(c=>c.author===id)?.at??0)+300000
            const callouts=calls.map(({author,...c})=>({...c,name:this.publicName(String(author))??'Trader'}))
            return json({p,lines,history,series,fast,recent:{trades,totals},board,callouts,nextCall})
          }
          case '/candles': return json(this.frames.history(url.searchParams.get('ticker') ?? ''))
          case '/leaderboard': return json(this.rankings())
          case '/socket': {
            if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return fail(426, 'Upgrade required')
            const open = this.env.OPEN_BETA && !this.env.REVIEW
            if (this.ctx.getWebSockets().length >= (open ? betaLimit : this.env.BETA ? 2 : 64) || this.ctx.getWebSockets(id).length >= (open ? 1 : 2))
              return fail(429, 'Connection limit')
            const [client, server] = Object.values(new WebSocketPair())
            this.ctx.acceptWebSocket(server, [id])
            server.send(JSON.stringify(snapshot()))
            const headers = new Headers()
            const protocol = req.headers.get('Sec-WebSocket-Protocol')
            if (protocol) headers.set('Sec-WebSocket-Protocol', protocol)
            return new Response(null, { status: 101, webSocket: client, headers })
          }
          default: return fail(404, 'Unknown route')
        }
      }
      if (req.method !== 'POST') return fail(405, 'Method')
      if (url.pathname === '/disconnect' && session && this.identity) {
        if(this.env.INVITES)return fail(400,'Use confirmed account deletion')
        await this.identity.disconnect(id)
        return json({ disconnected: true })
      }
      if (full) return fail(503, 'Storage limit')
      if (!req.headers.has('content-length') || Number(req.headers.get('content-length')) > 2048)
        return fail(413, 'Body limit')
      const body = await req.json<Record<string, unknown>>()
      if (!body || typeof body !== 'object') return fail(400, 'Invalid body')
      if (session && await this.identity?.resolve(session) !== id) return fail(401, 'Unauthorised')
      if(this.env.REVIEW && !this.ctx.getWebSockets(id).length)return fail(401,'Demo expired')
      if(this.constrained(url.pathname!=='/estimate')) return fail(429,'Beta capacity reached. Try again in a minute.')
      if (url.pathname === '/playback' && session && this.env.TWITCH?.rewards)
        return await this.observe(id, session, body)
      if(url.pathname==='/callout'){
        const {ticker,message}=body
        if(typeof ticker!=='string'||typeof message!=='string'||!message.trim()||message.length>160||
          /[\u0000-\u001f\u007f]/.test(message)) return fail(400,'Use 1–160 characters.')
        const market=snapshot()
        if(market.status!=='open'||!market.stocks.some(s=>s.ticker===ticker&&!s.exitOnly)) return fail(409,'Market unavailable')
        const holding=this.ledger.portfolio(id).positions.find(p=>p.ticker===ticker)?.value??0
        if(holding<=100000)return fail(403,'Hold more than 1,000 TB to post.')
        const at=Date.now()
        // No await between checking eligibility and the conditional write.
        const posted=sql.exec(`INSERT INTO callouts VALUES(?,?,?,?,?) ON CONFLICT(ticker,author)
          DO UPDATE SET at=excluded.at,body=excluded.body,holding=excluded.holding
          WHERE excluded.at-callouts.at>=300000 RETURNING at`,ticker,id,at,message.trim(),holding).toArray()
        if(!posted.length)return fail(429,'Wait five minutes between callouts on this stock.')
        this.broadcast()
        return json({nextCall:at+300000})
      }
      if (url.pathname === '/participation') {
        if (session && body.enabled && !this.env.TWITCH?.publicNames) return fail(403, 'Public names disabled')
        if (typeof body.enabled !== 'boolean') return fail(400, 'Expected boolean')
        sql.exec(body.enabled ? 'INSERT OR IGNORE INTO participants VALUES(?)' : 'DELETE FROM participants WHERE id=?', id)
        return json({ enabled: body.enabled })
      }
      if (!['/estimate','/trade'].includes(url.pathname)) return fail(404, 'Unknown route')
      // A distinct envelope makes old servers reject protected orders instead of ignoring the limit.
      const guarded=body.protectedOrder!==undefined
      if(guarded && (body.order!==undefined || url.pathname!=='/trade'))throw Error('Invalid order')
      const order=orderOf(guarded?body.protectedOrder:body.order)
      if(guarded){
        if(!body.protection)throw Error('Invalid slippage settings')
        order.protection=body.protection as Order['protection']
      }
      const current = snapshot()
      if (current.status !== 'open') return fail(503, current.status)
      if(order.side==='buy' && current.stocks.some(s=>s.ticker===order.ticker&&s.exitOnly))
        return fail(409,'No longer ranked. Sell only.')
      if (url.pathname === '/estimate') return json(this.ledger.estimate(order))
      if (typeof body.request !== 'string') return fail(400, 'Request ID required')
      const receipt = this.ledger.trade(id, body.request, order)
      if (this.frames.latest().version !== current.version) this.broadcast()
      return json(receipt)
    } catch (error) {
      if (error instanceof SyntaxError) return fail(400, 'Invalid JSON')
      if (error instanceof Error && /^(Slippage exceeded|Invalid|Unknown stock|Insufficient|Trade rate|Request conflict|Below currency)/.test(error.message))
        return fail(409, error.message)
      console.error('Local market operation failed', error)
      return fail(503, 'Market unavailable')
    }
  }
}
