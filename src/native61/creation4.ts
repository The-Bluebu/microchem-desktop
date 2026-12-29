import {fuelCellControls,fuelCellPoint} from '../reactions/expansion/fuel-cell/fuelCellModel'
import {daniellControls,daniellPoint} from '../reactions/expansion/daniell-cell/daniellCellModel'
import {ledger5} from './ledger5'
import {grid36} from './grid36'
import {z} from 'zod'
import {phosphateStep,phosphateDraft} from './phosphate36'
import {dimerDraft,dimerStep} from './dimer35'
import {dilutionDraft} from './experiment'
import {bufferCheck4} from './bufferCheck4'
import {totalOptions,fractions,bufferPoint,doseLimit} from '../reactions/expansion/ammonia-buffer/ammoniaModel'
import {readCheckpoint,experimentCheckpointRevision} from '../reactions/expansion/experimentCheckpoint'
import type {SceneExperimentClip} from '../scene/core'

const buffer=z.strictObject({kind:z.literal('ammoniaBuffer'),totalMmol:z.literal(totalOptions),initialAmmoniumFraction:z.literal(fractions)})
const dilution=z.strictObject({kind:z.literal('dilution'),initial:z.union([z.literal(.1),z.literal(.01),z.literal(.001),z.literal(.0001)]),decades:z.number().int().min(1).max(6),plot:z.enum(['pH','anion','fraction'])})
type Result={clip:SceneExperimentClip;message:string}
function register<T extends z.ZodType>(schema:T,label:string,run:(input:z.output<T>)=>Result){
  return {schema,label,execute:(input:unknown)=>run(schema.parse(input))}
}
const amount=(range:{min:number;max:number;step:number})=>z.number().refine(v=>grid36(v,range))
const fuel=z.strictObject({kind:z.literal('fuelCell'),hydrogen:amount(fuelCellControls[0]),oxygen:amount(fuelCellControls[1])})
const cell=z.strictObject({kind:z.literal('daniellCell'),zinc:amount(daniellControls[0]),copper:amount(daniellControls[1]),bridge:amount(daniellControls[2]),circuitClosed:z.boolean(),bridgeConnected:z.boolean()})
function current(s:z.infer<typeof fuel>|z.infer<typeof cell>):Result{
  const samples=[0,.25,.5,.75,1].map(t=>s.kind==='fuelCell'?fuelCellPoint(s,t):daniellPoint(s,t))
  if(!ledger5(samples))throw Error('电化学模型守恒核验失败')
  const {kind,...args}=s
  const clip:SceneExperimentClip={id:crypto.randomUUID(),title:kind==='fuelCell'?'氢氧燃料电池':'锌铜原电池与盐桥',modelId:kind,modelRevision:experimentCheckpointRevision,progress:0,
    parameters:kind==='fuelCell'?{...args,showLimit:false}:{...args,revealLimit:false}}
  readCheckpoint(kind,clip)
  return {clip,message:clip.title+' · 五点收支核验通过，进度为理想计量示意'}
}
export const creators={
  fuelCell:register(fuel,'氢氧燃料电池',current),
  daniellCell:register(cell,'锌铜原电池与盐桥',current),
  phosphate:register(phosphateStep,'磷酸滴定',s=>({clip:phosphateDraft(s),message:'磷酸滴定 · 八点物料、电荷及趋势通过'})),
  nitrogenDimer:register(dimerStep,'二氧化氮二聚平衡',s=>{
    const {clip,fraction}=dimerDraft(s)
    return {clip,message:'氮守恒与平衡商通过 · 平衡时以 NO₂ 存在的氮占 '+(fraction*100).toFixed(2)+'%'}
  }),
  dilution:register(dilution,'强弱酸稀释',({initial,decades,plot})=>{
    const {clip,points}=dilutionDraft(JSON.stringify({initial,decades,plot}))
    return {clip,message:'电解质守恒检查 · 乙酸 pH '+points.map(p=>p.weak.pH.toFixed(3)).join(' → ')}
  }),
  ammoniaBuffer:register(buffer,'氨与铵根缓冲',s=>{
    const samples=[-doseLimit,0,doseLimit].map(x=>bufferPoint(s,x))
    if(!bufferCheck4(samples,s.totalMmol))throw Error('缓冲体系电荷、总氨或酸度趋势异常')
    const clip:SceneExperimentClip={id:crypto.randomUUID(),title:'氨与铵根 · 缓冲对照',modelId:'ammoniaBuffer',
      modelRevision:experimentCheckpointRevision,progress:0,parameters:{totalMmol:s.totalMmol,initialAmmoniumFraction:s.initialAmmoniumFraction,gasToLiquidVolume:0,mode:'buffer'}}
    readCheckpoint('ammoniaBuffer',clip)
    return {clip,message:'总氨与电荷通过 · 初始 pH '+samples[1]!.initialPH.toFixed(2)}
  })
}
export const experimentStep=z.union(Object.values(creators).map(tool=>tool.schema))
export const bufferOptions={totalMmol:totalOptions,initialAmmoniumFraction:fractions}
