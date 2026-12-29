import {captured,menu} from './labs5'
import {creators,experimentStep} from './creation4'
import {z} from 'zod'
import {validateReaction} from '../reactions/core'
import {playableScenes} from '../reactions/data/playable-scenes'
import {createSimulationSampler,defaults} from '../reactions/simulation/model'
import {createSceneDocument,createSceneHistory,executeSceneCommands,decodeSceneDocument,encodeSceneDocument,type SceneCommand} from '../scene/core'
import {buildLesson} from './structureLesson'
import type {SourceRecord} from '../scene/ui/sources'
import type {SearchService,Resource} from './contracts'

const text=z.string().trim().min(1).max(96).regex(/^[^<>\p{Cc}]+$/u)
const step=z.union([
  experimentStep,captured,
  z.strictObject({kind:z.enum(['molecule','crystal','animation']),query:text}),

])
export const planSchema=z.strictObject({title:text,steps:z.array(step).min(1).max(4)}).superRefine(({steps},context)=>{
  const structures=steps.filter(s=>s.kind==='molecule'||s.kind==='crystal')
  if(structures.length>2)context.addIssue({code:'custom',path:['steps'],message:'最多组合两个分子或晶体结构。'})
  if(steps.filter(s=>s.kind==='animation').length>1)context.addIssue({code:'custom',path:['steps'],message:'一个组合计划最多包含一个反应动画。'})
  if(steps.filter(s=>!('query' in s)&&s.kind!=='workbench').length>1)
    context.addIssue({code:'custom',path:['steps'],message:'一个组合计划最多有一个由 Agent 直接设参的实验；多个实验应使用原生比较模型或教师选参。'})
  const workbenchModels=steps.flatMap((s,index)=>s.kind==='workbench'?[{model:s.model,index}]:[])
  if(new Set(workbenchModels.map(s=>s.model)).size!==workbenchModels.length)
    context.addIssue({code:'custom',path:['steps'],message:'同一个教师选参实验不能重复加入组合计划。'})
})
export const modelPlan=planSchema.superRefine((p,context)=>{
  for(const [index,s] of p.steps.entries())if(s.kind==='workbench'&&(s.clip!==undefined||s.requiresRecapture))
    context.addIssue({code:'custom',path:['steps',index],message:'模型只能提出教师选参实验建议，不能提交已采集参数或要求重新采集。'})
})
export type Plan=z.infer<typeof planSchema>

export const planKey='microchem:plan:61:v1'
export const checkpoint=z.strictObject({plan:planSchema,ids:z.array(z.string().max(160)).max(4)})

export function writePlanCheckpoint(value:unknown){
  const safe=checkpoint.parse(value)
  const existing=readPlan()
  if(existing&&JSON.stringify(existing)!==JSON.stringify(safe))throw Error('已有组合断点，未覆盖')
  localStorage.setItem(planKey,JSON.stringify(safe))
  return safe
}

export function clearPlanCheckpointIfMatches(...values:unknown[]){
  try{
    const current=checkpoint.safeParse(JSON.parse(localStorage.getItem(planKey)??''))
    if(!current.success)return false
    const same=values.some(value=>{
      const candidate=checkpoint.safeParse(value)
      return candidate.success&&JSON.stringify(candidate.data)===JSON.stringify(current.data)
    })
    if(same)localStorage.removeItem(planKey)
    return same
  }catch{return false}
}

type PlanResponseResult={ok:true;plan:Plan}|{ok:false;reason:string}
function oneJsonObject(textValue:string):{ok:true;value:unknown}|{ok:false;reason:string}{
  const text=textValue.trim()
  try{return {ok:true,value:JSON.parse(text) as unknown}}catch{/* try one wrapped object below */}
  const objects:string[]=[]
  let start=-1,depth=0,quoted=false,escaped=false
  for(let i=0;i<text.length;i++){
    const char=text[i]!
    if(quoted){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char==='"')quoted=false;continue}
    if(char==='"'){quoted=true;continue}
    if(char==='{'){if(depth===0)start=i;depth++}
    else if(char==='}'&&depth>0){depth--;if(depth===0&&start>=0){objects.push(text.slice(start,i+1));start=-1}}
  }
  if(depth!==0||quoted)return {ok:false,reason:'JSON 未闭合或被截断。'}
  if(objects.length>1)return {ok:false,reason:'响应包含多个 JSON 对象。'}
  if(objects.length===0)return {ok:false,reason:depth>0?'JSON 未闭合或被截断。':'没有找到完整 JSON 对象。'}
  try{return {ok:true,value:JSON.parse(objects[0]!) as unknown}}catch{return {ok:false,reason:'JSON 语法无效。'}}
}

