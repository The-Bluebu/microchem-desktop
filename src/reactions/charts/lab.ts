import {z} from 'zod'
import {dose,refinePh,equilibrium,type Mix} from './solution'
import {series} from './linked'
import {base,runRates} from './rates'

export const kinds={titration:'滴定与缓冲',phase:'沉淀与再溶解',rate:'温度与速率'}
const kind=z.enum(['titration','phase','rate'])
const vessel=z.enum(['A','B'])
const amount=z.number().positive().max(250)
const step=z.discriminatedUnion('op',[
 dose.extend({op:z.literal('add'),to:vessel,ml:amount}),
 z.strictObject({op:z.literal('transfer'),from:vessel,ml:amount}),
 z.strictObject({op:z.literal('sample'),from:vessel,ml:amount}),
 z.strictObject({op:z.literal('measure'),from:vessel}),
 z.strictObject({op:z.literal('trial'),T:z.number().min(260).max(350),cat:z.boolean()})
])
const index=z.number().int().min(0).max(32)
const steps=z.array(step).max(32)
export const lab=z.strictObject({revision:z.literal(1),kind,steps,cursor:index,pin:index.optional()})
export const labEdit=z.strictObject({kind:kind.optional(),append:steps.optional(),cursor:index.optional(),pin:index.nullable().optional()})
export type Lab=z.infer<typeof lab>
export type Step=z.infer<typeof step>
type Items=Mix['doses']
export const volume=(a:Items)=>a.reduce((v,d)=>v+d.ml,0)
const solve=(doses:Items)=>{
 if(volume(doses)>250+1e-9)throw Error('超过 250 mL 容量')
 return doses.length?equilibrium({temperature:25,doses}):undefined
}
export function replay(input:Lab){
 const q=lab.parse(input)
 if(Math.max(q.cursor,q.pin??0)>q.steps.length)throw Error('检查点不存在')
 const vessels:{A:Items;B:Items}={A:[],B:[]}
 let loss:Items[]=[],trial:ReturnType<typeof runRates>|undefined
 function snapshot(label:string){
  const A=solve(vessels.A),B=solve(vessels.B)
  return {label,...vessels,solutions:{A,B},loss,trial}
 }
 const history=[snapshot('初态')]
 for(const s of q.steps){
  if((s.op==='trial')!==(q.kind==='rate'))throw Error('该实验没有对应模型')
  if(s.op==='trial'){
   const probe=runRates({...base,time:0,duration:.01},s.T,s.cat)
   const duration=Math.min(3600,Math.max(.001,6/(probe.k+probe.k2)))
   trial=runRates({...base,time:duration,duration},s.T,s.cat)
   history.push(snapshot(s.T+' K · '+(s.cat?'有催化':'无催化')))
  }else if(s.op==='add'){
   const {to,reagent,ml,mmol}=s
   if((q.kind==='titration'&&/^(Ag|Mg)/.test(reagent))||['Mg(OH)2','AgCl'].includes(reagent))throw Error('此模式不支持该试剂或固体直投')
   if(reagent!=='H2O'&&!mmol)throw Error('请填写溶质量')
   vessels[to]=[...vessels[to],{reagent,ml,mmol}]
   history.push(snapshot(to+' + '+reagent+' · '+ml+' mL / '+mmol+' mmol'))
  }else{
   const a=vessels[s.from],v=volume(a)
   if(!v)throw Error('容器为空')
   if(s.op==='measure'){
    const r=solve(a)!
    history.push(snapshot(s.from+' · pH '+r.pH.toFixed(3)+' · 固相 '+(r.solidMol*1000).toPrecision(4)+' mmol'))
    continue
   }
   if(s.ml>v+1e-10)throw Error('取出量超过库存')
   const split=(f:number)=>a.map(d=>({...d,ml:d.ml*f,mmol:d.mmol*f}))
   const b=s.from==='A'?'B':'A',part=split(Math.min(1,s.ml/v))
   vessels[s.from]=Math.abs(v-s.ml)<1e-10?[]:split((v-s.ml)/v)
   if(s.op==='transfer')vessels[b]=vessels[b].concat(part)
   else loss=[...loss,part]
   history.push(snapshot(s.from+' → '+(s.op==='transfer'?b:'取样移出')+' · '+s.ml+' mL'))
  }
 }
 return history
}
export function revise(prev:Lab|undefined,input:z.input<typeof labEdit>){
 const e=labEdit.parse(input)
 // A bare kind is the teacher-confirmed restart in LabPanel. A patch may
 // repeat the current kind as metadata without discarding the existing vessels.
 const patch=e.append!==undefined||e.cursor!==undefined||e.pin!==undefined
 if(prev&&patch&&e.kind&&e.kind!==prev.kind)throw Error('不能在追加步骤时更换实验类型，请单独新建实验')
 const p=e.kind&&(!patch||!prev)?lab.parse({kind:e.kind,revision:1,steps:[],cursor:0}):prev
 if(!p)throw Error('请指定实验类型')
 const i=e.cursor??p.cursor
 if(i>p.steps.length)throw Error('步骤不存在')
 const more=e.append?.length
 if(more&&e.pin===undefined&&(p.pin??0)>i)throw Error('分支将覆盖固定对照，请先解除对照或返回对照步。')
 const q=lab.parse({...p,steps:more?p.steps.slice(0,i).concat(e.append!):p.steps,cursor:i+(more||0),pin:e.pin===null?undefined:e.pin??(more&&(p.pin??0)>i?undefined:p.pin)})
 replay(q)
 return q
}
export type Frame=ReturnType<typeof replay>[number]
export function report(f:Frame){
 if(f.trial)return f.label+' · k = '+f.trial.k.toPrecision(5)+' s⁻¹ · K = '+f.trial.K!.toPrecision(5)
 return (['A','B'] as const).map(id=>{
  const s=f.solutions[id]
  return id+(s?' '+volume(f[id]).toFixed(2)+' mL · pH '+s.pH.toFixed(3)+(s.solidName?' · '+s.solidName+' '+(1000*s.solidMol).toPrecision(4)+' mmol':'')+(s.totals.Ag?(s.totals.N?'（含氨、氯络合）':'（二元盐近似，不计络合）'):''):' 空')
 }).join(' / ')
}
export function curve(q:Lab,f:Frame,id:'A'|'B'){
 if(f.trial)return f.trial.points.map(p=>[p.t,p.y[0]!] as const)
 const s=q.steps[q.cursor-1],a=f[id]
 if(s?.op!=='add'||s.to!==id||a.length<2||!s.mmol)return []
 const mix:Mix={temperature:25,doses:a}
 if(q.kind==='titration'&&a.slice(0,-1).some(d=>/CH3COO|PO4|NH/.test(d.reagent)))return series(mix).points.map(p=>[p.ml,p.pH] as const)
 return refinePh(t=>{
  const ml=s.ml*t,r=equilibrium({...mix,doses:a.slice(0,-1).concat({reagent:s.reagent,ml,mmol:s.mmol*t})},90,!!f.solutions[id]?.totals.N)
  return [ml,q.kind==='phase'?r.solidMol*1000:r.pH] as const
 },r=>q.kind==='phase'?0:r[1],120)
}