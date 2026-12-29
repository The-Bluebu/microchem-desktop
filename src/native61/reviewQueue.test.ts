import {expect,it,vi} from 'vitest'
import {ResourceIndex} from './search'
import {guardCases34} from './guardCases34'
import {fromIntent,readQueue,recheck,handoff} from './reviewQueue'
import type {Resource} from './contracts'
const resource=(title:string):Resource=>({version:1,title,id:title,kind:'molecule',aliases:[],facts:[],formulas:[],review:'待审',sources:[],target:title})
const draft=()=>fromIntent({action:'plan',searches:['A','B','A'],constraints:'核对'})
it.each(guardCases34)('never marks conflicting %s as %s', (a,b)=>{
 const index=new ResourceIndex()
 index.put(resource(b))
 expect(index.search(a).some(x=>x.score===100)).toBe(false)
})
it('keeps selection inert, checks stale targets and rejects hidden authority',async()=>{
 const db=new ResourceIndex()
 db.put(resource('A'));db.put(resource('B'))
 const q=draft()
 expect(q.rows.length).toBe(2)
 expect(readQueue(JSON.stringify({...q,approved:true}))).toBeUndefined()
 const report=vi.fn()
 const results=await recheck(q,db,new AbortController().signal,report)
 expect(report).toHaveBeenCalledTimes(2)
 q.rows.forEach(x=>x.selected=x.query)
 const restore=readQueue(JSON.stringify(q))!
 expect(handoff(restore,results,db).ids).toEqual(['A','B'])
 expect(handoff(restore,results,db)).toEqual(handoff(q,results,db))
 db.remove('B')
 expect(()=>handoff(restore,results,db)).toThrow()
})
it('recovers after cancellation and index failure without accepting partial execution',async()=>{
 const db=new ResourceIndex(),c=new AbortController(),q=draft()
 const lookup=vi.spyOn(db,'search')
 await expect(recheck(q,db,c.signal,()=>c.abort())).rejects.toHaveProperty('name','AbortError')
 expect(lookup).toHaveBeenCalledTimes(3)
 lookup.mockImplementationOnce(()=>{throw Error('failed')})
 await expect(recheck(q,db,new AbortController().signal,vi.fn())).rejects.toThrow('failed')
 expect(await recheck(q,db,new AbortController().signal,vi.fn())).toEqual([[],[]])
})
it('keeps bond notation and hydrates separate',()=>{
 const db=new ResourceIndex()
 db.put(resource('乙醇'));db.put(resource('二甲醚'))
 db.put({...resource('无水硫酸铜'),formulas:['CuSO4']})
 expect(db.search('C2H5OH').map(h=>h.resource.id)).toEqual(['乙醇'])
 expect(db.search('蓝色CuSO4·5H2O')).toEqual([])
})
