import {commitPlan,journalPrefix,pending,record,type Pending} from './journal36'
import {prefix} from './lessonLibrary'
import {expect,it,vi} from 'vitest'
import {assemble,modelPlan,planSchema} from './plan'
import {ResourceIndex} from './search'
import {measure6} from './measure6'
import {latency6} from './latency6'
import {labels6} from './labels6'
import fields from './fields6.json'
import {inventory} from './labs5'

it('assembles only verified snapshots alongside direct tools and preserves order',async()=>{
 const step={kind:'workbench',model:'hydrolysis',clip:{id:'sample',title:'盐水解',modelId:'hydrolysis',modelRevision:1,parameters:{prediction:'unset'},progress:0}}
 const cell={kind:'daniellCell',zinc:6,copper:3,bridge:8,circuitClosed:true,bridgeConnected:true}
 const input={title:'跨实验探究',steps:[step,cell]}
 expect(modelPlan.safeParse(input).success).toBe(false)
 expect(modelPlan.safeParse({...input,steps:[{kind:'workbench',model:'hydrolysis'},cell]}).success).toBe(true)
 expect(planSchema.safeParse({...input,steps:[step,step]}).success).toBe(false)
 const lesson=await assemble(planSchema.parse(input),[],{index:new ResourceIndex(),source:()=>undefined},new AbortController().signal,()=>{})
 expect(lesson.experimentClips?.map(x=>x.modelId)).toEqual(['hydrolysis','daniellCell'])
})
it('matches real registry and captures literal labels only',()=>{
 expect(Object.keys(fields).sort()).toEqual(inventory.map(r=>r.id).sort())
 expect(Object.values(fields).every(x=>x.fields.length&&x.notes.length)).toBe(true)
 expect(labels6('label="温度" label="温度" label={input}')).toEqual(['温度'])
 expect(latency6([10,1,3,6])).toEqual({mean:5,p95:10})
})
it('recomputes Cartesian distances and angles with degeneracy checks',()=>{
 expect(measure6([[0,0,0],[3,4,0]])).toBe(5)
 expect(measure6([[1,0,0],[0,0,0],[0,1,0]])).toBeCloseTo(90)
 expect(()=>measure6([[0,0,0],[0,0,0],[0,1,0]])).toThrow()
})

it('retains the review on quota failure and hides a committed row if cleanup was interrupted',async()=>{
 const plan=planSchema.parse({title:'配额中断恢复',steps:[{kind:'fuelCell',hydrogen:2,oxygen:1}]})
 const run=crypto.randomUUID()
 const row:Pending={plan,ids:[],run,attempt:crypto.randomUUID(),completed:1,phase:'review'}
 const doc={...await assemble(plan,[],{index:new ResourceIndex(),source:()=>undefined},new AbortController().signal,()=>{}),id:run}
 record(row)
 const storage=Object.getPrototypeOf(localStorage)
 const fail=()=>{throw new DOMException('storage full','QuotaExceededError')}
 try{
  vi.spyOn(storage,'setItem').mockImplementationOnce(fail)
  expect(()=>commitPlan(row,doc)).toThrow('storage full')
  expect(localStorage.getItem(prefix+run)).toBeNull()
  expect(pending().some(p=>p.run===run)).toBe(true)
  vi.spyOn(storage,'removeItem').mockImplementationOnce(fail)
  commitPlan(row,doc)
  expect(localStorage.getItem(journalPrefix+run)).not.toBeNull()
  expect(pending().some(p=>p.run===run)).toBe(false)
  expect(()=>commitPlan(row,doc)).toThrow('已保存')
  expect(JSON.parse(localStorage.getItem(prefix+run)!).experimentClips[0].modelId).toBe('fuelCell')
 }finally{
  vi.restoreAllMocks()
  localStorage.removeItem(journalPrefix+run)
  localStorage.removeItem(prefix+run)
 }
})
it('cancels after the first verified step without publishing a partially assembled lesson',async()=>{
 const plan=planSchema.parse({title:'取消多工具',steps:[{kind:'fuelCell',hydrogen:2,oxygen:1},{kind:'workbench',model:'hydrolysis'}]})
 const ctl=new AbortController()
 const keys=Object.keys(localStorage)
 let completed=0
 await expect(assemble(plan,[],{index:new ResourceIndex(),source:()=>undefined},ctl.signal,()=>{completed++;ctl.abort()})).rejects.toMatchObject({name:'AbortError'})
 expect(completed).toBe(1)
 expect(Object.keys(localStorage)).toEqual(keys)
})
