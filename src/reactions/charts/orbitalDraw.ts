import * as mol from '3dmol'
import {vseprCoords} from '../../workbench/vseprCoords'
import {elementColor} from '../../crystals/atomLabels'
import {type Orb,type Atom,type Field} from './orbital'
export const plus='#166b77',minus='#d38b43',rho='#3c6189'
type P={x:number;y:number;z:number}
const pos=(x:number,y:number,z:number)=>({x,y,z})
export const color=(el:string)=>el==='N'?'#5d4186':el==='H'?'#e5ecec':elementColor(el)
function atom(v:mol.GLViewer,a:Atom,r:number,labels:boolean,select:(s:string)=>void,id:string){
 v.addSphere({center:a,radius:r,color:color(a.el),clickable:true,callback:()=>select(id)})
 if(labels)v.addLabel(a.el,{position:a,showBackground:false,fontSize:r>.45?18:14,fontColor:a.el==='H'?'#203839':'#ffffff',inFront:true,alignment:'center'},undefined,true)
}
export function structure(v:mol.GLViewer,q:Orb,select:(s:string)=>void,selected:string){
 const a:Atom[]=[],bonds:[number,number][]=[],pairs:P[]=[]
 const add=(el:string,x:number,y:number,z:number,parent?:number)=>{
  if(parent!==undefined)bonds.push([parent,a.length])
  a.push({el,x,y,z})
 }
 if(q.kind==='glycine'){
  add('N',-2.5,.8,0);add('C',0,0,0,0);add('C',2.3,1.4,0,1)
  add('O',2.4,3.55,0,2);add('O',4.4,.2,0,2);add('H',5.8,1,0,4)
  add('H',-3.5,-.45,1,0);add('H',-3,2.4,-.8,0)
  add('H',.1,-1.2,1.65,1);add('H',.1,-1.2,-1.65,1)
 }else if(q.kind==='methanol'){
  add('C',0,0,0);add('O',2.55,0,0,0);add('H',3.2,1.7,0,1)
  for(let i=0;i<3;i++)add('H',-.66,1.8*Math.cos(i*2*Math.PI/3),1.8*Math.sin(i*2*Math.PI/3),0)
  pairs.push(pos(3,-.8,1.1),pos(3,-.8,-1.1))
 }else{
  const count=q.kind==='NH3'?3:2
  add(count===3?'N':'O',0,0,0)
  vseprCoords[4]!.forEach(([x,y,z],i)=>{
   if(i<count)add('H',2.25*x,2.25*y,2.25*z,0)
   else pairs.push(pos(2.25*x,2.25*y,2.25*z))
  })
 }
 for(const [i,j] of bonds){
  const start=a[i]!,end=a[j]!
  v.addCylinder({start,end,radius:.084,color:'#79908a'})
  if(q.kind==='glycine'&&j===3)v.addCylinder({start:{...start,x:start.x+.24},end:{...end,x:end.x+.24},radius:.06,color:'#79908a'})
  if(q.domains&&q.kind!=='glycine')v.addSphere({center:pos((start.x+end.x)/2,(start.y+end.y)/2,(start.z+end.z)/2),radius:.42,color:'#705493',opacity:.17})
 }
 for(const p of pairs){
  if(q.domains)v.addSphere({center:p,radius:.53,color:'#cb8a2b',opacity:.22})
  if(q.pairs)for(const dx of [-.16,.16])v.addSphere({center:{...p,x:p.x+dx},radius:.115,color:'#a66315'})
 }
 a.forEach((s,i)=>{
  const id=s.el+(i+1)
  atom(v,s,s.el==='H'?.38:.63,true,select,id)
  if(id===selected)v.addSphere({center:s,radius:s.el==='H'?.47:.74,color:'#198e80',wireframe:true,opacity:.45})
 })
}
export function surface(v:mol.GLViewer,q:Orb,f:Field,select:(s:string)=>void){
 const volume=new mol.VolumeData('','cube')
 const vec=(arr:number[])=>pos(arr[0]!,arr[1]!,arr[2]!)
 volume.size=vec(f.n);volume.origin=vec(f.origin);volume.unit=vec(f.step);volume.data=new Float32Array(f.data)
 if(f.positive)v.addIsosurface(volume,{isoval:f.level,color:q.density||q.field==='density'?rho:plus,opacity:q.opacity,smoothness:1})
 if(f.negative)v.addIsosurface(volume,{isoval:-f.level,color:minus,opacity:q.opacity,smoothness:1})
 f.atoms.forEach((a,i)=>atom(v,a,q.kind==='cube'?.17:Math.min(.17/(q.nuclearCharge??1),f.step[0]!*.6),q.kind==='cube'&&q.legend,select,a.el+(i+1)))
 if(q.nodes){
  const center=f.origin.map((x,i)=>x+f.step[i]!*(f.n[i]!-1)/2)
  const lengths=f.step.map((s,i)=>s*(f.n[i]!-1)*.41)
  const j=['yz','xz','xy'].indexOf(q.plane)
  const corner=(a:number,b:number)=>{
   const p=[a,b];p.splice(j,0,q.offset/.82)
   return vec(center.map((x,i)=>x+p[i]!*lengths[i]!))
  }
  for(const d of [-1,1]){
   v.addLine({start:corner(-1,d),end:corner(1,d),color:'#71918b'})
   v.addLine({start:corner(d,-1),end:corner(d,1),color:'#71918b'})
  }
  ;['x','y','z'].forEach((name,i)=>{
   const end=vec(center.map((x,k)=>x+(k===i?lengths[i]!:0)))
   v.addLine({start:vec(center),end,color:'#6f8580'})
   v.addLabel(name,{position:end,fontColor:'#214a46',fontSize:14,showBackground:false},undefined,true)
  })
 }
}
