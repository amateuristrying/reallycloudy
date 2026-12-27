import {formation} from './formation.mjs'

// A single, uncompressed OpenVDB fog grid. Use the active-mask encoding
// so empty sky costs one bit per voxel in occupied 8x8x8 leaves.
export function writeFog(blocks, voxel, origin, seed){
  const head=new DataView(new ArrayBuffer(1536))
  const enc=new TextEncoder()
  let offset=0
  function u32(n){head.setUint32(offset,n,true);offset+=4}
  function u64(n){u32(n);u32(0)}
  function double(n){head.setFloat64(offset,n,true);offset+=8}
  function str(value,raw=false){
    const bytes=enc.encode(value)
    if(!raw)u32(bytes.length)
    new Uint8Array(head.buffer,offset,bytes.length).set(bytes)
    offset+=bytes.length
  }
  const mask=(n)=>new Uint8Array(n/8)
  const activate=(m,i)=>{m[i>>3]|=1<<(i&7)}
  const tree=new Map(),root=mask(32768)
  let min=[Infinity,Infinity,Infinity],max=[0,0,0],count=0
  for(const {x,y,z,values} of blocks){
    const leafMask=mask(512),active=new Float32Array(512)
    let n=0
    for(let i=0;i<512;i++){
      const density=values[i]
      if(density<=0)continue
      const a=x+(i>>6),b=y+((i>>3)&7),c=z+(i&7)
      min[0]=Math.min(min[0],a);min[1]=Math.min(min[1],b);min[2]=Math.min(min[2],c)
      max[0]=Math.max(max[0],a);max[1]=Math.max(max[1],b);max[2]=Math.max(max[2],c)
      activate(leafMask,i);active[n++]=density
    }
    if(!n)continue
    count+=n
    const top=(x>>7)*1024+(y>>7)*32+(z>>7)
    const index=((x>>3)&15)*256+((y>>3)&15)*16+((z>>3)&15)
    activate(root,top)
    if(!tree.has(top))tree.set(top,{children:mask(4096),leaves:new Map()})
    const group=tree.get(top)
    activate(group.children,index)
    group.leaves.set(index,{leafMask,values:active.subarray(0,n)})
  }
  if(!count)throw Error('The density field was empty.')
  const sorted=m=>[...m.keys()].sort((a,b)=>a-b).map(k=>m.get(k))
  const empty=new Uint8Array(1)
  const topology=[root,mask(32768),empty],buffers=[]
  for(const group of sorted(tree)){
    topology.push(group.children,mask(4096),empty)
    for(const leaf of sorted(group.leaves)){
      topology.push(leaf.leafMask)
      buffers.push(leaf.leafMask,empty,leaf.values)
    }
  }
  u64(0x56444220);u32(224);u32(8);u32(2)
  head.setUint8(offset++,1)
  const uuid='xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
    const v=Math.floor(Math.random()*16)
    return (c==='x'?v:(v&3)|8).toString(16)
  })
  str(uuid,true)
  u32(0);u32(1);str('density');str('Tree_float_5_4_3');str('')
  const pointers=offset;offset+=24
  head.setUint32(pointers,offset,true)
  u32(2);u32(7)
  str('class');str('string');str('fog volume')
  str('file_bbox_max');str('vec3i');u32(12);max.forEach(u32)
  str('file_bbox_min');str('vec3i');u32(12);min.forEach(u32)
  str('file_compression');str('string');str('active values')
  str('file_voxel_count');str('int64');u32(8);u64(count)
  str('name');str('string');str('density')
  str('creator');str('string');str('reallycloudy '+seed)
  str('UniformScaleTranslateMap')
  origin.forEach(double)
  for(const n of [voxel,voxel,1/voxel,1/(voxel*voxel),.5/voxel]){
    double(n);double(n);double(n)
  }
  u32(1);u32(0);u32(0);u32(1);u32(0);u32(0);u32(0)
  const length=arr=>arr.reduce((sum,part)=>sum+part.byteLength,0)
  const bufferStart=offset+length(topology)
  head.setUint32(pointers+8,bufferStart,true)
  head.setUint32(pointers+16,bufferStart+length(buffers),true)
  // A contiguous payload avoids creating tens of thousands of tiny Blobs.
  const out=new Uint8Array(bufferStart+length(buffers))
  out.set(new Uint8Array(head.buffer,0,offset))
  for(const part of [...topology,...buffers]){
    out.set(new Uint8Array(part.buffer,part.byteOffset,part.byteLength),offset)
    offset+=part.byteLength
  }
  return out
}

