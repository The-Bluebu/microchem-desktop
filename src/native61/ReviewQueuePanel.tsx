import {useEffect,useRef,useState} from 'react'
import type {SearchService} from './contracts'
import {handoff,queueKey,queueSchema,recheck,type Options,type Queue} from './reviewQueue'
import {retryText34} from './retryText34'

export function ReviewQueue({initial,index,transfer,close}:{initial:Queue;index:SearchService;transfer:(row:ReturnType<typeof handoff>)=>void;close:()=>void}){
 const [draft,set]=useState(initial)
 const [options,show]=useState<Options>([])
 const [message,say]=useState('未继承任何授权。请核对检索词，再在本机查找结构和动画。')
 const [busy,working]=useState(false)
 const active=useRef<AbortController|undefined>(undefined)
 useEffect(()=>()=>active.current?.abort(),[])
 async function run(){
   if(active.current)return
   const control=active.current=new AbortController()
   const signal=AbortSignal.any([control.signal,AbortSignal.timeout(15000)])
   working(true);show([]);say('本机复查中')
   try{
     const hits=await recheck(draft,index,signal,n=>say('已查 '+n+' / '+draft.rows.length))
     signal.throwIfAborted()
     show(hits)
     say('请核对物态、构型及反应条件。没有合适候选时更改检索词。')
   }catch{say(control.signal.aborted?retryText34('cancel'):signal.aborted?'本地复查超时，可重新执行':'检索失败，请检查输入或重新载入索引')}
   finally{active.current=undefined;working(false)}
 }
 return <section aria-label="本地复查清单">
   <h3>逐项选材 · 无需联网</h3>
   <fieldset disabled={busy}>
    <label>探究名称<input value={draft.title} maxLength={96} onChange={e=>set({...draft,title:e.target.value})}/></label>
    {draft.rows.map((r,i)=><article key={i}>
     <input aria-label={'复查词 '+(i+1)} value={r.query} maxLength={96} onChange={e=>{
       show([]);say('输入已修改，请重新复查');set({...draft,rows:draft.rows.map((x,j)=>i===j?{query:e.target.value,selected:''}:x)})
     }}/>
     {options[i]&&<select aria-label={'复查选材 '+(i+1)} value={r.selected} onChange={e=>set({...draft,rows:draft.rows.map((x,j)=>i===j?{...x,selected:e.target.value}:x)})}>
       <option value="">请选择</option>
       {options[i].map(x=><option key={x.id} value={x.id}>{x.title} · {x.formulas[0]} · {x.review}</option>)}
     </select>}
     <button disabled={draft.rows.length===1} onClick={()=>{show([]);set({...draft,rows:draft.rows.filter((_,j)=>j!==i)})}}>移除此项</button>
    </article>)}
    <button onClick={run}>逐项本地复查</button>
    <button onClick={()=>{try{localStorage.setItem(queueKey,JSON.stringify(queueSchema.parse(draft)));say('已保存检索词、名称及选材 ID，恢复后需重查')}catch{say('保存失败，请核对输入和存储')}}}>保存复查断点</button>
    <button disabled={!options.length||!draft.rows.every((r,i)=>options[i]?.some(x=>x.id===r.selected))} onClick={()=>{
      try{transfer(handoff(draft,options,index))}catch(e){say(e instanceof Error&&e.message.length<80?e.message:'选材已失效，请复查')}
    }}>转入组合核验</button>
    <button onClick={close}>放弃本次选材</button>
   </fieldset>
   {busy&&<button onClick={()=>active.current?.abort()}>取消复查</button>}
   <p role="status">{message}</p>
 </section>
}
