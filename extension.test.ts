import { script as twitchFixture,providerScript } from './twitch.fixture.ts'
declare const chrome:{identity:{getRedirectURL(path:string):string}}

import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdtempSync, rmSync, cpSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve,join } from 'node:path'
import { tmpdir } from 'node:os'
import { start, checkFeed } from './local.ts'
import { extensionId, callback } from './extension/config.ts'
import { fallback } from './roster.ts'

// Isolate browser fixtures from a developer's active OAuth session on port 8787.
function testPackage(dir:string,port:string){
  const path=join(dir,'extension')
  cpSync(resolve('chrome-extension'),path,{recursive:true})
  for(const file of ['manifest.json','app.js','background.js']){
    const target=join(path,file)
    writeFileSync(target,readFileSync(target,'utf8').replaceAll('127.0.0.1:8787','127.0.0.1:'+port))
  }
  return path
}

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
  const server=start({Luna:'fixture',Moss:'other'},join(dir,'db'),false,0,undefined,undefined,true,fallback)
  const path=testPackage(dir,(await server.ready).port)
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
  await f.locator('#ohlc').filter({hasText:'10s'}).waitFor()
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
  let c=await pos()
  assert.ok(c.width<b.width-70 && c.height<b.height-30)
  for(const [x,y] of [[0,.5],[1,.5],[.5,0],[.5,1],[0,0],[1,0],[0,1],[1,1]]){
    const dx=(x-.5)*20,dy=(y-.5)*20
    await drag(c.x+3+x*(c.width-6),c.y+3+y*(c.height-6),dx,dy)
    const next=await pos()
    assert.deepEqual(next,{x:c.x+Math.min(0,dx),y:c.y+Math.min(0,dy),
      width:c.width+Math.abs(dx),height:c.height+Math.abs(dy)})
    c=next
  }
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
test('MV3 Twitch sign-in and ranked Helix feed with simulated provider', {timeout:30000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'trader-auth-'))
  const roster=Array.from({length:20},(_,i)=>'u'+(123+i))
  const server=start({},join(dir,'db'),false,0,'globalThis.fixtureStart='+Date.now()+';\n'+twitchFixture,
    {client:'test-client',secret:'fixture-secret',redirect:callback},false,roster)
  let close=async()=>{}
  t.after(async()=>{await close();await server.dispose();rmSync(dir,{recursive:true,force:true,maxRetries:4})})
  assert.deepEqual(await checkFeed(server),{count:20,live:1})
  const path=testPackage(dir,(await server.ready).port)
  const browser=await chromium.launchPersistentContext(join(dir,'browser'),{
    channel:'chromium',headless:true,args:['--disable-extensions-except='+path,'--load-extension='+path]
  })
  close=()=>browser.close()
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror',e=>t.diagnostic(e.message))
  await page.route('https://www.twitch.tv/**',r=>r.fulfill({contentType:'text/html',body:fixture}))
  await page.goto('https://www.twitch.tv/u123')
  await page.locator('[data-tt-entry=nav]').click()
  const match=()=>page.frames().find(f=>f.url().startsWith('chrome-extension://'+extensionId))
  const frame=match()??await page.waitForEvent('framenavigated',f=>f.url().startsWith('chrome-extension://'+extensionId))
  const connect=frame.getByRole('button',{name:'Connect Twitch Account'})
  await connect.waitFor()
  assert.equal(await frame.evaluate(()=>chrome.identity.getRedirectURL('twitch')),callback)
  // Only replace the interactive provider popup. The packaged frame, Worker and socket are real.
  await frame.evaluate(()=>{
    Object.defineProperty(chrome.identity,'launchWebAuthFlow',{value:async({url}:{url:string})=>{
      const q=new URL(url).searchParams
      if(q.get('client_id')!=='test-client'||q.get('scope')!=='') throw Error('Unexpected authorization request')
      return q.get('redirect_uri')+'?code=mock&state='+q.get('state')
    }})
  })
  await connect.click()
  await frame.locator('#me').filter({hasText:'tester'}).waitFor()
  await frame.locator('#instrument').filter({hasText:'u123'}).waitFor()
  await frame.locator('#ohlc').filter({hasText:'T123'}).waitFor()
  assert.equal(await frame.locator('#sim').isVisible(),false)
  await frame.locator('#submit:enabled').click()
  await frame.locator('#feedback').filter({hasText:'Bought'}).waitFor()
  await frame.getByRole('button',{name:'Portfolio',exact:true}).click()
  await frame.locator('#erase').click()
  const confirm=frame.getByRole('button',{name:'Delete permanently'})
  assert.ok(await confirm.isDisabled())
  await frame.getByRole('button',{name:'Cancel',exact:true}).click()
  await frame.locator('#erase').click()
  await frame.locator('dialog input').fill('DELETE')
  await confirm.click()
  await connect.waitFor()
})

test('MV3 reviewer can trade without Twitch and end the simulated session',{timeout:30000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'trader-review-'))
  const fixtureConfig=JSON.stringify({client:'c'.repeat(30),secret:'s'.repeat(30),ids:['777']})
  const script='globalThis.fixtureStart='+Date.now()+';globalThis.betaTest=true;\n'+providerScript(true)
  const server=start({fixture:fixtureConfig,testStore:'chrome'},join(dir,'db'),false,0,script)
  t.after(async()=>{await server.dispose();rmSync(dir,{recursive:true,force:true,maxRetries:4})})
  const path=testPackage(dir,(await server.ready).port)
  const browser=await chromium.launchPersistentContext(join(dir,'browser'),{
    channel:'chromium',headless:true,args:['--disable-extensions-except='+path,'--load-extension='+path]
  })
  try{
    const page=await browser.newPage()
    page.setDefaultTimeout(6500)
    page.on('pageerror',e=>t.diagnostic(e.message))
    await page.route('https://www.twitch.tv/**',r=>r.fulfill({contentType:'text/html',body:fixture}))
    await page.goto('https://www.twitch.tv/directory')
    await page.locator('[data-tt-entry=nav]').click()
    const match=(f:{url():string})=>f.url().startsWith('chrome-extension://'+extensionId)
    const frame=page.frames().find(match)??await page.waitForEvent('framenavigated',match)
    await frame.getByRole('button',{name:'Try demo'}).click()
    await frame.locator('#sim').filter({hasText:'DEMO'}).waitFor()
    await frame.locator('#stocks button').first().click()
    await frame.locator('#submit:enabled').click()
    await frame.locator('#feedback').filter({hasText:'Bought'}).waitFor()
    await frame.getByRole('button',{name:'Portfolio',exact:true}).click()
    await frame.locator('#erase').click()
    await frame.locator('dialog .danger').click()
    await frame.getByRole('button',{name:'Try demo'}).waitFor()
  }finally{await browser.close()}
})
