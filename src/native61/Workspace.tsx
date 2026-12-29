import {measureIntent7} from './measureIntent7'
import {buildLesson} from './structureLesson'
import {pending,discardPending} from './journal36'
import {ReviewQueue} from './ReviewQueuePanel'
import {queueKey,readQueue,type Queue} from './reviewQueue'
import {tabs,type ReactionTab} from '../reactions/ui/reactionTabs'
import {readPlan,singleMoleculePlanQuery,writePlanCheckpoint,clearPlanCheckpointIfMatches,type Plan} from './plan'
import {enqueuePlanInbox,readPlanInbox,removePlanInboxPlan} from './planInbox'
import {PlanEditor} from './PlanEditor'
import {CreateStructureWizard} from '../components/CreateStructureWizard'
import {conformerLesson,type MoleculeProposal} from './molecule'
import {StudentLab} from '../components/StudentLab'
import {builtinTasks,loadUserTasks} from '../student/tasks'
import {registerExercise} from './exercises'
import {indexLesson,savedLessons,prefix} from './lessonLibrary'
import {createSceneDocument, createSceneHistory, encodeSceneDocument, executeSceneCommands} from '../scene/core'
import { LessonComposer } from './LessonComposer'
import { ScientificWorkbench } from '../scene/ui/ScientificWorkbench'
import type { SourceRecord } from '../scene/ui/sources'
import { readResume } from './resumeRecord'
import { TeachingPanel } from './TeachingPanel'
import type { Action, Turn } from './conversation'
import { AgentRouteError, routeDiagnosticLabel, runAiFirstTask, type RouteDiagnostic } from './aiFirstRouter'
import { actionForAgentRoute } from './agentRouteAction'
import { resolveMoleculeOrStructureRoute } from './moleculeRouteGuard'
import { resolveStructureSelection } from './structureSelection'
import type { SceneExperimentClip, SceneReactionClip } from '../scene/core'
import { filterHits } from './filters'
import { restore, change, type Prompt } from './promptStore'
import { useEffect, useRef, useState } from 'react'
import { CatalogDetail } from '../catalog/components/CatalogDetail'
import { StudioPage } from '../components/StudioPage'
import { templateById } from '../data/templates'
import { ReactionCenter } from '../reactions/ui/ReactionCenter'
import { playableScenes } from '../reactions/data/playable-scenes'
import { checkUserEquation } from '../reactions/data/custom'
import type { Experiment } from '../reactions/expansion/ExpansionWorkbench'
import { TeachingTask } from './agent'
import { prompts } from './prompts'
import { resources, addSaved, sourceRecordForResource, type Saved } from './resources'
import type { Resource } from './contracts'
import type { AgentCanvasContext } from './agentCanvasContext'
import { canvasScopeKey, formatAgentCanvasContext } from './agentCanvasContext'
import { friendlyTeachingModel, type TeachingAiMeta } from './assistantStatus'
import { AssistantMessage } from '../ui1/AssistantMessage'
import type { AgentMeasurementIntent, AgentMeasurementOutcome } from './agentMeasurement'
import type { ProjectLifecycleEvent } from './projectLifecycle'
import { projectLifecycleMessage } from './projectLifecycle'
import { readTeachingExecutionMode, writeTeachingExecutionMode } from './executionMode'
import {conversationNeedsManualResume,conversationSnapshotKey,readConversationSnapshot,writeConversationSnapshot,type ConversationChatItem} from './chatSession'
import { ArrowUp, Plus, RotateCw, Sparkles } from 'lucide-react'
import './workspace.css'

