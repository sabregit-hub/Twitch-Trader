// TwitchTracker's summary API accepts a known channel, not a language filter.
// Keep the candidate pool explicit. These are Twitch logins, never account keys.
export const candidates = [
  'zackrawrr','xqc','jynxzi','caseoh_','hasanabi','kaicenat','caedrel','stableronaldo',
  'jasontheween','yourragegaming','ludwig','esfandtv','northernlion','summit1g',
  'shroud','sodapoppin','lirik','forsen','loltyler1','tarik','moistcr1tikal',
  'qtcinderella','clix','nmplol','squeex','extraemily','emiru','mizkif','pokimane',
  'brucedropemoff','ishowspeed','quackity','fanum','agent00','tenz','ohnepixel',
  'austinshow','lacari','cdawgva','erobb221','knut','tylil'
]

// Last successful summary ordering for offline development, never a claim of live rank.
export const fallback = 'caseoh_ zackrawrr kaicenat xqc hasanabi ohnepixel jynxzi stableronaldo summit1g ludwig sodapoppin caedrel lirik emiru jasontheween loltyler1 yourragegaming clix ishowspeed northernlion'.split(' ')

export type Ranked = {login:string,rank:number}
export async function rankings(pool=candidates, transport:typeof fetch=fetch) {
  const rows:Ranked[]=[]
  for (const login of new Set(pool)) {
    if (!/^[a-z0-9_]{1,25}$/.test(login)) throw Error('Invalid channel login')
    if(transport===fetch) await new Promise(resolve=>setTimeout(resolve,900))
    const response=await transport('https://twitchtracker.com/api/channels/summary/'+login,
        {signal:AbortSignal.timeout(6000),redirect:'error'})
    if(response.status===404) continue
    if(!response.ok) throw Error('Ranking provider returned '+response.status)
    const result=await response.json() as {rank:number}
    if(Number.isSafeInteger(result.rank)&&result.rank>0) rows.push({login,rank:result.rank})
  }
  if(rows.length<20) throw Error('Insufficient ranked channels')
  return rows.sort((a,b)=>a.rank-b.rank||a.login.localeCompare(b.login)).slice(0,20)
}
