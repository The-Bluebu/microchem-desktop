import {z} from 'zod'
import {hydrogen,ionState,ions} from './hydrogen'
const legacy={'1s':'1s','2s':'2s','2px':'2pₓ','2py':'2pᵧ','2pz':'2p(z)','3dxy':'3dₓᵧ','3dxz':'3dₓz','3dyz':'3dᵧz','3dx2-y2':'3dₓ²₋ᵧ²','3dz2':'3d(z²)',NH3:'NH₃',H2O:'H₂O',methanol:'CH₃OH',glycine:'甘氨酸 · 中性分子',sigma:'σ 成键',sigmaStar:'σ* 反键',pi:'π 成键',piStar:'π* 反键',cube:'本地 CUBE'}
export type Kind=keyof typeof legacy | `${number}${string}`
export const names:Record<Kind,string>={...legacy}
for(const key of hydrogen.keys()) names[key as Kind]??=key
export const orbital=z.strictObject({
 nuclearCharge:z.number().int().min(1).max(ions.length).optional(),revision:z.literal(1),kind:z.enum(Object.keys(names) as [Kind,...Kind[]]),level:z.number().min(.01).max(.95),opacity:z.number().min(.15).max(1),
 plane:z.enum(['xy','xz','yz']),offset:z.number().min(-1).max(1),
 density:z.boolean(),flip:z.boolean(),domains:z.boolean(),pairs:z.boolean(),legend:z.boolean(),nodes:z.boolean(),
 hash:z.string().regex(/^[0-9a-f]{64}$/).optional(),field:z.enum(['orbit','density']).optional()
})
export type Orb=z.infer<typeof orbital>
export const initialOrb:Orb={revision:1,kind:'2px',level:.09,opacity:.78,plane:'xz',offset:0,density:false,flip:false,domains:true,pairs:true,legend:true,nodes:true}
export const info:Record<Kind,string>={
 '1s':'无径向或角节点。','2s':'球形径向节点 r = 2 a₀，内外异相。建议看中心切片。','2px':'节面 x = 0（yz）','2py':'节面 y = 0（xz）','2pz':'节面 z = 0（xy）',
 '3dxy':'两个节面 x = 0、y = 0','3dxz':'两个节面 x = 0、z = 0','3dyz':'两个节面 y = 0、z = 0','3dx2-y2':'两个节面 x = ±y','3dz2':'两个圆锥节点 2z² = x² + y²',
 NH3:'三角锥 · 3 个成键域和 1 对孤电子。',H2O:'V 形 · 2 个成键域和 2 对孤电子。',methanol:'甲醇 · C 周围近似四面体，O 上两对孤电子。',glycine:'中性 NH₂CH₂COOH，非两性离子。仅核对元素身份与连接。',
 sigma:'沿核间轴同相叠加',sigmaStar:'沿核间轴异相叠加，中间有节面',pi:'侧向同相叠加，核间轴所在 xy 平面为节面',piStar:'侧向异相叠加，另有核间中垂节面',cube:'本地标量网格，单位和计算来源由文件提供者确认。'
}
for(const [key,{n,l,m}] of hydrogen){
 const k=key as Kind
 info[k]=(info[k]??'')+' n = '+n+'，ℓ = '+l+' · 径向节点 '+(n-l-1)+'，角节点 '+l+(l>=3?'，实球谐 |m|='+Math.abs(m)+(m>0?' 余弦':m<0?' 正弦':''):'')
}
export const geometry=(k:Kind)=>['NH3','H2O','methanol','glycine'].includes(k)
export const overlap=(k:Kind)=>/^(pi|sigma)/.test(k)
export function describe(q:Orb){
 if(hydrogen.has(q.kind)){
  const state=ionState(q.kind,q.nuclearCharge)
  return names[q.kind]+' · '+state.ion+' 单电子解析场，Z = '+(q.nuclearCharge??1)+'。'+info[q.kind]+' · 能量 '+state.energy.toFixed(3)+' eV（非相对论、固定核）'
 }
 return names[q.kind]+' · '+(geometry(q.kind)?'VSEPR 教学几何，不是电子密度或分子轨道。':overlap(q.kind)?'未归一的函数叠加示意，不是计算分子轨道。':q.kind==='cube'?'文件声明 · 待核验。':'孤立氢原子解析场，Z = 1。')+info[q.kind]
}
export function psi(k:Kind,x:number,y:number,z:number):number{
 if(overlap(k)){
  const basis=k.startsWith('pi')?'2pz':'1s',a=basis==='1s'?1:2
  return psi(basis,x+a,y,z)+(k.endsWith('Star')?-1:1)*psi(basis,x-a,y,z)
 }
 const state=hydrogen.get(k)
 if(!state)throw Error('没有对应解析场')
 return state.value(x,y,z)
}
export type Atom={el:string;x:number;y:number;z:number}
export type Grid={origin:number[];step:number[];n:number[];atoms:Atom[];data:Float32Array}
export const symbols=['','H','He','Li','Be','B','C','N','O','F','Ne','Na','Mg','Al','Si','P','S','Cl','Ar']
function check(ok:unknown,msg:string){if(!ok)throw Error(msg)}
export function cube(text:string,field:Orb['field']):Grid{
 check(text.length<=8*1024*1024,'文件超过 8 MiB')
 const lines=text.split(/\r?\n/,41)
 check(!!field&&/\bbohr\b/i.test(lines[1]??'')&&!( /angstrom|Å|\b(?:nm|pm|cm|ang|nanometers?)\b/i.test(lines[1]!))&&new RegExp('\\b'+(field==='orbit'?'orbital':'density')+'\\b','i').test(lines[1]!)&&!/potential|esp|multi/i.test(lines[1]!)&&!(/orbital/i.test(lines[1]!)&&/density/i.test(lines[1]!)),'第二行需明确 BOHR 和 ORBITAL 或 DENSITY，不支持静电势或多场')
 const number=(s:string)=>{
  const x=Number(s.replace(/[dD]/,'e'))
  check(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?$/.test(s)&&Number.isFinite(x)&&Math.abs(x)<=1e6,'非法或非有限数值')
  return x
 }
 const line=(i:number,len:number)=>{
  const a=(lines[i]??'').trim().split(/\s+/)
  check(a.length===len,'头部不完整或多轨道文件')
  return a.map(number)
 }
 const head=line(2,4),count=head[0]!,origin=head.slice(1)
 check(Number.isInteger(count)&&count>=1&&count<=32,'仅支持单场、1–32 个原子')
 const n:number[]=[],step:number[]=[]
 for(let i=0;i<3;i++){
  const a=line(3+i,4)
  check(Number.isInteger(a[0])&&a[0]!>=3&&a[0]!<=80,'各维须为 3–80，正向 Bohr 网格')
  check(a.slice(1).every((v,j)=>i===j?v>=.001&&v<=10:v===0),'仅支持正向正交 xyz 步向量')
  n.push(a[0]!);step.push(a[i+1]!)
 }
 const size=n.reduce((a,b)=>a*b,1)
 check(size<=300000,'体素超出 30 万')
 const atoms=Array.from({length:count},(_,i)=>{
  const a=line(6+i,5),el=symbols[a[0]!]
  check(el&&a.slice(2).every((v,j)=>v>=origin[j]!&&v<=origin[j]!+step[j]!*(n[j]!-1)+1e-7),'仅支持原子序数 1–18，坐标须在网格中')
  return {el:el!,x:a[2]!,y:a[3]!,z:a[4]!}
 })
 check(new Set(atoms.map(a=>[a.x,a.y,a.z].join())).size===count,'原子位置重复')
 const data=new Float32Array(size)
 let index=0
 const start=lines.slice(0,6+count).reduce((s,l)=>s+l.length+1,0)
 for(const match of text.replace(/\r\n/g,'\n').slice(start).matchAll(/\S+/g)){
  check(index<size,'额外数据或多场')
  const v=number(match[0])
  check(field!=='density'||v>=0,'电子密度不能为负')
  data[index++]=v
 }
 check(index===size,'网格数据截断')
 return {origin,step,n,atoms,data}
}
export function analytic(kind:Kind,resolution?:number,Z=1,radius?:number):Grid{
 const n=hydrogen.get(kind)?.n??0
 const state=n?ionState(kind,Z):undefined
 const L=radius??(n>=4?2*n*n+3*n:kind.startsWith('3')?18:kind==='1s'||kind.startsWith('sigma')?5:10)/Z
 const half=resolution??(n>=4?48:32),size=2*half+1
 const data=new Float32Array(size**3),step=L/half
 let t=0
 for(let i=-half;i<=half;i++)for(let j=-half;j<=half;j++)for(let k=-half;k<=half;k++)data[t++]=state?state.value(i*step,j*step,k*step):psi(kind,i*step,j*step,k*step)
 const a=kind.startsWith('pi')?2:1
 return {origin:[-L,-L,-L],n:[size,size,size],step:[step,step,step],data,atoms:(overlap(kind)?[-a,a]:[0]).map(x=>({el:symbols[Z]!,x,y:0,z:0}))}
}
export function fieldGrid(q:Orb,raw?:string,resolution?:number):Grid & {max:number;level:number;budget:number;edge:boolean;positive:boolean;negative:boolean}{
 // Resolve the visible s lobes at the chosen isovalue even if only the nuclear core survives.
 const state=hydrogen.get(q.kind)
 let radius:number|undefined
 if(state?.l===0&&state.n>=3){
  const ion=ionState(q.kind,q.nuclearCharge)
  const cutoff=ion.value(0,0,0)*(q.density?Math.sqrt(q.level):q.level)
  for(let j=4096;j>=0;j--){
   if(Math.abs(ion.value(j*ion.limit/4096,0,0))>=cutoff){
    radius=Math.min(ion.limit,(j+1)*ion.limit/4096*1.22)
    break
   }
  }
 }
 // For separable real harmonics the angular maximum is independent of r.
 // P(r)/r² gives the squared radial envelope. Include the outermost surviving lobe.
 if(state && state.l>0 && state.n>=4 && q.density){
  const ion=ionState(q.kind,q.nuclearCharge)
  const dr=ion.limit/4096
  const envelope=(j:number)=>ion.probability(j*dr)/(j*dr)**2
  let peak=0
  for(let j=1;j<=4096;j++)peak=Math.max(peak,envelope(j))
  for(let j=4096;j>0;j--){
   if(envelope(j)>=peak*q.level*.95){
    radius=Math.min(ion.limit,(j+1)*dr*1.25)
    break
   }
  }
 }
 const grid=q.kind==='cube'?cube(raw??'',q.field):analytic(q.kind,resolution,hydrogen.has(q.kind)?q.nuclearCharge:1,radius)
 const {data,n}=grid
 let max=0
 for(let i=0;i<data.length;i++){
  const x=data[i]!
  data[i]=q.field==='density'&&q.kind==='cube'?x:q.density?x*x:q.flip?-x:x
  max=Math.max(max,Math.abs(data[i]!))
 }
 check(max>0,'场值全为零')
 const level=q.level*max,ny=n[1]!,nz=n[2]!
 let budget=0,edge=false,positive=false,negative=false
 for(let x=0;x<n[0]!;x++)for(let y=0;y<ny;y++)for(let z=0;z<nz;z++){
  const i=(x*ny+y)*nz+z,v=data[i]!,a=Math.abs(v)
  if(v>level)positive=true
  if(v< -level)negative=true
  if(a>=level&&(x*y*z===0||x===n[0]!-1||y===ny-1||z===nz-1))edge=true
  if(!x||!y||!z)continue
  let lo=v,hi=v
  for(const j of [i-1,i-nz,i-nz-1,i-ny*nz,i-ny*nz-1,i-ny*nz-nz,i-ny*nz-nz-1]){
   lo=Math.min(lo,data[j]!);hi=Math.max(hi,data[j]!)
  }
  if(lo<=level&&hi>level)budget+=5
  if(lo< -level&&hi>=-level)budget+=5
  if(budget>160000&&hydrogen.has(q.kind)&&ny>49)return fieldGrid(q,raw,(ny-1)/2-8)
  check(budget<=160000,'表面过于复杂，超过 16 万三角面预算')
 }
 return {...grid,max,level,budget,edge,positive,negative}
}
export type Field=ReturnType<typeof fieldGrid>
