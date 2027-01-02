import {z} from 'zod'
import {SimulationTimeline} from '../simulation/timeline'
import {fractionsAtPh} from '../core/aqueous'
import {refinePh,equilibrium,solutionFamilies,mixture,type Mix} from './solution'
import {phosphateSpecies} from '../expansion/phosphate-equilibrium/phosphateModel'
import type {Plot} from './plots'

export const linkSchema=z.strictObject({revision:z.literal(1),ml:z.number().finite().nonnegative(),axis:z.enum(["ph","volume"]).optional(),layout:z.enum(['all','ph','species','scene']).optional()})
export type Link=z.infer<typeof linkSchema>
export const presets:Record<string,Mix>={
 '磷酸滴定':{temperature:25,doses:[{reagent:'H3PO4',mmol:.2,ml:40},{reagent:'NaOH',mmol:.8,ml:40}]},
 '乙酸缓冲':{temperature:25,doses:[{reagent:'CH3COOH',mmol:.25,ml:30},{reagent:'CH3COONa',mmol:.15,ml:20},{reagent:'HCl',mmol:.3,ml:30}]},
 '氨缓冲':{temperature:25,doses:[{reagent:'NH3',mmol:.3,ml:40},{reagent:'NH4Cl',mmol:.1,ml:10},{reagent:'HCl',mmol:.45,ml:45}]}
}
const families=[phosphateSpecies,['CH₃COOH','CH₃COO⁻'],['NH₄⁺','NH₃']]
function freeze<T>(v:T):T{
 if(v&&typeof v==='object'&&!Object.isFrozen(v)){
  Object.values(v).forEach(freeze)
  Object.freeze(v)
 }
 return v
}
export function series(raw:Mix){
 const mix=freeze(mixture.parse(raw)),fixed=mix.doses.slice(0,-1),last=mix.doses.at(-1)!
 const max=last.ml
 if(!max||!fixed.some(d=>d.ml>0)||!last.mmol||mix.doses.some(d=>/^(Ag|Mg)/.test(d.reagent)))
  throw Error('联动需要起始溶液和末行滴定液，暂限无金属沉淀的酸碱体系。')
 const strong=fixed.some(d=>d.mmol>0&&((d.reagent==='HCl'&&last.reagent==='NaOH')||(d.reagent==='NaOH'&&last.reagent==='HCl')))&&
  fixed.every(d=>['HCl','NaOH','NaCl','H2O'].includes(d.reagent))
 const water=['H⁺','OH⁻']
 const revision=JSON.stringify(mix)
 let solves=0
 function solve(ml:number){
  if(!Number.isFinite(ml)||ml<0||ml>max)throw Error('滴加体积超出范围')
  const s=equilibrium({...mix,doses:[...fixed,{...last,ml,mmol:last.mmol*(ml/max)}]})
  const names=strong?water:families.find(group=>group.some(name=>s.ions.some(v=>v.name===name)))!
  if(!names)throw Error('初始投料必须含有可跟踪的酸碱族。')
  const amounts=names.map(name=>s.ions.find(v=>v.name===name)?.c??0)
  const sum=amounts.reduce((a,b)=>a+b,0)
  return freeze({ml,pH:s.pH,names,values:amounts.map(v=>v/sum),s,batch:++solves,revision,experimentId:'plot-main'})
 }
 // Resolve steep equivalence regions with actual solves, never spline chemistry.
 const points=refinePh(t=>solve(max*t),p=>p.pH,160)
 freeze(points)
 if(points.some(p=>p.names!==points[0]!.names))throw Error('滴定前后必须跟踪同一酸碱族，请调整投料顺序。')
 const cache=new Map(points.map(p=>[p.ml,p]))
 const at=(v:number)=>{
  const ml=v
  const found=cache.get(ml)
  if(found)return found
  const p=solve(v)
  if(cache.size>=points.length+350)cache.delete(Array.from(cache.keys())[points.length]!)
  cache.set(ml,p)
  return p
 }
 const family=solutionFamilies(points[0]!.s.totals).find(f=>f.total>0)!
 const distribution=freeze(Array.from({length:561},(_,i)=>{
  const pH=i/40
  if(!strong)return {pH,values:fractionsAtPh(family,pH)}
  const h=10**(-pH),oh=points[0]!.s.constants.Kw/h
  return {pH,values:[h/(h+oh),oh/(h+oh)]}
 }))
 const range=points.map(p=>p.pH)
 const minPh=Math.min(...range),maxPh=Math.max(...range)
 if(minPh<0||maxPh>14)throw Error('超出联动图 pH 0–14 范围')
 return {strong,mix,max,last,points,at,revision,distribution,minPh,maxPh,get solves(){return solves}}
}
export type Series=ReturnType<typeof series>
export type Point=Series['points'][number]
export function linkedPlot(mix:Mix,link:Link):Plot{
 const a=series(mix),p=a.at(link.ml)
 return {title:'多视图滴定 · '+a.last.reagent,x:'滴加量 / mL',unit:'pH',names:['pH'],source:p.s.provenance,version:'1',markers:[],rows:a.points.map(r=>({x:r.ml,values:[r.pH]})),snapshot:p.s}
}
// Invert only within observed brackets. Flat segments are intervals, not unique roots.
export function candidates(a:Series,target:number,index=-1){
 if(!Number.isFinite(target)||!Number.isInteger(index)||index< -1||index>=a.points[0]!.names.length)throw Error('反查变量或读数无效')
 const result:{ml:number;end?:number}[]=[]
 const value=(p:Point)=>index<0?p.pH:p.values[index]!
 for(let i=1;i<a.points.length;i++){
  const l=a.points[i-1]!,r=a.points[i]!,x=value(l),y=value(r)
  if(target<Math.min(x,y)||target>Math.max(x,y))continue
  if(x===y){
   const prev=result.at(-1)
   if(prev?.end===l.ml||prev?.ml===l.ml)prev.end=r.ml
   else result.push({ml:l.ml,end:r.ml})
   continue
  }
  if(target===x||target===y){
   const exact=target===x?l.ml:r.ml
   if(result.at(-1)?.ml!==exact&&result.at(-1)?.end!==exact)result.push({ml:exact})
   continue
  }
  let lo=l.ml,hi=r.ml
  for(let k=0;k<36;k++){
   const mid=(lo+hi)/2
   if((value(a.at(mid))<target)===(x<y))lo=mid
   else hi=mid
  }
  const ml=(lo+hi)/2
  if(Math.abs(value(a.at(ml))-target)<1e-7&&Math.abs((result.at(-1)?.ml??-1)-ml)>1e-8)result.push({ml})
 }
 return result
}
type Origin='load'|'timeline'|'input'|'ph'|'species'|'step'|'reset'|'reverse'
let generation=0
export const diagnostics={subscriptions:0,callbacks:0}
export function linkedStore(a:Series,initial:number){
 const timeline=new SimulationTimeline(18000)
 const version=++generation
 const state=(point:Point,source:Origin,playing:boolean)=>Object.freeze({point,source,version,playing,progress:point.ml/a.max})
 let current=state(a.at(initial),'load',false),muted=false
 timeline.seek(current.progress)
 const listeners=new Set<()=>void>()
 let stop:(()=>void)|undefined
 function dispatch(ml:number,source:Origin,expected=version){
  if(!listeners.size||expected!==version)return
  const point=a.at(ml)
  if(source!=='timeline'){
   muted=true;timeline.pause();timeline.seek(ml/a.max);muted=false
  }
  const playing=timeline.snapshot.playing
  if(point===current.point&&playing===current.playing)return
  current=state(point,source,playing)
  diagnostics.callbacks++
  listeners.forEach(f=>f())
 }
 return {version,dispatch,get:()=>current,play:()=>{if(listeners.size)timeline.play()},pause:()=>timeline.pause(),
  subscribe(fn:()=>void){
   listeners.add(fn);diagnostics.subscriptions++
   stop??=timeline.subscribe(t=>{if(!muted)dispatch(t.progress===current.progress?current.point.ml:t.progress*a.max,'timeline',version)})
   return ()=>{
    if(listeners.delete(fn))diagnostics.subscriptions--
    if(!listeners.size){stop?.();stop=undefined;timeline.dispose()}
   }
  }}
}
