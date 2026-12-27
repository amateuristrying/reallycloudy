// Ambient sound: on by default, toggled by the speaker button or the M key.
// Web Audio loops the clip without the gap an <audio loop> element leaves.
// Browsers block audible autoplay until the visitor interacts with the page,
// so if the context starts suspended we resume it on the first tap, click or key.
const LEVEL=.07,FADE_IN=1.2,FADE_OUT=.4

const button=document.getElementById('sound')
const ctx=new (window.AudioContext||window.webkitAudioContext)()
const gain=ctx.createGain()
gain.gain.value=0
gain.connect(ctx.destination)

let on=true,ready=false,sleep=0

fetch('ambience.m4a?v=1')
  .then(r=>r.arrayBuffer())
  .then(data=>ctx.decodeAudioData(data))
  .then(buffer=>{
    const source=ctx.createBufferSource()
    source.buffer=buffer
    source.loop=true
    source.connect(gain)
    source.start()
    ready=true
    sync()
  })
  .catch(err=>console.warn('reallycloudy: ambient sound unavailable',err))

const audible=()=>on&&ready&&!document.hidden

function ramp(target,seconds){
  const t=ctx.currentTime
  gain.gain.cancelScheduledValues(t)
  gain.gain.setValueAtTime(gain.gain.value,t)
  gain.gain.linearRampToValueAtTime(target,t+seconds)
}

function sync(){
  clearTimeout(sleep)
  if(audible()){
    ctx.resume().catch(()=>{})
    ramp(LEVEL,FADE_IN)
  }else{
    ramp(0,FADE_OUT)
    sleep=setTimeout(()=>{if(!audible())ctx.suspend()},FADE_OUT*1000+50)
  }
}

function render(){
  button.setAttribute('aria-pressed',on)
  button.setAttribute('aria-label',on?'Mute sound':'Play sound')
  button.title=on?'Mute sound (M)':'Play sound (M)'
}

function toggle(){
  // Still blocked by the browser: the button shows "on", so a press means "play", not "mute".
  if(on&&ctx.state!=='running'){sync();return}
  on=!on
  render()
  sync()
}

const unlockEvents=['pointerdown','keydown','touchend']
function unlock(e){
  if(e.target.closest?.('#sound'))return // the button's own click handles itself
  if(e.type==='keydown'&&e.key.toLowerCase()==='m')return // M toggles on its own
  if(audible())ctx.resume().catch(()=>{})
}
for(const type of unlockEvents)window.addEventListener(type,unlock,true)
ctx.addEventListener('statechange',()=>{
  if(ctx.state==='running')for(const type of unlockEvents)window.removeEventListener(type,unlock,true)
})

button.addEventListener('click',toggle)
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return
  if(e.target.closest?.('input'))return
  if(e.key.toLowerCase()==='m')toggle()
})
document.addEventListener('visibilitychange',sync)

render()
sync()
