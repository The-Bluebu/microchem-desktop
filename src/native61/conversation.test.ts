import {compileExercise,registerExercise} from './exercises'
import {appendExerciseCopy,builtinTasks,loadUserTasks} from '../student/tasks'
import { dilutionDraft } from './experiment'
import { parseSelection } from './sourceChoice'
import {expect,it,vi} from 'vitest'
import type {AiBridge,AiState,AiReply} from '../scene/ai/policy'
import {approvedTeachingPrompt,Conversation,prepare} from './conversation'
import type {PubChemLookupResult} from '../scene/ai/policy'
import {validateStructure} from '../chemistry/api'
import {TeachingTask} from './agent'
import {readDraft} from './answerDraft'
import {turns} from './turnFormat'
import {ResourceIndex} from './search'
vi.mock('../chemistry/api',()=>({validateStructure:vi.fn()}))

async function setup(){
 const task=new TeachingTask(new ResourceIndex())
 await task.execute({tool:'search',query:'自拟计量'})
 const state={enabled:true,model:'local',baseUrl:'https://example.test',sessionBudget:8000,sessionSpent:0} as AiState
 const complete=vi.fn<AiBridge['complete']>()
 const off=vi.fn()
 const ai={state:async()=>state,complete,cancel:vi.fn(async()=>{}),onChunk:()=>off} as unknown as AiBridge
 const c=new Conversation()
 const send=(action:'explain'|'equation'|'plan'='explain')=>c.send(task,action,[],{state,text:prepare(task,action,[])},ai,undefined,()=>{})
 return {c,send,ai,state,task,complete,off}
}
it('drops cancelled replies, releases stream, requires new consent before restart',async()=>{
 const {c,send,complete,ai,off}=await setup()
 let release!:(value:AiReply)=>void
 complete.mockReturnValueOnce(new Promise(resolve=>{release=resolve}))
 const pending=send()
 await Promise.resolve()
 c.cancel()
 expect(ai.cancel).toHaveBeenCalledTimes(1)
 expect(off).toHaveBeenCalledTimes(1)
 complete.mockResolvedValueOnce({text:'正常'} as AiReply)
 await send()
 release({text:'过期'} as AiReply)
 expect(await pending).toBeUndefined()
 expect(c.text).toBe('正常')
})
it('allows repeated teacher retries while preserving the configured session budget',async()=>{
 const {send,complete,ai,state}=await setup()
  complete.mockRejectedValue(new Error('temporary provider failure'))
  for(let i=0;i<4;i++)await send()
  expect(complete).toHaveBeenCalledTimes(4)
 ai.state=async()=>({...state,sessionSpent:8000})
 await send()
  expect(complete).toHaveBeenCalledTimes(4)
})
it('makes at most one schema-guided plan correction before any native tool can run',async()=>{
 const {c,ai,state,task,complete}=await setup()
 const invalid=JSON.stringify({title:'不合规组合',steps:[
  {kind:'fuelCell',hydrogen:4,oxygen:2},
  {kind:'daniellCell',zinc:4,copper:4,bridge:8,circuitClosed:true,bridgeConnected:true},
 ]})
 const valid=JSON.stringify({title:'盐酸与乙酸稀释对照',steps:[{kind:'dilution',initial:.1,decades:3,plot:'fraction'}]})
 complete.mockResolvedValueOnce({text:invalid} as AiReply).mockResolvedValueOnce({text:valid} as AiReply)
 const prompt=prepare(task,'plan',[])
 await c.send(task,'plan',[],{state,text:prompt},ai,undefined,()=>{})
 expect(c.stage).toBe('done')
 expect(c.plan?.steps).toEqual([{kind:'dilution',initial:.1,decades:3,plot:'fraction'}])
 expect(complete).toHaveBeenCalledTimes(2)
 expect(String(complete.mock.calls[1]?.[0]?.text)).toContain('原生协议校验反馈')
 expect(String(complete.mock.calls[1]?.[0]?.text)).toContain('保留教师原始目标')
 expect(c.text).toBe('')
})
it('stops after one invalid plan correction and never retains raw invalid model output',async()=>{
 const {c,ai,state,task,complete}=await setup()
 const invalid=JSON.stringify({title:'越界组合',steps:[
  {kind:'fuelCell',hydrogen:4,oxygen:2},
  {kind:'daniellCell',zinc:4,copper:4,bridge:8,circuitClosed:true,bridgeConnected:true},
 ]})
 complete.mockResolvedValueOnce({text:invalid} as AiReply).mockResolvedValueOnce({text:invalid} as AiReply)
 await c.send(task,'plan',[],{state,text:prepare(task,'plan',[])},ai,undefined,()=>{})
 expect(complete).toHaveBeenCalledTimes(2)
 expect(c.stage).toBe('failed')
 expect(c.failure?.stage).toBe('task-validation')
 expect(c.message).toContain('最多有一个由 Agent 直接设参的实验')
 expect(c.message).toContain('只进行了一次格式修正')
 expect(c.text).toBe('')
})
it('rejects a corrected plan marked truncated even if its visible JSON parses',async()=>{
 const {c,ai,state,task,complete}=await setup()
 const invalid=JSON.stringify({title:'越界计划',steps:[
  {kind:'fuelCell',hydrogen:4,oxygen:2},
  {kind:'daniellCell',zinc:4,copper:4,bridge:8,circuitClosed:true,bridgeConnected:true},
 ]})
 const apparentlyValid=JSON.stringify({title:'稀释对照',steps:[{kind:'dilution',initial:.1,decades:3,plot:'fraction'}]})
 complete.mockResolvedValueOnce({text:invalid} as AiReply).mockResolvedValueOnce({text:apparentlyValid,truncated:true} as AiReply)
 await c.send(task,'plan',[],{state,text:prepare(task,'plan',[])},ai,undefined,()=>{})
 expect(c.stage).toBe('failed')
 expect(c.plan).toBeUndefined()
 expect(c.message).toContain('格式修正响应被截断')
 expect(c.message).toContain('未运行工具、未修改工程、未保存')
})
it('keeps the failure stage and useful provider error when a task call fails',async()=>{
 const {c,send,complete}=await setup()
 complete.mockRejectedValueOnce(new Error('temporary provider failure'))
 await send()
 expect(c.stage).toBe('failed')
 expect(c.failure).toEqual({stage:'model-call',message:'temporary provider failure'})
})
it('sends the exact teacher-approved canvas context and rejects mismatched approved text before calling the model',async()=>{
 const {c,ai,state,task,complete}=await setup()
 const canvasContext='工程名称：双分子比较\n当前原生资源：水、二氧化碳\n本机测量：H₂O H–O–H 103.9799°；CO₂ O–C–O 180°'
 const base=prepare(task,'explain',[])
 const sent=approvedTeachingPrompt(base,canvasContext)
 complete.mockResolvedValueOnce({text:'已读取当前画布摘要。'} as AiReply)
 await c.send(task,'explain',[],{state,text:sent,canvasContext},ai,undefined,()=>{})
 expect(c.stage).toBe('done')
 expect(complete).toHaveBeenCalledWith(expect.objectContaining({text:sent}))
 expect(String(complete.mock.calls[0]?.[0]?.text)).toContain(canvasContext)
 expect(String(complete.mock.calls[0]?.[0]?.text)).not.toContain('坐标')

 const second=new Conversation()
 await second.send(task,'explain',[],{state,text:base+'\n未获准的额外内容',canvasContext},ai,undefined,()=>{})
 expect(second.failure?.stage).toBe('task-preparation')
 expect(complete).toHaveBeenCalledTimes(1)
})
it('accepts only a measurement intent from the model and leaves numerical execution to the native canvas',async()=>{
 const {c,ai,state,task,complete}=await setup()
 const context='工程名称：NaCl 晶胞\n当前活动结构：氯化钠（岩盐）\n当前可测量点（元素与画布编号，不含坐标）：Na 1、Cl 23'
 const base=prepare(task,'measure',[])
 const text=approvedTeachingPrompt(base,context)
 complete.mockResolvedValueOnce({text:'{"kind":"distance","points":["Na 1","Cl 23"],"minimumImage":true}'} as AiReply)
 await c.send(task,'measure',[],{state,text,canvasContext:context},ai,undefined,()=>{})
 expect(c.stage).toBe('done')
 expect(c.measurementIntent).toEqual({kind:'distance',points:['Na 1','Cl 23'],minimumImage:true})
 expect(c.text).toContain('minimumImage')
 expect(c.text).not.toContain('2.8201')
})
it('prepares a canvas-bound measurement action without requiring an unrelated search phase',async()=>{
 const {c,ai,state,complete}=await setup()
 const task=new TeachingTask(new ResourceIndex())
 task.startCanvasMeasurement('基于当前画布测量 Na 1 与 Cl 23 的周期距离')
 const context='工程名称：NaCl 晶胞\n当前活动结构：氯化钠（岩盐）\n当前可测量点（元素与画布编号，不含坐标）：Na 1、Cl 23'
 const text=approvedTeachingPrompt(prepare(task,'measure',[]),context)
 complete.mockResolvedValueOnce({text:'{"kind":"distance","points":["Na 1","Cl 23"],"minimumImage":true}'} as AiReply)
 await c.send(task,'measure',[],{state,text,canvasContext:context},ai,undefined,()=>{})
 expect(c.stage).toBe('done')
 expect(c.measurementIntent?.points).toEqual(['Na 1','Cl 23'])
 expect(complete).toHaveBeenCalledOnce()
})
it('requires the separately approved current-canvas point labels before requesting measurement intent',async()=>{
 const {c,ai,state,task,complete}=await setup()
 await c.send(task,'measure',[],{state,text:prepare(task,'measure',[])},ai,undefined,()=>{})
 expect(c.stage).toBe('failed')
 expect(c.failure?.stage).toBe('task-preparation')
 expect(complete).not.toHaveBeenCalled()
})
it('uses one matching public structure and local chemistry validation before asking the model to generate one',async()=>{
 const {c,ai,state,task,complete}=await setup()
 task.searchTerms=['乙醇','ethanol']
 const record:PubChemLookupResult={compound:{cid:702,formula:'C2H6O',inchiKey:'LFQSCWFLJHTTHZ-UHFFFAOYSA-N',smiles:'CCO',iupacName:'ethanol'},
  citation:{url:'https://pubchem.ncbi.nlm.nih.gov/compound/702',title:'ethanol',provider:'PubChem',identifier:'CID 702',retrievedAt:'2026-12-20T00:00:00.000Z',kind:'record',text:'ethanol structure record'}}
 const lookup=vi.fn().mockResolvedValueOnce({ok:false,code:'not-found',message:'未找到对应公开记录。'}).mockResolvedValueOnce({ok:true,value:record})
 const prior=window.microchemResearch
 window.microchemResearch={pubchemLookup:lookup}
 vi.mocked(validateStructure).mockResolvedValueOnce({api_version:'1',valid:true,normalized:{canonical_smiles:'CCO',molfile:''},
  properties:{formula:'C2H6O',net_charge:0,atom_count:9,heavy_atom_count:3,bond_count:8,assigned_stereocenters:0,unassigned_stereocenters:0,stereochemistry_summary:'none'},diagnostics:[]})
 try{
  const turn=await c.send(task,'molecule',[],{state,text:prepare(task,'molecule',[])},ai,undefined,()=>{})
  expect(turn?.answer).toContain('CID 702')
  expect(c.molecule).toMatchObject({name:'乙醇',formula:'C2H6O',smiles:'CCO'})
  expect(complete).not.toHaveBeenCalled()
  expect(lookup).toHaveBeenCalledTimes(2)
 }finally{window.microchemResearch=prior}
})
it('checks generated equations locally, never treats model as teacher',async()=>{
 const {send,complete,task}=await setup()
 complete.mockResolvedValueOnce({text:JSON.stringify({title:'课堂样本',equation:'2Li + Cl2 -> 2LiCl'})} as AiReply)
 await send('equation')
 expect(task.phase).toBe('preview')
 expect(()=>task.confirm(false,vi.fn())).toThrow()
 expect(readDraft('{"title":"x","equation":"a","save":true}')).toBeNull()
 expect(readDraft('{"title":" ","equation":"a"}')).toBeNull()
})
it('limits volunteered history to two complete turns and excludes private matches',async()=>{
 const {task}=await setup()
 task.hits.push({resource:{id:'personal:a',title:'机密'}} as typeof task.hits[number])
 expect(prepare(task,'explain',[])).not.toContain('机密')
 expect(turns(['过去','现在','后来'].map(question=>({question,answer:'回答'})))).not.toContain('过去')
})

