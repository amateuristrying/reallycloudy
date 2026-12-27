// All dimensions are in cloud space. The seed chooses a weather profile,
// then positions thermals, billows and a skirt of evaporating fragments.
export const size = [160, 100, 100]
export function formation(seed) {
  let state = seed
  function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  const between = (lo, hi) => lo + (hi - lo) * random()
  const hero = seed === 72
  const lobes = []
  const tower = hero ? .06 : between(-.36, .36)
  const wind = hero ? -.12 : between(-.36, .36)
  const lift = hero ? 1 : between(.68, 1.06)
  const width = hero ? 1 : between(.84, 1.03)
  function mass(x, y, z, r, aspect=1, core=true) {
    lobes.push([x,y,z,r,aspect])
    const count = core ? 13 : 6
    for (let i=0; i<count; i++) {
      const angle = between(0,Math.PI*2), d = between(-.86,1)
      const distance = r * between(.71,1)
      const ring = Math.sqrt(1-d*d) * distance
      const radius = r * between(.19,.49)
      const u = x + ring * Math.cos(angle), v = y + d*aspect*distance
      const w = z + ring * Math.sin(angle)
      if (v-radius < -.57 || v+radius>.64 || Math.abs(u)+radius>1.1 || Math.abs(w)+radius>.68) continue
      lobes.push([u,v,w,radius,1])
      for (let j=0; j<(core ? 5 : 2); j++){
        const a=between(0,6.2832), h=between(-.87,1), off=radius*Math.sqrt(1-h*h)
        lobes.push([u+off*Math.cos(a),v+h*radius,w+off*Math.sin(a),radius*between(.24,.57),1])
      }
    }
  }
  for(let i=0;i<10;i++) {
    const q=i/9*2-1
    const r = between(.155,.238) * (1-.30*q*q)
    mass(width*q*.89, -.434 + r*.62 + between(-.036,.06), between(-.24,.14), r, between(.55,.87),false)
  }
  if (hero) {
    mass(-.596,-.264,-.133,.171,.82)
    mass(-.34,-.011,-.085,.183,.97)
    mass(-.178,.209,-.073,.183)
    mass(.094,.303,-.14,.247,1.03)
    mass(.365,.146,-.078,.153)
    mass(.37,.024,.03,.245,.95)
    mass(.565,-.166,-.066,.121)
    mass(.798,-.264,-.15,.105)
    mass(-.014,-.057,.131,.288,.95)
    mass(-.51,-.294,.32,.192)
    mass(.255,-.202,.326,.205,.94)
    mass(.56,-.302,.226,.133)
    mass(.04,.305,.041,.149,.79)
  } else {
    for(let i=0;i<7;i++){
      const t=i/6, x=width*(t-.5)*1.38
      const r=between(.144,.26)
      const y=-.27+(.29*lift)*Math.exp(-((x-tower)**2)*3.65)+between(-.075,.076)
      mass(x, y, between(-.24,.13),r,between(.86,1.1))
    }
    for(let j=0; j<4; j++){
      const t=j/3, r=between(.228,.29)
      mass(tower+(t-.65)*wind+between(-.078,.078), -.177+t*(.73*lift-r), between(-.155,.037), r)
    }
    for(let i=0;i<4;i++){
      const x=(i-1.5)*.313+between(-.094,.093)
      mass(x,between(-.32,-.1),between(.15,.31),between(.135,.215))
    }
  }
  // Thinner, torn edges and filaments approaching the condensation level.
  for(let i=0;i<26;i++) {
    const side = random()>.5?1:-1
    const x=side*between(.72,1.041)*width,y=between(-.419,-.164)-Math.abs(x)*.031
    const z=between(-.19,.22), r=between(.022,.072)
    for(let j=0;j<9;j++){
      lobes.push([x+between(-.08,.08),y+between(-.026,.026),z+between(-.037,.037),r*between(.44,1),between(.5,.9)])
    }
  }
  const [nx,ny,nz]=size
  const data=new Uint8Array(nx*ny*nz)
  const scale=62.5
  for(const [cx,cy,cz,r,stretch] of lobes) {
    const x0=cx*scale+nx/2-.5,y0=cy*scale+ny/2-.5,z0=cz*scale+nz/2-.5
    const reach=r*scale+8.4, rs=r*scale
    const xmin=Math.max(0,Math.floor(x0-reach)),xmax=Math.min(nx-1,Math.ceil(x0+reach))
    const ymin=Math.max(0,Math.floor(y0-reach*stretch)),ymax=Math.min(ny-1,Math.ceil(y0+reach*stretch))
    const zmin=Math.max(0,Math.floor(z0-reach)),zmax=Math.min(nz-1,Math.ceil(z0+reach))
    for(let z=zmin; z<=zmax; z++) for(let y=ymin; y<=ymax; y++){
      const yz=(z-z0)**2+((y-y0)/stretch)**2, row=(z*ny+y)*nx
      if(yz>reach*reach) continue
      for(let x=xmin; x<=xmax; x++){
        const value=128 + 16*(rs-Math.sqrt((x-x0)**2+yz))
        if(value<1) continue
        const last=data[row+x]
        const h=Math.max(0, 26-Math.abs(last-value))
        data[row+x]=Math.min(255,Math.max(last,value)+h*h/104+.5)
      }
    }
  }
  return {data, shift:[random()*4,random()*4,random()*4]}
}
