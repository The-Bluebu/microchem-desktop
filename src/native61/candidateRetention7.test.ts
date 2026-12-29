import {promote7} from './promote7'
import {it,expect} from 'vitest'
import {collect} from './smart35'
import type {Resource,SearchService} from './contracts'

it('retains the original tool under rewrite pressure without changing the identity or structure scope',()=>{
 const rows:Resource[]=Array.from({length:28},(_,i)=>({
   version:1,id:i===4?'experiment:demo':'structure:'+i,kind:i===4?'experiment':'molecule',
   title:'entry '+i,aliases:[],formulas:[],facts:[],sources:[],review:'unreviewed',target:String(i)
 }))
 for(const [i,kind] of [[16,'exercise'],[17,'animation'],[18,'lesson']] as const){
   rows[i]={...rows[i]!,kind,id:(kind==='animation'?'rx-':kind+':')+'fixture'}
 }
 const index:SearchService={
   get:id=>rows.find(r=>r.id===id),
   search:(query,kind)=>(query.startsWith('source')?rows:rows.slice(6)).filter(r=>!kind||r.kind===kind)
    .map(resource=>({resource,score:resource===rows[0]?100:60,reason:'fixture'}))
 }
 const plan={goal:'identify',entities:['four','five'],conditions:[],ambiguous:false,searches:['one','two','three']}
 const run=(structures:boolean)=>collect('source练习课件动画',plan,index,new AbortController().signal,structures)
 const unscoped=(q:string)=>collect(q,plan,index,new AbortController().signal).map(x=>x.id)
 expect(unscoped('source不要练习课件动画')).toEqual(unscoped('source'))
 const items=run(false)
 expect(items[0]).toMatchObject({id:'structure:0',direct:true})
 expect(items.filter(r=>r.id==='experiment:demo')).toHaveLength(1)
 for(const kind of ['exercise','animation','lesson'])expect(items.some(x=>x.kind===kind)).toBe(true)
 expect(run(true).every(x=>x.kind==='molecule')).toBe(true)
 expect(items.length).toBeLessThanOrEqual(20)
 expect(run(true).some(r=>r.kind==='experiment')).toBe(false)
})

it('does not displace exact identities or invent global duplicates',()=>{
 const a={id:'a',score:100}, b={id:'b',score:55}, c={id:'c',score:81}
 expect(promote7([b,a],[c])).toEqual([b,a])
 expect(promote7([b],[c,c,b])).toEqual([c,b])
 expect(promote7([b],[{id:'d',score:NaN},{id:'e',score:49}])).toEqual([b])
})
