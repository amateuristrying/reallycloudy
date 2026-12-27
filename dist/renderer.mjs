import {noiseTile,shaderSource} from './assets.mjs?v=2'
import {formation,size} from './formation.mjs'
import {clamp,lerp} from './sky.mjs'
const vertex=`#version 300 es
out vec2 uv;
void main(){
    uv = vec2(float((gl_VertexID << 1) & 2),float(gl_VertexID & 2));
    gl_Position = vec4(uv*2.-1.,0.,1.);
}`
const common=`#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv;
out vec4 frag;
uniform sampler2D history;
`
const cloudTypes=`
uniform sampler3D cloudField, curlTile;
uniform vec3 shift;
float field(vec3 pos){return textureLod(cloudField,pos,0.).r;}
vec4 turbulence(vec3 pos){return textureLod(curlTile,pos,0.);}
`
const march=`
uniform vec3 sun;
uniform bool fast;
uniform float pass;
void main(){
    vec2 p = (uv-.5)*vec2(2.56,1.6);
    float noise = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float jitter = fract(noise+.618033989*pass);
    vec4 s = integrate(p,sun,jitter,fast ? .016 : .0055,fast);
    if(pass>0.)s=mix(texture(history,uv),s,1./(pass+1.));
    frag=s;
}`
const composite=`
uniform float night,heat,back;
uniform float softness;
void main(){
    // A small spatial resolve alongside temporal jitter avoids marching bands.
    vec2 d=softness/vec2(textureSize(history,0));
    vec4 v = texture(history,uv)*.44;
    v+=(texture(history,uv+d)+texture(history,uv-d)+texture(history,uv+vec2(d.x,-d.y))+texture(history,uv+vec2(-d.x,d.y)))*.14;
    if(v.a<.001){frag=vec4(0.);return;}
    vec3 light=v.rgb/v.a;
    vec3 shadow = mix(vec3(.268,.331,.438),vec3(.214,.185,.306),heat);
    vec3 skylight = mix(vec3(.378,.35,.31),vec3(.426,.312,.303),heat);
    vec3 daylight = mix(vec3(.781,.679,.541),vec3(.995,.595,.295),heat);
    vec3 base=mix(shadow+skylight*light.y,vec3(.043,.081,.167)+vec3(.20,.257,.331)*light.y,night);
    vec3 sun=mix(daylight,vec3(.60,.68,.81),night);
    float silver=(1.-v.a)*.72*back;
    vec3 col=base*(1.-back*.46)+sun*(light.x*(1.+back*1.35)+silver);
    // Filmic shoulder for a long roll-off from white into ivory highlights.
    vec3 shoulder=vec3(.86)+.15*(1.-exp((.86-col)/.15));
    col=mix(col,shoulder,greaterThan(col,vec3(.86)));
    frag=vec4(col,v.a);
}`
function program(gl,source){
  const program=gl.createProgram()
  for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,common+source]]){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,code);gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader);gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  const p={use:()=>gl.useProgram(program)}
  for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
    const {name}=gl.getActiveUniform(program,i)
    p[name]=gl.getUniformLocation(program,name)
  }
  p.use()
  if(p.cloudField)gl.uniform1i(p.cloudField,1)
  if(p.curlTile)gl.uniform1i(p.curlTile,2)
  if(p.history)gl.uniform1i(p.history,0)
  return p
}
function light(state){
  const {x,y,orb}=state
  const dx=lerp(.83,(x-.5)*2.18,orb),dy=lerp(.57,(.48-y)*1.96,orb)
  const dz=-orb*(.11+.65*clamp(1-Math.hypot(dx,dy)*1.7))
  const norm=Math.hypot(dx,dy,dz)
  return [dx/norm,dy/norm,dz/norm]
}
export async function webgl(canvas,ready,onFailure){
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false,preserveDrawingBuffer:true})
  if(!gl)throw Error('WebGL 2 unavailable')
  const info=gl.getExtension('WEBGL_debug_renderer_info')
  const name=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):''
  const software=/SwiftShader|llvmpipe|Software Rasterizer/i.test(name)
  const [source,noise]=await Promise.all([shaderSource(),noiseTile()])
  const ray=program(gl,cloudTypes+source+march)
  const resolve=program(gl,composite)
  const cloud=gl.createTexture()
  function volume(unit,texture,dim,data,tile){
    gl.activeTexture(gl.TEXTURE0+unit)
    gl.bindTexture(gl.TEXTURE_3D,texture)
    const mode=tile?gl.REPEAT:gl.CLAMP_TO_EDGE
    for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(gl.TEXTURE_3D,axis,mode)
    for(const f of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_3D,f,gl.LINEAR)
    gl.texImage3D(gl.TEXTURE_3D,0,tile?gl.RGBA8:gl.R8,...dim,0,tile?gl.RGBA:gl.RED,gl.UNSIGNED_BYTE,data)
    gl.activeTexture(gl.TEXTURE0)
  }
  volume(2,gl.createTexture(),[80,80,80],noise,true)
  function buffer(width){
    const texture=gl.createTexture(),frame=gl.createFramebuffer(),height=width*5/8
    gl.bindTexture(gl.TEXTURE_2D,texture)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
    for(const prop of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,prop,gl.LINEAR)
    for(const prop of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,prop,gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER,frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Missing WebGL render target')
    return {width,height,texture,frame}
  }
  const mobile=matchMedia('(pointer:coarse)').matches
  const highWidth=software?512:8*Math.round(clamp(document.querySelector('#volume').clientWidth*devicePixelRatio,960,mobile?1280:1776)/8)
  const quick=buffer(software?216:mobile?448:576),fine=[buffer(highWidth),buffer(highWidth)]
  canvas.width=highWidth;canvas.height=highWidth*5/8
  let state,seed=-1,lastImage=null,pass=0,waiting=0,scheduled=0,changed=0
  let sync,preview=false,dead=false
  const passes=software?2:mobile?4:6
  function show(image){
    resolve.use()
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.viewport(0,0,canvas.width,canvas.height)
    gl.bindTexture(gl.TEXTURE_2D,image.texture)
    gl.uniform1f(resolve.night,state.night)
    gl.uniform1f(resolve.heat,state.heat)
    gl.uniform1f(resolve.back,Math.max(0,-light(state)[2]-.12))
    gl.uniform1f(resolve.softness,image===quick ? .78 : .54)
    gl.drawArrays(gl.TRIANGLES,0,3)
    lastImage=image
    ready()
  }
  function schedule(){
    if(!scheduled && !dead)scheduled=requestAnimationFrame(render)
  }
  function render(){
    scheduled=0
    if(dead || pass>=passes)return
    // Never queue more than one expensive volume pass on a slow GPU.
    if(sync){
      const status=gl.clientWaitSync(sync,0,0)
      if(status===gl.TIMEOUT_EXPIRED){schedule();return}
      gl.deleteSync(sync);sync=null
      if(status===gl.WAIT_FAILED){fail();return}
    }
    if(preview && pass===0 && performance.now()-changed<128){
      clearTimeout(waiting);waiting=setTimeout(schedule,135)
      return
    }
    const fast=!preview && pass===0 && (seed!==72 || !!lastImage)
    const dst=fast?quick:fine[pass%2]
    ray.use()
    gl.bindFramebuffer(gl.FRAMEBUFFER,dst.frame)
    gl.viewport(0,0,dst.width,dst.height)
    gl.bindTexture(gl.TEXTURE_2D,fine[1-pass%2].texture)
    gl.uniform3fv(ray.sun,light(state))
    gl.uniform2f(ray.orbit,Math.cos(state.yaw),Math.sin(state.yaw))
    gl.uniform1i(ray.fast,fast)
    gl.uniform1f(ray.pass,pass)
    gl.drawArrays(gl.TRIANGLES,0,3)
    show(dst)
    sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush()
    preview=true
    if(!fast)pass++
    if(pass<passes)schedule()
  }
  function fail(){
    if(dead)return
    dead=true;cancelAnimationFrame(scheduled);clearTimeout(waiting);onFailure()
  }
  canvas.addEventListener('webglcontextlost',fail,{once:true})
  function update(next,force=false){
    if(dead)return
    const fresh=seed!==next.seed
    const moved=!state || next.yaw!==state.yaw || next.orb!==state.orb || (next.orb>0 && (state.x!==next.x || state.y!==next.y))
    state={...next}
    if(fresh){
      seed=state.seed
      const model=formation(seed)
      ray.use();gl.uniform3fv(ray.shift,model.shift)
      volume(1,cloud,size,model.data,false)
    }
    if(fresh||moved||force){
      clearTimeout(waiting)
      changed=performance.now()
      pass=0;preview=false
      schedule()
    }else if(lastImage)show(lastImage)
  }
  function hit(u,v){
    const rgba=new Uint8Array(4)
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.readPixels(Math.floor(u*canvas.width),Math.floor((1-v)*canvas.height),1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba)
    return rgba[3]>8
  }
  return {update,hit,get settled(){return pass>=passes},type:'volume'}
}

