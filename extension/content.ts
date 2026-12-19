import { sampleVideo } from '../twitch.ts'

const graph='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 18l6-7 4 4 8-10m-6 0h6v6"/></svg>'
const slug=()=>location.pathname.match(/^\/([a-zA-Z0-9_]{1,25})\/?$/)?.[1]?.toLowerCase()??''
const host=document.createElement('div')
host.id='tt-market-window'
const root=host.attachShadow({mode:'closed'})
root.innerHTML=`<style>
:host{all:initial;position:fixed!important;z-index:2147483646!important;display:block;isolation:isolate}
*{box-sizing:border-box}
section{height:100%;display:flex;flex-direction:column;background:#101114;border:1px solid #444451;
border-radius:11px;overflow:hidden;box-shadow:0 9px 42px #0009;font:600 13px Arial,sans-serif;color:#f1efff}
header{background:#191920;display:flex;align-items:center;height:35px;gap:8px;padding:0 6px 0 11px;
touch-action:none;cursor:move;user-select:none;border-bottom:1px solid #31313c}
header svg{color:#b89bff}span{flex:1}
button{border:none;border-radius:5px;background:none;color:inherit;font-size:19px;width:29px;height:27px;cursor:pointer}
button:hover{background:#ffffff25}
iframe{border:none;width:100%;flex:1;min-height:0;background:#101114}
i{position:absolute;z-index:2;touch-action:none}
.n,.s{left:12px;right:12px;height:6px;cursor:ns-resize}
.w,.e{top:12px;bottom:12px;width:6px;cursor:ew-resize}
.n,.nw,.ne{top:0}.s,.sw,.se{bottom:0}.w,.nw,.sw{left:0}.e,.ne,.se{right:0}
.nw,.se,.ne,.sw{width:12px;height:12px;cursor:nwse-resize}
.ne,.sw{cursor:nesw-resize}
.se{width:16px;height:16px;background:linear-gradient(135deg,transparent 48%,#a29cb5 49% 55%,transparent 56% 68%,#a29cb5 69% 75%,transparent 76%)}
.mini :is(i,iframe){display:none}
</style><section aria-label="Twitch Trader"><header>${graph}<span>Twitch Trader</span>
<button title="Minimise" aria-label="Minimise">−</button><button title="Close" aria-label="Close">×</button>
</header></section>`
const section=root.querySelector('section')!, bar=root.querySelector('header')!
const handles=['n','e','s','w','nw','ne','sw','se'].map(edge=>{
  const grip=document.createElement('i')
  grip.className=edge
  grip.title='Resize'
  section.append(grip)
  return grip
})
const [mini,close]=root.querySelectorAll('button')
let box={x:Math.max(12,innerWidth-924),y:82,w:900,h:650}
let small=false, opening=false, nonce='', current=slug(), frame:HTMLIFrameElement|undefined
let moved=false
const preferences=chrome.storage.local.get('geometry').then(data=>{
  const geometry=data.geometry as typeof box
  if(geometry && [geometry.x,geometry.y,geometry.w,geometry.h].every(Number.isFinite)) box=geometry
})
function layout() {
  const w=Math.min(innerWidth,small?216:Math.max(360,box.w))
  const h=Math.min(innerHeight,small?37:Math.max(300,box.h))
  const left=Math.max(0,Math.min(box.x,innerWidth-w)),top=Math.max(0,Math.min(box.y,innerHeight-h))
  host.style.cssText='left:'+left+'px;top:'+top+'px;width:'+w+'px;height:'+h+'px'
}
function minimise(value:boolean) {
  small=value
  section.classList.toggle('mini',value)
  mini.textContent=value?'□':'−'
  mini.title=value?'Restore':'Minimise'
  mini.setAttribute('aria-label',mini.title)
  layout()
}
mini.onclick=()=>minimise(!small)
close.onclick=()=>{
  frame?.remove()
  frame=undefined
  host.remove()
  void chrome.runtime.sendMessage({type:'close'})
}
for(const handle of [bar,...handles]) {
  handle.onpointerdown=e=>{
    if(e.button!==0 || (e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    const start=host.getBoundingClientRect()
    moved=false
    if(frame) frame.style.pointerEvents='none'
    handle.setPointerCapture(e.pointerId)
    handle.onpointermove=p=>{
      const dx=p.clientX-e.clientX, dy=p.clientY-e.clientY
      moved=true
      if(handle===bar) {
        box.x=Math.max(0,Math.min(start.x+dx,innerWidth-start.width))
        box.y=Math.max(0,Math.min(start.y+dy,innerHeight-start.height))
      } else {
        const edge=handle.className
        const left=edge.includes('w')?Math.max(0,Math.min(start.x+dx,start.right-360)):start.x
        const top=edge.includes('n')?Math.max(0,Math.min(start.y+dy,start.bottom-300)):start.y
        const right=edge.includes('e')?Math.min(innerWidth,Math.max(start.right+dx,left+360)):start.right
        const bottom=edge.includes('s')?Math.min(innerHeight,Math.max(start.bottom+dy,top+300)):start.bottom
        box={x:left,y:top,w:right-left,h:bottom-top}
      }
      layout()
    }
    handle.onlostpointercapture=()=>{
      if(frame) frame.style.pointerEvents=''
      handle.onpointermove=null
      if(moved) void chrome.storage.local.set({geometry:box})
    }
  }
}
function mount() {
  const full=document.fullscreenElement
  const parent=full && !(full instanceof HTMLVideoElement)?full:document.documentElement
  if(host.parentElement!==parent) {
    if(host.isConnected && 'moveBefore' in parent) parent.moveBefore(host,null)
    else parent.append(host)
  }
  layout()
}
function notify() {
  frame?.contentWindow?.postMessage({nonce,slug:current},'chrome-extension://'+chrome.runtime.id)
}
window.addEventListener('message',e=>{
  if(e.source===frame?.contentWindow && e.origin==='chrome-extension://'+chrome.runtime.id && e.data?.type==='trader-ready') notify()
})
async function openMarket() {
  if(opening) return
  current=slug()
  if(frame) { minimise(false); notify(); return }
  opening=true
  try {
    await preferences
    nonce=await chrome.runtime.sendMessage({type:'open'})
    if(!nonce) return
    mount()
    minimise(false)
    frame=document.createElement('iframe')
    frame.title='Twitch Trader market'
    frame.src=chrome.runtime.getURL('index.html')+'#'+nonce
    section.append(frame)
  } finally { opening=false }
}
function control(kind:string) {
  const button=document.createElement('button')
  button.type='button'
  button.dataset.ttEntry=kind
  button.title='Open Twitch Trader'
  button.setAttribute('aria-label',button.title)
  button.innerHTML=graph
  button.style.cssText='display:inline-flex;align-items:center;justify-content:center;flex:0 0 32px;width:32px;height:32px;padding:0;margin:0 2px;border:0;border-radius:5px;background:transparent;color:inherit;cursor:pointer;vertical-align:middle'
  button.onmouseenter=()=>{button.style.background='rgba(145,130,170,.28)'}
  button.onmouseleave=()=>{button.style.background='transparent'}
  button.onclick=e=>{
    e.stopPropagation()
    if(e.isTrusted) void openMarket()
  }
  return button
}
const navButton=control('nav'), playerButton=control('player')
function sync() {
  if(!chrome.runtime.id) {observer.disconnect();navButton.remove();playerButton.remove();host.remove();return}
  const nav=document.querySelector('[data-a-target="top-nav-container"],nav[aria-label*="Navigation"],.top-nav,nav')
  const account=nav?.querySelector('[data-a-target="user-menu-toggle"],[data-a-target="login-button"]')
  const anchor=account?.closest('.tw-tooltip-wrapper,.tw-inline-flex')??account
  const target=anchor?.parentElement??nav
  if(target && navButton.parentElement!==target) target.insertBefore(navButton,anchor??null)
  if(!target) navButton.remove()
  const settings=document.querySelector('[data-a-target="player-settings-button"],[data-a-target="player-fullscreen-button"]')
  const group=settings?.closest('.player-controls__right-control-group,.player-controls__right-control-group-container')??
    document.querySelector('.player-controls__right-control-group')??settings?.parentElement
  if(group && playerButton.parentElement!==group) group.prepend(playerButton)
  if(!group) playerButton.remove()
  if(frame && !host.isConnected) mount()
  if(current!==slug()) {current=slug(); if(frame) notify()}
}
let queued=false
function schedule() {
  if(queued) return
  queued=true
  setTimeout(()=>{queued=false;sync()},120)
}
const observer=new MutationObserver(schedule)
observer.observe(document.documentElement,{childList:true,subtree:true})
window.addEventListener('popstate',schedule)
if ('navigation' in window) (window.navigation as EventTarget).addEventListener('currententrychange',schedule)
window.addEventListener('resize',layout)
document.addEventListener('fullscreenchange',()=>{if(frame)mount();schedule()})
sync()

// Opt-in only. No playback reports are sent by the simulation.
let timer=0
function watch(enabled:boolean) {
  clearInterval(timer)
  if(!enabled) return
  const report=()=>{
    const video=document.querySelector<HTMLVideoElement>('[data-a-target="video-player"] video,.video-player video,video')
    if(!chrome.runtime.id) {clearInterval(timer);return}
    if(video && slug()) void chrome.runtime.sendMessage({type:'playback',slug:slug(),sample:sampleVideo('',video)})
  }
  report()
  timer=window.setInterval(report,60000)
}
chrome.storage.local.get('watch').then(v=>watch(v.watch===true))
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local' && changes.watch) watch(changes.watch.newValue===true)})
