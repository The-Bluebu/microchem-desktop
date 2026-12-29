import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowLeft, ChevronRight, Maximize2, Minimize2, MoreHorizontal, PanelRightClose, PanelRightOpen } from 'lucide-react'
import { createSceneHistory, decodeSceneDocument, encodeSceneDocument, executeSceneCommands, type SceneCommand } from '../scene/core'
import type { AgentCanvasContext } from '../native61/agentCanvasContext'
import type { AgentMeasurementDispatch, AgentMeasurementIntent, AgentMeasurementOutcome } from '../native61/agentMeasurement'
import type { ProjectLifecycleEvent } from '../native61/projectLifecycle'
import { teachingStatusLabel, type TeachingAiMeta } from '../native61/assistantStatus'

const ScientificWorkbench = lazy(() => import('../scene/ui/ScientificWorkbench').then(module => ({ default: module.ScientificWorkbench })))
const NativeWorkspace = lazy(() => import('../native61/Workspace'))

type SceneContext = AgentCanvasContext

type Props = {
  active?: boolean
  initialPrompt: string
  prepared?: string
  onPreparedChange: (value: string) => void
  onBackHome: () => void
  onOpenClassic: (path: string, currentDocument?: string) => void
}

function summarizeScene(text?: string): SceneContext | undefined {
  if (!text) return undefined
  try {
    const scene = decodeSceneDocument(text)
    return {
      projectId: scene.id, scopeVersion: 2,
      title: scene.title,
      resources: scene.structures.map(item => item.title),
      formulas: scene.structures.flatMap(item => item.snapshot?.formula ? [item.snapshot.formula] : []),
      measurements: scene.measurements.map(item => `${item.kind} ${item.value.toFixed(3)} ${item.unit}`),
      revision: scene.revision,
    }
  } catch {
    return undefined
  }
}