// CPU fallback. These paired light probes were integrated offline with
// the same density field and ray equations as the live renderer.
export const probes=[72,142,57658,3644,719,38460,5154,162]
export function cached(canvas,ready,failed,maxWidth=Infinity){
  const ctx=canvas.getContext('2d')
  let state,lit,frame,loaded=0,loading=0,settled=false,timer
  function show(s,quick){
    const {night,heat}=s
    const [x,y,z]=light(s)
    const back=Math.max(0,-z-.12),weight=clamp(.5+.63*x)
    const amb=[.268,.331,.438],sky=[.378,.35,.31],source=[.781,.679,.541]
    for(let c=0;c<3;c++){
      amb[c]=lerp(lerp(amb[c],[.214,.185,.306][c],heat),[.043,.081,.167][c],night)
      sky[c]=lerp(lerp(sky[c],[.426,.312,.303][c],heat),[.2,.257,.331][c],night)
      source[c]=lerp(lerp(source[c],[.995,.595,.295][c],heat),[.60,.68,.81][c],night)
    }
    const {data,width,height}=lit
    const out=frame.data
    for(let row=0;row<height;row+=quick?2:1){
      for(let col=0;col<width;col+=quick?2:1){
        const i=(row*width+col)*4
        if(data[i+3]===0){
          if(quick){out[i+3]=0;out[i+7]=0}
          continue
        }
        let dir=lerp(data[i+1],data[i],weight)/255
        const skyAmount=data[i+2]/255,a=data[i+3]/255
        dir=lerp(dir,clamp(.69-skyAmount*.87),clamp(-y))* (1-.83*back)
        dir+=.23*(y-.56)*(skyAmount-.35)+(1-a)*back*.55
        for(let c=0;c<3;c++){
          let v=(amb[c]+sky[c]*skyAmount)*(1-.45*back)+source[c]*dir
          if(v>.86)v=.86+.15*(1-Math.exp((.86-v)/.15))
          out[i+c]=v*255
        }
        out[i+3]=data[i+3]
        if(quick)for(let c=0;c<4;c++)out[i+c+4]=out[i+c]
      }
      if(quick)out.copyWithin((row+1)*width*4,row*width*4,(row+1)*width*4)
    }
    ctx.putImageData(frame,0,0);settled=!quick;ready()
  }
  async function update(next){
    const moving=!!state && (next.night!==state.night || state.orb!==next.orb || next.x!==state.x || next.y!==state.y)
    state={...next}
    if(loading===state.seed)return
    loading=0
    clearTimeout(timer)
    if(loaded!==state.seed){
      loading=state.seed
      settled=false
      const imgId=state.seed,img=new Image()
      img.src='light/'+state.seed+'.webp'
      try{await img.decode()}catch{if(imgId===loading){loading=0;failed()}return}
      if(imgId!==state.seed)return
      loading=0
      canvas.width=Math.min(maxWidth,img.width);canvas.height=canvas.width*5/8
      ctx.drawImage(img,0,0,canvas.width,canvas.height)
      lit=ctx.getImageData(0,0,canvas.width,canvas.height)
      frame=ctx.createImageData(canvas.width,canvas.height)
      loaded=state.seed
    }
    if(!moving)frame.data.fill(0)
    show(state,moving)
    if(moving)timer=setTimeout(()=>{frame.data.fill(0);show(state,false)},140)
  }
  function hit(u,v){
    if(!lit || u<0 || u>=1 || v<0 || v>=1)return false
    return lit.data[4*(Math.floor(v*lit.height)*lit.width+Math.floor(u*lit.width))+3]>8
  }
  return {update,hit,get settled(){return settled},type:'cached'}
}
