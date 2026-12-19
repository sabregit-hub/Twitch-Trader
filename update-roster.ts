import { rankings } from './roster.ts'
import { mkdirSync, writeFileSync, renameSync } from 'node:fs'

export async function updateRoster() {
  const top=await rankings()
  mkdirSync('.local',{recursive:true})
  const tmp='.local/roster-'+process.pid+'.tmp'
  writeFileSync(tmp,JSON.stringify({at:Date.now(),top}))
  renameSync(tmp,'.local/roster.json')
  return top
}
if(import.meta.main) console.table(await updateRoster())