export function UI11TaskWorkspace({ active = true, initialPrompt, prepared, onPreparedChange, onBackHome, onOpenClassic }: Props) {
  const [sceneText, setSceneText] = useState(prepared)
  const [activeCanvasDetails, setActiveCanvasDetails] = useState<Pick<AgentCanvasContext, 'activeStructureId' | 'activeStructure' | 'pointLabels' | 'viewSummary'>>()
  const [agentMeasurementRequest, setAgentMeasurementRequest] = useState<AgentMeasurementDispatch>()
  const [agentMeasurementOutcome, setAgentMeasurementOutcome] = useState<AgentMeasurementOutcome>()
  const [projectLifecycle, setProjectLifecycle] = useState<ProjectLifecycleEvent>()
  const [sessionId, setSessionId] = useState(() => crypto.randomUUID())
  const playback = useRef<((id:string)=>boolean)|null>(null)
  const viewTool = useRef<import('../native61/agentCanvasContext').ViewTool | null>(null)
  const lifecycle = useCallback((event: ProjectLifecycleEvent) => {
    if (event.kind === 'opened' || event.kind === 'recovered') {
      setSessionId(crypto.randomUUID())
      setAgentMeasurementRequest(undefined)
      setAgentMeasurementOutcome(undefined)
    }
    setProjectLifecycle(event)
  }, [])
  const [sceneKey, setSceneKey] = useState(0)
  const [initiallyDirty, setInitiallyDirty] = useState(false)
  const [sceneDirty, setSceneDirty] = useState(false)
  const [textOnly, setTextOnly] = useState(Boolean(initialPrompt))
  const [assistantWidth, setAssistantWidth] = useState(390)
  const [assistantCollapsed, setAssistantCollapsed] = useState(false)
  const [presentation, setPresentation] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [assistantMeta, setAssistantMeta] = useState<TeachingAiMeta>({ status: 'checking' })
  const root = useRef<HTMLElement>(null)
  const drag = useRef<{ x: number; width: number } | undefined>(undefined)
  const sceneContext = useMemo(() => {
    const summary = summarizeScene(sceneText)
    return summary ? { ...summary, sessionId, ...activeCanvasDetails } : undefined
  }, [sceneText, activeCanvasDetails, sessionId])
  const rootStyle = { '--ui11-assistant-width': assistantCollapsed ? '0px' : `${assistantWidth}px` } as CSSProperties

  useEffect(() => { setSceneText(prepared) }, [prepared])
  useEffect(() => {
    const onFullscreen = () => setPresentation(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => document.removeEventListener('fullscreenchange', onFullscreen)
  }, [])
  useEffect(() => {
    if (!dragging) return
    const move = (event: globalThis.PointerEvent) => {
      const start = drag.current
      if (!start) return
      setAssistantWidth(Math.max(320, Math.min(540, start.width + start.x - event.clientX)))
    }
    const end = () => { setDragging(false); drag.current = undefined }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end, { once: true })
    window.addEventListener('pointercancel', end, { once: true })
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [dragging])

  const acceptScene = useCallback((text: string) => {
    if (sceneDirty && sceneText && !window.confirm('当前画布有未保存的修改。新资源会合并进当前画布，撤销仍可恢复；继续吗？')) return
    let nextText = text
    if (sceneText) {
      try {
        const current = decodeSceneDocument(sceneText)
        const incoming = decodeSceneDocument(text)
        const sources = new Set(current.structures.map(item => item.sourceId))
        const occupiedViewIds = new Set(current.views.map(view => view.id))
        const commands: SceneCommand[] = []
        for (const incomingStructure of incoming.structures) {
          const incomingView = incoming.views.find(view => view.structureId === incomingStructure.id)
          const existing = current.structures.find(item => item.sourceId === incomingStructure.sourceId)
          if (sources.has(incomingStructure.sourceId) && !existing) continue
          if (existing && current.views.some(view => view.structureId === existing.id)) continue
          const id = existing?.id ?? crypto.randomUUID()
          if (!existing) {
            commands.push({ type: 'structure.add', structure: { ...incomingStructure, id } })
            sources.add(incomingStructure.sourceId)
          }

          if (!incomingView) continue
          const freeSlot = current.views.find(view => view.id === incomingView.id && !view.structureId)
            ?? current.views.find(view => !view.structureId)
          if (freeSlot) {
            commands.push({ type: 'view.set', view: { ...freeSlot, structureId: id } })
            occupiedViewIds.add(freeSlot.id)
            continue
          }

          // A blank scientific document starts with no view slots. Add a native view
          // for the imported structure instead of leaving it only in the scene tree.
          if (occupiedViewIds.size < 2) {
            const viewId = !occupiedViewIds.has(incomingView.id)
              ? incomingView.id
              : !occupiedViewIds.has('left') ? 'left' : 'right'
            commands.push({ type: 'view.set', view: { ...incomingView, id: viewId, structureId: id } })
            occupiedViewIds.add(viewId)
          }
        }
        for (const clip of incoming.reactionClips || []) commands.push({ type: 'reaction.upsert', clip })
        for (const clip of incoming.experimentClips || []) commands.push({ type: 'experiment.upsert', clip })
        nextText = commands.length ? encodeSceneDocument(executeSceneCommands(createSceneHistory(current), commands).document) : sceneText
      } catch {
        window.alert('合并失败，当前画布已保留。')
        return
      }
    }
    setSceneText(nextText)
    onPreparedChange(nextText)
    setInitiallyDirty(true)
    setSceneDirty(false)
    setSceneKey(value => value + 1)
  }, [onPreparedChange, sceneDirty, sceneText])

  const syncScene = useCallback((text: string) => {
    setSceneText(text)
    onPreparedChange(text)
  }, [onPreparedChange])
  const updateActiveCanvasDetails = useCallback((details?: Pick<AgentCanvasContext, 'activeStructureId' | 'activeStructure' | 'pointLabels' | 'viewSummary'>) => {
    setActiveCanvasDetails(details)
  }, [])

  const requestMeasurement = useCallback((intent: AgentMeasurementIntent) => {
    const requestId = crypto.randomUUID()
    if (!sceneContext?.activeStructureId) {
      setAgentMeasurementOutcome({ requestId, status: 'failed', message: '当前画布没有已加载的活动结构，测量请求未运行。' })
      return
    }
    setAgentMeasurementOutcome(undefined)
    setAgentMeasurementRequest({ requestId, expectedRevision: sceneContext.revision, expectedStructureId: sceneContext.activeStructureId, intent })
  }, [sceneContext])

  const backHome = () => {
    if (sceneDirty && !window.confirm('画布有未保存的修改。离开后仍可从本机恢复点找回，确定返回首页吗？')) return
    onBackHome()
  }

  const openClassic = () => {
    if (sceneDirty && !window.confirm('当前画布尚未保存。切换到经典工作台时会保留最近恢复点，仍要继续吗？')) return
    onOpenClassic('#/scene', sceneText)
  }

  const beginResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (assistantCollapsed) return
    event.preventDefault()
    drag.current = { x: event.clientX, width: assistantWidth }
    setDragging(true)
  }

  const resizeByKeyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); setAssistantWidth(value => Math.min(540, value + 24)) }
    if (event.key === 'ArrowRight') { event.preventDefault(); setAssistantWidth(value => Math.max(320, value - 24)) }
  }

  const togglePresentation = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return
    }
    await root.current?.requestFullscreen()
  }

  return <main ref={root} className="ui11-task-workspace ui1-ui11" data-assistant-collapsed={assistantCollapsed} data-text-only={textOnly} data-presentation={presentation} data-dragging={dragging} style={rootStyle}>
    <section className="ui11-science-column" aria-label="原生科学工作空间">
      <header className="ui11-workspace-bar">
        <button className="ui11-bar-back" onClick={backHome} aria-label="返回首页"><ArrowLeft size={17} /><span>首页</span></button>
        <span className="ui11-bar-separator" />
        <div className="ui11-workspace-title"><strong>科学工作空间</strong><span>{sceneContext?.title || initialPrompt}</span></div>
        <div className="ui11-workspace-actions">
          <button className="ui11-workspace-action" onClick={openClassic} title="在经典工作台中继续"><span>经典工作台</span><ChevronRight size={15} /></button>
          <button className="ui11-icon-action" onClick={() => void togglePresentation()} aria-label={presentation ? '退出课堂演示' : '课堂演示'} title={presentation ? '退出课堂演示' : '课堂演示'}>
            {presentation ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
          {assistantCollapsed && <button className="ui11-icon-action" onClick={() => setAssistantCollapsed(false)} aria-label="展开 AI 助手" title="展开 AI 助手"><PanelRightOpen size={17} /></button>}
        </div>
      </header>
      <div className="ui11-science-workspace">
        {active && <Suspense fallback={<div className="ui11-canvas-loading" role="status">正在准备原生科学工作空间…</div>}>
          <ScientificWorkbench key={sceneKey} prepared={sceneText} onBack={backHome} onDocumentChange={syncScene} onDirtyChange={setSceneDirty} initiallyDirty={initiallyDirty}
            agentMeasurementRequest={agentMeasurementRequest} onAgentMeasurementOutcome={setAgentMeasurementOutcome}
            onAgentContextChange={updateActiveCanvasDetails} onProjectLifecycle={lifecycle} playback={playback} viewTool={viewTool} />
        </Suspense>}
      </div>
    </section>

    <button className="ui11-resize-handle" onPointerDown={beginResize} onKeyDown={resizeByKeyboard}
      aria-label="拖动调整 AI 助手宽度" aria-orientation="vertical" aria-valuemin={320} aria-valuemax={540} aria-valuenow={assistantWidth} role="separator" tabIndex={assistantCollapsed ? -1 : 0} />

    <aside className="ui11-assistant-panel" aria-label="AI 教学助手" aria-hidden={assistantCollapsed} inert={assistantCollapsed}>
      <header className="ui11-assistant-head">
        <div className="ui11-assistant-identity"><span className="ui11-assistant-mark"><i /></span><span><strong>教学助手</strong><small>与当前科学工作区协作</small></span></div>
        <div className="ui11-assistant-head-actions">
          <span className={`ui11-assistant-runtime ui11-assistant-runtime-${assistantMeta.status}`} title={assistantMeta.modelName || teachingStatusLabel(assistantMeta.status)}>
            <i aria-hidden="true" />{assistantMeta.modelName && <strong>{assistantMeta.modelName}</strong>}<small>{teachingStatusLabel(assistantMeta.status)}</small>
          </span>
          <details className="ui11-assistant-menu">
            <summary aria-label="更多操作" title="更多操作"><MoreHorizontal size={17} /></summary>
            <div role="menu"><button role="menuitem" onClick={() => onOpenClassic('#/scene/ai-settings', sceneText)}>AI 模型设置</button></div>
          </details>
          <button className="ui11-icon-action" onClick={() => setAssistantCollapsed(true)} aria-label="收起 AI 助手" title="收起 AI 助手"><PanelRightClose size={17} /></button>
        </div>
      </header>
      {sceneContext && <div className="ui11-canvas-context" aria-live="polite">
        <span className="ui11-context-label">当前工程</span>
        <strong title={sceneContext.title}>{sceneContext.title || '未命名工程'}</strong>
        {sceneContext.resources.length > 0 && <small title={sceneContext.resources.join(' · ')}>{sceneContext.resources.slice(0, 2).join(' · ')}{sceneContext.resources.length > 2 ? ` +${sceneContext.resources.length - 2}` : ''}</small>}
      </div>}
      <div className="ui11-assistant-content">
        <Suspense fallback={<div className="ui11-assistant-loading" role="status">正在载入本地助手…</div>}>
          <NativeWorkspace inline initialPrompt={initialPrompt} playback={playback} viewTool={viewTool} sceneContext={active ? sceneContext : undefined} onTextOnlyChange={setTextOnly} onAssistantMeta={setAssistantMeta} onSceneOpen={acceptScene}
            onMeasurementRequest={requestMeasurement} measurementOutcome={agentMeasurementOutcome} projectLifecycle={projectLifecycle}
            openClassic={path => onOpenClassic(path, sceneText)} />
        </Suspense>
      </div>
    </aside>
    {assistantCollapsed && <button className="ui11-reopen-assistant" onClick={() => setAssistantCollapsed(false)} aria-label="重新展开 AI 助手"><PanelRightOpen size={16} /><span>AI 助手</span></button>}
  </main>
}
