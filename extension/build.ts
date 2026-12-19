import { buildSync } from 'esbuild'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { preview } from '../local.ts'

const store=process.argv.includes('--store')
const beta=store||process.argv.includes('--beta')
const endpoint='https://twitch-trader-beta.trader-c10d4f26.workers.dev'
const out=resolve(store?'store/package':beta?'beta-extension':'chrome-extension')
mkdirSync(out,{recursive:true})
const assets=preview()
const files:Record<string,string>={
  'manifest.json':readFileSync('extension/manifest.json','utf8'),
  'index.html':assets.html.replace('href="/licenses"', 'href="/licenses.txt"'),
  'app.js':assets.js, 'style.css':assets.css, 'licenses.txt':assets.licenses
}
for(const entry of ['content','background']) {
  files[entry+'.js']=buildSync({entryPoints:['extension/'+entry+'.ts'],bundle:true,write:false,
    format:'iife',target:'chrome120',minify:true}).outputFiles[0].text
}
if(beta){
  const manifest=JSON.parse(files['manifest.json'])
  manifest.name='Twitch Trader — Private Beta'
  manifest.description='Invite-only virtual streamer market. Includes simulated traders. No cash value.'
  manifest.version='0.7.1'
  if(store){
    delete manifest.key
    manifest.version='0.7.2'
    manifest.description='Invite-only virtual trading game for Twitch viewers. Simulated traders, fictional currency and no cash value. Unofficial.'
    manifest.icons=Object.fromEntries([16,32,48,128].map(size=>[size,'icon'+size+'.png']))
  }
  manifest.host_permissions=[endpoint+'/*']
  manifest.content_security_policy.extension_pages="script-src 'self'; object-src 'none'; connect-src "+endpoint+' '+endpoint.replace('https:','wss:')+"; base-uri 'none'"
  files['manifest.json']=JSON.stringify(manifest,null,2)
  files['index.html']=files['index.html'].replace('Local market','Private beta')
  for(const file of ['app.js','background.js']){
    files[file]=files[file].replaceAll('http://127.0.0.1:8787',endpoint)
    if(!files[file].includes(endpoint)||files[file].includes('127.0.0.1')) throw Error('Incorrect beta endpoint')
  }
}
for(const [name,contents] of Object.entries(files)) writeFileSync(resolve(out,name),contents)
const icons=store?[16,32,48,128].map(n=>'icon'+n+'.png'):[]
for(const icon of icons)writeFileSync(resolve(out,icon),readFileSync(resolve('extension',icon)))
const zip=resolve(store?'store/Upload.zip':beta?'Twitch-Trader-Beta.zip':'Twitch-Trader.zip')
if(process.platform==='win32') execFileSync('tar.exe',['-a','-cf',zip,...Object.keys(files),...icons],{cwd:out,windowsHide:true})
else execFileSync('zip',['-q',zip,...Object.keys(files),...icons],{cwd:out})
console.log('Built',out,zip)
