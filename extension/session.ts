import { backend } from './config.ts'

type Session={player:string,token:string,expires:number,watch:boolean}
export const embedded=location.protocol==='chrome-extension:'
export const origin=embedded?backend:location.origin
const callback=embedded?chrome.identity.getRedirectURL('twitch'):''
const nonce=location.hash.slice(1)
let verified=false

export async function authorizeFrame(onChannel:(slug:string)=>void) {
  if (!embedded) return true
  if (!nonce || window===window.top || !await chrome.runtime.sendMessage({type:'verify',nonce})) return false
  verified=true
  addEventListener('message',e=>{
    if (e.source===parent && ['https://www.twitch.tv','https://twitch.tv'].includes(e.origin) &&
        e.data?.nonce===nonce && typeof e.data.slug==='string') onChannel(e.data.slug)
  })
  parent.postMessage({type:'trader-ready'},'*')
  return true
}

async function post(path:string,body?:URLSearchParams) {
  const res=await fetch(backend+path,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(10000)})
  if(res.status===403 && path.endsWith('/finish') && (await res.json()).error==='Invite required')
    throw Error('Invite required')
  if(!res.ok) throw Error('Backend unavailable')
  return res.json()
}

let oauth=false
export async function rememberChannels(channels:Record<string,{login:string,id:string}>) {
  if(!embedded || !oauth) return
  const listings=Object.fromEntries(Object.values(channels).map(c=>[c.login,c.id]))
  await chrome.storage.session.set({listings})
}

export async function extensionSession():Promise<Session> {
  if(!verified) throw Error('Unverified frame')
  const cfg=await post('/extension-session')
  if(!cfg.oauth) return cfg
  oauth=true
  const saved=(await chrome.storage.session.get('login')).login as Session|undefined
  const join=document.getElementById('join')!.parentElement!
  join.hidden=!cfg.publicNames
  if(saved && saved.expires>Date.now()) {
    const res=await fetch(backend+'/portfolio',{headers:{Authorization:'Bearer '+saved.token},redirect:'error'})
    if(res.ok) return saved
    if(res.status!==401) throw Error('Account unavailable')
  }
  await chrome.storage.session.remove(['login','listings'])
  await chrome.storage.local.remove('watch')
  const dialog=document.createElement('dialog')
  dialog.innerHTML=`<h2>Connect Twitch Account</h2><p>Use your Twitch ID to link this virtual portfolio. Your login and display name are used during this session. Sharing your buyer photo and leaderboard results is opt-in. Posting a callout shares your name and holding value.</p>
    ${cfg.rewards?'<label><input type="checkbox"> Report live playback on listed channels every minute for viewing income, even with this window closed.</label>':''}
    <p role="alert"></p><button>Connect Twitch Account</button>`
  document.body.append(dialog)
  dialog.oncancel=e=>e.preventDefault()
  dialog.showModal()
  return new Promise(resolve=>{
    const button=dialog.querySelector('button')!
    button.onclick=async()=>{
      button.disabled=true
      try {
        const {url,state,binding}=await post('/oauth/extension/start')
        const auth=new URL(url)
        if(auth.origin!=='https://id.twitch.tv'||auth.pathname!=='/oauth2/authorize'||
           auth.searchParams.get('redirect_uri')!==callback||auth.searchParams.get('scope')!=='') throw Error()
        const result=new URL((await chrome.identity.launchWebAuthFlow({url,interactive:true}))!)
        const code=result.searchParams.get('code')
        if(result.origin+result.pathname!==callback||!code||result.searchParams.get('state')!==state) throw Error()
        const grant=await post('/oauth/extension/finish',new URLSearchParams({state,binding,code}))
        const login={token:grant.session,player:grant.login,expires:grant.expires,watch:!!dialog.querySelector('input')?.checked}
        await chrome.storage.session.set({login})
        await chrome.storage.local.set({watch:login.watch})
        dialog.close(); dialog.remove()
        resolve(login)
      } catch (error) {
        dialog.querySelector('[role=alert]')!.textContent=error instanceof Error && error.message==='Invite required'?'Invite-only beta. This Twitch account is not on the guest list.':'Connection failed or cancelled. Try again.'
        button.disabled=false
      }
    }
  })
}
