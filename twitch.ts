import { config } from './market.ts'

export type TwitchConfig = {
  client: string, secret: string, redirect: string,
  listings?: Record<string, string>, rewards?: boolean, publicNames?: boolean
}
type Credential = { token: string, expires: number }
export type Profile = { id: string, login: string, display: string, picture?:string }
export type Channel = Profile & { live: boolean, viewers: number }
export const period = config.refreshSeconds * 1000
const issuer = 'https://id.twitch.tv/oauth2/'
const api = 'https://api.twitch.tv/helix/'
const validId = (v: unknown): v is string => typeof v === 'string' && /^[1-9]\d{0,24}$/.test(v)
const login = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9_]{1,25}$/.test(v)
function check(ok: unknown): asserts ok { if (!ok) throw Error('Invalid Twitch response') }

export class Revoked extends Error {}
export class Twitch {
  #cfg: TwitchConfig
  #fetch: typeof fetch
  #app?: Credential
  #pending?: Promise<Credential>

  constructor(cfg: TwitchConfig, transport: typeof fetch = (input, init) => fetch(input, init)) {
    this.#cfg = cfg
    this.#fetch = transport
  }

  authorize(state: string, redirect=this.#cfg.redirect) {
    return issuer + 'authorize?' + new URLSearchParams({
      client_id: this.#cfg.client, redirect_uri: redirect,
      response_type: 'code', scope: '', state
    })
  }

  async #request(url: string, init: RequestInit) {
    // This workerd compatibility date supports manual redirects. Never forward
    // authorization headers or the client secret to a redirected origin.
    const headers=new Headers(init.headers)
    if(init.body instanceof URLSearchParams) headers.set('Content-Type','application/x-www-form-urlencoded')
    const response = await this.#fetch(url, { ...init, headers, redirect: 'manual', signal: AbortSignal.timeout(5000) })
    if (response.status===429) throw Error('Twitch rate limited. Wait a minute and retry.')
    if (url===issuer+'token' && [400,401,403].includes(response.status))
      throw Error('Twitch rejected the credentials. Check the Client ID and current Client Secret.')
    if (response.status === 401) throw new Revoked()
    if (!response.ok) throw Error('Twitch unavailable')
    return response
  }

  async #grant(fields: Record<string,string>): Promise<Credential> {
    const body = new URLSearchParams({ client_id: this.#cfg.client, client_secret: this.#cfg.secret, ...fields })
    const r = await this.#request(issuer + 'token', { method: 'POST', body })
    const data = await r.json() as { access_token: string, expires_in: number }
    check(typeof data.access_token === 'string' && data.access_token && Number.isSafeInteger(data.expires_in) && data.expires_in > 0)
    return { token: data.access_token, expires: Date.now() + data.expires_in * 1000 }
  }

  async validate(token: string) {
    const r = await this.#request(issuer + 'validate', { headers: { Authorization: 'OAuth ' + token } })
    const data = await r.json() as { user_id: string, client_id: string, login: string, expires_in: number, scopes: string[] | null }
    check(data.client_id === this.#cfg.client && validId(data.user_id) && login(data.login))
    check(Number.isSafeInteger(data.expires_in) && data.expires_in > 0)
    check(data.scopes === null || (Array.isArray(data.scopes) && !data.scopes.length))
    return data.user_id
  }

  async exchange(code: string, redirect=this.#cfg.redirect) {
    const grant = await this.#grant({ grant_type: 'authorization_code', code, redirect_uri: redirect })
    const id = await this.validate(grant.token)
    const [profile] = await this.users([id], grant.token)
    return { ...grant, profile }
  }

  async revoke(token: string) {
    await this.#request(issuer + 'revoke', { method: 'POST',
      body: new URLSearchParams({ client_id: this.#cfg.client, token }) })
  }

  async #appToken() {
    if (!this.#app || this.#app.expires <= Date.now() + 30000) {
      this.#pending ??= this.#grant({ grant_type: 'client_credentials' }).finally(() => { this.#pending = undefined })
      this.#app = await this.#pending
    }
    return this.#app.token
  }

  async #batch(path: 'users' | 'streams', ids: string[], userToken?: string, byLogin=false) {
    check(ids.length && ids.length <= 100 && ids.every(byLogin?login:validId) && new Set(ids).size === ids.length)
    const params = new URLSearchParams()
    if (path === 'streams') params.set('first', '100')
    for (const id of ids) params.append(byLogin?'login':path === 'users' ? 'id' : 'user_id', id)
    for (let attempt = 0; ; attempt++) {
      const token = userToken ?? await this.#appToken()
      try {
        // A filtered Streams response may have a cursor even with only one live channel.
        // Restart from page one on token renewal. Never publish a partial live set.
        params.delete('after')
        const rows:Record<string,unknown>[]=[]
        const cursors=new Set<string>()
        while(true){
          const r = await this.#request(api + path + '?' + params, {
            headers: { 'Client-Id': this.#cfg.client, Authorization: 'Bearer ' + token }
          })
          const body = await r.json() as { data: Record<string,unknown>[], pagination?: {cursor?: string} }
          check(Array.isArray(body.data) && rows.length+body.data.length<=ids.length)
          rows.push(...body.data)
          const cursor=body.pagination?.cursor
          if(cursor===undefined || cursor==='') return rows
          check(path==='streams' && typeof cursor==='string' && !cursors.has(cursor) && cursors.size<4)
          cursors.add(cursor)
          params.set('after',cursor)
        }
      } catch (err) {
        if (userToken || attempt || !(err instanceof Revoked)) throw err
        this.#app = undefined
      }
    }
  }

  async users(ids: string[], userToken?: string,byLogin=false): Promise<Profile[]> {
    const rows = await this.#batch('users', ids, userToken,byLogin)
    if(byLogin && rows.length!==ids.length) throw Error('Incomplete Twitch roster. Check the ranked channel logins.')
    check(rows.length === ids.length)
    return ids.map(id => {
      const row = rows.find(r => (byLogin?r.login:r.id) === id)
      check(row && validId(row.id) && login(row.login) && typeof row.display_name === 'string' && row.display_name.length <= 100)
      const image=row.profile_image_url
      const picture=typeof image==='string' && /^https:\/\/static-cdn\.jtvnw\.net\/[a-z0-9_./%-]+$/i.test(image)
        ? image.replace(/-300x300(?=\.)/,'-70x70') : undefined
      return { id:row.id, login: row.login, display: row.display_name,...(picture?{picture}:{}) }
    })
  }

  async streams(ids: string[]) {
    const live = new Map<string, number>()
    for (const row of await this.#batch('streams', ids)) {
      const id = row.user_id, n = row.viewer_count
      check(validId(id) && ids.includes(id) && !live.has(id) && row.type === 'live')
      check(typeof n === 'number' && Number.isSafeInteger(n) && n >= 0)
      live.set(id, n)
    }
    return live
  }
}

