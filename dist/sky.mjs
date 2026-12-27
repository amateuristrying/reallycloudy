export const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v))
export const lerp=(a,b,t)=>a+(b-a)*t
function rng(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
function makeCanvas(w,h){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c
}
function valueNoise(){
  const rand=rng(26)
  const grid=Float32Array.from({length:65536},()=>rand())
  return (x,y)=>{
    const u=Math.floor(x),v=Math.floor(y)
    x-=u;y-=v
    x=x*x*(3-2*x);y=y*y*(3-2*y)
    const a=u&255,b=(u+1)&255,c=(v&255)<<8,d=((v+1)&255)<<8
    return lerp(lerp(grid[a+c],grid[b+c],x),lerp(grid[a+d],grid[b+d],x),y)
  }
}
// Wisps well behind the main formation. Cache their coverage, so moving
// the light only changes the sky gradients and the incident radiance.
function cirrusLayer(){
  const w=1440,h=720, canvas=makeCanvas(w,h),ctx=canvas.getContext('2d')
  const img=ctx.createImageData(w,h), pixels=img.data, noise=valueNoise(),rand=rng(11)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=i/w,v=j/h,x=u-.5
    const y=v-.2*x*x-.037*noise(5*u,5*v)
    let n=0,amp=.44
    for(let f=1;f<100;f*=2.07){
      n+=amp*noise(7.52+5*u*f,(y+.096)*27*f)
      amp*=.578
    }
    const mask=clamp(.63-v*1.35)*.08+clamp((v-.55)*3.8)*(.24+1.22*x*x)+clamp(3*Math.abs(x)-1)*.26
    const k=4*(j*w+i)
    pixels[k]=pixels[k+1]=pixels[k+2]=255
    pixels[k+3]=255*mask*clamp((n-.473)*1.4)**1.45+rand()*4
  }
  ctx.putImageData(img,0,0)
  return canvas
}
function starField(w,h){
  const canvas=makeCanvas(w,h),g=canvas.getContext('2d'),rand=rng(86123)
  for(let i=0;i<Math.round(w*h/1820);i++){
    const x=rand()*w,y=rand()*h,r=.47+Math.pow(rand(),6)*1.01
    const strength=(.4+rand()*.58)*(1-(y/h)**2)
    g.fillStyle='rgba(225,237,255,'+strength+')'
    g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()
    if (r>1.27) glow(g,x,y,r*6,[[0,[198,227,255,strength*.14]],[1,[189,221,255,0]]])
  }
  return canvas
}
function color(c){return 'rgba('+c.join(',')+')'}
function mix(a,b,t){return a.map((v,i)=>Math.round(lerp(v,b[i],t)))}
function glow(g,x,y,r,stops){
  const gradient=g.createRadialGradient(x,y,0,x,y,r)
  for(const [pos,col] of stops)gradient.addColorStop(pos,color(col))
  g.fillStyle=gradient;g.fillRect(x-r,y-r,2*r,2*r)
}
function moon(){
  const c=makeCanvas(256,256),g=c.getContext('2d'),noise=valueNoise(),rand=rng(71)
  const pixels=g.createImageData(256,256)
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const r=Math.hypot(x-128,y-128)/127
    if(r>1) continue
    const i=(y*256+x)*4
    let k=0,a=.48
    for(let f=.023;f<1;f*=2){k+=a*noise(x*f+7,y*f+32);a*=.59}
    const shade=clamp((k-.39)*3)*45+r**5*25+rand()*9
    pixels.data.set([253-shade,255-shade,255-shade*.7,255*clamp(115*(1-r))],i)
  }
  g.putImageData(pixels,0,0)
  return c
}
export function sky(canvas){
  const ctx=canvas.getContext('2d',{alpha:false})
  let haze,stars,luna
  function resize(){
    const scale=Math.min(devicePixelRatio,2,2800/Math.max(innerWidth,innerHeight))
    canvas.width=Math.round(innerWidth*scale);canvas.height=Math.round(innerHeight*scale)
    stars=null
  }
  function paint(state){
    const {night,orb,x,y,heat}=state
    const w=canvas.width,h=canvas.height,s=Math.min(w,h),px=x*w,py=y*h
    const gradient=ctx.createLinearGradient(0,0,0,h)
    const stops=[
      [0,[25,78,139],[46,67,111],[4,10,29]],
      [.28,[47,114,180],[104,112,147],[10,24,54]],
      [.55,[89,153,208],[206,152,146],[23,45,83]],
      [.78,[142,188,222],[255,186,132],[39,68,111]],
      [.93,[181,211,231],[244,196,161],[67,87,132]],
      [1,[204,222,233],[198,161,154],[84,96,132]]
    ]
    for(const [t,d,e,n] of stops)gradient.addColorStop(t,'rgb('+mix(mix(d,e,heat),n,night).join(',')+')')
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h)
    if(night>.001){
      stars??=starField(w,h)
      ctx.globalAlpha=night;ctx.drawImage(stars,0,0);ctx.globalAlpha=1
    }
    // Long optical path at low elevations gives a copper horizon.
    glow(ctx,lerp(w*.91,px,orb),lerp(h*.36,py,orb),Math.max(w,h)*.94,[
      [0,[255,239,203,(.135+.18*orb)*(1-night)]],[.66,[255,248,230,.025*(1-night)]],[1,[255,255,255,0]]
    ])
    if(orb>.001){
      const r=s*(.026+.01*night+.006*heat)
      const tint=mix(mix([255,245,212],[255,172,88],heat),[133,185,255],night)
      glow(ctx,px,py,r*18,[[0,[...tint,orb*.96]],[.079,[...tint,orb*.58]],[.22,[...tint,orb*.19]],[.5,[...tint,orb*.062]],[1,[...tint,0]]])
      glow(ctx,px,py,r*2.95,[[0,[255,255,255,orb]],[.3,[255,255,245,orb*.74]],[.48,[...tint,orb*.23]],[1,[...tint,0]]])
      ctx.globalAlpha=orb
      ctx.fillStyle='#fffff3';ctx.beginPath();ctx.arc(px,py,r*.984,0,Math.PI*2);ctx.fill()
      if(night>.001){
        luna??=moon();ctx.globalAlpha=night*orb;ctx.drawImage(luna,px-r,py-r,2*r,2*r)
      }
      ctx.globalAlpha=1
    }
    if(haze){
      ctx.globalAlpha=.91-.66*night
      ctx.drawImage(haze,0,0,w,h);ctx.globalAlpha=1
    }
  }
  resize()
  return {paint,resize,details(){haze=cirrusLayer()}}
}
