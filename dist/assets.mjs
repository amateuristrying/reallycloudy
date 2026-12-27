let tileRequest
export async function noiseTile(){
  tileRequest??=fetch('curl.bin').then(async r=>{
    if(!r.ok)throw Error('Noise tile unavailable')
    const data=new Uint8Array(await r.arrayBuffer())
    if(data.length!==80**3*4)throw Error('Noise tile incomplete')
    return data
  }).catch(e=>{tileRequest=null;throw e})
  return tileRequest
}
export async function shaderSource(){
  const r=await fetch('cloud.glsl?v=2')
  if(!r.ok)throw Error('Cloud shader unavailable')
  return r.text()
}
