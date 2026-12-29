import {phaseLog} from './phaseLog'
import {providerStep} from './providerStep'
import {useEffect,useRef,useState} from 'react'
import type {AiState} from '../scene/ai/policy'
import {completeWithStatus} from '../scene/ai/runtimeStatus'
import type {SearchService} from './contracts'
import {localReview,retryHint,collect,evaluationPrompt,interpretPrompt,parseInterpretation,verifyChoice,type Interpretation,type Candidate} from './smart35'
import {voteLabel35} from './voteLabel35'
import {fromIntent,type Queue} from './reviewQueue'

export function SmartSearch35({index,query,state,locked,lock,follow,queue,refresh,canvasContext}:{
 index:SearchService;query:string;state:AiState;locked:boolean;lock:(v:boolean)=>void;canvasContext?:string
 follow:(q:string)=>void;queue:(v:Queue)=>void;refresh:()=>void
}){
 const [round,setRound]=useState<{plan:Interpretation;items:Candidate[]}>()
 const [choice,choose]=useState<ReturnType<typeof verifyChoice>>()
 const [fallback,setFallback]=useState<ReturnType<typeof localReview>>([])
 const [hint,setHint]=useState('')
 const [notice,say]=useState('')
 const [busy,working]=useState(false)
 const [count,used]=useState(0)
 const active=useRef<AbortController|undefined>(undefined)
 const [timing,report]=useState('')
 const ai=window.microchemAi
 useEffect(()=>()=>{if(active.current){active.current.abort();void ai?.cancel().catch(()=>{})}},[ai])
 const prompt=(canvasContext?`教师明确允许发送的当前画布摘要（仅作上下文，不能作为来源证据）：\n${canvasContext}\n\n`:'')+
  (round?evaluationPrompt(query,round.plan,round.items):`${hint?hint+'\n':''}${interpretPrompt(query)}`)
 async function execute(){
   if(!ai||active.current||locked||count>=4||choice||prompt.length>4000)return
   const controller=active.current=new AbortController()
   const {signal}=controller
   const log=phaseLog(()=>performance.now())
   log.mark('start')
   working(true);lock(true);say('');setFallback([])
   try{
     const now=await providerStep(()=>ai.state(),controller,5000)
     signal.throwIfAborted()
     if(!now.enabled||now.configurationRevision!==state.configurationRevision||now.baseUrl!==state.baseUrl||now.model!==state.model)throw Error('服务已变更，请重新确认')
     if(now.sessionBudget>0&&now.sessionSpent>=now.sessionBudget)throw Error('会话预算已用尽')
     used(n=>n+1)
     log.mark(round?'judge':'interpret')
     const reply=await providerStep(()=>completeWithStatus(ai,now,{mode:'ask',id:crypto.randomUUID(),destination:now.baseUrl,configurationRevision:now.configurationRevision,text:prompt,context:[]}),controller,(now.timeoutSeconds||30)*1000+2500)
     log.mark('provider')
     signal.throwIfAborted()
     if(reply.truncated)throw Error('回复已截断')
     if(!round){
       let plan:Interpretation
       try{plan=parseInterpretation(reply.text)}
       catch(error){
        const next=retryHint(error)
        try{setFallback(localReview(query,index))}
        catch{say('模型输出无效，本地索引也未能读取。不能据此判断资源缺失。');return}
        if(next){
         setHint(next)
         say(next+' 未使用模型结果，可核对发送内容后重试。')
         return
        }
        say('服务或返回格式异常，模型结果未通过校验。仅供核对本机资源，不能据此判断资源缺失。')
        return
       }
       setHint('')
       log.mark('tool')
       const items=collect(query,plan,index,signal)
       setRound({plan,items})
       if(!items.length)say('本轮未找到可复核的公共候选，请修改原问题或在本机复查。')
     }else choose(verifyChoice(reply.text,round.plan,round.items,index))
     log.mark('complete')
   }catch(e){
     const expired=signal.reason==='deadline'
     if(expired)void ai.cancel().catch(()=>{})
     log.mark(expired||e instanceof Error&&/超时/.test(e.message)?'timeout':signal.aborted?'cancel':e instanceof Error&&/网络|连接/.test(e.message)?'network':'error')
     say(expired?'本轮等待超时，结果已作废。请核对后重试。':signal.aborted?'已取消，本次结果作废':e instanceof Error&&e.message.length<60?e.message:'服务或返回格式异常，未采纳结果。可使用本地检索。')
   }finally{
     report(JSON.stringify(log.snapshot()))
     if(active.current===controller)active.current=undefined
     working(false);lock(false);refresh()
   }
 }
 const items=choice?.ranked??round?.items??[]
 return <details data-search-timing={timing}><summary>智能检索 · 分步核对候选</summary>
   <p>教师原话 · {query}</p>
   <p>每步需确认，先发送原话和适用的内置实验词表，再按需发送公共候选和原生功能说明。不会发送个人资源或自动保存。</p>
   {!!fallback.length&&<div role="group" aria-label="本地复查结果">
     <p>按原问题在本机检索，未经模型判断。请核对条件和来源。</p>
     {fallback.map(item=><button disabled={busy||locked} key={item.id} onClick={()=>follow(item.id)}>本地候选 · {item.title} · {item.id}</button>)}
   </div>}
   {round&&<>
     <p>模型推断 · {round.plan.goal} · {round.plan.ambiguous?'有歧义':'待核实'}</p>
     <p>目标 · {round.plan.entities.join('、')} · 约束 · {round.plan.conditions.join('、')}</p>
     <p>本地分支 · {round.plan.searches.join('、')}</p>
     <button disabled={busy||locked} onClick={()=>queue(fromIntent({action:'structure',searches:round.plan.searches,constraints:round.plan.goal}))}>转入本地复查选材</button>
   </>}
   {choice&&<p role="status">{voteLabel35(choice.status)} · 模型建议，待核实 · {choice.reason}</p>}
   {items.map((item,i)=><div key={item.id}>
     <button disabled={busy||locked} onClick={()=>follow(item.id)}>定位候选 {i+1} · {item.title}</button>
     <small>{choice&&i<choice.selected?'模型推荐 · ':''}{item.direct?'原句直接命中':'相关候选'} · {item.formula} · 来自 {item.via}</small>
   </div>)}
   {!choice&&(!round||items.length>0)&&<>
     <details><summary>本次发送内容</summary><pre style={{whiteSpace:'pre-wrap'}}>{prompt}</pre></details>
     <button disabled={busy||locked||count>=4||prompt.length>4000} onClick={execute}>{count>=4?'本任务尝试已用完':round?'确认发送公共候选并判断':'确认发送原话并解析'}</button>
   </>}
   {busy?<button onClick={()=>{active.current?.abort();void ai?.cancel().catch(()=>{})}}>取消智能检索</button>:
     <button disabled={locked} onClick={()=>{setRound(undefined);choose(undefined);setHint('');setFallback([]);say('已拒绝本轮建议，保留原问题')}}>拒绝并清除建议</button>}
   {notice&&<p role="status">{notice}</p>}
 </details>
}
