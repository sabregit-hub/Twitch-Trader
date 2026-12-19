import { backend } from './config.ts'

// Bind each extension frame to an explicit activation in its own Twitch tab.
// Session storage survives a service worker suspension but never a browser restart.
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (sender.tab?.id===undefined || sender.id!==chrome.runtime.id) return
  const key='window:'+sender.tab.id
  const top=sender.frameId===0 && /^https:\/\/(www\.)?twitch\.tv\//.test(sender.url??'')
  async function handle() {
    if (top && msg.type==='open') {
      const nonce=crypto.randomUUID()
      await chrome.storage.session.set({[key]:nonce})
      return nonce
    }
    if (top && msg.type==='close') {
      await chrome.storage.session.remove(key)
      return
    }
    if (msg.type==='verify' && sender.url?.startsWith(chrome.runtime.getURL('index.html')) && msg.nonce)
      return (await chrome.storage.session.get(key))[key]===msg.nonce
    if (top && msg.type==='playback') {
      const { login, listings }=await chrome.storage.session.get(['login','listings']) as {
        login?: {watch:boolean,token:string,expires:number}, listings?:Record<string,string>
      }
      if (!login?.watch || login.expires<=Date.now()) return
      const slug=new URL(sender.url!).pathname.split('/')[1].toLowerCase()
      const channel=listings?.[slug]
      if (!channel || slug!==msg.slug) return
      const result=await fetch(backend+'/playback',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
        headers:{Authorization:'Bearer '+login.token,'Content-Type':'application/json'},
        body:JSON.stringify({...msg.sample,channel,request:crypto.randomUUID()})})
      if(result.status===401) {
        await chrome.storage.session.remove(['login','listings'])
        await chrome.storage.local.remove('watch')
      }
    }
  }
  handle().then(respond,()=>respond(false))
  return true
})
chrome.tabs.onRemoved.addListener(id=>{ void chrome.storage.session.remove('window:'+id) })
