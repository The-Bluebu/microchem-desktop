import {z} from 'zod'
import {intentSchema} from './decision'
import {planSchema} from './plan'
import type {Resource,SearchService} from './contracts'
import {retryText34} from './retryText34'

export const queueKey='microchem:review-queue:61:v1'
const selection=z.strictObject({
  query:z.string().trim().min(1).max(96).regex(/^[^<>\p{Cc}]+$/u),
  selected:z.string().max(160)
})
export const queueSchema=z.strictObject({
  version:z.literal(1),title:z.string().trim().min(1).max(96).regex(/^[^<>\p{Cc}]+$/u),
  rows:z.array(selection).min(1).max(3)
})
export type Queue=z.infer<typeof queueSchema>
export function fromIntent(raw:unknown){
  const intent=intentSchema.parse(raw)
  return queueSchema.parse({version:1,title:'课堂探究',rows:Array.from(new Set(intent.searches),query=>({query,selected:''}))})
}
export function readQueue(raw:string|null){
  try{return queueSchema.parse(JSON.parse(raw??''))}catch{return undefined}
}
export type Options=Resource[][]
export async function recheck(input:Queue,index:SearchService,signal:AbortSignal,report:(done:number)=>void){
  const queue=queueSchema.parse(input)
  const options:Options=[]
  const cache=new Map<string,Resource[]>()
  for(const {query} of queue.rows){
    signal.throwIfAborted()
    await new Promise(resolve=>setTimeout(resolve,0))
    signal.throwIfAborted()
    let row=cache.get(query)
    if(!row){
      const seen=new Set<string>()
      row=[]
      for(const kind of ['molecule','crystal','animation'] as const){
        signal.throwIfAborted()
        for(const {resource:r} of index.search(query,kind).slice(0,10)){
          if(r.kind===kind&&!seen.has(r.id)&&!r.id.startsWith('personal:')){
            row.push(r)
            seen.add(r.id)
          }
        }
      }
      cache.set(query,row)
    }
    options.push(row)
    report(options.length)
  }
  signal.throwIfAborted()
  return options
}
export function handoff(input:Queue,options:Options,index:SearchService){
  const queue=queueSchema.parse(input)
  const ids=queue.rows.map(r=>r.selected)
  if(new Set(ids).size!==ids.length)throw Error('同一资源不能重复选取')
  const steps=queue.rows.map(({query,selected},i)=>{
    const hit=options[i]?.find(r=>r.id===selected)
    const current=index.get(selected)
    if(!hit||!current||current.kind!==hit.kind||current.title!==hit.title||current.target!==hit.target||
       !index.search(query,hit.kind).slice(0,10).some(x=>x.resource.id===selected))throw Error(retryText34('stale'))
    return {kind:hit.kind,query}
  })
  const parsed=planSchema.safeParse({title:queue.title,steps})
  if(!parsed.success)throw Error('请选一至两个结构，最多附加一个反应动画')
  return {plan:parsed.data,ids}
}