// Missing channels mean offline only after a complete successful batch.
export class Audience {
  #api: Twitch
  #entries: [string,string][]
  failure?:string
  #next = 0
  #nextProfiles=0
  #profiles:Profile[]=[]
  #lookup=''
  #expires = 0
  #channels: Record<string,Channel> = {}
  constructor(api: Twitch, listings: Record<string,string>) {
    this.#api = api
    this.#entries = Object.entries(listings)
  }
  get current() { return Date.now() < this.#expires ? this.#channels : undefined }
  async refresh(roster?:string[],active=false) {
    const now = Date.now()
    if (now < this.#next) return
    this.#next = now + (active?config.tickSeconds*1000:period)
    let stage='channel lookup'
    try {
      const lookup=roster?.join(',')??''
      const renew=now>=this.#nextProfiles||lookup!==this.#lookup
      if(renew){
        this.#profiles=roster?await this.#api.users(roster,undefined,true):await this.#api.users(this.#entries.map(([,id])=>id))
        this.#nextProfiles=now+period
        this.#lookup=lookup
      }
      const profiles=this.#profiles
      const ids=profiles.map(p=>p.id)
      stage='live stream lookup'
      const live = await this.#api.streams(ids)
      const previous=this.current
      this.#channels = Object.fromEntries(profiles.map((p,i) => [roster?'T'+p.id:this.#entries[i][0],
        { ...p, live: live.has(p.id), viewers: live.get(p.id) ?? 0 }]))
      this.failure=undefined
      this.#expires=now+(active?config.tickSeconds*3000:period*2)
      // Identical extra polls should not accelerate the long-term baseline.
      if(previous && !renew && Object.entries(this.#channels).every(([key,c])=>
        previous[key]?.live===c.live && previous[key]?.viewers===c.viewers))return
      return this.#channels
    } catch (error) {
      this.failure=error instanceof Error && /^(Twitch rejected|Twitch rate limited|Incomplete Twitch roster)/.test(error.message)
        ? error.message : 'Twitch '+stage+' failed. '+(error instanceof Error && error.message==='Invalid Twitch response'?'Incomplete or invalid response.':'Check network and provider availability.')
      this.#expires = 0
      if(this.failure.startsWith('Twitch rate limited'))this.#next=now+period
    }
  }
}

// Browser-side sampler. The host supplies the channel ID after resolving the
// current channel. Never inspect volume, page content or browsing history.
export function sampleVideo(channel: string, video: {
  currentTime: number, paused: boolean, ended: boolean, readyState: number,
  seeking: boolean, duration: number
}) {
  return { channel, seconds: video.currentTime, paused: video.paused || video.seeking ||
    video.duration !== Infinity, ended: video.ended, readyState: video.readyState }
}

// Server-side validation is independent of the browser's eligibility claim.
export function playback(input: unknown) {
  if (!input || typeof input !== 'object') return
  const { channel, seconds, paused, ended, readyState } = input as Record<string,unknown>
  if (!validId(channel) || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0 ||
      paused !== false || ended !== false || (readyState !== 3 && readyState !== 4)) return
  return { channel, seconds }
}
