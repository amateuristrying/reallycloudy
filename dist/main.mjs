import {noiseTile} from './assets.mjs'
import {densityFile} from './volume.mjs'
import {sky,clamp,lerp} from './sky.mjs'
import {webgl,cached,probes} from './renderer.mjs'
const $=id=>document.getElementById(id)
const scene=$('scene'),container=$('volume'),skyCanvas=$('sky')
const atmosphere=sky(skyCanvas)
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const touch=matchMedia('(pointer:coarse)').matches
const state={seed:72,x:.834,y:.23,night:0,orb:0,heat:0}
let active=false,night=false,locked=false,renderer,canvas,noticeTimer,animation,queued=0
// Keep a reproducible scene in the URL. Only explicit changes and pinned light
// positions are saved. Pointer movement never floods the browser history.
let bookmarkTimer
function bookmark(){
  if(!window.location || !/^https?:$/.test(window.location.protocol))return
  clearTimeout(bookmarkTimer)
  bookmarkTimer=setTimeout(()=>{
    const params=new URLSearchParams({cloud:String(state.seed)})
    if(night)params.set('night','1')
    if(active && (locked || touch))params.set('light',state.x.toFixed(4)+','+state.y.toFixed(4))
    try{window.history.replaceState(null,'','#'+params)}catch{}
  },90)
}
function restore(){
  const params=new URLSearchParams(window.location?.hash.slice(1))
  const id=params.get('cloud')
  if(!/^\d{1,10}$/.test(id) || Number(id)>0xffffffff)return
  state.seed=Number(id)
  if(params.get('night')==='1'){
    mode(true)
    state.night=1
  }
  const light=params.get('light')?.split(',').map(Number)
  if(light?.length===2 && light.every(v=>Number.isFinite(v)&&v>=0&&v<=1)){
    ;[state.x,state.y]=light
    state.orb=1
    active=locked=true
    document.body.classList.toggle('active',true)
    $('celestials').setAttribute('aria-pressed',true)
  }
  cancelAnimationFrame(animation)
}
function message(text,ms=2400){
  const el=$('notice')
  clearTimeout(noticeTimer)
  el.textContent=text;el.classList.toggle('show',!!text)
  noticeTimer=setTimeout(()=>el.classList.remove('show'),ms)
}
function draw(){
  queued=0
  state.heat=clamp((state.y-.42)*2.35)*state.orb
  atmosphere.paint(state)
  renderer?.update(state)
}
function invalidate(){if(!queued)queued=requestAnimationFrame(draw)}
function reveal(){
  if(canvas.parentNode===container)return
  const previous=container.lastElementChild
  container.appendChild(canvas)
  if(reduced.matches){previous?.remove();return}
  const fade={duration:350,easing:'ease-out',fill:'both'}
  if(previous)previous.animate([{opacity:1},{opacity:0}],fade).onfinish=()=>previous.remove()
  canvas.animate([{opacity:0},{opacity:1}],fade)
}
function fallback(){
  if(renderer?.type==='cached'){message('Cloud unavailable. Try reloading the page.');return}
  if(!probes.includes(state.seed)){
    state.seed=72
    message('This device needs WebGL 2 to open that cloud. Showing a preview instead.',4500)
  }
  canvas=document.createElement('canvas')
  renderer=cached(canvas,reveal,fallback)
  draw()
}
async function start(){
  draw()
  requestAnimationFrame(()=>requestAnimationFrame(()=>{atmosphere.details();invalidate()}))
  canvas=document.createElement('canvas')
  try{
    renderer=await webgl(canvas,reveal,fallback)
    draw()
  }catch(error){
    console.info('Light-map mode:',error.message)
    fallback()
  }
}
function transition(){
  cancelAnimationFrame(animation)
  const t0=performance.now(),beginNight=state.night,beginOrb=state.orb
  const duration=reduced.matches?0:560
  const tick=t=>{
    const f=duration?clamp((t-t0)/duration):1
    const k=f*f*(3-2*f)
    state.night=lerp(beginNight,+night,k)
    state.orb=lerp(beginOrb,+active,k)
    invalidate()
    if(f<1)animation=requestAnimationFrame(tick)
  }
  tick(t0)
}
function mode(dark){
  if(night===dark)return
  night=dark
  document.body.classList.toggle('night',dark)
  $('night').setAttribute('aria-pressed',dark)
  $('day').setAttribute('aria-pressed',!dark)
  scene.setAttribute('aria-label',dark?'A moonlit cumulus cloud in a starry sky':'A sunlit cumulus cloud floating in a blue sky')
  document.querySelector('[name="theme-color"]').content=dark?'#040a1d':'#205993'
  transition()
  bookmark()
}
function toggle(){
  active=!active;locked=false
  document.body.classList.toggle('active',active)
  $('celestials').setAttribute('aria-pressed',active)
  message(active?(touch?'Drag across the sky to move the light':'Move to light the cloud · Click to pin'):'',3000)
  transition()
  bookmark()
}
function shuffle(){
  // Keep the last view on screen while a new shape is being computed.
  if(exporting)return
  if(renderer?.type==='volume'){
    const number=crypto.getRandomValues(new Uint32Array(1))[0]
    state.seed=number===state.seed?(number+1)>>>0:number
  }else{
    const choices=probes.filter(seed=>seed!==state.seed)
    state.seed=choices[Math.floor(Math.random()*choices.length)]
  }
  if(!reduced.matches){
    $('random').querySelector('svg').animate([{transform:'rotate(0)'},{transform:'rotate(180deg)'}],{duration:350,easing:'ease-out'})
    if(canvas?.parentNode===container)canvas.animate([{opacity:1,filter:'blur(0)'},{opacity:.47,filter:'blur(7px)',offset:.34},{opacity:1,filter:'blur(0)'}],{duration:470,easing:'ease-out'})
  }
  bookmark()
  invalidate()
}
function place(e){
  state.x=clamp(e.clientX/innerWidth);state.y=clamp(e.clientY/innerHeight);invalidate()
}
scene.addEventListener('pointermove',e=>{
  if(active && !locked)place(e)
})
scene.addEventListener('pointerdown',e=>{
  if(!active || e.button!==0)return
  if(e.pointerType==='mouse'){
    locked=!locked
    message(locked?'Light pinned · Click to move':'',1600)
  }else{
    scene.setPointerCapture(e.pointerId);locked=false
    message('')
  }
  place(e)
  if(e.pointerType==='mouse')bookmark()
})
scene.addEventListener('pointerup',e=>{
  if(!active || e.pointerType==='mouse')return
  place(e)
  locked=true
  bookmark()
})
window.addEventListener('resize',()=>{atmosphere.resize();invalidate()})
$('random').onclick=shuffle
$('night').onclick=()=>mode(true)
$('day').onclick=()=>mode(false)
$('celestials').onclick=toggle
function menu(open){
  $('exports').hidden=!open
  $('download').setAttribute('aria-expanded',open)
}
$('download').onclick=()=>menu($('exports').hidden)
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.actions'))menu(false)})
document.addEventListener('focusin',e=>{if(!e.target.closest('.actions'))menu(false)})
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return
  if(e.key==='Escape'){
    if(!$('exports').hidden){menu(false);$('download').focus()}
    else if(active)toggle()
    return
  }
  if(!e.repeat){
    const actions={r:shuffle,d:()=>mode(false),n:()=>mode(true),c:toggle}
    actions[e.key.toLowerCase()]?.()
  }
  if(active && e.key.startsWith('Arrow')){
    e.preventDefault()
    const delta=e.shiftKey ? .075 : .015
    state.x=clamp(state.x+delta*((e.key==='ArrowRight')-(e.key==='ArrowLeft')))
    state.y=clamp(state.y+delta*((e.key==='ArrowDown')-(e.key==='ArrowUp')))
    locked=true;bookmark();invalidate()
  }
})
let exporting=false
function download(blob,name){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob);link.download=name
  document.body.append(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
async function saveVolume(){
  menu(false)
  if(exporting)return
  exporting=true
  const id=state.seed
  try{
    message('Preparing 3D volume…',15000)
    const tile=await noiseTile()
    const result=await densityFile(id,tile,p=>message('Preparing 3D volume · '+p+'%',15000),touch?320:384)
    download(new Blob([result],{type:'application/octet-stream'}),'reallycloudy-'+id+'.vdb')
    message('3D volume ready',1500)
  }catch(error){message('Couldn’t save the volume. Try again in a moment.')}
  finally{exporting=false}
}
async function save(transparent){
  menu(false)
  if(exporting)return
  exporting=true
  try{
    message('Preparing PNG…',8000)
    if(active){locked=true;bookmark()}
    const time=performance.now()
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    while((!renderer?.settled || queued || state.night!==+night || state.orb!==+active) && performance.now()-time<7000)await new Promise(resolve=>setTimeout(resolve,50))
    const image=container.lastElementChild
    if(!renderer?.settled || !image || !image.width)throw Error('Cloud still loading')
    const target=document.createElement('canvas')
    if(transparent){
      target.width=image.naturalWidth||image.width;target.height=image.naturalHeight||image.height
      target.getContext('2d').drawImage(image,0,0)
    }else{
      const {x,y,width,height}=container.getBoundingClientRect()
      target.width=skyCanvas.width;target.height=skyCanvas.height
      const ctx=target.getContext('2d')
      ctx.drawImage(skyCanvas,0,0);ctx.scale(target.width/innerWidth,target.height/innerHeight)
      ctx.drawImage(image,x,y,width,height)
    }
    const png=await new Promise(resolve=>target.toBlob(resolve,'image/png'))
    if(!png)throw Error('PNG unavailable')
    download(png,'reallycloudy-'+state.seed+'-'+(transparent?'cloud':'sky')+'.png')
    message(active&&!touch?'Light pinned · Click the sky to move':'',1800)

  }catch(err){message('Couldn’t save this cloud. Try again in a moment.')}
  finally{exporting=false}
}
$('vdb').onclick=saveVolume
$('full').onclick=()=>save(false)
$('clear').onclick=()=>save(true)
restore()
start()