/** Validates model output without repairing chemistry, permissions, or omitted task steps. */
export function validateModelPlanResponse(textValue:string):PlanResponseResult{
  const decoded=oneJsonObject(textValue)
  if(!decoded.ok)return decoded
  const parsed=modelPlan.safeParse(decoded.value)
  if(parsed.success)return {ok:true,plan:parsed.data}
  const issue=parsed.error.issues[0]
  const safeMessages=new Set([
    '最多组合两个分子或晶体结构。','一个组合计划最多包含一个反应动画。',
    '一个组合计划最多有一个由 Agent 直接设参的实验；多个实验应使用原生比较模型或教师选参。',
    '同一个教师选参实验不能重复加入组合计划。',
    '模型只能提出教师选参实验建议，不能提交已采集参数或要求重新采集。',
  ])
  return {ok:false,reason:issue?.code==='custom'&&safeMessages.has(issue.message)
    ?issue.message:'任务步骤字段、参数范围或资源类型不符合原生计划协议。'}
}
export function singleMoleculePlanQuery(value:Plan){
  const [only]=value.steps
  return value.steps.length===1&&only?.kind==='molecule'?only.query:undefined
}
export const planInstruction='将教师要求拆解为原生组合课件。只返回 JSON 对象 title 和 steps 数组。结构步骤为 {"kind":"molecule","query":"物质名称"} 或 kind 为 crystal，可选零至两个，教师只要实验或动画时不添加结构。可选一个 animation 用 query 指明反应名。盐酸与乙酸对比必须用一个原生稀释模型步骤，因为该模型在同一界面中同时计算强酸和弱酸；不要按酸的种类拆分步骤。可选稀释对比 {"kind":"dilution","initial":0.01,"decades":2,"plot":"pH"}，initial 限 0.1、0.01、0.001、0.0001，decades 整数 1 至 6，plot 可为 pH、anion 或 fraction。总计最多四步，直接给数值的实验最多一个，可额外加入不同的教师选参实验。也可改用二氧化氮二聚平衡 {"kind":"nitrogenDimer","nitrogenMmol":30,"kelvin":298.15,"volume":1.5}，NO₂计量总量 5–50 mmol 整数，温度 285–345 K 步长0.05，体积1.5–7 L 步长0.1。或磷酸滴定 {"kind":"phosphate","total":0.01,"acid":25,"base":0.01}，磷酸浓度0.001–0.05、强碱浓度0.005–0.05 mol/L，步长0.001，酸体积20–50 mL，步长5。或氨与铵根缓冲 {"kind":"ammoniaBuffer","totalMmol":5,"initialAmmoniumFraction":0.5}，总氨1、5或10 mmol，铵根初始形式分数0.25、0.5或0.75。只按所需选择，无法满足则说明限制。不得指定文件或权限。氢氧燃料电池可用 {"kind":"fuelCell","hydrogen":4,"oxygen":2}，氢0–12氧0–8 mmol 步长0.5。锌铜电池可用 {"kind":"daniellCell","zinc":4,"copper":4,"bridge":8,"circuitClosed":true,"bridgeConnected":true}，锌铜各0–12步长0.25，盐桥0–24步长0.5，单位mmol。其他实验仅能建议教师选参，格式 {"kind":"workbench","model":"下表ID"}，不得提交clip或代答。'+menu+'。教师选参项可附加同级字段 "advice":{"key":"字段名","value":数值,"reason":"理由"}，不可写在顶层，不要加单位字段。仅限下列模型及参数。key 为参数名，value 为数值，reason 简述教学依据，不超过100字。括号内是单位、范围和步长。无合适依据省略 advice。'
export type Lookup={index:SearchService;source:(r:Resource)=>SourceRecord|undefined}
export function resolveOptions(plan:Plan,local:Lookup){
  return plan.steps.map(s=>{
    if(!('query' in s))return []
    return local.index.search(s.query,s.kind).map(h=>h.resource).filter(r=>
      r.kind===s.kind&&(s.kind==='animation'?playableScenes.some(p=>p.reaction.id===r.id):!!local.source(r))).slice(0,10)
  })
}
export async function assemble(input:Plan,ids:string[],local:Lookup,signal:AbortSignal,report:(label:string)=>void){
  signal.throwIfAborted()
  const plan=planSchema.parse(input)
  const choices=resolveOptions(plan,local)
  const structures:SourceRecord[]=[]
  const commands:SceneCommand[]=[]
  for(const [i,s] of plan.steps.entries()){
    signal.throwIfAborted()
    if(s.kind==='workbench'){
      if(!s.clip||s.requiresRecapture)throw Error('请先在原生界面采集实验参数')
      commands.push({type:'experiment.upsert',clip:{...s.clip,id:crypto.randomUUID()}})
      report('教师选参 · 版本与参数范围通过，科学内容待核对')
      continue
    }
    if(!('query' in s)){
      const {clip,message}=creators[s.kind].execute(s)
      commands.push({type:'experiment.upsert',clip})
      report(message)
      continue
    }
    const selected=choices[i]?.find(r=>r.id===ids[i])
    if(!selected)throw Error('缺少对应资源或选择已失效，请调整检索条件')
    if(s.kind==='animation'){
      const scene=playableScenes.find(p=>p.reaction.id===selected.id)
      if(!scene||!validateReaction(scene.reaction).valid)throw Error('反应未通过守恒检查')
      const sample=createSimulationSampler(scene,defaults)
      for(const time of [0,.5,1]){
        const state=sample(time)
        if(![state.extent,state.endpoint,...Object.values(state.amounts)].every(Number.isFinite))throw Error('反应模型读数异常')
      }
      commands.push({type:'reaction.upsert',clip:{id:crypto.randomUUID(),reactionId:selected.id,reactionRevision:scene.reaction.revision,
        title:selected.title,origin:'ai',parameters:{...defaults},progress:0,speed:1,layers:{macro:true,micro:true,equation:true,quantity:true}}})
      report('反应守恒及三帧计算 · '+selected.title)
    }else{
      const row=local.source(selected)
      if(!row||row.kind!==s.kind)throw Error('没有对应坐标文件')
      structures.push(row)
    }
  }
  const base=structures.length?await buildLesson(structures,signal,true):createSceneDocument(plan.title)
  signal.throwIfAborted()
  for(const r of structures)report('已读取原生结构 · '+r.name+' · '+r.review)
  const initial=createSceneHistory({...base,title:plan.title})
  const doc=commands.length?executeSceneCommands(initial,commands).document:initial.document
  return decodeSceneDocument(encodeSceneDocument(doc))
}

export function readPlan(){
  try{return checkpoint.parse(JSON.parse(localStorage.getItem(planKey)??''))}catch{return undefined}
}
