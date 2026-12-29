import {adviceMenu} from './advice7'
import {requestDecision,type Decision} from './decision'
import {planInstruction,validateModelPlanResponse,type Plan} from './plan'
import {findPubChemMolecule,moleculeProposal,type MoleculeProposal} from './molecule'
import {compileExercise,options} from './exercises'
import { dilutionDraft } from './experiment'
import { parseSelection } from './sourceChoice'
import type { AiBridge, AiState } from '../scene/ai/policy'
import { completeWithStatus } from '../scene/ai/runtimeStatus'
import type { TeachingTask } from './agent'
import { resultSchema, type AgentResult } from '../reactions/agent/result'
import { readDraft } from './answerDraft'
import { turns } from './turnFormat'
import { parseAgentMeasurementIntent, type AgentMeasurementIntent } from './agentMeasurement'

export type Turn = {question:string;answer:string}
export type Action = 'decide'|'plan'|'molecule'|'exercise'|'structure'|'dilution'|'explain'|'scene'|'equation'|'measure'
type Stage = 'ready'|'starting'|'streaming'|'tools'|'checking'|'done'|'failed'|'cancelled'
export type ConversationFailureStage = 'preflight'|'task-preparation'|'native-tool'|'model-call'|'model-output'|'science-validation'|'task-validation'
export type ConversationFailure = {stage:ConversationFailureStage;message:string}
export function conversationFailureStageLabel(stage:ConversationFailureStage){
  return ({preflight:'权限与配置检查', 'task-preparation':'任务准备', 'native-tool':'原生工具执行', 'model-call':'教学模型调用',
    'model-output':'模型输出读取', 'science-validation':'科学校验', 'task-validation':'任务参数校验'} satisfies Record<ConversationFailureStage,string>)[stage]
}
/** Builds the exact prompt approved by the teacher, including only the separately authorized canvas summary. */
export function approvedTeachingPrompt(prompt:string,canvasContext?:string){
  const summary=canvasContext?.trim().slice(0,1200)
  return summary?`${prompt}\n\n教师允许发送的当前画布摘要（仅作上下文，不是化学来源证据）：\n${summary}`:prompt
}
function safeFailureText(error:unknown){
  const message=error instanceof Error?error.message:'任务执行失败'
  return message.replace(/Bearer\s+\S+/gi,'Bearer [已隐藏]')
    .replace(/\b(?:sk|ds)[-_][A-Za-z0-9_-]{12,}\b/gi,'[凭据已隐藏]')
    .replace(/https?:\/\/[^\s]+/gi,'[服务地址已隐藏]').slice(0,500)
}
export function candidates(task:TeachingTask){
  return task.hits.map(h=>h.resource).filter(r=>(r.kind==='crystal'||r.kind==='molecule')&&/^(catalog|structure):/.test(r.id)).slice(0,6)
}
export function canDilute(task:TeachingTask){
  return task.hits.some(h=>h.resource.id==='experiment:electrolytes')
}
export function suggest(task: TeachingTask):Action {
  if(/组合课件|跨板块|联合演示/.test(task.query))return 'plan'
  if(/练习|习题|题目|出题|出一道|设计一道/.test(task.query)&&options(task).length)return 'exercise'
  if (/制作|创建|生成|演示|动画|调整/.test(task.query)) {
    if (canDilute(task)&&/稀释|电解质/.test(task.query))return 'dilution'
    if (candidates(task).length&&/分子|晶体|结构|课件/.test(task.query))return 'structure'
    if (task.hits.some(h=>h.resource.kind==='animation' && !h.resource.id.startsWith('personal:'))) return 'scene'
    if (/反应|方程式|净式/.test(task.query) && task.phase!=='exact') return 'equation'
  }
  return task.phase!=='exact'&&task.query.length>=10?'decide':'explain'
}
function exactScene(task:TeachingTask){
  return task.hits.find(h=>task.phase==='exact' && h.score===100 && h.resource.kind==='animation' && !h.resource.id.startsWith('personal:'))?.resource.id
}
export function prepare(task: TeachingTask, action:Action, history:Turn[]) {
  const canvasMeasurement = action === 'measure' && task.phase === 'canvas'
  if (!canvasMeasurement && !['exact','partial','missing'].includes(task.phase)) throw Error('请先完成检索或绑定当前画布')
  if (task.phase === 'canvas' && action !== 'measure') throw Error('当前画布任务只允许执行原生测量')
  if (task.phase==='exact' && (action==='equation'||action==='molecule')) throw Error('已有资源，请优先复用')
  const target=action==="scene"?exactScene(task):undefined
  const publicHits=task.hits.filter(h=>(!target||h.resource.id===target)&&!h.resource.id.startsWith('personal:')&&h.resource.kind!=='lesson'&&h.resource.kind!=='reference')
  const context = action==='measure'?[]:action==='exercise'?options(task).map(t=>[t.id,t.title,t.prompt].join(' · ').slice(0,300)):action==='structure'?candidates(task).map(r=>[r.id,r.kind,r.title,r.formulas[0]].join(' · ')):action==='explain'?publicHits.slice(0,4)
    .map(({resource:r,score,reason})=>[
      `资源：${r.title}（${r.kind}）`,r.formulas[0]&&`标识：${r.formulas[0]}`,
      `本机匹配：${reason}；分值 ${score}`,`审核状态：${r.review}`,
      r.sources[0]&&`来源：${r.sources[0].slice(0,120)}`,
    ].filter(Boolean).join(' · ').slice(0,260)):publicHits.slice(0,3)
    .map(({resource:r})=>[r.title,r.formulas[0],r.review].filter(Boolean).join(' · ').slice(0,95))
  const instruction = {
    decide:requestDecision,
    plan:planInstruction,
    molecule:'仅针对明确的单一中性有机分子结构，输出纯 JSON 三个字符串 name（教师使用的名称）、smiles（明确的异构 SMILES）、formula（ASCII Hill 分子式）。不得臆造结构或立体化学；存在歧义、无法核验或超出本机引擎支持范围时请拒绝。不要提供任何实验步骤。',
    exercise:'仅改编一个内置分子图练习的表述，保留物质、条件、目标与难度，不给答案。返回纯 JSON，字段 id 为下方任务 ID，title 不超过80字，prompt 不超过400字。不得修改图、规则或审核状态。',
    structure:'仅返回 JSON 对象 {"ids":["资源ID"]}。从下列结构中选真实 ID 用于原生观察预览。教师请求一个物质或单一结构时只选一个 ID，即使有多个来源也只选最相关的一条；只有教师明确要求比较、并排展示或联合展示两个不同对象时才可选两个。不得把同一物质的重复来源当作比较对象。若多个不同结构都可能符合且教师没有说明目标，不要猜测。',
    dilution:'仅返回 JSON 对象，initial 为 0.1、0.01、0.001 或 0.0001 mol/L 数值，decades 为十倍稀释次数 1 至 6 的整数，plot 为 pH、anion 或 fraction。仅限盐酸与乙酸理想稀释模型，不满足要求时拒绝。',
    scene:'先用 reaction_search 查找，再用 reaction_check 校验可玩 ID，最后调用 scene_draft 预览。没有适合的可玩场景就说明缺口。',
    equation:'仅返回 JSON 对象，字段 title 与 equation，后者是已配平的单向净式，使用 ->。证据不足则拒绝生成。',
    measure:'仅在教师明确要求对当前画布测量时使用。只返回一个 JSON 对象：{"kind":"distance|angle|dihedral","points":["元素 画布编号",...],"minimumImage":false}。点标签必须逐字来自教师允许共享的“当前可测量点”清单；distance 需 2 点，angle 需 3 点（第二点是顶点），dihedral 需 4 点。当前晶体的周期最近距离可将 minimumImage 设为 true，但仅限 distance。不得输出坐标、任何数值测量结果、推测的原子编号或额外字段；数值必须由本机活动画布坐标工具计算。',
    explain:'根据当前本机候选回答教师的资源问题。最多 3 条短句、总计不超过 220 个汉字：先说明最相关资源及匹配程度，再给出可从候选确认的用途、来源或审核状态。候选只是检索线索；若没有完全匹配或证据不足，直接说明，不得由标题臆造功能，不要重复教师原问题。'
  }[action]
  const matchStatus=action==='explain'?`本机检索状态：${task.phase==='exact'?'精确名称匹配':task.phase==='partial'?'相关或部分匹配':task.phase==='missing'?'没有完整匹配':''}。这只描述本机索引结果，不代表教师确认。`:''
  const body=[instruction,matchStatus,target && "只允许生成指定场景 "+target+"，以此 ID 进行检索，不要切换反应。",task.originalQuestion&&'教师原始目标：'+task.originalQuestion,task.agentConstraints&&'DeepSeek 首轮提取的任务约束（仅作查询条件，不是科学来源）：'+task.agentConstraints,turns(history),...context,'当前问题：'+task.query].filter(Boolean).join('\n')
  if(action!=='plan')return body
  const preferred=task.hits.filter(h=>h.resource.kind==='experiment'&&h.resource.id.startsWith('experiment:')).map(h=>h.resource.id.slice(11))
  const menu=adviceMenu(preferred,4000-body.length)
  return instruction+menu+body.slice(instruction.length)
}
export class Conversation {
  stage: Stage='ready'
  text=''
  message=''
  result?:AgentResult
  failure?:ConversationFailure
  decision?:Decision
  checked=0
  plan?:Plan
  molecule?:MoleculeProposal
  exercise?:ReturnType<typeof compileExercise>
  measurementIntent?:AgentMeasurementIntent
  selected?:string[]
  experiment?:ReturnType<typeof dilutionDraft>
  private serial=0
  private stop?:()=>Promise<void>
  private off?:()=>void
  get busy(){return ['starting','streaming','tools','checking'].includes(this.stage)}
  cancel(){
    if(!this.busy)return
    this.serial++
    this.off?.()
    void this.stop?.().catch(()=>{})
    this.stage='cancelled'
    this.text=''
  }
  async send(task:TeachingTask,action:Action,history:Turn[],approved:{state:AiState;text:string;canvasContext?:string},
    ai:AiBridge,tools:Window['microchemReactionAgent'],update:()=>void){
    if(this.busy)throw Error('当前步骤仍在运行，请等待完成或先取消。')
    const ticket=++this.serial
    const current=()=>ticket===this.serial && task.phase!=='cancelled'
    this.decision=undefined
    this.failure=undefined
    this.checked=0
    this.plan=undefined
    this.result=undefined
    this.experiment=undefined
    this.molecule=undefined
    this.exercise=undefined
    this.measurementIntent=undefined
    this.selected=undefined
    this.message=this.text=''
    this.stage='starting'
    let failedAt:ConversationFailureStage='preflight'
    update()
    try{
      const state=await ai.state()
      if(!current())return
      failedAt='task-preparation'
      if(action==='exercise'&&!options(task).length)throw Error('请先检索内置练习')
      if((action==='dilution'&&!canDilute(task))||(action==='structure'&&!candidates(task).length))throw Error('没有相应的本地资源')
      if(action==='measure'&&!/当前可测量点[^\n]*：\s*\S/u.test(approved.canvasContext??''))throw Error('测量当前画布前，请先允许助手参考活动结构和可测量点标签。')
      const configurationRevision=state.configurationRevision
      const destination=state.baseUrl
      const prompt=approvedTeachingPrompt(prepare(task,action,history),approved.canvasContext)
      if(configurationRevision!==approved.state.configurationRevision || !state.enabled || !state.model || destination!==approved.state.baseUrl || state.model!==approved.state.model ||
        state.provider!==approved.state.provider || state.tools!==approved.state.tools || state.stream!==approved.state.stream ||
        state.sessionBudget!==approved.state.sessionBudget || state.maxTokens!==approved.state.maxTokens ||
        prompt!==approved.text || (state.sessionBudget>0 && state.sessionSpent>=state.sessionBudget))
        throw Error('配置、预算或发送内容已变化，请刷新核对')
      if(action==='scene'){
        if(!tools||!state.tools||prompt.length>1600)throw Error('工具未授权或内容过长，请关闭历史后重试')
        this.stage='tools'
        failedAt='native-tool'
        this.stop=()=>tools.cancel()
        update()
        const target=exactScene(task)
        const response=await tools.run({configurationRevision,target,prompt,destination,allowResearch:false,requireCheckedScene:true})
        if(!current())return
        failedAt='task-validation'
        const result=resultSchema.parse(response)
        if(target && result.draft?.reactionId!==target)throw Error('返回场景与精确匹配不一致，已拒绝')
        this.result=result
        this.text=result.text
        if(!result.draft || !['reaction_search','reaction_check','scene_draft'].every(name=>result.toolLog.some(t=>t.ok&&t.tool===name)))
          throw Error('未完成检索、校验与场景预览，请检查工具记录')
      }else{
        let sourceFailure=''
        if(action==='molecule'&&typeof window!=='undefined'&&window.microchemResearch){
          this.stage='tools'
          failedAt='native-tool'
          const check=new AbortController()
          this.stop=async()=>check.abort()
          const sourceSignal=AbortSignal.any([check.signal,AbortSignal.timeout(13000)])
          update()
          try{
            const value=await findPubChemMolecule(task.searchTerms,window.microchemResearch.pubchemLookup,sourceSignal)
            if(!current())return
            if(value){
              this.molecule=value
              this.text=`已找到可核验的公开结构记录，并通过本机结构检查。${value.sourceNote}`
              this.stage='done'
              return {question:task.query,answer:this.text}
            }
            sourceFailure='公开结构来源未找到这些检索词对应的唯一结构记录。'
          }catch(sourceError){
            if(!current())return
            sourceFailure=sourceError instanceof Error&&sourceError.message.length<120?sourceError.message:'公开结构来源暂时不可用。'
            if(/多个候选/.test(sourceFailure))throw sourceError
          }
        }
        const id=crypto.randomUUID()
        this.stage='streaming'
        failedAt='model-call'
        this.off=ai.onChunk(chunk=>{
          if(current() && chunk.id===id && this.stage==='streaming'){this.text+=chunk.text;update()}
        })
        this.stop=()=>ai.cancel()
        update()
        const reply=await completeWithStatus(ai,state,{configurationRevision,id,text:prompt,destination,mode:'ask',context:[]})
        if(!current())return
        failedAt='model-output'
        if(action!=='plan')this.text=reply.text
        if(reply.truncated||!reply.text.trim())throw Error(sourceFailure?`未得到可核验的公开结构；${sourceFailure} 模型答复也不完整，未采纳。`:'回复不完整，未采纳')
        if(action==='decide'){
          this.stage='checking'
          failedAt='science-validation'
          const check=new AbortController()
          this.stop=async()=>check.abort()
          update()
          const result=await task.decide(reply.text,AbortSignal.any([check.signal,AbortSignal.timeout(10000)]),()=>{if(current()){this.checked++;update()}})
          if(!current())return
          this.decision=result
        }
        if(action==='plan'){
          this.stage='checking'
          failedAt='task-validation'
          update()
          let checkedPlan=validateModelPlanResponse(reply.text)
          if(!checkedPlan.ok){
            // One bounded format-repair request. The first response is never executed;
            // the correction receives only safe schema feedback, not raw model output.
            const latest=await ai.state()
            if(!current())return
            if(latest.configurationRevision!==configurationRevision||latest.provider!==state.provider||
              latest.model!==state.model||latest.baseUrl!==destination||latest.timeoutSeconds!==state.timeoutSeconds||
              latest.stream!==state.stream||latest.tools!==state.tools||latest.sessionBudget!==state.sessionBudget||
              latest.maxTokens!==state.maxTokens||!latest.enabled||
              (latest.sessionBudget>0&&latest.sessionSpent>=latest.sessionBudget))
              throw Error('模型配置或预算在校验后发生变化；未执行工具或保存。')
            const firstReason=checkedPlan.reason
            this.text=''
            this.stage='streaming'
            update()
            const repairPrompt=prompt+'\n\n原生协议校验反馈：'+firstReason+
              '\n上一次响应尚未执行。请保留教师原始目标、全部化学实体和科学条件，仅修正计划格式；不得省略教师目标、臆称资源已检索/创建/保存，或增加未请求的操作。只返回一个完整 JSON 对象。系统只允许这一次格式修正。'
            const repairId=crypto.randomUUID()
            this.off?.()
            this.off=ai.onChunk(chunk=>{if(current()&&chunk.id===repairId&&this.stage==='streaming'){this.text+=chunk.text;update()}})
            failedAt='model-call'
            const repaired=await completeWithStatus(ai,state,{configurationRevision,id:repairId,text:repairPrompt,destination,mode:'ask',context:[]})
            if(!current())return
            failedAt='task-validation'
            this.stage='checking'
            update()
            checkedPlan=repaired.truncated||!repaired.text.trim()
              ?{ok:false,reason:repaired.truncated?'格式修正响应被截断。':'格式修正响应为空。'}
              :validateModelPlanResponse(repaired.text)
            this.text=''
          }
          if(!checkedPlan.ok){
            throw Error('任务计划仍未通过原生校验：'+checkedPlan.reason+' 未运行工具、未修改工程、未保存；本次只进行了一次格式修正。')
          }
          this.plan=checkedPlan.plan
        }
        if(action==='molecule'){
          this.stage='checking'
          failedAt='science-validation'
          const check=new AbortController()
          this.stop=async()=>check.abort()
          update()
          const signal=AbortSignal.any([check.signal,AbortSignal.timeout(15000)])
          let value:MoleculeProposal
          try{value=await moleculeProposal(reply.text,signal)}
          catch(generationError){
            if(sourceFailure)throw Error(`${generationError instanceof Error?generationError.message:'分子结构无法核验。'} ${sourceFailure}`)
            throw generationError
          }
          if(!current())return
          this.molecule=value
        }
        if(action==='exercise'){
          this.stage='checking'
          failedAt='task-validation'
          update()
          this.exercise=compileExercise(task,reply.text)
        }
        if(action==='structure'||action==='dilution'){
          this.stage='checking'
          failedAt='task-validation'
          update()
          if(action==='structure'){
            const selected=parseSelection(reply.text,candidates(task).map(r=>r.id))
            if(!selected)throw Error('模型未选中有效的本地结构')
            this.selected=selected
          }else{
            try{this.experiment=dilutionDraft(reply.text)}catch{throw Error('实验参数或守恒校验失败')}
          }
        }
        if(action==='equation'){
          this.stage='checking'
          failedAt='native-tool'
          update()
          const draft=readDraft(reply.text)
          if(!draft)throw Error('草稿格式不合规，未执行')
          await task.execute({tool:'previewEquation',...draft})
          if(!current())return
          if(task.error)throw Error(task.error)
        }
        if(action==='measure'){
          this.stage='checking'
          failedAt='task-validation'
          update()
          this.measurementIntent=parseAgentMeasurementIntent(reply.text)
        }
      }
      this.stage='done'
      return {question:task.query,answer:this.text}
    }catch(error){
      if(!current())return
      this.stage='failed'
      this.message=safeFailureText(error)||'请求或工具结果无效，未保存'
      this.failure={stage:failedAt,message:this.message}
    }finally{
      if(ticket===this.serial){
        this.off?.()
        this.off=this.stop=undefined
        update()
      }
    }
  }
}
