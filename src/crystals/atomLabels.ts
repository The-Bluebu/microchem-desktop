import type { GLViewer } from '3dmol'
import type { DisplaySite } from './geometry'

const colors: Record<string, string> = { A: '#0b6b54', H: '#ebeff2', C: '#45505b', N: '#4c6dce', O: '#d9504e', F: '#8bc76a', Na: '#b47a30', Mg: '#70b577', Al: '#a5aaba', Si: '#c9a575', P: '#d89541', S: '#d8b83d', Cl: '#39884c', K: '#9065b9', Ca: '#65a191', Fe: '#b7744b', Co: '#5b8aa9', Ni: '#70a789', Cu: '#b88356', Zn: '#8395a6', Br: '#ad6656', I: '#8768af', Cs: '#8b76af', Pb: '#737e9e' }
export function elementColor(element:string){
  if(colors[element])return colors[element]
  const hue=Array.from(element).reduce((n,c)=>n*31+c.charCodeAt(0),0)%360
  return '#'+[0,8,4].map(n=>{const k=(n+hue/30)%12;const v=.55-.144*Math.max(-1,Math.min(k-3,9-k,1));return Math.round(255*v).toString(16).padStart(2,'0')}).join('')
}
export function elementInk(element:string){
  const color=elementColor(element),rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
  const luminance=rgb.reduce((sum,v,i)=>sum+[.2126,.7152,.0722][i]!*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),0)
  return luminance>.38?'#16231f':'#ffffff'
}
export interface ProjectedAtom {x:number;y:number;depth:number;radius:number;element:string;opaque:boolean}
// Front spheres occlude rear labels; a spatial grid avoids quadratic scans in supercells.
export function visibleAtomLabels(atoms:ProjectedAtom[]){
  const cell=Math.max(8,...atoms.map(a=>a.radius*2)),grid=new Map<string,ProjectedAtom[]>(),visible:ProjectedAtom[]=[]
  for(const a of [...atoms].sort((a,b)=>b.depth-a.depth)){
    const gx=Math.floor(a.x/cell),gy=Math.floor(a.y/cell)
    let hidden=false
    for(let x=gx-1;x<=gx+1;x++)for(let y=gy-1;y<=gy+1;y++){
      if((grid.get(`${x},${y}`)??[]).some(front=>front.opaque&&front.depth>a.depth+1e-5&&Math.hypot(a.x-front.x,a.y-front.y)<front.radius*.94))hidden=true
    }
    if(!hidden&&a.radius>=4)visible.push(a)
    const key=`${gx},${gy}`;if(!grid.has(key))grid.set(key,[]);grid.get(key)!.push(a)
  }
  return visible
}
export function paintAtomLabels(viewer:GLViewer,host:HTMLElement,canvas:HTMLCanvasElement,points:DisplaySite[],radius:number,enabled:boolean){
  const width=host.clientWidth,height=host.clientHeight,dpr=Math.min(window.devicePixelRatio||1,2)
  if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr)}
  const ctx=canvas.getContext('2d');if(!ctx)return
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height)
  if(!enabled||!points.length){canvas.dataset.elementLabelCount='0';return}
  const view=viewer.getView(),[qx,qy,qz,qw]=view.slice(4,8) as [number,number,number,number]
  // Inverse camera rotation maps a screen-right radius to model coordinates.
  const right=[radius*(1-2*(qy*qy+qz*qz)),radius*2*(qx*qy-qz*qw),radius*2*(qx*qz+qy*qw)]
  const coords=points.flatMap(p=>[{x:p.point[0],y:p.point[1],z:p.point[2]},{x:p.point[0]+right[0]!,y:p.point[1]+right[1]!,z:p.point[2]+right[2]!}])
  const projected=viewer.modelToScreen(coords) as {x:number;y:number}[]
  const rect=host.getBoundingClientRect(),offsetX=rect.left+window.scrollX,offsetY=rect.top+window.scrollY
  const atoms=points.map((p,i)=>{
    const center=projected[i*2]!,edge=projected[i*2+1]!,v=p.point
    return {x:center.x-offsetX,y:center.y-offsetY,depth:2*(qx*qz-qy*qw)*v[0]+2*(qy*qz+qx*qw)*v[1]+(1-2*(qx*qx+qy*qy))*v[2],radius:Math.hypot(edge.x-center.x,edge.y-center.y),element:p.site.element,opaque:p.site.occupancy>=.999}
  }).filter(a=>Number.isFinite(a.radius)&&a.x>=-a.radius&&a.x<=width+a.radius&&a.y>=-a.radius&&a.y<=height+a.radius)
  const labels=visibleAtomLabels(atoms)
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round'
  for(const a of labels){
    const fontSize=Math.min(18,a.radius*.86);ctx.font=`600 ${fontSize}px Arial, sans-serif`
    const ink=elementInk(a.element);ctx.fillStyle=ink;ctx.strokeStyle=ink==='#ffffff'?'rgba(22,35,31,.35)':'rgba(255,255,255,.65)';ctx.lineWidth=Math.max(.7,fontSize*.075)
    ctx.strokeText(a.element,a.x,a.y,a.radius*1.55);ctx.fillText(a.element,a.x,a.y,a.radius*1.55)
  }
  canvas.dataset.elementLabelCount=String(labels.length)
}
