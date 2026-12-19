import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdtempSync, rmSync } from 'node:fs'
import { resolve,join } from 'node:path'
import { tmpdir } from 'node:os'
import { start } from './local.ts'
import { extensionId } from './extension/config.ts'
import { fallback } from './roster.ts'

const fixture=`<!doctype html><meta charset="UTF-8">
<style>body{margin:0;background:#202026;color:white}nav{display:flex;height:54px}
#player{width:700px;height:390px;background:black;position:relative}
.player-controls__right-control-group{position:absolute;bottom:0;display:flex}
video{width:100%;height:100%}#player.theatre{width:100%;height:95vh}</style>
<nav data-a-target="top-nav-container"><button data-a-target="user-menu-toggle">Profile</button></nav>
<div id="player" class="video-player"><video autoplay muted playsinline></video>
<div class="player-controls__right-control-group"><button data-a-target="player-settings-button">Settings</button></div></div>
<script>
const canvas=document.createElement('canvas'),v=document.querySelector('video')
setInterval(()=>{const c=canvas.getContext('2d');c.fillStyle='#123';c.fillRect(0,0,300,150);c.fillStyle='#fff';c.fillText(String(Date.now()),30,50)},50)
v.srcObject=canvas.captureStream(20)
window.pauses=0
v.addEventListener('pause',()=>window.pauses++)
document.onkeydown=e=>{if(e.key==='f')document.querySelector('#player').requestFullscreen()}
</script>`

test('Chrome MV3 package on Twitch fixture: navigation, playback, window state, fullscreen and order', {timeout:50000}, async t=>{
  const dir=mkdtempSync(join(tmpdir(),'local-trader-'))
  const path=resolve('chrome-extension')
  const server=start({Luna:'fixture',Moss:'other'},join(dir,'db'),false,8787,undefined,undefined,true,fallback)
  await server.ready
  const browser=await chromium.launchPersistentContext(join(dir,'browser'),{
    channel:'chromium', headless:true, args:['--disable-extensions-except='+path,'--load-extension='+path],
    viewport:{width:1340,height:840}
  })
  t.after(async()=>{
    await browser.close()
    await server.dispose()
    rmSync(dir,{recursive:true,force:true,maxRetries:4})
  })
  const page=await browser.newPage()
  page.setDefaultTimeout(6500)
  page.on('pageerror',e=>t.diagnostic(e.message))
  page.on('console',m=>{if(m.type()==='error') t.diagnostic(m.text().slice(0,180))})
  await page.route('https://www.twitch.tv/**',r=>r.fulfill({contentType:'text/html',body:fixture}))
  await page.goto('https://www.twitch.tv/xqc')
  const nav=page.locator('[data-tt-entry=nav]'), player=page.locator('[data-tt-entry=player]')
  const win=page.locator('#tt-market-window')
  const iframe=()=>page.frames().find(f=>f.url().startsWith('chrome-extension://'+extensionId+'/index.html'))
  await player.waitFor()
  await page.waitForFunction(()=>document.querySelector('video')!.currentTime>0)
  const startTime=await page.locator('video').evaluate(v=>(v as HTMLVideoElement).currentTime)
  const opened=performance.now()
  await player.click()
  await win.waitFor()
  async function terminal() {
    if(!iframe()) await page.waitForEvent('framenavigated',f=>f.url().startsWith('chrome-extension://'+extensionId))
    const f=iframe()!
    await f.locator('#connection.up').waitFor()
    return f
  }
  const f=await terminal()
  await f.locator('#instrument').filter({hasText:'XQC'}).waitFor()
  await f.locator('#ohlc').filter({hasText:'1m'}).waitFor()
  t.diagnostic('Click to connected chart with OHLC '+Math.round(performance.now()-opened)+' ms')
  await nav.click()
  assert.equal(await win.count(),1)
  assert.equal(iframe(),f)
  await f.locator('#sizes button').first().click()
  await f.click('#submit:enabled')
  await f.locator('#feedback').filter({hasText:'Bought'}).waitFor()
  const drag=async(x:number,y:number,dx:number,dy:number)=>{
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:8});await page.mouse.up()
  }
  const pos=async()=> (await win.boundingBox())!
  const a=await pos()
  await drag(a.x+100,a.y+16,-100,55)
  const b=await pos()
  assert.ok(b.x<a.x-80 && b.y>a.y+40)
  await drag(b.x+b.width-7,b.y+b.height-7,-95,-45)
  const c=await pos()
  assert.ok(c.width<b.width-70 && c.height<b.height-30)
  await page.mouse.click(c.x+c.width-56,c.y+17)
  assert.ok((await pos()).height<50)
  await nav.click()
  assert.deepEqual(await pos(),c)
  await page.evaluate(()=>{
    document.querySelector('nav')!.innerHTML='<button data-a-target="login-button">Login</button>'
    document.querySelector('.player-controls__right-control-group')!.innerHTML='<button data-a-target="player-settings-button">Settings</button>'
    document.querySelector('#player')!.classList.add('theatre')
    history.pushState({},'','/caseoh_')
  })
  await f.locator('#instrument').filter({hasText:'CASEOH_'}).waitFor()
  assert.equal(await nav.count(),1)
  assert.equal(await player.count(),1)
  await page.keyboard.press('f')
  await page.waitForFunction(()=>document.fullscreenElement?.contains(document.querySelector('#tt-market-window')))
  await page.evaluate(()=>document.exitFullscreen())
  await page.waitForFunction(()=>document.querySelector('#tt-market-window')?.parentElement===document.documentElement)
  assert.equal(await page.evaluate(()=> (window as any).pauses),0)
  assert.ok(await page.locator('video').evaluate(v=>(v as HTMLVideoElement).currentTime)>startTime)
  const iframeAtClose=iframe()
  const detached=page.waitForEvent('framedetached',child=>child===iframeAtClose)
  await page.mouse.click(c.x+c.width-20,c.y+17)
  await detached
  await win.waitFor({state:'detached'})
  assert.ok(!iframe())
  await page.goto('https://www.twitch.tv/directory')
  await page.evaluate(()=>document.querySelector('#player')!.remove())
  await nav.click()
  await win.waitFor()
  assert.deepEqual(await pos(),c)
  const offline=await terminal()
  await offline.locator('#stocks button').first().waitFor()
  assert.equal(await offline.locator('#stocks button').count(),20)
  await page.evaluate(()=>{history.pushState({},'','/hasanabi')})
  await offline.locator('#instrument').filter({hasText:'HASANABI'}).waitFor()
  await page.goto('https://www.twitch.tv/')
  await nav.click()
  await win.waitFor()
  await (await terminal()).locator('#Market').waitFor()
})
