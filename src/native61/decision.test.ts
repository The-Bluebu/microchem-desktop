import {it,expect,vi} from 'vitest'
import {TeachingTask} from './agent'
import {resolveDecision} from './decision'
import {ResourceIndex} from './search'
import {baselineCases33} from './baselineCases33'
import {rankSummary} from './rankSummary'
import {bm25} from './bm25'
import {routePath33} from './routePath33'
import {shape} from './shape'

const payload={action:'structure',searches:['NaCl','NaCl','KCl'],constraints:'核对物态'}
it('searches first, bounds proposals, rejects side effects, deduplicates and cancels',async()=>{
 const db=new ResourceIndex()
 const spy=vi.spyOn(db,'search')
 const task=new TeachingTask(db)
 const raw=JSON.stringify(payload)
 const signal=new AbortController()
 await expect(task.decide(raw,signal.signal,vi.fn())).rejects.toThrow()
 await task.execute({tool:'search',query:'晶体结构比较'})
 for(const item of [{approved:true},{action:'delete'},{searches:['水','冰','水','水']}])
   await expect(task.decide(JSON.stringify({...payload,...item}),signal.signal,vi.fn())).rejects.toThrow()
 expect(spy).toHaveBeenCalledTimes(1)
 const result=await task.decide(raw,signal.signal,vi.fn())
 expect(result.steps).toHaveLength(2)
 expect(task.phase).toBe('missing')
 await expect(resolveDecision(raw,db,signal.signal,()=>signal.abort())).rejects.toMatchObject({name:'AbortError'})
 expect(spy).toHaveBeenCalledTimes(4)
})
it('keeps ranking statistics inclusive and does not trust paths or geometry symbols',()=>{
 expect(rankSummary([0,1,2,5,6])).toEqual({n:5,first:1,five:3,miss:2})
 expect(bm25(1,1,3,2,2)).toBeCloseTo(Math.log(1+2.5/1.5))
 expect(()=>routePath33('unit-cell','../x')).toThrow()
 expect(shape('V形，中心原子为氧')).toEqual({geometry:'角形',center:'氧'})
})
it.each(baselineCases33)('keeps names in a full request %s',(query,title)=>{
 const index=new ResourceIndex()
 index.put({title,kind:'molecule',id:'named',target:'named',version:1,review:'待审',facts:[],aliases:[],formulas:[],sources:[]})
 expect(index.search(query)[0]?.resource.id).toBe('named')
})
