import {expect,it,vi} from 'vitest'
import {planSchema,assemble,readPlan,planKey,writePlanCheckpoint,clearPlanCheckpointIfMatches,singleMoleculePlanQuery,validateModelPlanResponse,type Plan} from './plan'
import {ResourceIndex} from './search'
const plan:Plan={title:'对照',steps:[{kind:'crystal',query:'冰'}]}
it('recognizes a one-molecule plan as an individual structure task, not a composition',()=>{
  expect(singleMoleculePlanQuery({title:'结构',steps:[{kind:'molecule',query:'紫杉醇'}]})).toBe('紫杉醇')
  expect(singleMoleculePlanQuery({title:'组合',steps:[{kind:'molecule',query:'氨'},{kind:'animation',query:'合成氨'}]})).toBeUndefined()
  expect(singleMoleculePlanQuery(plan)).toBeUndefined()
})
it('refuses privilege fields, unknown tools, excess work and invalid experiment boundaries',()=>{
  for(const extra of [{kind:'save'},{kind:'crystal',query:'冰',approved:true},{kind:'dilution',initial:1,plot:'pH',decades:7}]){
    expect(planSchema.safeParse({...plan,steps:[...plan.steps,extra]}).success).toBe(false)
  }
  expect(planSchema.safeParse({...plan,steps:Array(5).fill(plan.steps[0])}).success).toBe(false)
  localStorage.setItem(planKey,JSON.stringify({plan,ids:[],confirmed:true}))
  expect(readPlan()).toBeUndefined()
  localStorage.removeItem(planKey)
})
it('accepts one native acid-comparison step and reports combination limits without weakening them',()=>{
  const valid=validateModelPlanResponse(JSON.stringify({title:'强弱酸稀释对照',steps:[{kind:'dilution',initial:.1,decades:3,plot:'fraction'}]}))
  expect(valid).toMatchObject({ok:true,plan:{steps:[{kind:'dilution',initial:.1,decades:3,plot:'fraction'}]}})
  const invalid=validateModelPlanResponse(JSON.stringify({title:'越界计划',steps:[
    {kind:'fuelCell',hydrogen:4,oxygen:2},
    {kind:'daniellCell',zinc:4,copper:4,bridge:8,circuitClosed:true,bridgeConnected:true},
  ]}))
  expect(invalid).toEqual({ok:false,reason:'一个组合计划最多有一个由 Agent 直接设参的实验；多个实验应使用原生比较模型或教师选参。'})
})
it('accepts one wrapped plan object but rejects multiple objects and model-supplied captured parameters',()=>{
  expect(validateModelPlanResponse('计划如下： {"title":"NaCl","steps":[{"kind":"crystal","query":"NaCl 岩盐型晶胞"}]}'))
    .toMatchObject({ok:true,plan:{title:'NaCl'}})
  expect(validateModelPlanResponse('{} {}')).toEqual({ok:false,reason:'响应包含多个 JSON 对象。'})
  expect(validateModelPlanResponse('{"title":"NaCl","steps":[]} {')).toEqual({ok:false,reason:'JSON 未闭合或被截断。'})
  expect(validateModelPlanResponse(JSON.stringify({title:'不可信',steps:[{kind:'workbench',model:'electrolysis',clip:{}}]})))
    .toEqual({ok:false,reason:'任务步骤字段、参数范围或资源类型不符合原生计划协议。'})
})
it('stores an AI draft as a validated recovery point and clears only the matching plan after commit',()=>{
  localStorage.removeItem(planKey)
  const draft={title:'双结构比较',steps:[{kind:'molecule',query:'水'},{kind:'molecule',query:'二氧化碳'}]} as const
  writePlanCheckpoint({plan:draft,ids:[]})
  expect(readPlan()).toEqual({plan:draft,ids:[]})
  expect(()=>writePlanCheckpoint({plan,ids:[]})).toThrow('已有组合断点，未覆盖')
  expect(readPlan()).toEqual({plan:draft,ids:[]})
  expect(clearPlanCheckpointIfMatches({plan:{title:'其他任务',steps:[{kind:'crystal',query:'氯化钠'}]},ids:[]})).toBe(false)
  expect(readPlan()).toEqual({plan:draft,ids:[]})
  expect(clearPlanCheckpointIfMatches({plan:draft,ids:[]})).toBe(true)
  expect(readPlan()).toBeUndefined()
})
it('rechecks selected IDs, stops on cancellation and never persists failed work',async()=>{
  const controller=new AbortController()
  const local={index:new ResourceIndex(),source:vi.fn()}
  const report=vi.fn()
  const run=()=>assemble(plan,['structure:unknown'],local,controller.signal,report)
  await expect(run()).rejects.toThrow('失效')
  controller.abort()
  await expect(run()).rejects.toMatchObject({name:'AbortError'})
  expect(local.source).not.toHaveBeenCalled()
  expect(report).not.toHaveBeenCalled()
  expect(localStorage.getItem(planKey)).toBeNull()
})
