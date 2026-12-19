const paths: Record<string,string> = {
  Market:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  Trade:'M5 3v5m0 7v6M3 8h4v7H3zm9-5v3m0 8v7M10 6h4v8h-4zm9-3v8m0 6v4m-2-10h4v6h-4z',
  Portfolio:'M11 3a9 9 0 1 0 10 10H11zM15 2v7h7a8 8 0 0 0-7-7Z',
  Leaderboard:'M7 4H3v3q0 5 6 5M17 4h4v3q0 5-6 5M7 3h10v5q0 7-5 7T7 8ZM12 15v5m-5 1h10',
  up:'M2 17l7-7 4 4 9-9m-7 0h7v7', down:'M2 7l7 7 4-4 9 9m-7 0h7v-7',
  arrow:'m9 6 6 6-6 6'
}
export const icon = (name:string) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`

// Small, original pixel portraits for fictional accounts. Palette and silhouette
// are independent of market movement and remain stable as the list changes.
const palettes = ['54edbb','ff9477','ad9eff','ffabdb','8eb7ec','ffac58','b3a1ff','ff617d','7cd4f5','80a0ff','ffd379','d095ff','f892bd','b5e763','8fe7d4','d69d75','70cbff','fc83c9','ff965b','bd9cff']
const silhouettes = [
 'M2 9V3h2v1h1v1h6V4h1V3h2v9h-2v2H4v-2H2z',
 'M1 6h2v1h1V5h2V4h5v1h2v2h2v4h-2v1H6v-1H4v-1H3v1H1z',
 'M2 4h2v1h2V4h4v1h2V4h2v7h-2v2h-2v1H6v-1H4v-2H2z',
 'M4 7V1h2v1h1v4h2V2h1V1h2v6h2v5h-2v2H4v-2H2V7z',
 'M3 14V6h1V4h2V3h4v1h2v2h1v8h-2v-2H9v2H7v-2H5v2z',
 'M1 4h3v1h1v1h6V5h1V4h3v6h-2v2h-2v1h-1v1H6v-1H5v-1H3v-2H1z',
 'M7 2h2v3h3v1h2v2h1v3h-1v2H2v-2H1V8h1V6h2V5h3z',
 'M1 5h2V3h3v2h4V3h3v2h2v4h-2v3h-2v2H5v-2H3V9H1z'
]
export function avatar(i:number) {
  const color = '#' + palettes[i%20], shape = silhouettes[i%8]
  const eyes = i%4===2 ? 'M3 7h4v4H3zm6 0h4v4H9z' : 'M4 7h2v3H4zm6 0h2v3h-2z'
  return `<svg aria-hidden="true" class="avatar" viewBox="0 0 16 16" shape-rendering="crispEdges" style="background:${color}30">
    <path fill="#090c18" d="${shape}" stroke="#090c18" stroke-width="1.4"/>
    <path fill="${color}" d="${shape}"/><path d="M5 6h6v1H5z" fill="white" opacity=".35"/>
    <path d="${eyes}" fill="#171529"/><path d="M4 7h1v1H4zm6 0h1v1h-1z" fill="white"/>
    <path fill="${i%3===1?'#ff446c':'#fff'}" d="${i%3===0?'M6 10h4v2H6z':'M7 10h2v1H7z'}"/>
    ${i>7?'<path d="M5 4h6v2H5zM6 3h4v1H6z" fill="#fff6c9"/>':''}</svg>`
}
export function spark(points:number[], key:string, large=false) {
  if (points.length < 2) return '—'
  const min = Math.min(...points), range = Math.max(...points)-min
  const line = points.map((p,i) => (i*200/(points.length-1)).toFixed(1)+','+(range?52-46*(p-min)/range:30).toFixed(1)).join(' ')
  return `<svg aria-hidden="true" class="spark" viewBox="0 0 200 60" preserveAspectRatio="none">
    <defs><linearGradient id="${key}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity="${large?.26:.17}"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    <polygon fill="url(#${key})" points="0,60 ${line} 200,60"/>
    <polyline points="${line}" vector-effect="non-scaling-stroke" stroke="currentColor" stroke-width="${large?2.25:1.6}" stroke-linejoin="round" fill="none"/></svg>`
}
