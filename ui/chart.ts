type Bar = { time:number, open:number, high:number, low:number, close:number, buy:boolean, sell:boolean,pictures:string[] }
const clock=(seconds:number)=>new Date(seconds*1000).toISOString().slice(11,19)
const clamp=(x:number,max:number)=>Math.max(0,Math.min(x,max))

export function createChart(host:HTMLElement, inspect:(bar?:Bar)=>void,timeline:HTMLInputElement) {
  const canvas=document.createElement('canvas')
  canvas.setAttribute('aria-label','Candlestick price history in TBucks, UTC')
  host.append(canvas)
  const ctx=canvas.getContext('2d')!
  let bars:Bar[]=[], count=0, offset=0, log=false, cursor=true
  let pointer:{x:number,y:number}|undefined, drag:{x:number,offset:number}|undefined
  let step=1
  const images=new Map<string,HTMLImageElement>()
  function photo(url:string,px:number,py:number){
    let img=images.get(url)
    if(!img){
      img=new Image()
      img.referrerPolicy='no-referrer'
      img.onload=render
      images.set(url,img)
      img.src=url
    }
    if(!img.complete||!img.naturalWidth)return
    ctx.save()
    ctx.beginPath();ctx.arc(px,py,10,0,Math.PI*2)
    ctx.strokeStyle='#32e4b6';ctx.lineWidth=3;ctx.stroke();ctx.clip()
    ctx.drawImage(img,px-10,py-10,20,20)
    ctx.restore()
  }
  timeline.oninput=()=>{offset=Number(timeline.max)-Number(timeline.value);render()}
  function render(){
    const w=host.clientWidth,h=host.clientHeight,dpr=devicePixelRatio
    if(!w||!h) return
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr)
      canvas.height=Math.round(h*dpr)
    }
    ctx.setTransform(dpr,0,0,dpr,0,0)
    ctx.clearRect(0,0,w,h)
    if(!bars.length) return
    ctx.font='11px Inter, sans-serif'
    ctx.textBaseline='middle'
    const right=w-Math.max(62,Math.ceil(ctx.measureText(bars.at(-1)!.close.toFixed(2)).width)+14)
    const bottom=h-25
    if(right<20||bottom<90) return
    const n=Math.min(count||bars.length,bars.length)
    offset=clamp(offset,bars.length-n)
    timeline.max=String(bars.length-n)
    timeline.value=String(bars.length-n-offset)
    timeline.disabled=bars.length===n
    const end=bars.length-offset, visible=bars.slice(end-n,end)
    step=(right-12)/n
    const x=(i:number)=>Math.round((i+.5)*step)+.5
    const scale=(v:number)=>log?Math.log(v):v
    const low=scale(Math.min(...visible.map(b=>b.low)))
    const high=scale(Math.max(...visible.map(b=>b.high)))
    const span=Math.max(high-low,log?.0001:.01)
    const mid=(high+low)/2
    const unit=span/(bottom-92)
    const y=(price:number)=>bottom/2+12+(mid-scale(price))/unit
    function price(row:number){
      const v=mid+(bottom/2+12-row)*unit
      return (log?Math.exp(v):v).toFixed(2)
    }
    function line(a:number,b:number,c:number,d:number,color:string){
      ctx.strokeStyle=color
      ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke()
    }
    ctx.fillStyle='#a7abba'
    ctx.textAlign='center'
    const stride=Math.max(1,Math.ceil(84/step))
    for(let i=0;i<n;i++){
      const px=x(i)
      if((end-n+i)%stride||px<28||px>right-28) continue
      line(px,0,px,bottom,'#222429')
      ctx.fillText(clock(visible[i].time),px,bottom+13)
    }
    const axis=(right+w)/2
    for(let row=36.5;row<bottom-5;row+=48){
      line(0,row,right,row,'#222429')
      ctx.fillText(price(row),axis,row)
    }
    line(right+.5,0,right+.5,bottom,'#303239')
    line(0,bottom+.5,right,bottom+.5,'#303239')
    const width=Math.max(1,Math.min(25,2*Math.floor(step*.36)+1))
    const color=(b:Bar)=>b.close>=b.open?'#00ad8b':'#ec264c'
    visible.forEach((b,i)=>{
      const px=x(i),a=y(b.open),z=y(b.close)
      line(px,y(b.high),px,y(b.low),color(b))
      ctx.fillStyle=color(b)
      ctx.fillRect(px-width/2,Math.min(a,z),width,Math.max(1,Math.abs(z-a)))
      for(const buy of [true,false]){
        if(!(buy?b.buy:b.sell)) continue
        const py=buy?y(b.low)+13:y(b.high)-13
        ctx.fillStyle=buy?'#32e4b6':'#ff416c'
        ctx.beginPath();ctx.arc(px,py,step<15?3:8,0,2*Math.PI);ctx.fill()
        if(step>=15){ctx.fillStyle='#101114';ctx.fillText(buy?'B':'S',px,py)}
        if(buy)b.pictures.slice(0,3).reverse().forEach((url,k)=>photo(url,Math.min(right-12,Math.max(12,px+k*13)),Math.min(bottom-12,py+2)))
      }
    })
    function label(text:string,cx:number,cy:number,size:number,bg:string){
      ctx.fillStyle=bg;ctx.fillRect(cx-size/2,cy-9,size,18)
      ctx.fillStyle='#fff';ctx.fillText(text,cx,cy)
    }
    const last=bars.at(-1)!,py=y(last.close)
    if(py>=9&&py<bottom-9){
      ctx.setLineDash([2,3])
      line(0,py,right,py,color(last))
      label(last.close.toFixed(2),axis,py,w-right,color(last))
    }
    if(pointer&&cursor&&pointer.x<right&&pointer.y<bottom){
      const i=clamp(Math.floor(pointer.x/step),n-1),px=x(i),row=pointer.y
      ctx.setLineDash([4,4])
      line(px,0,px,bottom,'#888c99');line(0,row,right,row,'#888c99')
      label(clock(visible[i].time),Math.max(32,px),bottom+12,62,'#404554')
      label(price(row),axis,Math.max(9,row),w-right,'#404554')
      inspect(visible[i])
    } else inspect(last)
    ctx.setLineDash([])
  }
  function zoom(factor:number){
    count=Math.min(bars.length,Math.max(5,Math.round((count||bars.length)/factor)))
    render()
  }
  canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.2:1/1.2)}
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId)
    drag={x:e.offsetX,offset}
  }
  canvas.onpointermove=e=>{
    pointer={x:e.offsetX,y:e.offsetY}
    if(drag) offset=drag.offset+Math.round((e.offsetX-drag.x)/step)
    render()
  }
  canvas.onlostpointercapture=()=>{drag=undefined}
  canvas.onpointerleave=()=>{pointer=undefined;render()}
  new ResizeObserver(render).observe(host)
  return {
    zoom,
    fit(){count=offset=0;render()},
    log(on:boolean){log=on;render()},
    cursor(on:boolean){cursor=on;render()},
    update(data:Bar[],reset:boolean){
      if(reset){
        count=72;offset=0;pointer=undefined;images.clear()
      }else if(offset && bars.length){
        const endTime=bars[bars.length-offset-1]?.time
        const end=data.findIndex(b=>b.time===endTime)
        if(end>=0)offset=data.length-end-1
      }
      for(const url of images.keys())if(!data.some(b=>b.pictures.includes(url)))images.delete(url)
      bars=data
      render()
    }
  }
}
