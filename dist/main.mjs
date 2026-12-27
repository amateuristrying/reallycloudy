import {noiseTile} from './assets.mjs?v=2'
import {densityFile} from './volume.mjs?v=2'
import {sky,clamp,lerp} from './sky.mjs'
import {webgl,cached,probes} from './renderer.mjs?v=3'
const $=id=>document.getElementById(id)
const scene=$('scene'),container=$('volume'),skyCanvas=$('sky')
const atmosphere=sky(skyCanvas)
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const touch=matchMedia('(pointer:coarse)').matches
const state={seed:72,yaw:0,x:.834,y:.23,night:0,orb:0,heat:0}
let active=false,night=false,locked=false,renderer,canvas,noticeTimer,animation,queued=0
// Keep a reproducible scene in the URL. Only explicit changes and pinned light
// positions are saved. Pointer movement never floods the browser history.
let bookmarkTimer
function bookmark(){
  if(!window.location || !/^https?:$/.test(window.location.protocol))return
  clearTimeout(bookmarkTimer)
  bookmarkTimer=setTimeout(()=>{
    const params=new URLSearchParams({cloud:String(state.seed)})
    if(state.yaw)params.set('yaw',state.yaw.toFixed(5))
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
  const yaw=Number(params.get('yaw'))
  if(Number.isFinite(yaw))state.yaw=yaw%(2*Math.PI)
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
let skyKey
function draw(){
  queued=0
  state.heat=clamp((state.y-.42)*2.35)*state.orb
  // Turning changes only the volume. Keep the sky and stars intact.
  const key=[state.night,state.orb,state.x,state.y].join(',')
  if(key!==skyKey){atmosphere.paint(state);skyKey=key}
  renderer?.update(state)
  lightNeighbors()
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
  requestAnimationFrame(()=>requestAnimationFrame(()=>{atmosphere.details();skyKey=null;invalidate()}))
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
  resetView()
  neighbors.replaceChildren()
  previews.length=0
}
const neighbors=$('neighbors'),previews=[]
let zoom=100,gesture=null,flight,hideTimer,lightingKey
function prepareNeighbors(){
  // Select other formations from the baked light maps. Only the focused
  // cloud needs a live 3D texture and its own ray-marching passes.
  if(previews.length)return
  const choices=probes.filter(id=>id!==state.seed)
  // A random center gives a new arrangement, stable across zoom changes.
  const offset=state.seed===72?0:state.seed%choices.length
  for(let i=0;i<4;i++){
    const button=document.createElement('button'),image=document.createElement('canvas')
    button.className='neighbor'
    button.setAttribute('aria-label','Focus '+['upper left','upper right','lower left','lower right'][i]+' cloud')
    const item={button,image,seed:choices[(i+offset)%choices.length]}
    item.map=cached(image,()=>button.classList.add('ready'),()=>message('Couldn’t load a nearby cloud'),512)
    button.onclick=e=>{if(e.detail===0)focusCloud(item)}
    button.append(image)
    neighbors.append(button)
    previews.push(item)
  }
}
function lightNeighbors(){
  if(zoom===100)return
  const key=[state.night,state.heat,state.orb,state.x,state.y].join(',')
  if(key===lightingKey)return
  lightingKey=key
  for(const item of previews)item.map.update({...state,seed:item.seed,yaw:0})
}
function setZoom(value){
  if(exporting)return
  const next=clamp(value,50,100)
  if(next===zoom)return
  zoom=next
  $('percent').textContent=zoom+'%'
  $('percent').setAttribute('aria-label',zoom+'% zoom. Reset to 100%')
  $('minus').disabled=zoom===50
  $('plus').disabled=zoom===100
  clearTimeout(hideTimer)
  if(zoom<100){
    prepareNeighbors()
    neighbors.hidden=false
    neighbors.inert=false
    lightNeighbors()
    // Resolve initial positions before beginning the entrance transition.
    if(!scene.classList.contains('wide'))neighbors.firstChild.getBoundingClientRect()
  }else{
    neighbors.inert=true
    hideTimer=setTimeout(()=>{neighbors.hidden=true},reduced.matches?0:400)
  }
  scene.style.setProperty('--zoom',zoom/100)
  scene.classList.toggle('wide',zoom<100)
}
$('minus').onclick=()=>setZoom(zoom-10)
$('plus').onclick=()=>setZoom(zoom+10)
$('percent').onclick=()=>setZoom(100)
function resetView(){
  state.yaw=0
  setZoom(100)
  lightingKey=null
  const duplicate=previews.find(p=>p.seed===state.seed)
  if(duplicate){
    duplicate.seed=probes.find(id=>id!==state.seed && !previews.some(p=>p.seed===id))
    duplicate.button.classList.remove('ready')
  }
  bookmark()
  invalidate()
}
function focusCloud(item){
  if(exporting || zoom===100 || !item.button.classList.contains('ready'))return
  const rect=item.image.getBoundingClientRect(),hero=container.getBoundingClientRect()
  const scale=container.offsetWidth/rect.width
  const x=hero.x+(hero.width-rect.width*scale)/2-rect.x
  const y=hero.y+(hero.height-rect.height*scale)/2-rect.y
  if(document.activeElement===item.button)$('percent').focus()
  if(!reduced.matches){
    flight?.remove()
    const copy=flight=document.createElement('canvas')
    copy.width=item.image.width;copy.height=item.image.height
    copy.getContext('2d').drawImage(item.image,0,0)
    copy.className='flight'
    Object.assign(copy.style,{left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px'})
    scene.append(copy)
    const end='translate('+x+'px,'+y+'px) scale('+scale+')'
    copy.animate([{transform:'none'},{transform:end,opacity:1,offset:.76},{transform:end,opacity:0}],
      {duration:580,easing:'cubic-bezier(.24,.67,.32,1)'}).onfinish=()=>copy.remove()
    container.animate([{opacity:1},{opacity:0,offset:.08},{opacity:0,offset:.62},{opacity:1}],{duration:425})
  }
  state.seed=item.seed
  resetView()
}
function hitCloud(e){
  const {clientX:x,clientY:y}=e
  if(zoom<100){
    for(const item of previews){
      const r=item.image.getBoundingClientRect()
      if(item.button.classList.contains('ready') && item.map.hit((x-r.x)/r.width,(y-r.y)/r.height))return item
    }
  }
  const r=container.getBoundingClientRect()
  const u=(x-r.x)/r.width-.5,v=(y-r.y)/r.height-.5
  if(Math.abs(u)<.47 && v>-.44 && v<.43){
    // Check opacity only on press so hovering never stalls a GPU frame.
    if(e.type==='pointerdown' && (active || zoom<100) && renderer?.hit && !renderer.hit(u+.5,v+.5))return null
    return container
  }
  return null
}
function turn(angle){
  if(renderer?.type!=='volume'){
    message('Rotation needs WebGL 2. Enable hardware acceleration to turn this cloud.')
    return
  }
  state.yaw=angle%(2*Math.PI)
  invalidate()
}
function place(e){
  state.x=clamp(e.clientX/innerWidth);state.y=clamp(e.clientY/innerHeight);invalidate()
}
scene.addEventListener('pointerdown',e=>{
  if(gesture || e.button!==0 || exporting || !e.isPrimary)return
  const hit=hitCloud(e)
  gesture={id:e.pointerId,hit,x:e.clientX,y:e.clientY,yaw:state.yaw,width:container.getBoundingClientRect().width}
  scene.setPointerCapture(e.pointerId)
  if(!hit && active && e.pointerType!=='mouse'){locked=false;place(e);message('')}
})
scene.addEventListener('pointermove',e=>{
  if(exporting)return
  if(!gesture){
    const hit=hitCloud(e)
    scene.dataset.action=hit===container?'turn':hit?'choose':''
    if(active && !locked && e.pointerType!=='touch')place(e)
    return
  }
  if(e.pointerId!==gesture.id)return
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y
  if(Math.hypot(dx,dy)>5)gesture.moved=true
  if(gesture.hit===container && (gesture.turning || Math.abs(dx)>5)){
    gesture.turning=true
    scene.classList.add('turning')
    turn(gesture.yaw+dx*2*Math.PI/gesture.width)
  }else if(!gesture.hit && active && !locked)place(e)
})
function finishGesture(e){
  if(!gesture || gesture.id!==e.pointerId)return
  const {hit,moved,turning}=gesture
  gesture=null
  scene.classList.remove('turning')
  scene.dataset.action=''
  if(turning){bookmark();return}
  if(e.type!=='pointerup' || exporting)return
  if(!moved && hit && zoom<100){
    if(hit===container)setZoom(100)
    else focusCloud(hit)
    return
  }
  if(!active || (hit && moved))return
  locked=e.pointerType!=='mouse' || !locked
  if(e.pointerType==='mouse')message(locked?'Light pinned · Click to move':'',1600)
  place(e)
  bookmark()
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])scene.addEventListener(event,finishGesture)
window.addEventListener('resize',()=>{atmosphere.resize();skyKey=null;invalidate()})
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
  if(e.key==='-' || e.key==='_')setZoom(zoom-10)
  if(e.key==='+' || e.key==='=')setZoom(zoom+10)
  if(e.key==='0')setZoom(100)
  if(!active && !exporting && ['ArrowLeft','ArrowRight'].includes(e.key)){
    turn(state.yaw+(e.key==='ArrowLeft'?-1:1)*Math.PI/12)
    bookmark()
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
    const result=await densityFile(id,tile,p=>message('Preparing 3D volume · '+p+'%',15000),touch?320:384,state.yaw)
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
    while((!renderer?.settled || (!transparent && zoom<100 && previews.some(p=>!p.map.settled)) || container.getAnimations().length || queued || state.night!==+night || state.orb!==+active) && performance.now()-time<7000)await new Promise(resolve=>setTimeout(resolve,50))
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
      if(zoom<100)for(const item of previews){
        const r=item.image.getBoundingClientRect()
        ctx.drawImage(item.image,r.x,r.y,r.width,r.height)
      }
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