const key = 'microchem:personal-equations:v1'
const libraryKey = 'microchem:prompts:1'
const defaults = prompts.map((p,i)=>({...p,id:'example-'+i,custom:false,favorite:false}))
const types = {animation:'动画',lesson:'课件',experiment:'实验',reaction:'反应',molecule:'分子',crystal:'晶体',reference:'资料',exercise:'练习'}
type ChatItem = ConversationChatItem
type AgentFailure = {stage:'route'|'local-search'|'provider';reason:string;usage?:number|null}
export default function Workspace({playback,viewTool,openClassic,initialPrompt,inline=false,onSceneOpen,sceneContext,onTextOnlyChange,onAssistantMeta,onMeasurementRequest,measurementOutcome,projectLifecycle,conversationScope}:{playback?:React.RefObject<((id:string)=>boolean)|null>;viewTool?:React.RefObject<import('./agentCanvasContext').ViewTool|null>;openClassic:(path:string)=>void;initialPrompt?:string;inline?:boolean;onSceneOpen?:(text:string)=>void;sceneContext?:AgentCanvasContext;onTextOnlyChange?:(value:boolean)=>void;onAssistantMeta?:(value:TeachingAiMeta)=>void;onMeasurementRequest?:(intent:AgentMeasurementIntent)=>void;measurementOutcome?:AgentMeasurementOutcome;projectLifecycle?:ProjectLifecycleEvent;conversationScope?:string}) {
  const [libraryVersion,refreshLessons]=useState(0)
  const [queue,queueEdit]=useState<Queue>()
  const [plan,editPlan]=useState<ReturnType<typeof readPlan>>()
  const planArea=useRef<HTMLDetailsElement>(null)
  useEffect(()=>{
    if(plan) planArea.current?.scrollIntoView?.({block:'start'})
  },[plan])
  const [queuedPlans,setQueuedPlans]=useState<Plan[]>(()=>readPlanInbox())
  const queuedNotice=useRef<HTMLElement>(null)
  const [taskDockCollapsed,setTaskDockCollapsed]=useState(false)
  useEffect(()=>{
    if(queuedPlans.length) queuedNotice.current?.scrollIntoView?.({block:'center'})
  },[queuedPlans.length,plan])
  function enqueuePlan(value:Plan){
    const result=enqueuePlanInbox(value)
    setQueuedPlans(result.items)
    if(!result.ok)setError(result.reason==='full'
      ?'待处理草稿已满（32 项）；现有草稿均已保留。请先继续或放弃一项，再接收新计划。'
      :'新计划暂存失败，当前课件草稿仍保留。请检查本机存储空间后重试。')
  }
  function loadPlan(value:Plan){
    if(readPlan()){setError('当前组合断点仍待处理。请先恢复并保存，或明确放弃后再继续。');return}
    try{writePlanCheckpoint({plan:value,ids:[]})}
    catch{setError('已有组合断点尚未处理。请先恢复并保存，或明确放弃后再打开新计划。');return}
    bump(n=>n+1)
    editPlan({plan:value,ids:[]})
    const removed=removePlanInboxPlan(value)
    setQueuedPlans(removed.items)
    if(!removed.ok)setError('草稿已恢复为当前组合断点，但收件箱暂未更新；不要重复恢复。')
  }
  const [planVersion,bump]=useState(0)
  const checkpoint=readPlan()
  const [molecule,buildMolecule]=useState<MoleculeProposal>()
  const [moleculeAddedToCurrent,setMoleculeAddedToCurrent]=useState(false)
  const [assisted,setAssisted]=useState(false)
  const [chosen,choose]=useState<SourceRecord[]>([])
  const [inspection,inspect]=useState<import('../scene/science/measurements').MeasurementKind>()
  const [prepared,show]=useState<string>()
  const [resume,setResume]=useState(()=>readResume(localStorage.getItem('microchem:resume:61')))
  const [restoring,restoreTask]=useState<ReturnType<typeof readResume>>(null)
  const [db,setDb] = useState<Awaited<ReturnType<typeof resources>>>()
  // P2 project workspaces opt into a project-scoped transcript key. Without
  // this prop the UI.1.5 global checkpoint key and behaviour are unchanged.
  const conversationKey=conversationScope?`${conversationSnapshotKey}:${conversationScope}`:conversationSnapshotKey
  const [initialConversation]=useState(()=>readConversationSnapshot(localStorage,conversationKey))
  const [turns,setTurns]=useState<Turn[]>(()=>inline?[]:initialConversation?.turns??[])
  const [chatItems,setChatItems]=useState<ChatItem[]>(()=>initialConversation?.items??[])
  const [restoreNotice,showRestoreNotice]=useState(()=>initialConversation?.items.length?conversationNeedsManualResume(initialConversation)
    ?'已恢复本机对话记录；上一步没有完整答复。不会自动重发，请检查后再继续。'
    :'已恢复本机对话记录；如需继续，发送新消息即可。':'')
  const [snapshotWarning,setSnapshotWarning]=useState(false)
  const measurementOutcomeSeen=useRef('')
  const projectLifecycleSeen=useRef(new Set<string>())
  const [streamingAssistant,setStreamingAssistant]=useState('')
  const [experiment,startExperiment]=useState<SceneExperimentClip>()
  const [clip,setClip]=useState<SceneReactionClip>()
  const [query,setQuery] = useState('')
  const [error,setError] = useState('')
  const [executionMode,setExecutionMode] = useState<'ai'|'offline'>(()=>readTeachingExecutionMode())
  const [agentStatus,setAgentStatus] = useState('')
  const [agentError,setAgentError] = useState('')
  const [agentFailure,setAgentFailure] = useState<AgentFailure>()
  const [activePrompt,setActivePrompt] = useState('')
  const [agentBusy,setAgentBusy] = useState(false)
  const [autoAction,setAutoAction] = useState<Action>()
  const [autoRunId,setAutoRunId] = useState('')
  const [selectedModel,setSelectedModel] = useState('')
  const [configuredModel,setConfiguredModel] = useState('')
  const [composerExtras,setComposerExtras] = useState(false)
  const chatScroll=useRef<HTMLDivElement>(null)
  const [opened,open] = useState<Resource>()
  const [title,setTitle] = useState('')
  const [formula,setFormula] = useState('')
  const [history,setHistory] = useState<string[]>([])
  const [kind,setKind] = useState('')
  const [review,setReview] = useState('')
  const [category,setCategory] = useState('')
  const [items,setItems] = useState(()=>restore(localStorage.getItem(libraryKey),defaults))
  function update(next: Prompt[]) {
    try {
      localStorage.setItem(libraryKey,JSON.stringify(next))
      setItems(next)
    } catch { setError('无法保存提示词，请检查本地存储。') }
  }
  const current = useRef<TeachingTask | undefined>(undefined)
  const searchRef = useRef<((savedTask:ReturnType<typeof readResume>,original?:string,overrideQuery?:string)=>Promise<void>) | undefined>(undefined)
  const dbReadyRef = useRef<Promise<Awaited<ReturnType<typeof resources>>> | undefined>(undefined)
  const routeController = useRef<AbortController | undefined>(undefined)
  const aiTaskRef = useRef<((prompt:string,original?:string)=>Promise<void>) | undefined>(undefined)
  const [nearby,showNearby]=useState<Resource[]>()
  const [phase,setPhase] = useState('')
  const [readOnly,protect]=useState(false)
  const [saved,setSaved] = useState<Saved[]>([])
  const [preview,setPreview] = useState(false)
  const scope = sceneContext && canvasScopeKey(sceneContext)
  const [grant,setGrant] = useState<string>()
  const shareCanvasContext = !!scope && grant === scope
  const binding = JSON.stringify([scope,shareCanvasContext,sceneContext?.revision,sceneContext?.activeStructureId,sceneContext?.viewSummary])
  const liveBinding = useRef(binding)
  liveBinding.current = binding
  const lastScope = useRef(scope)
  function invalidateCanvasTask(){
    routeController.current?.abort('superseded')
    current.current?.cancel()
    current.current=undefined
    setAutoAction(undefined)
    setAgentBusy(false)
    setAgentStatus('')
    setActivePrompt('')
    setTurns([])
    setPhase('')
  }
  const seededPrompt = useRef('')
  const onSceneOpenRef = useRef(onSceneOpen)
  onSceneOpenRef.current = onSceneOpen
  useEffect(() => { if (inline && prepared) onSceneOpenRef.current?.(prepared) }, [inline, prepared])
  useEffect(()=>{
    let alive=true
    const ai=window.microchemAi
    if(executionMode==='offline'){
      onAssistantMeta?.({status:'offline'})
      return ()=>{alive=false}
    }
    if(!ai){onAssistantMeta?.({status:'unconfigured'});return ()=>{alive=false}}
    void ai.state().then(state=>{
      if(!alive)return
      const model=state.enabled&&state.model?friendlyTeachingModel(state.provider,state.model):undefined
      setConfiguredModel(model??'')
      onAssistantMeta?.({status:model?'configured':'unconfigured',modelName:model})
    }).catch(()=>{if(alive)onAssistantMeta?.({status:'error'})})
    return ()=>{alive=false}
  },[executionMode,onAssistantMeta])
  useEffect(()=>{
    const element=chatScroll.current
    if(!element)return
    const nearBottom=element.scrollHeight-element.scrollTop-element.clientHeight<96
    if(nearBottom)element.scrollTop=element.scrollHeight
  },[chatItems,agentBusy,agentStatus,agentError,phase,turns.length])
  useEffect(()=>{
    const written=writeConversationSnapshot({version:1,items:chatItems.slice(-80),turns:turns.slice(-2)},localStorage,conversationKey)
    setSnapshotWarning(!written)
  },[chatItems,turns,conversationKey])
  useEffect(()=>{
    if(!measurementOutcome)return
    const key=`${measurementOutcome.requestId}:${measurementOutcome.status}`
    if(measurementOutcomeSeen.current===key)return
    measurementOutcomeSeen.current=key
    const text=measurementOutcome.status==='ready'
      ?`本机原生坐标工具已计算：${measurementOutcome.preview.pointLabels.join(' → ')} = ${measurementOutcome.preview.measurement.value.toFixed(4)} ${measurementOutcome.preview.measurement.unit}（${measurementOutcome.preview.measurement.method}）。结果待教师确认，尚未加入工程。未确认的建议在重启后失效，请重新测量。`
      :measurementOutcome.status==='confirmed'
        ?`教师已确认：${measurementOutcome.preview.pointLabels.join(' → ')} = ${measurementOutcome.preview.measurement.value.toFixed(4)} ${measurementOutcome.preview.measurement.unit} 已加入当前工程。工程文件尚未保存。`
        :measurementOutcome.status==='already-present'
          ?`当前工程已存在相同的 ${measurementOutcome.preview.pointLabels.join(' → ')} 测量记录；没有重复添加。`
          :measurementOutcome.status==='reverted'
            ?`已确认的 ${measurementOutcome.preview.pointLabels.join(' → ')} 测量后来被撤销；当前工程不再包含该条记录。`
        :measurementOutcome.status==='discarded'
          ?`已放弃 ${measurementOutcome.structureTitle} 的测量预览；没有写入工程。`
          :`原生测量未完成：${measurementOutcome.message}`
    setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'tool' as const,text}].slice(-80))
  },[measurementOutcome])
  useEffect(()=>{
    if(!projectLifecycle||projectLifecycleSeen.current.has(projectLifecycle.id))return
    projectLifecycleSeen.current.add(projectLifecycle.id)
    setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'tool' as const,text:projectLifecycleMessage(projectLifecycle)}].slice(-80))
  },[projectLifecycle])
  function selectExecutionMode(mode:'ai'|'offline'){
    setExecutionMode(mode)
    writeTeachingExecutionMode(mode)
    setAgentError('')
    setComposerExtras(false)
    if(mode==='offline'){
      setAgentStatus('本地离线模式已启用；新消息不会调用教学模型。')
      onTextOnlyChange?.(false)
      onAssistantMeta?.({status:'offline'})
      return
    }
    setAgentStatus('DeepSeek 在线模式已选择；发送后会直接交给教学 Agent。')
    const ai=window.microchemAi
    void ai?.state().then(state=>{
      const model=state.enabled&&state.model?friendlyTeachingModel(state.provider,state.model):undefined
      setConfiguredModel(model??'')
      onAssistantMeta?.({status:model?'configured':'unconfigured',modelName:model})
    }).catch(()=>onAssistantMeta?.({status:'error',modelName:configuredModel||undefined}))
  }
  function submitMessage(){
    const requested=query.trim()
    if(!requested||agentBusy||(executionMode==='offline'&&!db))return
    showRestoreNotice('')
    setQuery('')
    if(executionMode==='ai'){
      void startAiTask(requested)
      return
    }
    setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'user' as const,text:requested}].slice(-80))
    onTextOnlyChange?.(false)
    void search(null,undefined,requested)
  }
  useEffect(() => {
    if(lastScope.current!==scope){
      const replacingProject = lastScope.current !== undefined
      lastScope.current=scope
      setGrant(undefined)
      // Initial canvas registration may race the first unscoped home request.
      if (replacingProject) invalidateCanvasTask()
    }
  },[scope])
  function publishNativeClip(command: import('../scene/core').SceneCommand) {
    const document = createSceneDocument()
    const next = executeSceneCommands(createSceneHistory(document), [command]).document
    onSceneOpenRef.current?.(encodeSceneDocument(next))
  }
  useEffect(() => {
    let alive = true
    async function load() {
      let stored:unknown
      try {stored=JSON.parse(localStorage.getItem(key)??'[]')}catch{stored=null}
      const loading=resources(Array.isArray(stored)?stored:[])
      dbReadyRef.current=loading
      const result=await loading
      if(alive){
        setDb(result)
        setSaved(result.accepted)
        protect(!Array.isArray(stored)||stored.length!==result.accepted.length)
      }
    }
    load().catch(()=>{ if (alive) setError('本地索引加载失败，未覆盖原有数据。') })
    return () => { alive = false; current.current?.cancel() }
  },[])
  async function search(savedTask:ReturnType<typeof readResume>=null,original?:string,overrideQuery?:string) {
    const requested=savedTask?.query??overrideQuery??query
    restoreTask(savedTask)
    showNearby(undefined)
    let readyDb=db
    if(!readyDb){try{readyDb=await dbReadyRef.current}catch{return}}
    if (!readyDb || !requested.trim()) return
    setMoleculeAddedToCurrent(false)
    current.current?.cancel()
    routeController.current?.abort('replaced-by-offline-search')
    setAgentBusy(false)
    setAgentStatus('正在查找本机资源…')
    setAgentError('')
    setAutoAction(undefined)
    setAutoRunId('')
    const task = current.current = new TeachingTask(readyDb.index,original)
    setError('')
    setTitle('');setFormula('')
    setPhase('search')
    setHistory(h=>[requested,...h.filter(q=>q!==requested)].slice(0,12))
    await task.execute({tool:'search',query:requested})
    if (current.current !== task) return
    setPhase(task.phase)
    setError(task.error)
  }
  searchRef.current = search
  async function startAiTask(value:string,original?:string,recordUser=true) {
    const requested=value.trim()
    if(!requested)return
    showRestoreNotice('')
    setMoleculeAddedToCurrent(false)
    if(recordUser)setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'user' as const,text:requested}].slice(-80))
    setActivePrompt(requested)
    const bridge=window.microchemAi
    if(!bridge){setAgentError('当前运行环境没有教学模型接口。本机工具尚未运行，可打开 AI 设置，或主动切换到离线检索。');setPhase('failed');return}
    routeController.current?.abort('superseded')
    current.current?.cancel()
    const controller=new AbortController()
    routeController.current=controller
    setAgentBusy(true)
    setAgentError('')
    setAgentFailure(undefined)
    setAgentStatus('正在联系已配置的教学 Agent…')
    setSelectedModel('')
    setAutoAction(undefined)
    setAutoRunId('')
    setError('')
    setTitle('');setFormula('')
    setPhase('routing')
    onAssistantMeta?.({status:'checking',modelName:configuredModel||undefined})
    setHistory(h=>[requested,...h.filter(q=>q!==requested)].slice(0,12))
    let agentUnderstood=false
    // Capture the exact context and consent state at send time. Route planning is
    // the first model call, so the approved summary must reach it as well as the
    // later TeachingPanel follow-up.
    const approvedCanvasContext=shareCanvasContext&&sceneContext?formatAgentCanvasContext(sceneContext):undefined
    try{
      const planned=await runAiFirstTask({
        bridge,query:requested,history:turns.slice(-2),controller,
        approvedCanvasContext,
        onText:()=>setAgentStatus('DeepSeek 正在理解并规划本次请求…'),
        search:async queries=>{
          agentUnderstood=true
          onTextOnlyChange?.(false)
          const readyDb=db??await dbReadyRef.current
          if(!readyDb)throw Error('本机资源索引未能准备好')
          const task=current.current=new TeachingTask(readyDb.index,original)
          setAgentStatus('DeepSeek 已选择本机资源，正在检索候选…')
          await task.searchQueries(queries,requested,controller.signal)
          setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'tool' as const,text:`本机检索已返回 ${task.hits.length} 条候选，正在交给教学 Agent 继续判断。`}].slice(-80))
          return task
        },
      })
      if(controller.signal.aborted)return
      const label=friendlyTeachingModel(planned.state.provider,planned.state.model)
      setSelectedModel(label)
      setConfiguredModel(label)
      onAssistantMeta?.({status:'ready',modelName:label})
      if(approvedCanvasContext && liveBinding.current!==binding){
        setAgentStatus('画布或授权已变化，请重新提交。')
        return
      }
      if(planned.route.action==='view'){
        onTextOnlyChange?.(false)
        const text=approvedCanvasContext && sceneContext && planned.route.view && viewTool?.current
          ? viewTool.current(planned.route.view,sceneContext)
          : '请打开原生结构并允许助手参考当前工程。'
        setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'tool' as const,text}].slice(-80))
        setTurns(rows=>[...rows.slice(-1),{question:requested,answer:text}])
        setAgentStatus(text)
        setPhase('')
        return
      }
      if(planned.route.action==='answer'){
        const turn={question:requested,answer:planned.route.answer!}
        setTurns(rows=>[...rows.slice(-1),turn])
        setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'assistant' as const,text:turn.answer}].slice(-80))
        setAgentStatus('DeepSeek 已完成概念回答。')
        setPhase('answer')
        onTextOnlyChange?.(true)
        return
      }
      onTextOnlyChange?.(false)
      let task=planned.toolResult
      if(planned.route.action==='measure'){
        const readyDb=db??await dbReadyRef.current
        if(!readyDb)throw Error('本机教学任务状态未能准备好；当前画布没有改变。')
        task=current.current=new TeachingTask(readyDb.index,original)
        task.startCanvasMeasurement(requested)
        agentUnderstood=true
      }
      if(!task){setAgentError('Agent 已请求本机工具，但没有返回可用任务状态。');setPhase('failed');return}
      task.agentConstraints=planned.route.constraints
      if(controller.signal.aborted||current.current!==task)return
      setPhase(task.phase)
      if(planned.route.action==='measure'&&task.phase==='canvas'){
        setAgentStatus('已绑定当前活动结构，正在用本机测量引擎准备待审核结果…')
        setAutoAction('measure')
        setAutoRunId(crypto.randomUUID())
        return
      }
      if(!['exact','partial','missing'].includes(task.phase)){
        setAgentError(task.error||'本机资源检索未完成，不能据此判定资源缺失。')
        setAgentFailure({stage:'local-search',reason:task.phase})
        setAgentStatus('本机工具未返回可用结果。')
        return
      }
      if(planned.route.playExisting && planned.route.action==='search' && playback?.current){
        const matches=playableScenes.filter(({reaction})=>task.hits.some(({resource})=>
          resource.kind==='animation' && resource.target===reaction.id) &&
          (requested.includes(reaction.titleZh)||planned.route.searches.includes(reaction.titleZh)))
        if(matches.length===1 && playback.current(matches[0]!.reaction.id)){
          onTextOnlyChange?.(false)
          setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'tool' as const,text:'已请求原生播放器预览「'+matches[0]!.reaction.titleZh+'」，未写入工程。'}].slice(-80))
          return
        }
      }
      const action=actionForAgentRoute(planned.route)
      if(!action){setAgentError('Agent 没有给出可执行的任务类型；本机工具已运行但没有创建或保存内容。');return}
      const routedAction=action==='measure'?'measure':resolveMoleculeOrStructureRoute(task,requested,action)
      const safeAction=task.phase==='exact'&&action==='equation'?'explain':routedAction
      setAgentStatus(routedAction!==action
        ?routedAction==='structure'?'本机找到与请求标识一致的结构，正在检查可复用资源…':'本机结构有歧义或超出新建工具范围，正在整理候选…'
        :'本机资源结果已返回，DeepSeek 正在继续处理…')
      setAutoAction(safeAction)
      setAutoRunId(crypto.randomUUID())
    }catch(error){
      if(controller.signal.aborted&&['user','superseded','replaced-by-offline-search'].includes(String(controller.signal.reason)))return
      const message=agentUnderstood?'DeepSeek 已完成任务理解，但本机资源工具未能准备或运行；不能据此判定资源缺失。':error instanceof Error&&error.name==='AgentRouteError'?error.message:'教学模型请求失败，本机工具未运行。可重试，或主动选择离线检索。'
      setAgentError(message)
      if(error instanceof AgentRouteError) setAgentFailure({stage:'route',reason:error.reason?routeDiagnosticLabel(error.reason as RouteDiagnostic):error.code,usage:error.usage})
      else setAgentFailure({stage:agentUnderstood?'local-search':'provider',reason:agentUnderstood?'本机检索或索引调用失败':'教学模型调用失败'})
      setAgentStatus('AI 请求没有完成；未静默切换到本地检索。')
      onAssistantMeta?.({status:'error',modelName:configuredModel||undefined})
      setPhase('failed')
      onTextOnlyChange?.(true)
    }finally{
      if(routeController.current===controller){routeController.current=undefined;setAgentBusy(false)}
    }
  }
  aiTaskRef.current=startAiTask
  useEffect(() => {
    if (!initialPrompt?.trim() || seededPrompt.current === initialPrompt) return
    seededPrompt.current = initialPrompt
    setQuery('')
    if(executionMode==='ai') void aiTaskRef.current?.(initialPrompt,initialPrompt)
    else {setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'user' as const,text:initialPrompt}].slice(-80));onTextOnlyChange?.(false);void searchRef.current?.(null,initialPrompt,initialPrompt)}
  }, [db, initialPrompt, executionMode, onTextOnlyChange])
  const task = current.current
  const metric=measureIntent7(task?.query??'')
  const draft = task?.draft
  const close = () => { open(undefined); setPreview(false); setClip(undefined); startExperiment(undefined); buildMolecule(undefined); inspect(undefined) }
  const personal = saved.find(s=>s.id===opened?.id)
  const equation = preview ? draft : personal
  const scene = equation ? checkUserEquation(equation.equation,equation.title,false) : playableScenes.find(s=>s.reaction.id===(clip?.reactionId??opened?.id))
  const record = db?.records.find(r=>'catalog:'+r.entity.id===opened?.id)
  const lesson = opened?.kind==='lesson' ? templateById.get(opened.target.slice(9)) : undefined
  const activeToolTitle=molecule?'分子结构草稿'
    :opened?.kind==='reference'&&opened.id==='tab:'+opened.target&&Object.hasOwn(tabs,opened.target)?tabs[opened.target as ReactionTab]
      :opened?.kind==='exercise'?'练习资源'
        :scene?scene.reaction.titleZh
          :experiment?'原生实验'
            :opened?.kind==='experiment'?'原生实验'
              :record?record.entity.nameZh
                :lesson?lesson.title:'当前科学任务'
  const hasInlineNativeTool=inline&&!!(molecule&&db||scene||experiment||opened||record||lesson)
  const measurementWaiting=measurementOutcome?.status==='ready'
  useEffect(()=>{setTaskDockCollapsed(false)},[hasInlineNativeTool,activeToolTitle])
  if(!inline&&opened?.kind==='reference'&&opened.id==='tab:'+opened.target&&Object.hasOwn(tabs,opened.target))
    return <ReactionCenter initialView={opened.target as ReactionTab} onBack={close}/>
  if(!inline&&opened?.kind==='exercise'){
    const exercise=(opened.id.startsWith('personal:')?loadUserTasks():builtinTasks).find(r=>r.id===opened.target)
    if(exercise)return <StudentLab initialTask={exercise} onBack={close}/>
  }
  if(!inline&&molecule&&db)return <CreateStructureWizard proposal={molecule} onBack={()=>buildMolecule(undefined)}
    onAddToScene={result=>{
      try{
        const doc=conformerLesson(result)
        const serialized=encodeSceneDocument(doc)
        if(localStorage.getItem(prefix+doc.id)!==null)return false
        localStorage.setItem(prefix+doc.id,serialized)
        indexLesson(db.index,doc)
        show(serialized)
        setMoleculeAddedToCurrent(true)
        setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'assistant' as const,text:`已将 ${result.title}（${result.formula}）加入当前工程。工程文件尚未保存；来源身份仍待教师核对。`}].slice(-80))
        return true
      }catch{return false}
    }}/>
  if(prepared&&!inline)return <ScientificWorkbench prepared={prepared} initialKind={inspection} onBack={()=>{show(undefined);inspect(undefined)}}/>
  function source(r:Resource){
    return db ? sourceRecordForResource(r, db.sources) : undefined
  }
  if (!inline&&(scene || experiment || opened?.kind==='experiment')) return <ReactionCenter startScene={scene} startClip={clip}
    experimentDraft={experiment} startExperiment={experiment?'electrolytes':opened?.kind==='experiment'? opened.target as Experiment:undefined} onBack={close}/>
  if (!inline&&record) return <CatalogDetail record={record} onClose={close}/>
  if (!inline&&lesson) return <StudioPage template={lesson} onBack={close}/>
  function cancelTask(){
    routeController.current?.abort('user')
    current.current?.cancel()
    setAgentBusy(false)
    setAgentStatus('已取消；尚未完成的步骤不会被当作成功结果。')
    setPhase('cancelled')
  }
  function discardStoredPlanCheckpoint(){
    if(plan)return
    const current=readPlan()
    if(!current){setError('当前没有待处理的组合断点。');return}
    if(!window.confirm(`放弃组合草稿“${current.plan.title}”？待处理收件箱中的其他草稿会保留。`))return
    if(!clearPlanCheckpointIfMatches(current)){setError('组合断点在操作期间发生变化；未放弃任何草稿，请刷新状态后重试。');return}
    bump(n=>n+1)
    setError('旧组合断点已明确放弃；待处理的新草稿仍保留。')
  }
  return <main className={`native61 mc-assistant-chat${inline?' is-inline':''}`} data-execution-mode={executionMode}>
    {(agentBusy||plan||checkpoint||queuedPlans.length>0||measurementWaiting)&&<section className="mc-chat-current-task" aria-label="当前任务" role="region">
      <div className="mc-chat-current-task-copy">
        <small>{measurementWaiting?'测量待教师确认':agentBusy?'正在执行':plan?'组合课件草稿':checkpoint?'待处理组合断点':'待处理草稿'}</small>
        <strong>{measurementWaiting?`${measurementOutcome.preview.pointLabels.join(' → ')} · ${measurementOutcome.preview.measurement.value.toFixed(4)} ${measurementOutcome.preview.measurement.unit}`
          :agentBusy?agentStatus||'教学 Agent 正在处理…':plan?plan.plan.title:checkpoint?checkpoint.plan.title:`${queuedPlans.length} 个组合草稿`}</strong>
        {plan&&<span>{plan.plan.steps.length} 个步骤 · 编辑内容尚未完成教师确认</span>}
        {measurementWaiting&&<span>结果由本机科学引擎计算，尚未写入工程；请在中央画布检查器确认或放弃。</span>}
      </div>
      <div className="mc-chat-current-task-actions">
        {agentBusy&&<button type="button" onClick={cancelTask}>取消</button>}
        {measurementWaiting&&<span>在中央检查器处理</span>}
        {!agentBusy&&plan&&<button type="button" onClick={()=>planArea.current?.scrollIntoView?.({behavior:'smooth',block:'start'})}>定位编辑</button>}
        {!agentBusy&&!plan&&checkpoint&&<>
          <button type="button" onClick={()=>{bump(n=>n+1);editPlan(checkpoint);setError('')}}>恢复旧草稿</button>
          <button type="button" onClick={discardStoredPlanCheckpoint}>明确放弃</button>
        </>}
        {!agentBusy&&!plan&&!checkpoint&&queuedPlans.length>0&&<button type="button" onClick={()=>queuedNotice.current?.scrollIntoView?.({behavior:'smooth',block:'center'})}>查看待处理草稿</button>}
      </div>
    </section>}
    <div className="mc-chat-scroll" ref={chatScroll} role="log" aria-label="教学助手对话" aria-live="polite" aria-relevant="additions text">
      {restoreNotice&&<aside className="mc-chat-recovery-notice" role="status"><span>{restoreNotice}</span><button type="button" onClick={()=>showRestoreNotice('')}>知道了</button></aside>}
      {snapshotWarning&&<aside className="mc-chat-recovery-notice" role="status">本机无法暂存对话记录，关闭应用后可能无法恢复。</aside>}
      {chatItems.length===0&&!task&&!agentError&&!molecule&&!scene&&!experiment&&!opened&&<div className="mc-chat-empty">
        <span className="mc-chat-empty-mark"><Sparkles size={17}/></span>
        <strong>告诉我你想怎样展示化学内容</strong>
        <p>我可以查找本机资源、调用科学工具，也可以围绕当前画布继续。</p>
      </div>}
      {chatItems.map(item=><AssistantMessage key={item.id} role={item.role}>{item.text}</AssistantMessage>)}
      {!!streamingAssistant&&<AssistantMessage role="assistant">{streamingAssistant}</AssistantMessage>}
      {agentError&&<section className="mc-chat-error" role="alert">
        <AssistantMessage role="assistant">{agentError}</AssistantMessage>
        {agentFailure&&<details className="mc-chat-failure-diagnostic" data-failure-stage={agentFailure.stage}>
          <summary>查看失败阶段</summary>
          <p>阶段：{agentFailure.stage==='route'?'任务理解与协议校验':agentFailure.stage==='local-search'?'本机资源工具':'教学模型请求'}</p>
          <p>原因：{agentFailure.reason}</p>
          {agentFailure.usage!=null&&<p>服务端本次返回用量：{agentFailure.usage} tokens。</p>}
        </details>}
        <div className="mc-chat-error-actions">
          {activePrompt&&<button type="button" disabled={agentBusy} onClick={()=>{selectExecutionMode('ai');void startAiTask(activePrompt,undefined,false)}}><RotateCw size={14}/>重试</button>}
          {activePrompt&&<button type="button" disabled={!db} onClick={()=>{selectExecutionMode('offline');setAgentError('');void search(null,activePrompt,activePrompt)}}>改用本机离线检索</button>}
          <button type="button" onClick={()=>openClassic('#/scene/ai-settings')}>AI 设置</button>
        </div>
      </section>}
      {readOnly&&<AssistantMessage role="tool">部分个人净式未通过读取检查。原始记录已保留，暂停写入个人净式库，仍可使用内置资料。</AssistantMessage>}
      {db?.issues ? <AssistantMessage role="tool">{`有 ${db.issues} 项结构数据未能加载，结果仅覆盖成功读取的资源。`}</AssistantMessage>:null}
      {error && <AssistantMessage role="tool">{error}</AssistantMessage>}
      {phase==='cancelled' && <AssistantMessage role="tool">已取消。未完成的模型或工具步骤没有作为成功结果采纳。</AssistantMessage>}
      {task && task.phase===phase && !['search','cancelled','plan'].includes(phase) && <section className="mc-chat-tool-result" aria-label={phase==='canvas'?'当前画布测量':'本机资源结果'}>
        <header><span className="mc-chat-tool-icon"><Sparkles size={14}/></span><div><strong>{phase==='canvas'?'当前画布测量':phase==='exact'?'找到匹配资源':phase==='saved'?'已保存到个人资源':phase==='preview'?'原生草稿已准备':phase==='partial'?'找到相关候选':'未找到完整匹配'}</strong><small>{phase==='canvas'?'目标绑定当前活动结构；测量值由本机科学引擎计算':`${task.hits.length} 条本机候选 · 来源与身份仍可展开核对`}</small></div></header>
        {phase!=='canvas'&&<details className="mc-chat-search-trace"><summary>查看资源依据</summary><p>{task.trace.join(' → ')}</p></details>}
        {phase==='partial' && <p className="mc-chat-result-note">以下为相关候选，请核对物种和条件。</p>}
        {phase==='missing' && <p className="mc-chat-result-note">当前本机索引没有完整匹配。未把相似资源当作目标资源。</p>}
        {db&&['partial','missing'].includes(phase)&&<details className="mc-chat-search-trace">
          <summary>扩展查找相关资源</summary>
          <p>按名称和教学语义提供的邻近候选只用于继续调查，不能替代身份及来源核对。</p>
          <button onClick={()=>{
            const ranked=[...db.index.vector35(task.query)].sort((a,b)=>b[1]-a[1]).slice(0,8)
            showNearby(ranked.flatMap(([id])=>db.index.get(id)??[]))
          }}>查找相关结构</button>
          {nearby?.length===0&&<p>没有足够的词项线索</p>}
          {nearby?.map(resource=><button key={resource.id} onClick={()=>{setQuery(resource.id);void search({query:resource.id,action:'explain'},task.originalQuestion??task.query)}}>{resource.title} · {resource.formulas[0]} · 查看来源</button>)}
        </details>}
        <TeachingPanel index={db!.index} key={task.query} task={task} history={turns} canvasContext={shareCanvasContext&&sceneContext?formatAgentCanvasContext(sceneContext):undefined} restored={restoring?.action} onResume={setResume} autoAction={autoAction} autoRunId={autoRunId} moleculeAddedToCurrent={moleculeAddedToCurrent}
          onMeasurementRequest={intent=>{
            if(liveBinding.current!==binding||current.current!==task||!shareCanvasContext||!sceneContext?.activeStructureId){setError('请先允许助手参考当前活动结构；未提交测量请求。');return}
            if(!onMeasurementRequest){setError('当前界面没有原生测量入口；工程没有修改。');return}
            onMeasurementRequest(intent)
          }}
          onAgentActivity={(busy,label)=>{
            setAgentBusy(busy)
            setAgentStatus(label)
            const resultStatus = busy ? 'checking' : /结果已准备|已完成/.test(label) ? 'ready' : /取消/.test(label) ? 'configured' : 'error'
            onAssistantMeta?.({status:resultStatus,modelName:selectedModel||configuredModel||undefined})
          }}
          onQueue={row=>{if(queue){setError('请先处理当前复查清单');return}queueEdit(row);setError('')}}
          onFollow={row=>{setQuery(row.query);void startAiTask(row.query,task.originalQuestion??task.query)}}
          onPlan={value=>{
            const moleculeQuery=singleMoleculePlanQuery(value)
            if(moleculeQuery&&task.phase!=='exact'){
              task.searchTerms=[...new Set([moleculeQuery,...task.searchTerms])].slice(0,3)
              setAgentStatus('识别为单分子任务，正在查找可核验结构来源…')
              setAutoAction('molecule')
              setAutoRunId(crypto.randomUUID())
              return
            }
            if(plan||readPlan()){enqueuePlan(value);return}
            loadPlan(value)
          }}
          onMolecule={buildMolecule} onExercise={value=>{if(db)registerExercise(db.index,value,true)}}
          onExperiment={clip=>{if(inline)publishNativeClip({type:'experiment.upsert',clip});else startExperiment(clip)}} onSelect={async ids=>{
            const resolution=resolveStructureSelection(task,ids)
            if('error' in resolution)throw new Error(resolution.error)
            const rows=resolution.ids.map(id=>db?.index.get(id)).map(resource=>resource&&source(resource))
            if(rows.some(row=>!row))throw new Error('所选结构没有可核验的本机坐标，未更改画布。')
            const validRows=rows as SourceRecord[]
            setAssisted(true)
            choose(validRows)
            setAgentBusy(true)
            setAgentStatus('正在核验本机结构坐标并打开原生预览…')
            try{
              const document=await buildLesson(validRows,AbortSignal.timeout(15000),true)
              if(current.current!==task)return
              const serialized=encodeSceneDocument(document)
              show(serialized)
              const selectedNames=validRows.map(row=>row.name).join('、')
              const note=resolution.notice?`${resolution.notice} `:''
              setChatItems(messages=>[...messages,{id:crypto.randomUUID(),role:'assistant' as const,text:`${note}已核验 ${validRows.length} 个结构的本机坐标，并打开未保存的原生画布预览：${selectedNames}。原资源未改动；工程尚未保存。`}].slice(-80))
            }catch(error){
              const reason=error instanceof Error?error.message:'结构读取或工程校验失败'
              setError(`原生画布未更改：${reason}`)
              throw error
            }finally{
              if(current.current===task)setAgentBusy(false)
            }
          }}
          onTurn={turn=>{if(current.current===task){setTurns(rows=>[...rows.slice(-1),turn]);setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'assistant' as const,text:turn.answer}].slice(-80))}}}
          onAssistantStream={setStreamingAssistant}
          onChange={()=>{if(current.current===task){setPhase(task.phase);setError(task.error)}}}
          onOpen={next=>{
            if(playableScenes.some(item=>item.reaction.id===next.reactionId&&item.reaction.revision===next.reactionRevision)){
              if(inline)publishNativeClip({type:'reaction.upsert',clip:next})
              else setClip(next)
            }
            else setError('反应版本不匹配')
          }}/>
        <details className="mc-chat-result-options">
          <summary>筛选和打开资源</summary>
          <div className="mc-chat-result-filters">
            <select aria-label="资源类别" value={kind} onChange={event=>setKind(event.target.value)}>
              <option value="">全部类别</option>
              {Object.entries(types).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select>
            <select aria-label="审核筛选" value={review} onChange={event=>setReview(event.target.value)}>
              <option value="">全部状态</option><option>来源复核</option><option>个人草稿</option><option>待审核</option>
            </select>
          </div>
          {filterHits(task.hits,kind,review,'').slice(0,inline?6:20).map(({resource,reason})=><article className="mc-chat-resource" key={resource.id}>
            <small>{types[resource.kind]} · {reason} · {resource.review}</small><h3>{resource.title}</h3>
            <p>{resource.formulas[0]}</p>
            <div className="mc-chat-resource-actions">
              {resource.kind==='reaction' ? <details><summary>查看反应资料</summary>{resource.facts.join(' · ')}</details>
                : !resource.id.startsWith('structure:')&&<button onClick={()=>{
                  if(resource.kind==='animation'&&playback?.current&&playableScenes.some(item=>item.reaction.id===resource.target)&&playback.current(resource.target)){onTextOnlyChange?.(false);return}
                  if(resource.kind==='reference'&&resource.id.startsWith('reasoning:')&&resource.target.startsWith('#/workbench/'))return openClassic(resource.target)
                  if(!resource.id.startsWith('personal:lesson:'))return open(resource)
                  const document=savedLessons().find(item=>item.id===resource.target)
                  if(document)show(encodeSceneDocument(document))
                  else setError('课件已变化，请重新加载')
                }}>在工作区打开</button>}
              {metric&&metric!=='cell'&&source(resource)&&<button onClick={async()=>{
                const row=source(resource)
                if(!row)return
                try{
                  const document=await buildLesson([row],AbortSignal.timeout(15000))
                  if(task!==current.current)return
                  inspect(metric)
                  show(encodeSceneDocument(document))
                }catch{if(task===current.current)setError('无法核对结构坐标，请检查原生结构数据。')}
              }}>测量{metric==='distance'?'距离':metric==='angle'?'夹角':'二面角'}</button>}
              {source(resource)&&<button disabled={chosen.length>=2||chosen.includes(source(resource)!)} onClick={()=>{if(!chosen.length)setAssisted(false);choose([...chosen,source(resource)!])}}>加入结构比较</button>}
            </div>
            <details><summary>来源与内容说明</summary><p>{resource.sources[0]}</p>
              {resource.semantics?.suggestedQuestion&&<><p>教学问题 · AI 草拟，待教师审核</p><p>{resource.semantics.suggestedQuestion}</p>{resource.semantics.evidence?.slice(0,3).map(([line,location])=><p key={line}>{line} <small>{location}</small></p>)}</>}
            </details>
          </article>)}
        </details>
        {['partial','missing'].includes(phase)&&<details className="mc-chat-result-options"><summary>创建个人净反应动画</summary>
          <p>本机只校验元素、电荷和支持范围；反应是否发生、实验条件及机理仍需另行核验。</p>
          <input aria-label="资源标题" placeholder="资源标题" maxLength={100} value={title} onChange={event=>setTitle(event.target.value)}/>
          <input aria-label="净反应式" placeholder="已配平的单向净式" maxLength={500} value={formula} onChange={event=>setFormula(event.target.value)}/>
          <button disabled={!title.trim()||!formula.trim()} onClick={async()=>{
            try{await task.execute({tool:'previewEquation',title,equation:formula})}catch(toolError){
              const reason=toolError instanceof Error?toolError.message:''
              setError(reason==='重复的本机工具请求，未重复执行。'
                ?'检测到相同的本机校验请求，未重复执行。修改标题或反应式后可以继续。'
                :task.error||'本机检查未完成，没有生成或保存预览。')
              return
            }
            if(current.current!==task)return
            setError(task.error);setPhase(task.phase)
          }}>校验并生成原生预览</button>
        </details>}
        {phase==='preview'&&draft&&<article className="mc-chat-draft"><h3>{draft.title}</h3><p>{draft.equation}</p>
          <button disabled={!task.canRevise} onClick={()=>{setTitle(draft.title);setFormula(draft.equation);task.revise();setPhase(task.phase)}}>修改并重新校验</button>
          <button onClick={()=>setPreview(true)}>原生动画预览</button>
          <button disabled={readOnly} onClick={()=>{
            try{
              task.confirm(true,document=>{
                const item={...document,id:'personal:'+crypto.randomUUID()}
                const existing=localStorage.getItem(key)??'[]'
                if(JSON.stringify(saved)!==existing)throw Error('用户库已变化，请重载后再试')
                const next=[...saved,item]
                localStorage.setItem(key,JSON.stringify(next))
                addSaved(db!.index,item);setSaved(next)
              })
              setPhase(task.phase)
            }catch(saveError){setError(String(saveError))}
          }}>教师确认保存到个人库</button>
        </article>}
        {phase==='saved'&&<p className="mc-chat-result-note">个人资源已保存；科学审核仍待完成。</p>}
      </section>}
      <details className="mc-chat-advanced" open={!!queue||!!plan||!!queuedPlans.length}>
        <summary>更多本机工具与任务记录</summary>
    {resume&&<div><button disabled={!db} onClick={()=>{setQuery(resume.query);void search(resume)}}>恢复本地任务 · {resume.query}</button>
      <button onClick={()=>{localStorage.removeItem('microchem:resume:61');setResume(null)}}>清除断点</button></div>}
    {db&&<details open={!!queue}><summary>多步检索与离线复查</summary>
      <button disabled={!!queue} onClick={()=>{try{
        const row=readQueue(localStorage.getItem(queueKey))
        if(!row)throw Error()
        queueEdit(row);setError('')
      }catch{setError('没有有效的复查断点')}}}>恢复复查断点</button>
      <button onClick={()=>{try{localStorage.removeItem(queueKey)}catch{setError('未能清除复查断点')}}}>清除复查断点</button>
      {queue&&<ReviewQueue initial={queue} index={db.index} close={()=>queueEdit(undefined)} transfer={row=>{
        if(plan)throw Error('请先关闭当前组合计划')
        bump(n=>n+1);editPlan(row);queueEdit(undefined)
      }}/>}
    </details>}
    {!!queuedPlans.length&&<section className="mc-plan-inbox" ref={queuedNotice} aria-label="待处理组合草稿">
      <strong>待处理组合草稿 · {queuedPlans.length}</strong>
      <p>草稿已单独保存在本机。当前课件和这些草稿不会互相覆盖。</p>
      {queuedPlans.map(row=><article key={JSON.stringify(row)}>
        <span>{row.title} · {row.steps.length} 步</span>
        <button disabled={!!plan||!!checkpoint} onClick={()=>loadPlan(row)}>继续此草稿</button>
        <button onClick={()=>{if(!window.confirm(`放弃待处理草稿“${row.title}”？`))return;const result=removePlanInboxPlan(row);setQueuedPlans(result.items);if(!result.ok)setError('未能放弃此草稿；本机原记录仍保留。')}}>放弃此草稿</button>
      </article>)}
      {checkpoint&&!plan&&<p>请先在上方恢复或明确放弃当前断点，再继续收件箱中的新草稿。</p>}
    </section>}
    {db&&<details ref={planArea} open={!!plan}><summary>组合课件与本地断点</summary>
      <button disabled={!!plan} onClick={()=>editPlan({plan:{title:'结构探究',steps:[{kind:'crystal',query:''}]},ids:[]})}>新建晶体课件</button>
      <button disabled={!!plan} onClick={()=>{bump(n=>n+1);editPlan({plan:{title:'实验探究',steps:[{kind:'phosphate',total:.01,acid:25,base:.01}]},ids:[]})}}>新建独立实验课件</button>
      {!plan&&pending().map(row=><div key={row.run}>
        <button onClick={()=>{bump(n=>n+1);editPlan(row)}}>恢复未提交任务 · {row.plan.title} · 已记录 {row.completed} 步，重新核验</button>
        <button onClick={()=>{void discardPending(row).catch(()=>setError('断点已变化或任务正在使用，未丢弃')).finally(()=>bump(n=>n+1))}}>丢弃此任务断点</button>
      </div>)}
      <button disabled={!!plan} onClick={()=>{const row=readPlan();if(row){editPlan(row);setError('')}else setError('没有有效的组合断点')}}>恢复组合断点</button>
      <button disabled={!!plan||!checkpoint} onClick={discardStoredPlanCheckpoint}>放弃本机组合断点</button>
      {plan&&<PlanEditor key={planVersion} local={{index:db.index,source}} records={db.sources} initial={plan} saved={doc=>{indexLesson(db.index,doc);refreshLessons(n=>n+1)}} open={(text,row)=>{editPlan(row);show(text)}} close={()=>editPlan(undefined)}/>}
    </details>}
    <LessonComposer records={db?.sources??[]} version={libraryVersion} rows={chosen} assisted={assisted} onSaved={doc=>{if(db)indexLesson(db.index,doc)}} remove={id=>choose(rows=>rows.filter(r=>r.id!==id))} open={show}/>
    {history.length>0&&<details><summary>本机检索历史</summary>{history.map(item=><button key={item} type="button" onClick={()=>setQuery(item)}>{item}</button>)}</details>}
    <details><summary>常用提问</summary>
      <select aria-label="提示词类别" value={category} onChange={event=>setCategory(event.target.value)}>
        <option value="">全部分类</option>
        {Array.from(new Set(prompts.map(item=>item.category))).map(item=><option key={item}>{item}</option>)}
      </select>
      <button type="button" disabled={!query.trim()} onClick={()=>update([...items,{id:crypto.randomUUID(),favorite:false,custom:true,text:query.trim(),category:category||'检索'}])}>保存当前问题</button>
      <button type="button" onClick={()=>{setCategory('');update([...defaults,...items.filter(item=>item.custom)])}}>恢复默认提问</button>
      {items.filter(item=>!category||item.category===category).sort((a,b)=>Number(b.favorite)-Number(a.favorite)).map(item=><div key={item.id}>
        <button type="button" onClick={()=>setQuery(item.text)}>{item.category} · {item.text}</button>
        <button type="button" aria-pressed={item.favorite} onClick={()=>update(change(items,item.id,'favorite'))}>{item.favorite?'取消收藏':'收藏'}</button>
        {item.custom&&<><button type="button" disabled={!query.trim()} onClick={()=>update(change(items,item.id,'edit',query))}>用当前问题更新</button>
          <button type="button" onClick={()=>{if(window.confirm('删除这条个人提问？'))update(change(items,item.id,'delete'))}}>删除</button></>}
      </div>)}
    </details>
    {saved.length>0&&<details><summary>个人资源</summary>{saved.map(item=><button key={item.id} type="button" onClick={()=>open(db?.index.get(item.id))}>{item.title}</button>)}</details>}
    </details>
      {sceneContext&&shareCanvasContext&&<div className="mc-chat-context-note" role="note">助手已获准参考当前工程名称、资源、分子式、显示设置、本机测量和活动结构的元素编号；不共享坐标、文件或课堂笔记。</div>}
    </div>
    {hasInlineNativeTool&&<section className="mc-chat-task-dock" aria-label="当前原生科学任务">
      <header>
        <div><small>当前原生任务</small><strong>{activeToolTitle}</strong></div>
        <button type="button" aria-expanded={!taskDockCollapsed} onClick={()=>setTaskDockCollapsed(value=>!value)}>{taskDockCollapsed?'展开任务':'收起任务'}</button>
      </header>
      <div className="mc-chat-task-dock-body" hidden={taskDockCollapsed}>
        {inline&&molecule&&db&&<section className="mc-chat-native-tool" aria-label="原生分子结构工具">
          <header><strong>原生分子结构</strong><span>待教师检查</span></header>
          <CreateStructureWizard proposal={molecule} embedded onBack={()=>buildMolecule(undefined)} onAddToScene={result=>{
            try{
              const doc=conformerLesson(result)
              const serialized=encodeSceneDocument(doc)
              if(localStorage.getItem(prefix+doc.id)!==null)return false
              localStorage.setItem(prefix+doc.id,serialized)
              indexLesson(db.index,doc)
              show(serialized)
              setMoleculeAddedToCurrent(true)
              setChatItems(rows=>[...rows,{id:crypto.randomUUID(),role:'assistant' as const,text:`已将 ${result.title}（${result.formula}）加入当前工程。工程文件尚未保存；来源身份仍待教师核对。`}].slice(-80))
              return true
            }catch{return false}
          }}/>
        </section>}
        {inline&&opened?.kind==='reference'&&opened.id==='tab:'+opened.target&&Object.hasOwn(tabs,opened.target)&&<section className="mc-chat-native-tool"><ReactionCenter initialView={opened.target as ReactionTab} onBack={close}/></section>}
        {inline&&opened?.kind==='exercise'&&(()=>{
          const exercise=(opened.id.startsWith('personal:')?loadUserTasks():builtinTasks).find(row=>row.id===opened.target)
          return exercise?<section className="mc-chat-native-tool"><StudentLab initialTask={exercise} onBack={close}/></section>:null
        })()}
        {inline&&(scene||experiment||opened?.kind==='experiment')&&<section className="mc-chat-native-tool"><ReactionCenter startScene={scene} startClip={clip} experimentDraft={experiment} startExperiment={experiment?'electrolytes':opened?.kind==='experiment'?opened.target as Experiment:undefined} onBack={close}/></section>}
        {inline&&record&&<section className="mc-chat-native-tool"><CatalogDetail record={record} onClose={close}/></section>}
        {inline&&lesson&&<section className="mc-chat-native-tool"><StudioPage template={lesson} onBack={close}/></section>}
      </div>
    </section>}
    <form className="mc-chat-composer" onSubmit={event=>{event.preventDefault();submitMessage()}}>
      <textarea aria-label="给教学助手发消息" placeholder="描述你想展示、比较或测量的内容…" maxLength={512} rows={2} value={query}
        onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();submitMessage()}}}/>
      {composerExtras&&<div className="mc-chat-composer-options">
        <div className="mc-chat-mode-picker" role="group" aria-label="执行模式">
          <button type="button" aria-pressed={executionMode==='ai'} onClick={()=>selectExecutionMode('ai')}><Sparkles size={14}/>DeepSeek 在线</button>
          <button type="button" aria-pressed={executionMode==='offline'} onClick={()=>selectExecutionMode('offline')}>本机离线</button>
        </div>
        {sceneContext&&<label className="mc-chat-context-toggle"><input type="checkbox" checked={shareCanvasContext} onChange={event=>{
        if(!event.target.checked) invalidateCanvasTask()
        setGrant(event.target.checked?scope:undefined)
      }}/><span>允许助手参考当前工程</span><small>共享工程名称、资源名称、结构式、显示设置、本机测量和活动结构的元素编号；不包含坐标、文件或课堂笔记。</small></label>}
        {sceneContext&&!shareCanvasContext&&<p>当前画布摘要不会发送给教学模型。</p>}
        <button type="button" className="mc-chat-debug-link" onClick={()=>openClassic('#/scene/ai-settings')}>模型设置与连接诊断</button>
      </div>}
      <div className="mc-chat-composer-toolbar">
        <button type="button" className="mc-chat-extend" aria-label={composerExtras?'收起附加操作':'打开附加操作'} title="模型、画布权限与附加操作" aria-expanded={composerExtras} onClick={()=>setComposerExtras(value=>!value)}><Plus size={17}/></button>
        <span className={`mc-chat-model-chip${executionMode==='offline'?' is-offline':''}`} aria-label={`当前模型或执行模式：${executionMode==='offline'?'本机离线':configuredModel||'教学模型未配置'}`}>
          <i aria-hidden="true"/>{executionMode==='offline'?'本机离线':configuredModel||'AI 未配置'}
        </span>
        {agentBusy&&<button type="button" className="mc-chat-cancel" onClick={cancelTask}>取消</button>}
        <button type="submit" className="mc-chat-send" disabled={!query.trim()||agentBusy||(executionMode==='offline'&&!db)} aria-label={agentBusy?'教学 Agent 正在运行':'发送消息'} title={agentBusy?'教学 Agent 正在运行':'发送消息'}><ArrowUp size={17}/></button>
      </div>
    </form>
  </main>
}
