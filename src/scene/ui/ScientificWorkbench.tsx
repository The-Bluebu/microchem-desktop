import { resolveStep, isLessonStep } from '../../ui2/lessons/catalog'
import {savedLessons} from '../../native61/lessonLibrary'
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, BookOpen, Box, Columns2, Download, FlaskConical, FolderOpen, Maximize, PanelLeftClose, PanelRightClose, Plus, Redo2, Save, Undo2 } from 'lucide-react'
import type { ConformerSceneResult } from '../../components/CreateStructureWizard'
import { startSceneRecording, webmAvailable } from './video'
import { downloadBlob } from '../../export/exportUtils'
import {
  createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument, executeSceneCommands,
  isSafeNotebookScreenshot, MAX_PROJECT_BYTES, redoScene, undoScene,
  type SceneCommand, type SceneDocument, type SceneMeasurement, type SceneStep, type SceneView, type SceneViewEvidence,
} from '../core'
import { OfflineLibrary, MeasurementPanel, SourceDetails } from './Inspector'
import { SceneTree } from './SceneTree'
import { Notebook, StepEditor } from './SceneRecords'
import { SceneViewer, type ViewerControl, type ViewerData } from './SceneViewer'
import { classroomSources, type SourceRecord } from './sources'
import { loadWorkbenchSources } from './workbenchSources'
import { claimAgentMeasurementDecision, createAgentMeasurementPreview, evaluateAgentMeasurementConfirmation, isDegeneratePeriodicMeasurement, type AgentMeasurementDispatch, type AgentMeasurementOutcome, type AgentMeasurementPreview } from '../../native61/agentMeasurement'
import type { ProjectLifecycleEvent } from '../../native61/projectLifecycle'
import type { Experiment } from '../../reactions/expansion/ExpansionWorkbench'
import type { ReactionPlaybackRuntime } from '../../reactions/agent/runtime'
import './scene.css'

const Builder = lazy(() => import('../../components/CreateStructureWizard').then((module) => ({ default: module.CreateStructureWizard })))
const Packing = lazy(() => import('../packing/PackingWorkspace').then((module) => ({ default: module.PackingWorkspace })))
const Reactions = lazy(() => import('../../reactions/ui/ReactionCenter').then((module) => ({ default: module.ReactionCenter })))
const Lab = lazy(() => import('../lab/DissolutionLab').then((module) => ({ default: module.DissolutionLab })))
const classicRecovery = 'microchem:project-recovery:v1'
const layoutKey = 'microchem:scene-layout:v1'
const defaultLayout = { left: 220, right: 296, showLeft: true, showRight: true }

function readLayout() {
  try {
    const value = JSON.parse(localStorage.getItem(layoutKey) || 'null')
    if (value && Number.isFinite(value.left) && Number.isFinite(value.right)) {
      return { left: Math.min(300, Math.max(170, value.left)), right: Math.min(390, Math.max(220, value.right)),
        showLeft: value.showLeft !== false, showRight: value.showRight !== false }
    }
  } catch { /* use default panel dimensions */ }
  return defaultLayout
}
const tabs = ['探索', '构建', '创作', '笔记', '模拟', '反应'] as const
type Workspace = typeof tabs[number]
const sides = ['left', 'right'] as const
type Side = typeof sides[number]
type SideValues<T> = Partial<Record<Side, T>>
const sideName: Record<Side, string> = { left: '左侧', right: '右侧' }

