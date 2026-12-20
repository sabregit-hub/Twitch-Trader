import { Revoked, Twitch } from './twitch.ts'

import { storeId } from './extension/config.ts'

export const betaLimit=50
const encode = (s: string) => new TextEncoder().encode(s)
const base64 = (data: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(data)))
const digest = async (s: string) => base64(await crypto.subtle.digest('SHA-256', encode(s)))
const minute = 60000
const reply = (data: unknown, status = 200) => Response.json(data, { status,
  headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })

// OAuth grants stay in memory. A cold start always requires fresh validation
// through login. Only a keyed lookup and independent game account key survive.
export class Identity {
  #invites?:string[]
  #open:boolean
  onErase=(player:string)=>{}
  #ctx: DurableObjectState
  #api: Twitch
  #key: Promise<CryptoKey>
  #sessions = new Map<string, {
    twitchId:string, player: string, subject: string, login: string, display: string, picture?:string,
    token: string, expires: number, checked: number
  }>()
  constructor(ctx: DurableObjectState, api: Twitch, key: string, invites?:string[],open=false) {
    this.#open=open
    this.#invites=invites
    this.#ctx = ctx
    this.#api = api
    this.#key = crypto.subtle.importKey('raw', encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS links(subject TEXT PRIMARY KEY, player TEXT UNIQUE);
      CREATE TABLE IF NOT EXISTS challenges(state TEXT PRIMARY KEY, binding TEXT, expires INTEGER);
    `)
    for (const ws of ctx.getWebSockets()) {
      if (ctx.getTags(ws).some(tag => tag.startsWith('tw-'))) ws.close(4001, 'Sign in again')
    }
  }

  async #subject(id: string) {
    return base64(await crypto.subtle.sign('HMAC', await this.#key, encode(id)))
  }

  #end(player: string, unlink = false) {
    for (const [k, s] of this.#sessions) if (s.player === player) this.#sessions.delete(k)
    for (const socket of this.#ctx.getWebSockets(player)) socket.close(4001, 'Signed out')
    if (unlink) this.#ctx.storage.transactionSync(() => {
      this.#ctx.storage.sql.exec('DELETE FROM callouts WHERE author=?',player)
      this.#ctx.storage.sql.exec('DELETE FROM participants WHERE id=?', player)
      this.#ctx.storage.sql.exec('DELETE FROM events WHERE id=?',player)
      this.#ctx.storage.sql.exec('DELETE FROM accounts WHERE id=?',player)
      this.#ctx.storage.sql.exec('DELETE FROM links WHERE player=?', player)
      this.onErase(player)
    })
  }

  async route(req: Request) {
    const url = new URL(req.url)
    const sql = this.#ctx.storage.sql
    const extension = url.pathname.startsWith('/oauth/extension/') && req.method==='POST'
    const redirect=extension && this.#invites && req.headers.get('origin')==='chrome-extension://'+storeId
      ? 'https://'+storeId+'.chromiumapp.org/twitch' : undefined
    const proof=(binding:string)=>digest((redirect??'')+':'+binding)
    if ((url.pathname === '/oauth/start' && req.method === 'GET') || (extension && url.pathname==='/oauth/extension/start')) {
      if (!extension && req.headers.get('sec-fetch-site') === 'cross-site') return reply({error:'Start locally'}, 403)
      const state = crypto.randomUUID(), binding = crypto.randomUUID()
      sql.exec('DELETE FROM challenges WHERE expires<=?', Date.now())
      if (Number(sql.exec('SELECT count(*) AS n FROM challenges').one().n) >= 32)
        return reply({error:'Too many attempts'}, 429)
      sql.exec('INSERT INTO challenges VALUES(?,?,?)', state, await proof(binding), Date.now() + 5 * minute)
      if (extension) return reply({url:this.#api.authorize(state,redirect),binding,state})
      return new Response(null, { status: 302, headers: {
        Location: this.#api.authorize(state), 'Cache-Control': 'no-store',
        'Set-Cookie': 'trader_flow=' + binding + '; HttpOnly; SameSite=Lax; Path=/oauth; Max-Age=300'
      } })
    }
    if (extension ? url.pathname!=='/oauth/extension/finish' : url.pathname !== '/oauth/callback' || req.method !== 'GET')
      return reply({error:'Unknown route'}, 404)
    if (extension && Number(req.headers.get('content-length')??Infinity)>2048) return reply({error:'Body limit'},413)
    const params=extension?new URLSearchParams(await req.text()):url.searchParams
    const binding = extension?params.get('binding'):req.headers.get('cookie')?.match(/(?:^|;\s*)trader_flow=([\w-]+)/)?.[1]
    const state = params.get('state')
    if (!binding || !state) return reply({error:'Invalid login'}, 403)
    const challenge = sql.exec('DELETE FROM challenges WHERE state=? AND binding=? AND expires>? RETURNING state',
      state, await proof(binding), Date.now()).toArray()
    const code = params.get('code')
    if (!challenge.length || !code || params.has('error')) return reply({error:'Invalid login'}, 403)
    try {
      const { profile, token, expires } = await this.#api.exchange(code,redirect)
      if(this.#invites && !this.#open && !this.#invites.includes(profile.id))
        return reply({error:'Invite required'},403)
      const subject = await this.#subject(profile.id)
      const session = crypto.randomUUID()
      const hash = await digest(session)
      // Count linked Twitch accounts in this round. Bots and reconnects need no seats.
      const player = this.#ctx.storage.transactionSync(()=>{
        const existing=sql.exec('SELECT player FROM links WHERE subject=?',subject).toArray()[0]
        if(existing)return String(existing.player)
        if(this.#invites && Number(sql.exec('SELECT COUNT(*) AS n FROM links').one().n)>=betaLimit)return
        const id='tw-'+crypto.randomUUID()
        sql.exec('INSERT INTO links VALUES(?,?)',subject,id)
        return id
      })
      if(!player)return reply({error:'Beta full'},403)
      this.#end(player)
      const until = Math.min(expires, Date.now() + 50 * minute)
      this.#sessions.set(hash, { twitchId:profile.id, player, subject, token, expires: until, checked: Date.now(),
        login: profile.login, display: profile.display, picture:profile.picture })
      const response = reply({ session, expires: until, login: profile.login, display: profile.display })
      if (!extension) response.headers.set('Set-Cookie', 'trader_flow=; HttpOnly; SameSite=Lax; Path=/oauth; Max-Age=0')
      return response
    } catch { return reply({error:'Twitch login failed'}, 502) }
  }

  async resolve(bearer: string) {
    const hash = await digest(bearer)
    const s = this.#sessions.get(hash)
    if (!s) return
    if (s.expires <= Date.now()) { this.#end(s.player); return }
    if (Date.now() - s.checked >= 5 * minute) await this.#validate(hash)
    return this.#sessions.get(hash)?.player
  }

  async #validate(hash: string) {
    const s = this.#sessions.get(hash)
    if (!s) return
    try {
      const subject = await this.#subject(await this.#api.validate(s.token))
      if (this.#sessions.get(hash) !== s) return
      if (subject !== s.subject) this.#end(s.player, true)
      else s.checked = Date.now()
    } catch (err) {
      if (this.#sessions.get(hash) === s) this.#end(s.player, err instanceof Revoked)
    }
  }

  async sweep() {
    for (const [hash, s] of this.#sessions) {
      if (s.expires <= Date.now()) this.#end(s.player)
      else if (Date.now() - s.checked >= 5 * minute) await this.#validate(hash)
    }
  }

  picture(player:string){
    return [...this.#sessions.values()].find(s=>s.player===player && s.expires>Date.now())?.picture
  }

  name(player: string) {
    return [...this.#sessions.values()].find(s => s.player === player && s.expires > Date.now())?.login
  }

  async eraseArchived(twitchId:string){
    const subject=await this.#subject(twitchId)
    const link=this.#ctx.storage.sql.exec('SELECT player FROM links WHERE subject=?',subject).toArray()[0]
    if(link)this.#end(String(link.player),true)
  }

  async disconnect(player: string, archives?: (twitchId:string)=>Promise<void>) {
    const session = [...this.#sessions.values()].find(s => s.player === player)
    if(!session)throw Error('Session expired')
    if(archives)await archives(session.twitchId)
    if(![...this.#sessions.values()].includes(session))throw Error('Session expired')
    this.#end(player, true)
    try { await this.#api.revoke(session.token); return true } catch { return false }
  }
}
