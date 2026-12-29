import {expect,it} from 'vitest'
import {creators,experimentStep} from './creation4'
import {ResourceIndex} from './search'
import {experiments} from '../reactions/expansion/registry'
import {planSchema} from './plan'
import {record,journalPrefix,type Pending} from './journal36'
it('links each real experiment to a local source without assigning scientific approval',()=>{
  const index=new ResourceIndex()
  for(const [target,{title}] of Object.entries(experiments)){
    const id='experiment:'+target
    index.put({version:1,id,target,title,kind:'experiment',aliases:[],facts:[],formulas:[],sources:[],review:'待审核'})
    const r=index.get(id)!
    expect(r.semantics?.origin).toMatch(/\.tsx$/)
    expect(r.facts.length).toBeGreaterThan(0)
    expect(r.review).toBe('待审核')
    expect(index.search(title)[0]?.resource.id).toBe(id)
  }
})
it('compiles valid native buffer inputs and blocks mixed and unauthorized fields',()=>{
  for(const totalMmol of [1,5,10])for(const initialAmmoniumFraction of [.25,.5,.75]){
    const step={kind:'ammoniaBuffer',totalMmol,initialAmmoniumFraction}
    expect(creators.ammoniaBuffer.execute(step).clip.parameters).toMatchObject({totalMmol,initialAmmoniumFraction,mode:'buffer'})
    expect(experimentStep.safeParse({...step,confirmed:true}).success).toBe(false)
    expect(planSchema.safeParse({title:'比较',steps:[{kind:'crystal',query:'冰'},step,step]}).success).toBe(false)
  }
})
it('blocks a stale resume after another window takes over or discards the task',()=>{
  const run=crypto.randomUUID()
  const row:Pending={plan:{title:'恢复',steps:[{kind:'molecule',query:'水'}]},ids:[],run,attempt:crypto.randomUUID(),completed:0,phase:'checking'}
  record(row)
  const next={...row,attempt:crypto.randomUUID()}
  record(next,row.attempt)
  expect(()=>record(row,row.attempt)).toThrow()
  localStorage.removeItem(journalPrefix+run)
  expect(()=>record(next,next.attempt)).toThrow()
})