// CPU copy of the GLSL density sampling kernel. This allows an identical
// 3D export on devices without a WebGL 2 context or a float render target.
function sampler(tile,model){
  const {data,shift}=model
  const rgb=new Float64Array(4)
  const clamp01=t=>Math.max(0,Math.min(1,t))
  const smooth=t=>{t=clamp01(t);return t*t*(3-2*t)}
  function envelope(x,y,z){
    x=Math.max(0,Math.min(158.9999,x*62.5+79.5))
    y=Math.max(0,Math.min(98.9999,y*62.5+49.5))
    z=Math.max(0,Math.min(98.9999,z*62.5+49.5))
    const a=x|0,b=y|0,c=z|0,i=a+b*160+c*16000
    const u=x-a,v=y-b,w=z-c,k=i+16000
    const d=((1-u)*data[i]+u*data[i+1])*(1-v)+((1-u)*data[i+160]+u*data[i+161])*v
    const e=((1-u)*data[k]+u*data[k+1])*(1-v)+((1-u)*data[k+160]+u*data[k+161])*v
    return ((1-w)*d+w*e-128)*.001
  }
  function noise(x,y,z){
    x=(x-Math.floor(x))*80-.5;y=(y-Math.floor(y))*80-.5;z=(z-Math.floor(z))*80-.5
    let a=Math.floor(x),b=Math.floor(y),c=Math.floor(z)
    const u=x-a,v=y-b,w=z-c
    if(a<0)a=79
    if(b<0)b=79
    if(c<0)c=79
    const i=(a+b*80+c*6400)*4,j=i+(b===79?-79:1)*320
    const dx=a===79?-316:4,dz=(c===79?-79:1)*25600
    for(let m=0;m<4;m++){
      const l=i+m,r=j+m,s=l+dz,t=r+dz
      const d=((1-u)*tile[l]+u*tile[l+dx])*(1-v)+((1-u)*tile[r]+u*tile[r+dx])*v
      const e=((1-u)*tile[s]+u*tile[s+dx])*(1-v)+((1-u)*tile[t]+u*tile[t+dx])*v
      rgb[m]=((1-w)*d+w*e)/255-.5
    }
  }
  return (x,y,z)=>{
    const sdf=envelope(x,y,z)
    if(sdf<-.078)return 0
    const qx=x+shift[0],qy=y+shift[1],qz=z+shift[2]
    noise(qx*.84,qy*.84,qz*.84)
    const cx=rgb[0],cy=rgb[1],cz=rgb[2],cw=rgb[3]
    noise(qy*2.31,qz*2.31,qx*2.31)
    const ex=rgb[0],ey=rgb[1],ez=rgb[2],ew=rgb[3]
    const fray=smooth((ex+.38*cz+.062*y-.084)/.298)+smooth((Math.abs(x)-.68)/.49)
    const warp=.035+.042*fray
    let body=envelope(x+.087*cx+warp*ez,y+.087*cy+warp*ex,z+.087*cz+warp*ey)+.085*cw+.043*ew-.027*fray
    if(body<-.038)return 0
    noise((qz+.039*ex)*5.93,(qx+.039*ey)*5.93,(qy+.039*ez)*5.93)
    const mx=rgb[0],my=rgb[1],mz=rgb[2]
    body+=(.032+.026*fray)*rgb[3]+(.011+.023*fray)*mx
    noise((qx+.018*mx)*16.81,(qy+.018*my)*16.81,(qz+.018*mz)*16.81)
    body+=(.015+.031*fray)*rgb[3]+(.009+.011*fray)*rgb[1]
    noise(qx*38.79,qy*38.79,qz*38.79)
    body+=(.008+.027*fray)*rgb[3]
    return smooth((body+.014)/.043)*Math.max(.26,Math.min(1,.74+cx*.68+mz*.31))
  }
}

export async function densityFile(seed,tile,progress=()=>{},width=384,yaw=0){
  const sample=sampler(tile,formation(seed)),side=width*5/8,dx=2.56/width
  const cos=Math.cos(yaw),sin=Math.sin(yaw)
  const depth=yaw?width:side
  const origin=[-1.28+dx/2,(1-depth)*dx/2,-.8+dx/2]
  const blocks=[]
  let values=new Float32Array(512),last=performance.now()
  for(let x=0;x<width;x+=8){
    for(let y=0;y<depth;y+=8)for(let z=0;z<side;z+=8){
      let used=false
      for(let a=0;a<8;a++)for(let b=0;b<8;b++)for(let c=0;c<8;c++){
        // Blender is Z-up. Rotate the viewer's +Z toward world -Y.
        const X=origin[0]+(x+a)*dx,Z=-origin[1]-(y+b)*dx
        const u=cos*X-sin*Z,w=sin*X+cos*Z
        if(Math.abs(w)>.8 || Math.abs(u)>1.28)continue
        const v=sample(u,origin[2]+(z+c)*dx,w)
        if(v>.0001){used=true;values[a*64+b*8+c]=v}
      }
      if(used){
        blocks.push({x,y,z,values})
        values=new Float32Array(512)
      }
    }
    if(performance.now()-last>55){
      progress(Math.floor(96*(x+8)/width))
      await new Promise(resolve=>setTimeout(resolve,1))
      last=performance.now()
    }
  }
  return writeFog(blocks,dx,origin,seed)
}