it('keeps resource follow-up short and grounded in local match evidence',async()=>{
  const {task}=await setup()
  task.hits.push({resource:{version:1,id:'experiment:electrolytes',kind:'experiment',title:'电解质',aliases:[],formulas:[],facts:[],sources:['原生电解质模型'],review:'待审核',target:'electrolytes'},score:81,reason:'别名和教学目标相关'})
  const prompt=prepare(task,'explain',[])
  expect(prompt).toContain('最多 3 条短句')
  expect(prompt).toContain('本机匹配：别名和教学目标相关')
  expect(prompt).toContain('原生电解质模型')
})

it('confines structure plans to the current public result and checks native experiment bounds',()=>{
  expect(parseSelection('{"ids":["unknown"]}',['water'])).toBeNull()
  expect(parseSelection('{"ids":["water","water"]}',['water'])).toBeNull()
  expect(parseSelection('{"ids":["water"]}',['water'])).toEqual(['water'])
  const valid={initial:.01,decades:4,plot:'pH'}
  for (const extra of [{initial:'0.01'},{initial:.02},{decades:7},{save:true},{plot:'ph'}])
    expect(()=>dilutionDraft(JSON.stringify({...valid,...extra}))).toThrow()
  const plan=dilutionDraft(JSON.stringify(valid))
  expect(plan.points[2]!.analytical).toBeCloseTo(1e-6,10)
  expect(plan.points[2]!.weak.pH).toBeGreaterThan(plan.points[0]!.weak.pH)
})

it('pins the original graph and rules, rejects injected review fields and duplicate writes',async()=>{
  const index=new ResourceIndex()
  const source=builtinTasks[0]!
  registerExercise(index,source,false)
  const task=new TeachingTask(index)
  await task.execute({tool:'search',query:'请出一道关于H2O的练习'})
  const response={id:source.id,title:'新练习',prompt:'请搭建水分子。'}
  for(const extra of [{id:'wrong'},{reviewStatus:'reviewed'},{targets:[]},{title:' '}]){
    expect(()=>compileExercise(task,JSON.stringify({...response,...extra}))).toThrow()
  }
  const copy=compileExercise(task,JSON.stringify(response))
  expect(copy.targets).toEqual(source.targets)
  expect(copy.targets).not.toBe(source.targets)
  expect(copy.enabledRuleIds).toEqual(source.enabledRuleIds)
  expect(copy.reviewStatus).toBe('pending')
  appendExerciseCopy(copy)
  expect(loadUserTasks().find(t=>t.id===copy.id)).toEqual(copy)
  expect(()=>appendExerciseCopy(copy)).toThrow()
})
