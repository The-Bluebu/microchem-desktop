import {SmartSearch35} from './SmartSearch35'
import type {SearchService} from './contracts'
import {fromIntent,type Queue} from './reviewQueue'
import {toolLabels33} from './toolLabels33'
import {hintRows33} from './hintRows33'
import {providerStatus33} from './providerStatus33'
import type {Plan} from './plan'
import type {MoleculeProposal} from './molecule'
import {options} from './exercises'
import {appendExerciseCopy} from '../student/tasks'
import type {StudentTask} from '../student/schema'
import { useEffect, useReducer, useRef, useState } from 'react'
import type { AiState } from '../scene/ai/policy'
import type { SceneExperimentClip, SceneReactionClip } from '../scene/core'
import type { TeachingTask } from './agent'
import { Conversation, approvedTeachingPrompt, canDilute, candidates, conversationFailureStageLabel, suggest, prepare, type Action, type Turn } from './conversation'
import { usageLabel } from './usageView'
import { friendlyTeachingModel } from './assistantStatus'
import type { AgentMeasurementIntent } from './agentMeasurement'

function teacherSummary(action:Action,task:TeachingTask,session:Conversation,fallback:string) {
  if(action==='plan'&&session.plan){
    const steps=session.plan.steps.map(step=>step.kind).join('、')
    return `已整理“${session.plan.title}”组合草稿，包含 ${session.plan.steps.length} 个步骤${steps?`（${steps}）`:''}。请检查资源与参数；尚未写入工程。`
  }
  if(action==='molecule'&&session.molecule)return session.molecule.sourceNote
    ?`已找到 ${session.molecule.name}（${session.molecule.formula}）的公开结构记录，并通过本机 RDKit 核对分子式、净电荷和立体中心。来源仍待教师审核，尚未加入工程。`
    :`已准备 ${session.molecule.name}（${session.molecule.formula}）结构建议，并通过本机结构解析。名称与结构对应关系仍需教师确认，尚未加入工程。`
  if(action==='structure'&&session.selected){
    const names=session.selected.map(id=>task.hits.find(hit=>hit.resource.id===id)?.resource.title).filter(Boolean)
    return `已选出 ${names.join('、')||'结构资源'}；本机接下来会核验坐标并尝试打开未保存的原生预览。`
  }
  if(action==='exercise'&&session.exercise)return `已准备“${session.exercise.title}”练习副本，保留原始资源；请检查题目后再确认保存。`
  if(action==='dilution'&&session.experiment)return '已按本机稀释模型准备参数建议与实验预览，教师检查后可继续调整。'
  if(action==='measure'&&session.measurementIntent)return `已将 ${session.measurementIntent.points.join('、')} 的${session.measurementIntent.kind==='distance'?'距离':session.measurementIntent.kind==='angle'?'夹角':'二面角'}测量请求交给当前原生画布。测量值由本机坐标计算；请在画布检查器核对并确认，尚未写入工程。`
  if(action==='equation'&&task.draft)return `已生成“${task.draft.title}”反应草稿，并通过本机守恒检查。请预览并审核后决定是否保存。`
  if(action==='decide'&&session.decision)return `已完成候选核对，整理出 ${session.decision.steps.length} 个建议步骤。候选和来源仍需按页面结果确认。`
  if(action==='scene'&&session.result)return session.result.text
  if(/^\s*(?:\[|\{)/.test(fallback))return '模型已返回结构化结果，系统完成格式检查。请查看下方可编辑预览并确认下一步。'
  return fallback
}

export function TeachingPanel({index,onQueue,onFollow,onPlan,task,history,onTurn,onOpen,onChange,restored,onResume,onSelect,onExperiment,onMolecule,onExercise,onMeasurementRequest,canvasContext,autoAction,autoRunId,onAgentActivity,onAssistantStream,moleculeAddedToCurrent=false}:{
  index:SearchService;onQueue:(row:Queue)=>void;onFollow:(row:{action:Action;query:string})=>void;onPlan:(plan:Plan)=>void;onMolecule:(value:MoleculeProposal)=>void;onExercise:(task:StudentTask)=>void;onSelect:(ids:string[])=>void|Promise<void>;onExperiment:(clip:SceneExperimentClip)=>void
  restored?:Action;onResume:(row:{action:Action;query:string})=>void; task:TeachingTask; history:Turn[]; onTurn:(turn:Turn)=>void; onOpen:(clip:SceneReactionClip)=>void; onChange:()=>void;onMeasurementRequest?:(intent:AgentMeasurementIntent)=>void;canvasContext?:string;autoAction?:Action;autoRunId?:string;onAgentActivity?:(busy:boolean,status:string)=>void;onAssistantStream?:(text:string)=>void;moleculeAddedToCurrent?:boolean
}){
  const ai=window.microchemAi
  const [session]=useState(()=>new Conversation())
  const [state,setState]=useState<AiState>()
  const [action,setAction]=useState<Action>(()=>restored && !(restored==='exercise'&&!options(task).length)&& !(restored==='structure'&&!candidates(task).length)&&!(restored==='dilution'&&!canDilute(task))&& !((restored==='equation'||restored==='molecule')&&task.phase==='exact')?restored:suggest(task))
  const [copy,setCopy]=useState<StudentTask>()
  const [smartBusy,lockSmart]=useState(false)
  const [probe,status]=useState('')
  const [saved,setSaved]=useState(false)
  const [include,setInclude]=useState(false)
  const [,update]=useReducer(n=>n+1,0)
  const [error,setError]=useState('')
  const autoStarted=useRef('')
  const sendActionRef=useRef<((nextAction:Action)=>Promise<void>)|undefined>(undefined)
  useEffect(()=>{
    let alive=true
    ai?.state().then(s=>{if(alive)setState(s)}).catch(()=>{if(alive)setError('无法读取模型设置')})
    return ()=>{alive=false;session.cancel()}
  },[ai,session])
  const maySend=(nextAction:Action)=>((['exact','partial','missing'].includes(task.phase))||(task.phase==='canvas'&&nextAction==='measure'))&&
    !(task.phase==='exact'&&(nextAction==='equation'||nextAction==='molecule'))&&
    (nextAction!=='measure'||/当前可测量点[^\n]*：\s*\S/u.test(canvasContext??''))
  const activeAction=autoAction??action
  const allowed=maySend(activeAction)
  useEffect(()=>{
    if(!autoAction||!autoRunId||!state||autoStarted.current===autoRunId)return
    autoStarted.current=autoRunId
    if(!state.enabled||!state.model){setError('教学模型配置在任务开始后发生变化，模型步骤未发送。请重新启用后重试。');return}
    if(!allowed){setError('本机结果不符合该 Agent 工具的运行条件，未继续调用模型。');return}
    void sendActionRef.current?.(autoAction)
  },[autoAction,autoRunId,allowed,state])
  if(!ai)return null
  if(!state?.enabled || !state.model)return <p>{error||'本地检索可独立使用。如需教学对话，请在经典科学工作台的 AI 设置中启用服务并选择模型。'}</p>
  const context=autoAction?history.slice(-2):include?history:[]
  const baseText=allowed?prepare(task,activeAction,context):''
  const text=baseText?approvedTeachingPrompt(baseText,canvasContext):baseText
  const draft=session.result?.draft
  const refresh=()=>ai.state().then(setState).catch(()=>setError('无法更新用量'))
  const sendAction=async(nextAction:Action)=>{
    setAction(nextAction)
    setError('');setCopy(undefined);setSaved(false)
    const nextContext=autoAction?history.slice(-2):include?history:[]
    const nextBase=maySend(nextAction)?prepare(task,nextAction,nextContext):''
    const nextText=nextBase?approvedTeachingPrompt(nextBase,canvasContext):nextBase
    if(!nextText){setError('本机工具状态不允许继续调用模型。');return}
    onAgentActivity?.(true,nextAction==='scene'?'正在执行反应检查与原生预览…':'正在整理并校验教学结果…')
    try{
      const turn=await session.send(task,nextAction,nextContext,{state,text:nextText,canvasContext:nextBase?canvasContext:undefined},ai,window.microchemReactionAgent,()=>{
        update()
        onAssistantStream?.(nextAction==='explain'&&session.stage==='streaming'?session.text:'')
      })
      if(turn){
        onTurn({...turn,answer:teacherSummary(nextAction,task,session,turn.answer)});setCopy(session.exercise)
        if(autoAction==='plan'&&session.plan)onPlan(session.plan)
        if(autoAction==='structure'&&session.selected)await applySelected(session.selected)
        if(autoAction==='molecule'&&session.molecule)onMolecule(session.molecule)
        if(nextAction==='measure'&&session.measurementIntent){
          if(!onMeasurementRequest)throw new Error('当前科学工作区没有提供原生测量入口，未修改工程。')
          onMeasurementRequest(session.measurementIntent)
        }
      }
    }catch(sendError){
      setError(sendError instanceof Error?sendError.message:'本步骤没有完成。')
    }finally{
      onAssistantStream?.('')
      onAgentActivity?.(false,session.stage==='done'?'结果已准备好，可以继续追问或修改。':session.stage==='cancelled'?'已取消，本步骤结果未采纳。':'本步骤未完成，可查看原因后重试。')
      onChange()
      await refresh()
    }
  }
  async function applySelected(ids:string[]){
    setError('')
    try{await onSelect(ids)}
    catch(selectionError){
      setError(selectionError instanceof Error?selectionError.message:'本机结构未能打开，请检查候选来源和坐标。')
      throw selectionError
    }
  }
  sendActionRef.current=sendAction
  return <section className="mc-agent-result" aria-label="教学任务结果">
    {allowed&&!autoAction&&<button className="mc-agent-continue" type="button" disabled={session.busy} onClick={()=>onFollow({query:task.originalQuestion??task.query,action:'explain'})}>请教学助手分析本机结果</button>}
    {autoAction&&allowed&&<section className={`mc-agent-progress mc-agent-progress-${session.stage}`} aria-live="polite">
      <span className={session.busy?'mc-agent-progress-orbit':''} aria-hidden="true" />
      <strong>{session.busy?nextStatus(session.stage,autoAction):session.stage==='done'?'结果已准备好，请检查下方内容。':session.stage==='failed'?'本步骤未完成。':session.stage==='cancelled'?'本步骤已取消。':'正在准备教学结果…'}</strong>
      {session.busy&&<button type="button" onClick={()=>{session.cancel();update();onAgentActivity?.(false,'已取消，本步骤结果没有采纳。');onChange()}}>取消</button>}
      {session.stage==='failed'&&<button type="button" onClick={()=>void sendAction(autoAction)}>重试这一步</button>}
    </section>}
    {session.stage==='done'&&<p className="mc-agent-note">{moleculeAddedToCurrent?'结构已加入当前工程；工程文件尚未保存，来源身份仍待教师核对。':'没有自动保存或覆盖工程内容；教师确认前仍可检查和修改。'}</p>}
    {session.stage==='failed'&&session.message&&<div className="mc-agent-error" role="alert">
      <p>{session.message}</p>
      {session.failure&&<details className="mc-agent-failure-details" data-failure-stage={session.failure.stage}>
        <summary>失败阶段：{conversationFailureStageLabel(session.failure.stage)}</summary>
      </details>}
    </div>}
    {session.stage==='cancelled'&&<p className="mc-agent-note">已取消，本步骤结果没有写入工程。</p>}
    <details className="mc-agent-details">
      <summary>更多任务操作</summary>
      <div className="mc-agent-details-content">
        <small>{friendlyTeachingModel(state.provider,state.model)} · 会话用量 {usageLabel(state.sessionSpent,state.sessionBudget)} tokens</small>
        <details>
          <summary>服务连接</summary>
          <button disabled={smartBusy||session.busy||probe==='连接中'} onClick={async()=>{
            status('连接中')
            try{
              const models=await ai.models(state.baseUrl)
              const current=await ai.state()
              if(current.configurationRevision!==state.configurationRevision||current.baseUrl!==state.baseUrl)throw Error()
              status(providerStatus33(state.model,models,state.stream,state.tools))
            }catch{status('连接检查失败，请核对服务地址、模型与凭据。')}
          }}>测试连接 · 仅读取模型列表</button>
          <p>{probe}</p>
          <p className="mc-agent-diagnostic-value">{state.baseUrl}</p>
        </details>
      </div>
    </details>
    {allowed&&!autoAction&&<details className="mc-agent-details">
      <summary>高级任务选择</summary>
      <div className="mc-agent-details-content">
      <fieldset disabled={smartBusy||session.busy||probe==='连接中'}>
      <legend>选择一次教学操作</legend>
      <select aria-label="教学任务" value={action} onChange={e=>setAction(e.target.value as Action)}>
        <option value="plan">组合课件 → 分步检索与核验</option>
        <option value="decide">自动规划与本地复查</option>
        <option value="explain">解释与讨论</option>
        {task.phase!=='exact'&&<option value="molecule">提出新分子 → 本机 RDKit 校验</option>}
        {options(task).length>0&&<option value="exercise">改编练习 → 校验参考图</option>}
        {candidates(task).length>0&&<option value="structure">结构选择 → 原生课件</option>}
        {/当前可测量点[^\n]*：\s*\S/u.test(canvasContext??'')&&<option value="measure">活动画布 → 本机坐标测量</option>}
        {canDilute(task)&&<option value="dilution">电解质稀释 → 平衡校验</option>}
        <option value="scene" disabled={!state.tools}>检索 → 校验 → 场景预览</option>
        {task.phase!=='exact'&&<option value="equation">拟定净式 → 本地守恒校验</option>}
      </select>
      {!!history.length&&<label><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/>附最近两轮摘要</label>}
      <small>只发送任务所需的公开候选与经教师允许的画布摘要；不会自动保存。</small>
      <div><button disabled={action==='scene'&&!state.tools} onClick={()=>void sendAction(action)}>{session.stage==='cancelled'||session.stage==='failed'?'重新确认并重试':'确认发送给教学模型'}</button>
      <button onClick={()=>{status('');void refresh()}}>刷新配置</button>
      <button onClick={()=>{
        const row={query:task.query,action}
        try{localStorage.setItem('microchem:resume:61',JSON.stringify(row));onResume(row)}
        catch{setError('无法保存断点')}
      }}>仅保存本地问题和任务类型</button></div>
      </fieldset>
      <details className="mc-agent-diagnostics"><summary>开发诊断：本次请求与工具记录</summary>
        <pre>{text}</pre>
        {session.checked>0&&<p>已执行本地检索 {session.checked} 次</p>}
        {session.result?.toolLog.map((item,index)=><p key={`${item.tool}-${index}`}>{item.tool} · {item.ok?'通过':'失败'}</p>)}
      </details>
      {allowed&&<SmartSearch35 key={JSON.stringify([task.originalQuestion??task.query,state.configurationRevision])} query={task.originalQuestion??task.query} canvasContext={canvasContext} index={index} state={state} lock={lockSmart} locked={session.busy||probe==='连接中'} queue={onQueue} refresh={refresh} follow={query=>onFollow({query,action:'explain'})}/>}
      </div>
    </details>}
    {session.stage==='done'&&session.decision&&<section aria-label="规划结果">
      <h4>建议任务 · {toolLabels33(session.decision.intent.action)}</h4>
      <p>{session.decision.intent.constraints}</p>
      <p>下列结果来自本机。请核对是否满足原问题。继续时重新检索，不能自动外发或写入。</p>
      <button onClick={()=>onQueue(fromIntent(session.decision!.intent))}>将检索步骤加入本地复查</button>
      {session.decision.steps.map(step=><article key={step.query}>
        <b>{step.query} · {step.status}</b>
        {hintRows33(step.hits.map(h=>h.resource)).map((label,i)=><p key={i}>{label}</p>)}
        <button onClick={()=>onFollow({action:session.decision!.intent.action,query:step.query})}>以“{step.query}”继续</button>
      </article>)}
    </section>}
    {(session.text||session.result?.toolLog.length)&&<details className="mc-agent-diagnostics"><summary>开发诊断：模型和工具结果</summary>
      {session.text&&<pre>{session.text}</pre>}
      {session.result?.toolLog.map((item,i)=><p key={`${item.tool}-${i}`}>{item.tool} · {item.ok?'通过':'失败'}</p>)}
    </details>}
    {session.stage==='done'&&session.plan&&<button onClick={()=>onPlan(session.plan!)}>按计划在本机分步检索</button>}
    {session.stage==='done'&&session.molecule&&<div>
      <p>{session.molecule.name} · {session.molecule.formula} · {session.molecule.smiles}</p>
      <p>已核对结构可解析、分子式和净电荷。名称与结构是否一致仍需教师确认。</p>
      <button onClick={()=>onMolecule(session.molecule!)}>修改并生成三维构象</button>
    </div>}
    {copy&&<fieldset disabled={saved}>
      <legend>练习副本 · 待教师审核</legend>
      <input aria-label="副本标题" maxLength={80} value={copy.title} onChange={e=>setCopy({...copy,title:e.target.value})}/>
      <textarea aria-label="副本题干" rows={4} maxLength={400} value={copy.prompt} onChange={e=>setCopy({...copy,prompt:e.target.value})}/>
      <p>{copy.scopeNote}</p>
      <p>参考图通过本机规则。请核对题意是否仍与下列答案一致。</p>
      <p>{copy.answerExplanation}</p>
      <button disabled={!copy.title.trim()||!copy.prompt.trim()} onClick={()=>{
        try{const value=appendExerciseCopy(copy);setSaved(true);onExercise(value)}
        catch{setError('练习库冲突或不可写，未覆盖原记录')}
      }}>教师确认保存练习副本</button>
    </fieldset>}
    {saved&&<p>已保存待审练习，可以在学生探索实验室打开。</p>}
    {session.stage==='done'&&session.selected&&<button onClick={()=>{void applySelected(session.selected!).catch(()=>{})}}>使用所选结构打开原生预览</button>}
    {session.stage==='done'&&session.experiment&&<div>
      <p>25 °C 理想模型 · 乙酸起点、中点、终点 pH {session.experiment.points.map(p=>p.weak.pH.toFixed(3)).join(' → ')}。进度不代表时间。</p>
      <button onClick={()=>onExperiment(session.experiment!.clip)}>在电解质实验中预览并修改</button>
    </div>}
    {draft&&session.stage==='done'&&<div>
      <p>{draft.title} · {draft.limitations.join(' · ')}</p>
      <button onClick={()=>{
        const {reactionId,reactionRevision,title,origin,parameters,progress,speed,layers}=draft
        onOpen({id:crypto.randomUUID(),reactionId,reactionRevision,title,origin,parameters,progress,speed,layers})
      }}>在原生播放器预览并修改</button>
    </div>}
    {error&&<p role="alert">{error}</p>}
  </section>
}

function nextStatus(stage:string,action:Action){
  if(stage==='starting')return '正在准备教学任务…'
  if(stage==='streaming')return 'DeepSeek 正在整理回复…'
  if(stage==='tools')return action==='scene'?'正在调用反应校验与预览工具…':'正在运行原生科学工具…'
  if(stage==='checking')return '正在核验教学结果…'
  return '正在处理本机工具结果…'
}