declare global {
  interface Window {
    microchemProject?: {
      open(): Promise<string | null>
      save(text: string): Promise<boolean>
      openTracked?(): Promise<{ text: string; handle: string } | null>
      bundle?(texts: string[]): Promise<string | null>
      saveTracked?(text: string, handle?: string): Promise<string | null>
    }
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请重试。'
}

function viewFor(scene: ReturnType<typeof createSceneDocument>, side: Side, step?: SceneStep) {
  const view = scene.views.find((candidate) => candidate.id === side)
  const assignment = step?.viewAssignments.find((candidate) => candidate.viewId === side)
  return view && assignment && view.structureId !== assignment.structureId
    ? { ...view, structureId: assignment.structureId, selection: [], hidden: [], camera: undefined }
    : view
}

function loadImage(url: string) {
  const image = new Image()
  image.src = url
  return image.decode().then(() => image)
}

const LessonStage = lazy(() => import('../../ui2/lessons/LessonStage'))

export function ScientificWorkbench({ onBack, startWithRecovery = false, prepared, initialKind, onDocumentChange, onDirtyChange, initiallyDirty = false,
  agentMeasurementRequest, onAgentMeasurementOutcome, onAgentContextChange, onProjectLifecycle, viewTool, playback,
  onSnapshotReaderChange, onPresentationCameraApplied,
  presentationLabels, presentationCameraActions, lessonFocus, openSavedLesson, experimentPreview: suppliedExperiment, reactionPreview: suppliedReaction, classroomMode = false, classroomStep, classroomSequence, classroomMeasurementIds, classroomMeasurementToolOpen = false,
  reactionRuntime, runtimeScopeId,
  onClassroomTemporaryMeasurement,
}: { initialKind?: import('../science/measurements').MeasurementKind; prepared?: string; onBack: () => void; startWithRecovery?: boolean; onDocumentChange?: (text: string) => void; onDirtyChange?: (dirty: boolean) => void; initiallyDirty?: boolean;
  onSnapshotReaderChange?: (reader: (() => string) | null) => void;
  onPresentationCameraApplied?: (result: { actionId: string; taskId: string; previousDocument: SceneDocument; document: SceneDocument }) => void;
  agentMeasurementRequest?: AgentMeasurementDispatch; onAgentMeasurementOutcome?: (result: AgentMeasurementOutcome) => void;
  playback?: {current: ((id:string)=>boolean)|null};
  viewTool?: { current: import('../../native61/agentCanvasContext').ViewTool | null };
  onAgentContextChange?: (details?: { activeStructureId?: string; activeStructure?: string; viewSummary?: string; pointLabels?: string[] }) => void;
  onProjectLifecycle?: (event: ProjectLifecycleEvent) => void;
  /** P3 read-only draft preview: transient element-label state that is not part of core v1. */
  presentationLabels?: { left?: boolean; right?: boolean };
  /** P3/P4 draft-only camera commands, executed by the existing 3D viewer. */
  presentationCameraActions?: Array<{ id: string; taskId?: string; viewId: string; action: 'fit' | 'front' | 'top' | 'side' | 'isometric' | 'rotate-left' | 'rotate-right' | 'zoom-in' | 'zoom-out'; persist?: boolean }>;
  /** undefined disables the teaching sequence, null shows the available project steps. */
  lessonFocus?: string | null;
  /** P3 read-only draft preview: open a schema-validated native experiment checkpoint. */
  experimentPreview?: { clip?: import('../core').SceneExperimentClip; modelId: Experiment } | null;
  reactionPreview?: { primaryReactionId: string; secondaryReactionId?: string; primaryClip?: import('../core').SceneReactionClip; secondaryClip?: import('../core').SceneReactionClip } | null;
  reactionRuntime?: ReactionPlaybackRuntime;
  runtimeScopeId?: string;
  /** P5 read-only projection: block document changes and exclude unverified measurement annotations. */
  classroomMode?: boolean;
  openSavedLesson?: boolean;
  classroomStep?: SceneStep;
  classroomSequence?: boolean;
  classroomMeasurementIds?: readonly string[];
  /** P5 exposes the existing measurement panel as a temporary, non-persistent classroom tool. */
  classroomMeasurementToolOpen?: boolean;
  onClassroomTemporaryMeasurement?: (measurement: SceneMeasurement) => void;
}) {
  const [personalLibrary,refreshLibrary]=useState(savedLessons)
  const recovery = prepared ? 'microchem:lesson-recovery:61' : classicRecovery
  const [initial] = useState(() => {
    if (prepared) return {document:decodeSceneDocument(prepared),recovered:false}
    if (startWithRecovery) {
      try {
        const text = localStorage.getItem(recovery)
        if (text) return { document: decodeSceneDocument(text), recovered: true }
      } catch { /* offer a new empty scene if automatic recovery fails */ }
    }
    return { document: createSceneDocument(), recovered: false }
  })
  const [history, setHistory] = useState(() => createSceneHistory(initial.document))
  const historyRef = useRef(history)
  const scene = history.document
  // Native lessons without structures would otherwise reopen on a blank viewport.
  const clipsOnly=!!prepared&&!initial.document.structures.length&&
    !!(initial.document.experimentClips?.length||initial.document.reactionClips?.length)
  const hasClips=!!(initial.document.experimentClips?.length||initial.document.reactionClips?.length)
  const [workspace, setWorkspace] = useState<Workspace>(clipsOnly||hasClips?'反应':'探索')
  const [launch,setLaunch]=useState<{id:string;key:string}>()
  useEffect(()=>{
    if(!playback)return
    playback.current=id=>{
      if(currentStep || scene !== historyRef.current.document) return false
      setLibrary(false)
      setPacking(false)
      setBuilding(false)
      setLaunch({id,key:crypto.randomUUID()})
      setWorkspace('反应')
      return true
    }
    return ()=>{playback.current=null}
  })
  const [lessonClip, setLessonClip] = useState<string>()
  // Step editor, scene tree and native previous/next all address the same
  // source-linked step. Override only this preview, never the next task.
  const [lessonJump, setLessonJump] = useState<{ focus: typeof lessonFocus; stepId: string | null; serial: number }>()
  const jump = lessonJump?.focus === lessonFocus ? lessonJump : undefined
  // Reopen an applied sequence on its first frame, without stealing focus
  // on later tool runs. The selection belongs to this canvas instance only.
  const [firstLesson] = useState(() => openSavedLesson ? initial.document.steps.find(isLessonStep)?.id : undefined)
  const lessonKey = (lessonFocus ?? scene.id) + ':' + (jump?.serial ?? 0)
  const [lastLesson, setLastLesson] = useState<{ key: string; selected: string | null }>()
  const activeLesson = lastLesson?.key === lessonKey ? lastLesson.selected :
    jump ? jump.stepId : lessonFocus ?? firstLesson
  const selectedClip = !classroomMode && lessonClip ? scene.steps.find(s => s.id === lessonClip) : undefined
  const selection = selectedClip ? resolveStep(scene, selectedClip) : undefined
  const experimentPreview = selection?.experiment
    ? { clip: selection.experiment, modelId: selection.experiment.modelId as Experiment }
    : selection?.reaction || lessonFocus ? undefined : suppliedExperiment
  const reactionPreview = selection?.reaction
    ? { primaryReactionId: selection.reaction.reactionId, primaryClip: selection.reaction, secondaryReactionId: undefined, secondaryClip: undefined }
    : selection?.experiment || lessonFocus ? undefined : suppliedReaction
  const experimentPreviewModelId = experimentPreview?.modelId
  const experimentPreviewClipId = experimentPreview?.clip?.id
  useEffect(() => {
    if (!experimentPreviewModelId) return
    setLibrary(false); setPacking(false); setBuilding(false)
    setWorkspace('反应')
  }, [experimentPreviewModelId, experimentPreviewClipId])
  const [active, setActive] = useState<Side>('left')
  const [compared, setCompared] = useState(() => initial.document.views.some((view) => view.id === 'right'))
  const [library, setLibrary] = useState(false)
  const [packing, setPacking] = useState(false)
  const [building, setBuilding] = useState(false)
  const [layout, setLayout] = useState(readLayout)
  const [autoPlay, setAutoPlay] = useState(false)
  const [labels, setLabels] = useState<SideValues<boolean>>({})
  useEffect(() => { if (presentationLabels) setLabels({ ...presentationLabels }) }, [presentationLabels])
  const [highlights, setHighlights] = useState<SideValues<string[]>>({})
  const [transparent, setTransparent] = useState(false)
  const [recording, setRecording] = useState(false)
  const [canRecord] = useState(webmAvailable)
  const classroomReturn = useRef<{ workspace: Workspace; stepId: string | null; library: boolean; packing: boolean; building: boolean } | null>(null)
  const video = useRef<ReturnType<typeof startSceneRecording> | null>(null)
  useEffect(() => () => { video.current?.stop(false) }, [])
  const [layers, setLayers] = useState<SideValues<number>>({})
  const [viewerData, setViewerData] = useState<SideValues<ViewerData>>({})
  const [classroomSelectionBySide, setClassroomSelectionBySide] = useState<SideValues<string[]>>({})
  const [sources, setSources] = useState(classroomSources)
  const [warnings, setWarnings] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState(initial.recovered ? '已打开自动恢复点。' : '')
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(() => initial.recovered || initiallyDirty ? '' : encodeSceneDocument(historyRef.current.document))
  const [hasRecovery, setHasRecovery] = useState(() => { try { return Boolean(localStorage.getItem(recovery)) } catch { return false } })
  const [stepId, setStepId] = useState<string | null>(null)
  const [presentation, setPresentation] = useState(false)
  const [annotation, setAnnotation] = useState('')
  const [viewEvidence, setViewEvidence] = useState<SceneViewEvidence | undefined>()
  const [annotationEdit, setAnnotationEdit] = useState<string | undefined>()
  const [measurementCitation, setMeasurementCitation] = useState('')
  const [pendingAgentMeasurement, setPendingAgentMeasurement] = useState<(AgentMeasurementPreview & Pick<AgentMeasurementDispatch, 'requestId' | 'expectedRevision' | 'expectedStructureId'>)>()
  const classroomModeReturn = useRef<{
    workspace: Workspace
    stepId: string | null
    library: boolean
    packing: boolean
    building: boolean
    autoPlay: boolean
    active: Side
    highlights: SideValues<string[]>
    cameras: Partial<Record<Side, number[]>>
  } | null>(null)
  const handledAgentMeasurementRequests = useRef(new Set<string>())
  const decidedAgentMeasurementRequests = useRef(new Set<string>())
  const confirmedAgentMeasurements = useRef(new Map<string, { requestId: string; preview: AgentMeasurementPreview }>())
  const previousDirty = useRef(false)
  const viewer = useRef<SideValues<ViewerControl>>({})
  const measurementPanelRef = useRef<HTMLDivElement>(null)
  const linking = useRef(false)
  const fileHandle = useRef<string | undefined>(undefined)
  const fileInput = useRef<HTMLInputElement>(null)
  const stage = useRef<HTMLElement>(null)
  const dirty = encodeSceneDocument(scene) !== saved
  const records = useMemo(() => {
    const map = new Map(sources.map((record) => [record.id, record]))
    for (const structure of scene.structures) {
      if (!structure.snapshot) continue
      map.set(structure.sourceId, {
        id: structure.sourceId, kind: 'molecule', name: structure.title, formula: structure.snapshot.formula,
        search: [], category: '本机计算构象', source: '本机 RDKit', revision: structure.sourceRevision || 'rdkit:' + structure.id,
        limitation: structure.provenance?.limitations.join('。') || '本机生成构象，待核验。',
        review: '待教师审核', references: [{ label: structure.provenance?.citation || '本机 RDKit' }],
        inlineSdf: structure.snapshot.data,
      })
    }
    return map
  }, [scene.structures, sources])
  const visibleStructures = useMemo(() => {
    const groups = new Map(scene.groups.map((group) => [group.id, group]))
    const visible = new Set<string>()
    for (const structure of scene.structures) {
      if (!structure.visible) continue
      let group = structure.groupId ? groups.get(structure.groupId) : undefined
      while (group?.visible && group.parentId) group = groups.get(group.parentId)
      if (group?.visible !== false) visible.add(structure.id)
    }
    return visible
  }, [scene.groups, scene.structures])
  useLayoutEffect(() => {
    if (classroomStep) {
      setActive('left')
      setClassroomSelectionBySide({})
    }
  }, [classroomStep])
  const currentStep = classroomMode ? classroomStep : scene.steps.find((step) => step.id === stepId)
  const previewCompared = (compared && !classroomStep) || currentStep?.viewAssignments.some((view) => view.viewId === 'right')
  const baseSelectedView = classroomMode ? viewFor(scene, active, currentStep) : scene.views.find((view) => view.id === active)
  const selectedView = baseSelectedView && classroomMode
    ? { ...baseSelectedView, selection: classroomSelectionBySide[active] ?? [] }
    : baseSelectedView
  const selectedStructure = scene.structures.find((structure) => structure.id === selectedView?.structureId)
  const selectedRecord = selectedStructure ? records.get(selectedStructure.sourceId) : undefined
  const selectedData = viewerData[active] || null
  const sizes = useMemo(() => {
    const crystal = selectedData?.structure
    if (!crystal) return []
    return [1, 2, 3].filter((size) => crystal.basis.reduce((sum, site) =>
      sum + site.fractional.reduce((product, coordinate) => product * (size + (coordinate < 1e-7 ? 1 : 0)), 1), 0) <= crystal.capabilities.atomLimit)
  }, [selectedData?.structure])
  const availableLayers = useMemo(() => [...new Set((selectedData?.points ?? []).flatMap((point) =>
    point.fractional ? [Number(point.fractional[2].toFixed(6))] : []))].sort((left, right) => left - right), [selectedData])
  const selectedAnnotations = scene.annotations.filter((item) => item.structureId === selectedStructure?.id &&
    (!classroomMode || !item.measurementId || classroomMeasurementIds?.includes(item.measurementId)))
  const activeMeasurements = scene.measurements.filter((item) => item.structureId === selectedStructure?.id)
  const activeStructureId = selectedStructure?.id
  const activeStructureTitle = selectedStructure?.title
  const viewSummary = selectedView && selectedStructure
    ? [active, selectedStructure.kind === 'molecule' ? selectedView.display || 'ball-and-stick' : '晶体',
      selectedView.background || 'light', labels[active] ? '已标记' : '未标记',
      sizes.length ? `超胞 ${selectedView.crystalSupercell?.join('×') || '1'}，允许 ${sizes.join('/')}` : ''].join(' ')
    : undefined

  useLayoutEffect(() => {
    if (classroomMode && !classroomModeReturn.current) {
      classroomModeReturn.current = {
        workspace, stepId, library, packing, building, autoPlay, active, highlights,
        cameras: {
          left: viewer.current.left?.camera(),
          right: viewer.current.right?.camera(),
        },
      }
      setLibrary(false)
      setPacking(false)
      setBuilding(false)
      setAutoPlay(false)
      setClassroomSelectionBySide({})
      setHighlights({})
      if (classroomSequence || workspace === '构建' || workspace === '笔记') setWorkspace('探索')
    } else if (!classroomMode && classroomModeReturn.current) {
      const savedView = classroomModeReturn.current
      classroomModeReturn.current = null
      setWorkspace(savedView.workspace)
      setStepId(savedView.stepId)
      setLibrary(savedView.library)
      setPacking(savedView.packing)
      setBuilding(savedView.building)
      setAutoPlay(savedView.autoPlay)
      setActive(savedView.active)
      setHighlights(savedView.highlights)
      setClassroomSelectionBySide({})
      if (savedView.cameras.left) viewer.current.left?.restore(savedView.cameras.left)
      if (savedView.cameras.right) viewer.current.right?.restore(savedView.cameras.right)
    }
  }, [classroomMode, classroomSequence, workspace, stepId, library, packing, building, autoPlay, active, highlights])

  useEffect(() => {
    if (!viewTool) return
    viewTool.current = (intent, context) => {
      const stale = '当前视图已变化或不可编辑，请重新选择结构。'
      if (!selectedView || !selectedStructure || !selectedData || currentStep ||
          scene !== historyRef.current.document || scene.id !== context.projectId ||
          scene.revision !== context.revision || selectedStructure.id !== context.activeStructureId ||
          viewSummary !== context.viewSummary) return stale
      const { display, background, labels: mark, supercell: size } = intent
      if ((display && selectedStructure.kind !== 'molecule') || (size && !sizes.includes(size)))
        return '此结构不支持所请求的显示方式或超胞大小，未更改。'
      const patch: Partial<SceneView> = {}
      const changes: string[] = []
      if (display && display !== (selectedView.display || 'ball-and-stick')) {
        patch.display = display
        changes.push(display === 'space-filling' ? '空间填充' : '球棍显示')
      }
      if (background && background !== (selectedView.background || 'light')) {
        patch.background = background
        changes.push(background === 'dark' ? '深色背景' : '浅色背景')
      }
      if (size && !(selectedView.crystalSupercell || [1,1,1]).every(n => n === size)) {
        Object.assign(patch, { crystalSupercell: [size,size,size], selection: [], hidden: [] })
        changes.push(`${size}×${size}×${size} 超胞（重置选择、分层和隐藏点）`)
      }
      if (mark !== undefined && mark !== !!labels[active]) changes.push((mark ? '开启' : '关闭') + '元素标记（仅本次显示）')
      if (!changes.length) return '视图已符合要求，无需修改。'
      const summary = selectedStructure.title + '：' + changes.join('、')
      if (!window.confirm('确认调整当前视图？' + summary)) return '教师已拒绝，未修改视图。'
      if (scene !== historyRef.current.document) return stale
      if (Object.keys(patch).length && !transact({ type: 'view.set', view: { ...selectedView, ...patch } }))
        return '视图更新失败，请检查画布提示。'
      if (patch.crystalSupercell) {
        setLayers({ ...layers, [active]: undefined })
        setHighlights({ ...highlights, [active]: [] })
      }
      if (mark !== undefined) setLabels({ ...labels, [active]: mark })
      return '已更新视图，' + summary
    }
    return () => { viewTool.current = null }
  })

  useEffect(() => {
    if (!activeStructureId || !activeStructureTitle || !selectedData) {
      onAgentContextChange?.(undefined)
      return
    }
    onAgentContextChange?.({ viewSummary,
      activeStructureId,
      activeStructure: activeStructureTitle,
      pointLabels: selectedData.points.filter((point) => !selectedView?.hidden.includes(point.id))
        .slice(0, 96).map((point) => `${point.element} ${point.index + 1}`),
    })
  }, [viewSummary, activeStructureId, activeStructureTitle, onAgentContextChange, selectedData, selectedView?.hidden])

  useEffect(() => {
    const request = agentMeasurementRequest
    if (!request || handledAgentMeasurementRequests.current.has(request.requestId)) return
    if (!selectedStructure) {
      handledAgentMeasurementRequests.current.add(request.requestId)
      onAgentMeasurementOutcome?.({ requestId: request.requestId, status: 'failed', message: '当前画布没有活动结构，测量未运行。' })
      return
    }
    if (request.expectedRevision !== scene.revision || request.expectedStructureId !== selectedStructure.id) {
      handledAgentMeasurementRequests.current.add(request.requestId)
      onAgentMeasurementOutcome?.({ requestId: request.requestId, status: 'failed', message: '工程版本或活动结构在任务期间改变；测量未运行。请刷新画布上下文后重试。' })
      return
    }
    if (!selectedData) return
    handledAgentMeasurementRequests.current.add(request.requestId)
    try {
      const preview = createAgentMeasurementPreview({
        intent: request.intent, structure: selectedStructure, data: selectedData,
        expectedRevision: request.expectedRevision, currentRevision: scene.revision,
        expectedStructureId: request.expectedStructureId,
      })
      setPendingAgentMeasurement({ ...preview, requestId: request.requestId,
        expectedRevision: request.expectedRevision, expectedStructureId: request.expectedStructureId })
      onAgentMeasurementOutcome?.({ requestId: request.requestId, status: 'ready', preview })
    } catch (error) {
      onAgentMeasurementOutcome?.({ requestId: request.requestId, status: 'failed',
        message: error instanceof Error ? error.message : '当前原生坐标无法完成测量，未修改工程。' })
    }
  }, [agentMeasurementRequest, onAgentMeasurementOutcome, scene.revision, selectedData, selectedStructure])

  useEffect(() => {
    const pending = pendingAgentMeasurement
    if (!pending || (pending.expectedRevision === scene.revision && pending.expectedStructureId === selectedStructure?.id)) return
    setPendingAgentMeasurement(undefined)
    onAgentMeasurementOutcome?.({ requestId: pending.requestId, status: 'failed',
      message: '待确认时工程版本或活动结构发生变化；该测量预览已作废，没有写入工程。' })
  }, [onAgentMeasurementOutcome, pendingAgentMeasurement, scene.revision, selectedStructure?.id])

  useEffect(() => {
    const currentIds = new Set(scene.measurements.map((measurement) => measurement.id))
    for (const [measurementId, confirmed] of confirmedAgentMeasurements.current) {
      if (currentIds.has(measurementId)) continue
      confirmedAgentMeasurements.current.delete(measurementId)
      onAgentMeasurementOutcome?.({ requestId: confirmed.requestId, status: 'reverted', preview: confirmed.preview })
    }
  }, [onAgentMeasurementOutcome, scene.measurements])

  function confirmAgentMeasurement() {
    const pending = pendingAgentMeasurement
    if (!pending) return
    const currentDocument = historyRef.current.document
    const decision = evaluateAgentMeasurementConfirmation(pending, currentDocument, decidedAgentMeasurementRequests.current)
    if (decision.status === 'repeat') return
    if (decision.status === 'degenerate-periodic-distance') {
      setFailure('最小镜像距离接近零，不能作为键长写入工程。请放弃建议并重新选择测量点。')
      return
    }
    if (decision.status === 'stale') {
      setPendingAgentMeasurement(undefined)
      onAgentMeasurementOutcome?.({ requestId: pending.requestId, status: 'failed',
        message: '工程或结构版本发生变化；预览没有写入工程，请重新计算。' })
      return
    }
    if (decision.status === 'already-present') {
      setPendingAgentMeasurement(undefined)
      onAgentMeasurementOutcome?.({ requestId: pending.requestId, status: 'already-present', preview: pending, existingMeasurementId: decision.existing.id })
      return
    }
    confirmedAgentMeasurements.current.set(pending.measurement.id, { requestId: pending.requestId, preview: pending })
    if (!transact({ type: 'measurement.upsert', measurement: pending.measurement })) {
      confirmedAgentMeasurements.current.delete(pending.measurement.id)
      decidedAgentMeasurementRequests.current.delete(pending.requestId)
      return
    }
    setPendingAgentMeasurement(undefined)
    onAgentMeasurementOutcome?.({ requestId: pending.requestId, status: 'confirmed', preview: pending })
  }

  function discardAgentMeasurement() {
    const pending = pendingAgentMeasurement
    if (!pending || !claimAgentMeasurementDecision(pending.requestId, decidedAgentMeasurementRequests.current)) return
    setPendingAgentMeasurement(undefined)
    onAgentMeasurementOutcome?.({ requestId: pending.requestId, status: 'discarded', structureTitle: pending.structureTitle })
  }

  function discardAndFocusMeasurementPoints() {
    discardAgentMeasurement()
    requestAnimationFrame(() => {
      const panel = measurementPanelRef.current
      panel?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      panel?.querySelector<HTMLButtonElement>('button[aria-label="清除当前测量点选"]')?.focus()
    })
  }

  useEffect(() => {
    try { localStorage.setItem(layoutKey, JSON.stringify(layout)) } catch { /* layout applies for this session */ }
  }, [layout])

  useEffect(() => { onDocumentChange?.(encodeSceneDocument(scene)) }, [onDocumentChange, scene])
  useEffect(() => {
    if (!onSnapshotReaderChange) return
    const readCurrent = () => {
      const previous = historyRef.current.document
      const commands = previous.views.flatMap((view): SceneCommand[] => {
        const camera = viewer.current[view.id as Side]?.camera()
        if (!camera || JSON.stringify(camera) === JSON.stringify(view.camera)) return []
        return [{ type: 'view.set', view: { ...view, camera } }]
      })
      const proposed = commands.length ? executeSceneCommands(historyRef.current, commands) : historyRef.current
      return encodeSceneDocument(proposed.document)
    }
    onSnapshotReaderChange(readCurrent)
    return () => onSnapshotReaderChange(null)
  }, [onSnapshotReaderChange])
  useEffect(() => {
    onDirtyChange?.(dirty)
    if (dirty && !previousDirty.current) {
      onProjectLifecycle?.({ id: crypto.randomUUID(), kind: 'modified', title: scene.title, revision: scene.revision })
    }
    previousDirty.current = dirty
  }, [dirty, onDirtyChange, onProjectLifecycle, scene.revision, scene.title])

  useEffect(() => {
    if (!presentation || !autoPlay || !currentStep?.pauseSeconds) return
    const index = scene.steps.indexOf(currentStep)
    const next = scene.steps[index + 1]
    if (!next) return
    const timer = window.setTimeout(() => setStepId(next.id), currentStep.pauseSeconds * 1000)
    return () => window.clearTimeout(timer)
  }, [autoPlay, currentStep, presentation, scene.steps])

  useEffect(() => {
    let mounted = true
    void loadWorkbenchSources().then((result) => {
      if (!mounted) return
      setSources(result.records)
      setWarnings(result.warnings)
      setLoading(false)
    })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (!dirty) return
    const write = window.setTimeout(() => {
      try { localStorage.setItem(recovery, encodeSceneDocument(scene)); setHasRecovery(true) }
      catch { setFailure('无法写入自动恢复点。请通过项目栏保存工程。') }
    }, 650)
    return () => window.clearTimeout(write)
  }, [dirty, scene, recovery])

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (!presentation || !scene.steps.length) return
      const index = scene.steps.findIndex((step) => step.id === stepId)
      if (event.key === 'Escape' && document.fullscreenElement) void document.exitFullscreen()
      if (event.key === 'ArrowRight' || event.key === ' ') {
        event.preventDefault()
        setStepId(scene.steps[Math.min(index + 1, scene.steps.length - 1)]?.id || null)
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setStepId(scene.steps[Math.max(0, index - 1)]?.id || null)
      }
    }
    function fullscreenChange() {
      if (document.fullscreenElement) return
      setPresentation(false)
      const savedView = classroomReturn.current
      if (!savedView) return
      classroomReturn.current = null
      setStepId(savedView.stepId)
      setWorkspace(savedView.workspace)
      setLibrary(savedView.library)
      setPacking(savedView.packing)
      setBuilding(savedView.building)
    }
    document.addEventListener('keydown', keydown)
    document.addEventListener('fullscreenchange', fullscreenChange)
    return () => {
      document.removeEventListener('keydown', keydown)
      document.removeEventListener('fullscreenchange', fullscreenChange)
    }
  }, [presentation, scene.steps, stepId])

  function update(next: typeof history) {
    if (classroomMode) return
    historyRef.current = next
    setHistory(next)
  }

  function transact(...commands: SceneCommand[]) {
    if (classroomMode) return false
    try {
      update(executeSceneCommands(historyRef.current, commands))
      setFailure('')
      return true
    } catch (error) {
      setFailure(errorMessage(error))
      return false
    }
  }

  function setView(side: Side, patch: Partial<SceneView>) {
    if (classroomMode) {
      if (Object.keys(patch).length === 1 && patch.selection) {
        setClassroomSelectionBySide((current) => ({ ...current, [side]: patch.selection ?? [] }))
        setHighlights((values) => ({ ...values, [side]: [] }))
      }
      return
    }
    const previous = historyRef.current.document.views.find((view) => view.id === side)
    if (patch.selection || patch.crystalSupercell) setHighlights((values) => ({ ...values, [side]: [] }))
    if (previous) transact({ type: 'view.set', view: { ...previous, ...patch } })
  }

  function addRecord(record: SourceRecord) {
    video.current?.stop()
    const id = crypto.randomUUID()
    const firstFree = sides.find((side) => !scene.views.some((view) => view.id === side))
    const side = firstFree === 'right' && compared ? firstFree : firstFree === 'left' ? firstFree : active
    const ref = record.references[0]
    const provenance = {
      sourceId: record.id,
      citation: ref?.label.slice(0, 2048),
      sourceUrl: ref?.url && /^https?:\/\//i.test(ref.url) ? ref.url : undefined,
      origin: record.category.includes('理想') ? 'ideal' as const
        : record.category.includes('计算') ? 'computed' as const
          : record.category.includes('实验') ? 'experiment' as const : 'literature' as const,
      limitations: record.limitation ? [record.limitation.slice(0, 1024)] : [],
      reviewStatus: 'unreviewed' as const,
    }
    transact({ type: 'structure.add', structure: {
      id, sourceId: record.id, sourceRevision: record.revision, kind: record.kind, title: record.name.slice(0, 160),
      provenance,
    } }, { type: 'view.set', view: { id: side, structureId: id } })
    setActive(side)
    setLayers({ ...layers, [side]: undefined })
    setLibrary(false)
  }

  function addConformer(result: ConformerSceneResult) {
    const id = crypto.randomUUID()
    const newStructure = {
      id, sourceId: 'local:' + id, kind: 'molecule' as const, title: result.title.slice(0, 160),
      sourceRevision: 'rdkit:' + id,
      snapshot: { format: 'sdf' as const, data: result.sdf, formula: result.formula, normalizedSmiles: result.normalizedSmiles },
      provenance: {
        origin: 'computed' as const, reviewStatus: 'unreviewed' as const, citation: result.provenance.slice(0, 2048),
        limitations: ['本机力场计算构象。与实验坐标、溶剂及构象分布有区别。'],
      },
    }
    const attached = transact({ type: 'structure.add', structure: newStructure },
      { type: 'view.set', view: { id: active, structureId: id } })
    if (attached) setMessage('所选计算构象已加入工程。')
    return attached
  }

  function setModel(side: Side, id: string) {
    if (!id) return
    video.current?.stop()
    transact({ type: 'view.set', view: { id: side, structureId: id } })
    setLayers({ ...layers, [side]: undefined })
  }

  function replaceScene(text: string, fromRecovery = false) {
    if (classroomMode) return
    const next = decodeSceneDocument(text)
    update(createSceneHistory(next))
    fileHandle.current = undefined
    setSaved(fromRecovery ? '' : encodeSceneDocument(next))
    setCompared(next.views.some((view) => view.id === 'right'))
    setActive(next.views.some((view) => view.id === 'right') && !next.views.some((view) => view.id === 'left') ? 'right' : 'left')
    setLayers({})
    setViewEvidence(undefined)
    setStepId(null)
    setLibrary(false)
    setPacking(false)
    setBuilding(false)
    setFailure('')
    setMessage(fromRecovery ? '已打开自动恢复点。' : '工程已打开。')
    setLaunch(undefined)
    onProjectLifecycle?.({ id: crypto.randomUUID(), kind: fromRecovery ? 'recovered' : 'opened', title: next.title, revision: next.revision })
  }

  function confirmDiscard() {
    return !dirty || window.confirm('工程有未保存的更改。是否继续？')
  }

  async function openProject() {
    if (classroomMode) return
    if (!confirmDiscard()) return
    if (!window.microchemProject) { fileInput.current?.click(); return }
    try {
      setBusy(true)
      const bridge = window.microchemProject
      if (bridge.openTracked) {
        const opened = await bridge.openTracked()
        if (opened) { replaceScene(opened.text); fileHandle.current = opened.handle }
      } else {
        const content = await bridge.open()
        if (content !== null) replaceScene(content)
      }
    } catch (error) { setFailure(errorMessage(error)) }
    finally { setBusy(false) }
  }

  async function saveProject(saveAs = false) {
    if (classroomMode) return
    try {
      setBusy(true)
      const previous = historyRef.current.document
      const commands = previous.views.flatMap((view): SceneCommand[] => {
        const camera = viewer.current[view.id as Side]?.camera()
        if (!camera || JSON.stringify(camera) === JSON.stringify(view.camera)) return []
        return [{ type: 'view.set', view: { ...view, camera } }]
      })
      const proposed = commands.length ? executeSceneCommands(historyRef.current, commands) : historyRef.current
      const text = encodeSceneDocument(proposed.document)
      if (window.microchemProject?.saveTracked) {
        const handle = await window.microchemProject.saveTracked(text, saveAs ? undefined : fileHandle.current)
        if (!handle) return
        fileHandle.current = handle
      } else if (window.microchemProject) {
        if (!await window.microchemProject.save(text)) return
      } else {
        downloadBlob(new Blob([text], { type: 'application/json' }), 'microchem-project.microchem')
      }
      if (historyRef.current.document === previous) update(proposed)
      setSaved(text)
      try { localStorage.setItem(recovery, text); setHasRecovery(true) } catch { /* the project file is already saved */ }
      setMessage('工程已保存。')
      setFailure('')
      onProjectLifecycle?.({ id: crypto.randomUUID(), kind: 'saved', title: proposed.document.title, revision: proposed.document.revision })
    } catch (error) { setFailure(errorMessage(error)) }
    finally { setBusy(false) }
  }

  async function exportImage() {
    try {
      const images = await Promise.all((previewCompared ? sides : ['left'] as const).map(async (side) => {
        const image = viewer.current[side]?.image(transparent)
        const view = viewFor(scene, side, currentStep)
        const structure = scene.structures.find((item) => item.id === view?.structureId)
        const source = structure && records.get(structure.sourceId)
        return image && source ? { image: await loadImage(image), source } : null
      }))
      const visible = images.filter((entry) => entry !== null)
      if (!visible.length) throw new Error('至少需要一个可导出的三维模型。')
      const canvas = document.createElement('canvas')
      canvas.width = 1920
      canvas.height = 1080
      const context = canvas.getContext('2d')
      if (!context) throw new Error('无法创建导出画布。')
      if (!transparent) {
        context.fillStyle = '#eaf1f1'
        context.fillRect(0, 0, canvas.width, canvas.height)
      }
      const width = canvas.width / visible.length
      visible.forEach(({ image, source }, index) => {
        const x = width * index
        const scale = Math.min((width - 60) / image.width, 820 / image.height)
        context.drawImage(image, x + (width - scale * image.width) / 2,
          22 + (820 - scale * image.height) / 2, scale * image.width, scale * image.height)
        context.fillStyle = '#193331'
        context.font = 'bold 40px Microsoft YaHei, sans-serif'
        context.fillText(source.name + ' · ' + source.formula, x + 32, 900, width - 64)
        context.font = '24px Microsoft YaHei, sans-serif'
        context.fillText(source.category + ' · ' + source.review, x + 32, 947, width - 64)
        context.fillText(source.references.map((reference) => reference.label).join(' · '), x + 32, 994, width - 64)
        context.fillText(source.limitation, x + 32, 1038, width - 64)
      })
      canvas.toBlob((blob) => {
        if (blob) downloadBlob(blob, 'microchem-view-1920x1080.png')
        else setFailure('无法编码 PNG。')
      }, 'image/png')
    } catch (error) { setFailure(errorMessage(error)) }
  }

  function captureNotebookView() {
    const view = viewFor(scene, active, currentStep)
    const structure = scene.structures.find((item) => item.id === view?.structureId)
    const source = structure && records.get(structure.sourceId)
    const control = viewer.current[active]
    const frame = control?.canvas()
    const camera = control?.camera()
    if (!source || !structure || !camera || !frame?.width || !frame.height) return
    let png: string | undefined
    try {
      const scale = Math.min(1, 410 / frame.width, 260 / frame.height)
      const thumbnail = document.createElement('canvas')
      thumbnail.width = Math.max(1, Math.round(frame.width * scale))
      thumbnail.height = Math.max(1, Math.round(frame.height * scale))
      const context = thumbnail.getContext('2d')
      if (context) {
        context.drawImage(frame, 0, 0, thumbnail.width, thumbnail.height)
        const data = thumbnail.toDataURL('image/png')
        if (isSafeNotebookScreenshot(data)) png = data
      }
    } catch { /* the numeric camera remains available as evidence */ }
    setViewEvidence({ title: structure.title, sourceId: source.id, sourceRevision: source.revision, camera, png })
  }

  function toggleVideo() {
    if (video.current) { video.current.stop(); return }
    const channels = (previewCompared ? sides : ['left'] as const).flatMap((side) => {
      const view = viewFor(scene, side, currentStep)
      const structure = scene.structures.find((candidate) => candidate.id === view?.structureId)
      const source = structure && records.get(structure.sourceId)
      const control = viewer.current[side]
      if (!source || !control?.canvas()) return []
      return [{
        frame: () => viewer.current[side] === control ? control.canvas() : null,
        caption: source.name + ' · ' + source.formula,
        source: source.category + ' · ' + (source.references[0]?.label || source.review),
      }]
    })
    setFailure('')
    try {
      video.current = startSceneRecording(channels, (blob, error) => {
        video.current = null
        setRecording(false)
        if (blob) downloadBlob(blob, 'microchem-classroom.webm')
        if (error) setFailure(error)
      })
      setRecording(true)
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  function pickPoint(side: Side, id: string) {
    if (currentStep && !classroomMode) return
    setActive(side)
    const view = historyRef.current.document.views.find((item) => item.id === side)
    if (!view) return
    const currentSelection = classroomMode ? classroomSelectionBySide[side] ?? [] : view.selection
    setView(side, { selection: currentSelection.includes(id)
      ? currentSelection.filter((point) => point !== id) : [...currentSelection, id].slice(-4) })
  }

  function captureStep(step?: SceneStep) {
    const cameras = scene.views.flatMap((view) => {
      const camera = viewer.current[view.id as Side]?.camera()
      return camera ? [{ viewId: view.id, camera }] : []
    })
    transact({ type: 'step.upsert', step: {
      ...step, id: step?.id || crypto.randomUUID(), title: step?.title || '步骤 ' + (scene.steps.length + 1),
      cameras, visibleStructureIds: currentStep?.visibleStructureIds || [...visibleStructures],
      viewAssignments: currentStep?.viewAssignments.length ? currentStep.viewAssignments
        : scene.views.map((view) => ({ viewId: view.id, structureId: view.structureId })),
      annotationIds: currentStep?.annotationIds || scene.annotations.map((item) => item.id),
    } })
  }

  function navigateStep(index: number) {
    const next = scene.steps[index]
    if (lessonFocus !== undefined && !presentation && !classroomMode && scene.steps.some(isLessonStep)) {
      const managed = next && isLessonStep(next)
      setLessonJump(last => ({focus: lessonFocus, stepId: managed ? next.id : null, serial: (last?.serial ?? 0) + 1}))
      setLessonClip(undefined)
      if (managed) {
        setStepId(null)
        setWorkspace('创作')
        return
      }
    }
    setStepId(next?.id || null)
  }

  async function fullscreen() {
    if (document.fullscreenElement) { await document.exitFullscreen(); return }
    if (!stage.current) return
    try {
      await stage.current.requestFullscreen()
      classroomReturn.current = { workspace, stepId, library, packing, building }
      setWorkspace('创作')
      setLibrary(false)
      setPacking(false)
      setBuilding(false)
      setAutoPlay(false)
      setPresentation(true)
      setStepId(scene.steps[0]?.id || null)
    } catch (error) { setFailure(errorMessage(error)) }
  }

  return (
    <main className="mc-workspace" onKeyDown={(event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 's') { event.preventDefault(); void saveProject(event.shiftKey) }
      if (key === 'o') { event.preventDefault(); void openProject() }
      if (key === 'z' && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault()
        update(event.shiftKey ? redoScene(historyRef.current) : undoScene(historyRef.current))
      }
    }}>
      <header className="mc-header">
        <div className="mc-brand">
          <button aria-label="返回首页" title="返回首页" onClick={() => { if (confirmDiscard()) onBack() }}><ArrowLeft size={18} /></button>
          <div><span>MICROCHEM 6</span><input aria-label="工程名称" key={scene.title} defaultValue={scene.title} maxLength={160}
            onBlur={(event) => { const title = event.currentTarget.value.trim(); if (title && title !== scene.title) transact({ type: 'scene.rename', title }) }} /></div>
        </div>
        <div className="mc-toolbar">
          <button onClick={() => {
            if (!confirmDiscard()) return
            const next = createSceneDocument()
            replaceScene(encodeSceneDocument(next))
            setMessage('已新建工程。')
          }} title="新建工程"><Plus size={17} />新建</button>
          <select aria-label="个人结构课件" onFocus={()=>refreshLibrary(savedLessons())} disabled={busy} value="" onChange={e=>{
            const doc=savedLessons().find(d=>d.id===e.target.value)
            if(doc&&confirmDiscard())replaceScene(encodeSceneDocument(doc))
          }}>
            <option value="">个人结构课件</option>
            {personalLibrary.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
          <button disabled={busy} onClick={openProject} title="打开工程 Ctrl+O"><FolderOpen size={17} />打开</button>
          <button className="mc-primary" disabled={busy} onClick={() => void saveProject()} title="保存工程 Ctrl+S"><Save size={17} />保存</button>
          <button disabled={busy} onClick={() => void saveProject(true)} title="另存工程 Ctrl+Shift+S">另存为</button>
          <button aria-label="撤销" disabled={!history.past.length} title="撤销 Ctrl+Z" onClick={() => update(undoScene(history))}><Undo2 size={17} /></button>
          <button aria-label="重做" disabled={!history.future.length} title="重做 Ctrl+Shift+Z" onClick={() => update(redoScene(history))}><Redo2 size={17} /></button>
          <button onClick={exportImage} title="导出 1920×1080 图片"><Download size={17} />导出 PNG</button>
          <button onClick={fullscreen} title="进入课堂全屏"><Maximize size={17} />课堂</button>
          <input hidden ref={fileInput} type="file" accept=".microchem,application/json" onChange={async (event) => {
            const input = event.currentTarget
            const file = input.files?.[0]
            input.value = ''
            if (!file) return
            try {
              if (file.size > MAX_PROJECT_BYTES) throw new Error('工程文件超过 4 MiB。')
              replaceScene(await file.text())
            } catch (error) { setFailure(errorMessage(error)) }
          }} />
        </div>
        <div className="mc-file-state">{dirty ? '未保存' : '本地工程'}</div>
      </header>

      <nav className="mc-navigation" aria-label="科学工作空间">
        <div className="mc-toolbar">
          {[Box, Box, Columns2, BookOpen, FlaskConical, FlaskConical].map((Icon, index) => {
            const tab = tabs[index]!
            return <button aria-pressed={tab === workspace} key={tab} onClick={() => { if (tab === '笔记') captureNotebookView(); setLaunch(undefined); setWorkspace(tab); setLibrary(false); setPacking(false); setBuilding(false) }}><Icon size={16} />{tab}</button>
          })}
        </div>
        <div className="mc-toolbar">
          {hasRecovery && <button onClick={() => {
            if (!confirmDiscard()) return
            try { const text = localStorage.getItem(recovery); if (text) replaceScene(text, true) }
            catch (error) { setFailure(errorMessage(error)) }
          }}>恢复最近编辑</button>}
          <details className="mc-layout-settings">
            <summary>布局</summary>
            <label>场景树宽度 <input type="range" min="170" max="300" step="5" value={layout.left}
              onChange={(event) => setLayout({ ...layout, left: event.target.valueAsNumber })} /></label>
            <label>检查器宽度 <input type="range" min="220" max="390" step="5" value={layout.right}
              onChange={(event) => setLayout({ ...layout, right: event.target.valueAsNumber })} /></label>
            <button onClick={() => setLayout(defaultLayout)}>恢复默认布局</button>
          </details>
          <button onClick={() => setLayout({ ...layout, showLeft: !layout.showLeft })} aria-label="切换场景树" aria-pressed={layout.showLeft}><PanelLeftClose size={17} /></button>
          <button onClick={() => setLayout({ ...layout, showRight: !layout.showRight })} aria-label="切换检查器" aria-pressed={layout.showRight}><PanelRightClose size={17} /></button>
        </div>
      </nav>

      {(failure || message) && <div className={failure ? 'mc-banner mc-error' : 'mc-banner'} role={failure ? 'alert' : 'status'}>
        <span>{failure || message}</span><button onClick={() => { setFailure(''); setMessage('') }} aria-label="关闭通知">×</button>
      </div>}

      <div className="mc-main" data-left={layout.showLeft} data-right={layout.showRight}
        style={{ '--mc-left-width': layout.left + 'px', '--mc-right-width': layout.right + 'px' } as CSSProperties}>
        {layout.showLeft && (
          <aside className="mc-panel mc-tree" aria-label="场景树">
            <header><h2>场景</h2><button aria-label="添加结构" title="添加结构" onClick={() => { setLibrary(!library); setBuilding(false); setPacking(false) }}><Plus size={18} /></button></header>
            <SceneTree key={scene.id} scene={scene} selectedId={selectedStructure?.id}
              onSelect={(id) => setModel(active, id)} onCommand={transact} />
            {scene.steps.length > 0 && <div className="mc-tree-steps"><h3>教学步骤</h3>
              {scene.steps.map((step, index) => <button key={step.id} onClick={() => { setWorkspace('创作'); navigateStep(index) }}>{index + 1}. {step.title}</button>)}
            </div>}
            <div className="mc-side-links">
              <button onClick={() => { setLibrary(!library); setBuilding(false); setPacking(false) }}><BookOpen size={16} />本地结构资料</button>
              <a href="#/workbench" onClick={(event) => { if (!confirmDiscard()) event.preventDefault() }}>课堂快捷演示</a>
              <details><summary>帮助与快捷键</summary><p>Ctrl+O 打开，Ctrl+S 保存，Ctrl+Z 撤销。拖动画布旋转，滚轮缩放。课堂用方向键切换步骤。</p></details>
            </div>
          </aside>
        )}

        <section className="mc-stage" ref={stage} aria-label="结构画布">
          {lessonFocus !== undefined && !classroomMode && !presentation && (lessonFocus || scene.steps.some(isLessonStep)) &&
            <Suspense fallback={null}><LessonStage scene={scene} focus={activeLesson ?? null} key={lessonKey}
              onFocusChange={selected => setLastLesson({ key: lessonKey, selected })}
              onSelect={step => {
                setLaunch(undefined)
                setLessonClip(undefined)
                setStepId(null)
                if (!step) { setWorkspace('创作'); return }
                setBuilding(false); setLibrary(false); setPacking(false)
                const target = resolveStep(scene, step)
                if (target.experiment || target.reaction) {
                  setLessonClip(step.id); setWorkspace('反应')
                } else if (step.visibleStructureIds.length) {
                  setWorkspace('创作'); setStepId(step.id)
                } else if (!target.source) setMessage('原片段或教学素材不可用，请重新选择。')
              }} /></Suspense>}
          <div hidden={workspace !== '笔记' || library || packing || building}>
            <Notebook key={scene.id} scene={scene} change={transact} structureId={selectedStructure?.id} viewEvidence={viewEvidence} />
          </div>
          {building ? <Suspense fallback={<p role="status">正在加载分子构建工具…</p>}>
            <Builder onBack={() => setBuilding(false)} onAddToScene={addConformer} />
          </Suspense> : packing ? <div className="mc-records">
            <button onClick={() => setPacking(false)}>返回结构画布</button>
            <Suspense fallback={<p role="status">正在加载理想模型…</p>}><Packing /></Suspense>
          </div> : library ? <OfflineLibrary records={sources} loading={loading} warnings={warnings} add={addRecord} />
            : workspace === '笔记' ? null
              : workspace === '反应' ? <Suspense fallback={<p role="status">正在载入反应工作台…</p>}>
                <Reactions key={lessonClip ?? launch?.key ?? experimentPreviewClipId ?? (reactionPreview ? `${reactionPreview.primaryReactionId}:${reactionPreview.secondaryReactionId ?? ''}` : undefined)} playbackId={reactionPreview?.primaryReactionId ?? launch?.id} secondaryPlaybackId={reactionPreview?.secondaryReactionId} startClip={reactionPreview?.primaryClip} secondaryClip={reactionPreview?.secondaryClip} initialView={clipsOnly && !lessonClip?'drafts':undefined} hostClips={scene.reactionClips || []} hostExperimentClips={scene.experimentClips || []} startExperiment={experimentPreview?.modelId} experimentDraft={experimentPreview?.clip} readOnly={classroomMode} runtime={reactionRuntime} runtimeScopeId={runtimeScopeId} onAttach={(clip) => {
                  if (!transact({ type: 'reaction.upsert', clip })) throw new Error('当前工程未接受此场景。')
                }} onDetach={(id) => { transact({ type: 'reaction.remove', id }) }} onAttachExperiment={(clip) => {
                  if (!transact({ type: 'experiment.upsert', clip })) throw new Error('当前工程未接受此实验。')
                }} onDetachExperiment={(id) => { transact({ type: 'experiment.remove', id }) }} />
              </Suspense>
              : workspace === '模拟' ? <Suspense fallback={<p role="status">正在加载实验模拟…</p>}><Lab classroomReadOnly={classroomMode} onRecord={(observation) => {
                const stored = transact({ type: 'note.upsert', note: { id: crypto.randomUUID(), title: 'NaCl 溶解观察', text: observation, kind: 'observation' } })
                if (stored) setMessage('观察已保存到探究笔记。')
                return stored
              }} /></Suspense>
                : (
                  <>
                    <div className="mc-stage-tools">
                      <div className="mc-toolbar">
                        <button aria-pressed={compared} onClick={() => { setCompared(!compared); if (compared) setActive('left') }}><Columns2 size={16} />双视图</button>
                        {compared && <label><input type="checkbox" checked={scene.synchronizeViews} onChange={(event) =>
                          transact({ type: 'comparison.setSynchronization', synchronized: event.target.checked })} /> 同步旋转与缩放</label>}
                        <button onClick={() => {
                          viewer.current[active]?.reset()
                          if (compared && scene.synchronizeViews) viewer.current[active === 'left' ? 'right' : 'left']?.reset()
                          setView(active, { camera: undefined })
                          setStepId(null)
                        }}>重置视角</button>
                        <button onClick={() => setPacking(true)}>理想堆积</button>
                        <button disabled={!canRecord} onClick={toggleVideo} title={canRecord ? '录制画布，最长 90 秒' : '当前设备不支持 WebM VP9'}>
                          {recording ? '停止录制' : '录制 WebM'}
                        </button>
                        {recording && <span className="mc-recording" role="status">正在录制画布</span>}
                        <label><input type="checkbox" checked={transparent} onChange={(event) => setTransparent(event.target.checked)} /> 透明 PNG</label>
                        <button onClick={() => { setWorkspace('构建'); setBuilding(true) }}>二维编辑与构象生成</button>
                      </div>
                      {currentStep && <button onClick={() => setStepId(null)}>结束步骤预览</button>}
                      {presentation && <div className="mc-toolbar">
                        {currentStep && <button aria-pressed={autoPlay} onClick={() => setAutoPlay(!autoPlay)}>
                          {autoPlay ? '暂停自动放映' : '按停顿时间放映'}
                        </button>}
                        <button onClick={fullscreen}>退出课堂</button>
                      </div>}
                    </div>
                    <div className="mc-views" data-split={previewCompared}>
                      {(previewCompared ? sides : ['left'] as const).map((side) => {
                        const baseView = viewFor(scene, side, currentStep)
                        const view = baseView && classroomMode
                          ? { ...baseView, selection: classroomSelectionBySide[side] ?? [] }
                          : baseView
                        const structure = scene.structures.find((item) => item.id === view?.structureId)
                        const record = structure && records.get(structure.sourceId)
                        const shown = currentStep ? !!structure && currentStep.visibleStructureIds.includes(structure.id) : !!structure && visibleStructures.has(structure.id)
                        const preview = currentStep?.cameras.find((entry) => entry.viewId === side)?.camera
                        const annotations = scene.annotations.filter((item) => item.structureId === structure?.id &&
                          (!classroomMode || (item.measurementId && classroomMeasurementIds?.includes(item.measurementId))) &&
                          (!currentStep || currentStep.annotationIds.includes(item.id))).map((item) => {
                          const measurement = scene.measurements.find((result) => result.id === item.measurementId)
                          const value = measurement ? ' · ' + measurement.value.toFixed(4) + ' ' + measurement.unit : ''
                          return { ...item, text: item.text + value }
                        })
                        return (
                          <div key={side} className="mc-view" data-active={side === active}>
                            <div className="mc-view-heading">
                              <button aria-pressed={side === active} onClick={() => setActive(side)}>{compared ? sideName[side] : '主视图'}</button>
                              <select aria-label={sideName[side] + '结构'} value={structure?.id || ''} disabled={!!currentStep} onChange={(event) => setModel(side, event.target.value)}>
                                <option value="">选择结构</option>
                                {scene.structures.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
                              </select>
                              {record && <span>{record.formula} · {record.category}</span>}
                            </div>
                            {view && record && shown ? (
                              <SceneViewer key={structure.id} record={record} view={view} size={view.crystalSupercell?.[0] ?? 1}
                                layer={layers[side]} showLabels={!!labels[side]} annotations={annotations} highlights={highlights[side] ?? []}
                                cameraAction={presentationCameraActions?.filter(action => action.viewId === view.id).at(-1)}
                                onCameraActionApplied={(action, camera) => {
                                  if (!action.persist || classroomMode || currentStep) return
                                  const previousDocument = historyRef.current.document
                                  const currentView = previousDocument.views.find(item => item.id === view.id)
                                  if (currentView && JSON.stringify(currentView.camera) !== JSON.stringify(camera) && transact({ type: 'view.set', view: { ...currentView, camera } })) {
                                    if (action.taskId) onPresentationCameraApplied?.({ actionId: action.id, taskId: action.taskId, previousDocument, document: historyRef.current.document })
                                  }
                                }}
                                cameraOverride={Array.isArray(preview) ? preview : undefined}
                                onActivate={() => setActive(side)} onPick={(id) => pickPoint(side, id)}
                                onControl={(control) => { viewer.current[side] = control || undefined }}
                                onData={(data) => setViewerData((previous) => ({ ...previous, [side]: data || undefined }))}
                                onOrient={(camera, delta) => {
                                  if (linking.current || !scene.synchronizeViews || !compared) return
                                  linking.current = true
                                  try { viewer.current[side === 'left' ? 'right' : 'left']?.orient(camera, delta) }
                                  finally { linking.current = false }
                                }}
                              />
                            ) : <div className="mc-empty">
                              <Box size={30} aria-hidden />
                              <p>{structure ? record ? '此结构当前已隐藏。' : loading ? '正在查找本地模型…' : '未找到工程引用的模型。' : '添加一个本地结构，开始观察与测量。'}</p>
                              <button className="mc-primary" onClick={() => { setActive(side); setLibrary(true) }}>浏览结构资料</button>
                            </div>}
                            {shown && annotations.some((item) => !item.position) && (
                              <div className="mc-annotation-strip">{annotations.filter((item) => !item.position).map((item) =>
                                <p key={item.id}>{item.text}{item.origin === 'ai' ? ' · AI 草稿' : ''}</p>)}</div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                    {classroomMode && classroomMeasurementToolOpen && selectedView && selectedStructure && selectedData && (
                      <aside className="ui2-p5-measurement-tool" aria-label="课堂临时测量工具">
                        <header><div><strong>课堂临时测量</strong><small>本机原生科学引擎 · 退出课堂后清除</small></div></header>
                        <MeasurementPanel
                          key={`classroom:${active}:${selectedStructure.id}`}
                          view={selectedView}
                          structure={selectedStructure}
                          data={selectedData}
                          onView={(patch) => setView(active, patch)}
                          onNeighbors={(ids) => setHighlights((current) => ({ ...current, [active]: ids }))}
                          onSave={(measurement) => onClassroomTemporaryMeasurement?.(measurement)}
                          saveLabel="加入临时读数"
                        />
                      </aside>
                    )}
                    {currentStep && !classroomMode && <div className="mc-step-preview">
                      <button onClick={() => navigateStep(Math.max(0, scene.steps.indexOf(currentStep) - 1))}>上一步</button>
                      <div><strong>{currentStep.title}</strong><p>{currentStep.description}</p></div>
                      <button onClick={() => navigateStep(Math.min(scene.steps.length - 1, scene.steps.indexOf(currentStep) + 1))}>下一步</button>
                    </div>}
                  </>
                )}
        </section>

        {layout.showRight && (
          <aside className="mc-panel mc-inspector" aria-label="检查器">
            <header><h2>检查器</h2><span>{compared ? sideName[active] : '主视图'}</span></header>
            {currentStep ? <p className="mc-muted">退出步骤预览后，可在检查器编辑结构和测量。</p> : selectedView && selectedStructure ? (
              <>
                <section className="mc-inspector-section">
                  <h3>{selectedStructure.title}</h3>
                  <div className="mc-toolbar">
                    {selectedStructure.kind === 'molecule' && <select aria-label="显示方式" value={selectedView.display || 'ball-and-stick'} onChange={(event) =>
                      setView(active, { display: event.target.value as SceneView['display'] })}>
                      <option value="ball-and-stick">球棍</option><option value="space-filling">空间填充</option>
                    </select>}
                    <label><input type="checkbox" checked={selectedView.background === 'dark'} onChange={(event) =>
                      setView(active, { background: event.target.checked ? 'dark' : 'light' })} /> 深色画布</label>
                    <label><input type="checkbox" checked={!!labels[active]} onChange={(event) =>
                      setLabels({ ...labels, [active]: event.target.checked })} /> 元素标记</label>
                  </div>
                  {sizes.length > 0 && <div className="mc-toolbar">
                    <label>超胞 <select aria-label="超胞" value={selectedView.crystalSupercell?.[0] || 1} onChange={(event) => {
                      const size = Number(event.target.value)
                      setLayers({ ...layers, [active]: undefined })
                      setView(active, { crystalSupercell: [size, size, size], selection: [], hidden: [] })
                    }}>{sizes.map((size) => <option key={size} value={size}>{size}×{size}×{size}</option>)}</select></label>
                    <label>按 c 方向层显示 <select aria-label="晶胞分层" value={layers[active] ?? ''} onChange={(event) =>
                      setLayers({ ...layers, [active]: event.target.value === '' ? undefined : Number(event.target.value) })}>
                      <option value="">全部</option>
                      {availableLayers.map((layer) => <option key={layer} value={layer}>{layer}</option>)}
                    </select></label>
                  </div>}
                  <div className="mc-toolbar">
                    <button disabled={!selectedView.selection.length} onClick={() => setView(active, {
                      hidden: [...new Set([...selectedView.hidden, ...selectedView.selection])], selection: [],
                    })}>隐藏所选点</button>
                    <button disabled={!selectedView.selection.length} onClick={() => viewer.current[active]?.focus(selectedView.selection)}>聚焦所选点</button>
                    <button disabled={!selectedView.selection.length || (selectedData?.points.length ?? 0) > 512} onClick={() =>
                      setView(active, { hidden: (selectedData?.points ?? []).filter((point) => !selectedView.selection.includes(point.id)).map((point) => point.id) })}>隔离所选点</button>
                    <button disabled={!selectedView.hidden.length} onClick={() => setView(active, { hidden: [] })}>恢复隐藏点</button>
                  </div>
                </section>
                {pendingAgentMeasurement?.expectedStructureId === selectedStructure.id && pendingAgentMeasurement.expectedRevision === scene.revision && <section className="mc-inspector-section mc-agent-measurement-preview" aria-label="AI 原生测量待确认">
                    <h3>AI 测量建议 · 待教师确认</h3>
                    <p>未确认的建议不会随工程保存。重启后请重新测量。</p>
                    <p>{pendingAgentMeasurement.structureTitle} · {pendingAgentMeasurement.pointLabels.join(' → ')}</p>
                    <output>{pendingAgentMeasurement.measurement.value.toFixed(4)} {pendingAgentMeasurement.measurement.unit}</output>
                    {isDegeneratePeriodicMeasurement(pendingAgentMeasurement.measurement) && <div role="alert">
                      <p>最小镜像距离接近零。两点可能是同一周期位点在相邻晶胞中的副本，或坐标重合；这不是有效键长，不能写入工程。</p>
                      <p>放弃后可清除当前点选，再选择不同原子或晶格位点。本机科学引擎会重新计算。</p>
                      <button onClick={discardAndFocusMeasurementPoints}>放弃并重新选择测量对象</button>
                    </div>}
                    <small>{pendingAgentMeasurement.measurement.method} · 仅依据当前本机结构坐标</small>
                    <div className="mc-toolbar">
                      <button className="mc-primary" disabled={isDegeneratePeriodicMeasurement(pendingAgentMeasurement.measurement)} onClick={confirmAgentMeasurement}>教师确认并加入工程</button>
                      <button onClick={discardAgentMeasurement}>放弃测量</button>
                    </div>
                  </section>}
                <div ref={measurementPanelRef}>
                  <MeasurementPanel initialKind={initialKind} key={active + ':' + selectedStructure.id} view={selectedView} structure={selectedStructure} data={selectedData}
                    onView={(patch) => setView(active, patch)} onNeighbors={(ids) => setHighlights((current) => ({ ...current, [active]: ids }))} onSave={(measurement) => transact({ type: 'measurement.upsert', measurement })} />
                </div>
                <section className="mc-inspector-section">
                  <h3>已保存测量</h3>
                  {activeMeasurements.length ? activeMeasurements.map((measurement) => (
                    <p key={measurement.id}>{measurement.value.toFixed(4)} {measurement.unit} · {measurement.method}</p>
                  )) : <p className="mc-muted">尚无保存的测量。</p>}
                </section>
                {selectedRecord && <section className="mc-inspector-section"><h3>来源与限制</h3>
                  {selectedStructure.sourceRevision && selectedStructure.sourceRevision !== selectedRecord.revision &&
                    <p role="status">当前资料的版本与工程记录不同。历史测量按原坐标快照保留。</p>}
                  <SourceDetails record={selectedRecord} loaded={selectedData} /></section>}
                <section className="mc-inspector-section">
                  <h3>标注</h3>
                  <form className="mc-toolbar" onSubmit={(event) => {
                    event.preventDefault()
                    if (!annotation.trim()) return
                    const point = selectedData?.points.find((item) => item.id === selectedView.selection.at(-1))
                    const previous = selectedAnnotations.find((item) => item.id === annotationEdit)
                    const added = transact({ type: 'annotation.upsert', annotation: {
                      id: previous?.id || crypto.randomUUID(), text: annotation, structureId: selectedStructure.id,
                      position: point?.position || previous?.position,
                      measurementId: activeMeasurements.some((item) => item.id === measurementCitation) ? measurementCitation : undefined,
                      origin: previous?.origin,
                    } })
                    if (added) { setAnnotation(''); setAnnotationEdit(undefined); setMeasurementCitation('') }
                  }}>
                    <input aria-label="标注文字" placeholder="选点后添加画布标注" maxLength={120} value={annotation} onChange={(event) => setAnnotation(event.target.value)} />
                    {activeMeasurements.length > 0 && <select aria-label="标注引用的测量" value={measurementCitation}
                      onChange={(event) => setMeasurementCitation(event.target.value)}>
                      <option value="">引用测量（可选）</option>
                      {activeMeasurements.map((item) => <option key={item.id} value={item.id}>{item.value.toFixed(4)} {item.unit}</option>)}
                    </select>}
                    <button type="submit" disabled={!annotation.trim()}>{annotationEdit ? '保存标注' : '添加'}</button>
                    {annotationEdit && <button type="button" onClick={() => { setAnnotation(''); setAnnotationEdit(undefined); setMeasurementCitation('') }}>取消编辑</button>}
                  </form>
                  {selectedAnnotations.map((item) => <p key={item.id}>{item.text}
                    {item.origin === 'ai' && ' · AI 草稿'} <button onClick={() => {
                      setAnnotationEdit(item.id); setAnnotation(item.text); setMeasurementCitation(item.measurementId || '')
                    }}>编辑标注</button> <button onClick={() => transact({ type: 'annotation.remove', id: item.id })}>删除标注</button></p>)}
                  <button onClick={() => {
                    if (window.confirm('从当前工程移除此结构及其附属内容？可以撤销。'))
                      transact({ type: 'structure.remove', id: selectedStructure.id })
                  }}>移除结构</button>
                </section>
              </>
            ) : <p className="mc-muted">选择结构后查看显示、测量和来源。</p>}
          </aside>
        )}
      </div>

      {workspace === '创作' && <section className="mc-steps" aria-label="教学步骤编辑">
        <header><h2>教学步骤</h2><button onClick={() => captureStep()}>添加当前画面</button></header>
        <div>{scene.steps.map((step, index) => <StepEditor key={step.id}
          step={step} index={index} total={scene.steps.length} change={transact} capture={captureStep}
          play={() => navigateStep(index)} reorder={(from, to) => {
            const ids = scene.steps.map((item) => item.id)
            const [id] = ids.splice(from, 1)
            if (!id) return
            ids.splice(to, 0, id)
            transact({ type: 'step.reorder', ids })
          }} />)}</div>
      </section>}
    </main>
  )
}
