// node tools/standalone.mjs [output] — portable file with embedded assets.
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
const dist=fileURLToPath(new URL('../dist/',import.meta.url))
const text=file=>fs.readFileSync(dist+file,'utf8')
const uri=(file,type)=>'data:'+type+';base64,'+fs.readFileSync(dist+file).toString('base64')
let html=text('index.html').replaceAll('mark.svg',uri('mark.svg','image/svg+xml'))
  .replace('<link rel="preload" href="cumulus.webp" as="image">','')
  .replace('cumulus.webp',uri('cumulus.webp','image/webp'))
  .replace('<link rel="stylesheet" href="sky.css?v=3">','<style>'+text('sky.css')+'</style>')
  .replace('<script type="module" src="main.mjs?v=3"></script>','')
let source=['formation','sky','volume','renderer','main'].map(name=>text(name+'.mjs').replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')
const packed=Object.fromEntries(fs.readdirSync(dist+'light').filter(f=>f.endsWith('.webp')).map(f=>[parseInt(f),uri('light/'+f,'image/webp')]))
source=`let embeddedTile
function shaderSource(){return ${JSON.stringify(text('cloud.glsl'))}}
function noiseTile(){
  return embeddedTile??=Uint8Array.from(atob("${fs.readFileSync(dist+'curl.bin').toString('base64')}"),c=>c.charCodeAt(0))
}
`+source
source=source.replace("'light/'+state.seed+'.webp'",()=>`(${JSON.stringify(packed)})[state.seed]`)
if(source.includes('await fetch('))throw Error('Unresolved network dependency')
html=html.replace('</body>',()=>'<script type="module">\n'+source+'\n</script>\n</body>')
fs.writeFileSync(process.argv[2]||'reallycloudy.html',html)
