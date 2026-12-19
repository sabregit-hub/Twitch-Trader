export const extensionId='cbgjdmjgokagefbcbnlmpjiapelbokib'
export const callback='https://'+extensionId+'.chromiumapp.org/twitch'
export const backend='http://127.0.0.1:8787'

export const storeId='nkiophgiipichpccejbjepknlfnebaej'
export function allowedExtension(origin:string|null,hosted:boolean){
  return origin==='chrome-extension://'+extensionId || (hosted && origin==='chrome-extension://'+storeId)
}
