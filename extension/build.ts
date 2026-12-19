import { buildSync } from 'esbuild'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { preview } from '../local.ts'

const out=resolve('chrome-extension')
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
for(const [name,contents] of Object.entries(files)) writeFileSync(resolve(out,name),contents)
const zip=resolve('Twitch-Trader.zip')
if(process.platform==='win32') execFileSync('tar.exe',['-a','-cf',zip,...Object.keys(files)],{cwd:out,windowsHide:true})
else execFileSync('zip',['-q',zip,...Object.keys(files)],{cwd:out})
console.log('Built',out,zip)
