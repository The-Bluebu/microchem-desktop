import {z} from 'zod'
import {checkpoint} from './plan'
import {prefix} from './lessonLibrary'
import {encodeSceneDocument,type SceneDocument} from '../scene/core'

export const journalPrefix='microchem:pending:61:'
export const journal=checkpoint.extend({
  run:z.string().uuid(),attempt:z.string().uuid(),
  phase:z.enum(['checking','review','rejected','cancelled','failed']),
  completed:z.number().int().min(0).max(16)
})
export type Pending=z.infer<typeof journal>
export function pending(){
  const rows:Pending[]=[]
  for(const key of Object.keys(localStorage).filter(k=>k.startsWith(journalPrefix))){
    try{
      const row=journal.parse(JSON.parse(localStorage.getItem(key)??''))
      if(journalPrefix+row.run===key&&localStorage.getItem(prefix+row.run)===null)rows.push(row)
    }catch{ /* malformed data cannot grant a capability */ }
  }
  return rows
}
export function record(row:Pending,previous?:string){
  const value=journal.parse(row)
  if(localStorage.getItem(prefix+value.run)!==null)throw Error('该任务已经保存')
  const key=journalPrefix+value.run
  if(!previous&&localStorage.getItem(key)!==null&&value.phase==='checking')throw Error('请从最新断点恢复')
  if(previous){
    const prior=journal.parse(JSON.parse(localStorage.getItem(key)??'null'))
    if(prior.attempt!==previous)throw Error('已在其他窗口更新')
  }
  localStorage.setItem(key,JSON.stringify(value))
}
// Rejection revokes the revision held by every other open editor.
export function rejectReview(row:Pending):Pending{
  if(row.phase!=='review'||localStorage.getItem(journalPrefix+row.run)!==JSON.stringify(journal.parse(row)))throw Error('任务已更新')
  const rejected:Pending={...row,phase:'rejected',attempt:crypto.randomUUID()}
  record(rejected,row.attempt)
  return rejected
}
export function commitPlan(row:Pending,doc:SceneDocument){
  const key=journalPrefix+row.run
  const expected=JSON.stringify(journal.parse(row))
  if(row.phase!=='review'||row.run!==doc.id||localStorage.getItem(key)!==expected)throw Error('任务状态已改变，请重新核验')
  if(localStorage.getItem(prefix+doc.id)!==null)throw Error('课件已保存')
  localStorage.setItem(prefix+doc.id,encodeSceneDocument(doc))
  // A crash between these writes is safe: pending() filters committed IDs.
  try{localStorage.removeItem(key)}catch{ /* committed */ }
}

// Verification owns this run until the review checkpoint is durable. Different
// runs remain independent. Never queue an old teacher action behind a new one.
export async function withRunLock(run:string,action:()=>Promise<void>|void){
 if(!navigator.locks)throw Error('此环境无法取得跨窗口任务锁')
 await navigator.locks.request('microchem:commit:'+run,{ifAvailable:true},async lock=>{
   if(!lock)throw Error('该任务正在另一窗口操作')
   await action()
 })
}
export function discardPending(row:Pending){
 return withRunLock(row.run,()=>{
   const key=journalPrefix+row.run
   if(localStorage.getItem(key)!==JSON.stringify(journal.parse(row)))throw Error('任务已更新')
   localStorage.removeItem(key)
 })
}
