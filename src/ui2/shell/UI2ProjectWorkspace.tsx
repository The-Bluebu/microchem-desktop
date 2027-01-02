import {PlotPanel} from '../../reactions/charts/PlotPanel'
import {readSpec} from '../../reactions/charts/plots'
import { lessonFrame } from '../../scene/ui/lessonFrame'
import { LessonLibrary } from './LessonLibrary'
import {
  lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent, type PointerEvent,
} from 'react'
import {
  AlertTriangle, ArrowLeft, Box, Check, Columns2, Eye, FolderOpen,
  History, Maximize2, MoreHorizontal, PanelRightClose, PanelRightOpen,
  PencilLine, Plus, Redo2, Ruler, Save, Undo2, X,
} from 'lucide-react'
import {
  createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument,
  executeSceneCommands, type SceneCommand, type SceneDocument,
} from '../../scene/core'
import type { AgentCanvasContext } from '../../native61/agentCanvasContext'
import type { AgentMeasurementDispatch, AgentMeasurementIntent, AgentMeasurementOutcome } from '../../native61/agentMeasurement'
import type { ProjectLifecycleEvent } from '../../native61/projectLifecycle'
import { teachingStatusLabel, type TeachingAiMeta } from '../../native61/assistantStatus'
import { DraftAutosaveController, type AutosaveStatus } from '../drafts/autosave'
import { StructureDiagram } from './StructureDiagram'
import { ui2P1Bridge, type Ui2DraftReaderResult, type Ui2P1ProjectResult } from './p1Bridge'
import { editorDraftId, editorTaskId, isValidScopeId, newUnsavedScopeId, scopeIdFromResult, scopeIdFromLineage } from '../orchestration/identity'
import { P3AssistantPanel, type P3AssistantHandle } from '../assistant/P3AssistantPanel'
import { externalChemistryConsentNotice, readExternalChemistryConsent, writeExternalChemistryConsent } from '../assistant/externalResearchConsent'
import type { P3Preview } from '../orchestration/types'
import type { P3ModelAvailability } from '../orchestration/model'
import type { P4CanvasState, P4Companion } from '../evidence/types'
import { cloneCompanion, companionForSave, emptyP4Companion, normalizeCompanion, overlayDigest } from '../evidence/ledger'
import { measurementValidityById, recordAppliedPresentationCamera } from '../review/p4'
import { docDigest } from '../evidence/hash'
import { createP5ClassroomProjection, validMeasurementIds, type P5ClassroomProjection } from '../classroom/projection'
import { P5ClassroomControls, P5ClassroomPreflight } from '../classroom/P5ClassroomUI'
import { ReactionPlaybackRuntime, reactionRuntimeScope } from '../../reactions/agent/runtime'
import '../classroom/p5-classroom.css'
const AiSettingsPanel = lazy(() => import('../../scene/ai/OptionalAi').then(m => ({ default: m.AiSettingsPanel })))
const P5SequenceStage = lazy(() => import('../classroom/P5SequenceStage'))

const ScientificWorkbench = lazy(() => import('../../scene/ui/ScientificWorkbench').then(module => ({ default: module.ScientificWorkbench })))
const NativeWorkspace = lazy(() => import('../../native61/Workspace'))

type Props = {
  active?: boolean
  initialPrompt: string
  initialProject?: Ui2P1ProjectResult | null
  /** One-way return handoff from the classic workbench; only same-project documents auto-apply. */
  classicReturn?: { id: number; document?: string } | null
  /** P3 orchestration flag (requires P2 + P1). Default false preserves the P2 assistant. */
  p3Enabled?: boolean
  /** P4 evidence/review flag (requires P3 + P2 + P1). Default false preserves P3 whole-science review. */
  p4Enabled?: boolean
  /** P5 classroom projection; requires P4 and defaults false. */
  p5Enabled?: boolean
  onBackHome: () => void
  onOpenClassic: (path: string, currentDocument?: string) => void
}

type Feedback = { kind: 'success' | 'error' | 'info'; text: string; detail?: string }
type NativeTab = '探索' | '构建' | '创作' | '笔记' | '模拟' | '反应'
const delay = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms))

function draftSnapshot(text: string, scopeId: string, p4?: { companion: P4Companion; digest: string }) {
  try {
    const scene = decodeSceneDocument(text)
    return {
      draftId: editorDraftId(scopeId), taskId: editorTaskId(scopeId), projectId: scene.id, scopeId,
      revision: 0, status: 'building' as const, baseWorkingVersion: 0, items: [],
      editor: {
        sceneText: text, title: scene.title,
        ...(p4 ? {
          presentation: { labels: p4.companion.layers.teaching.presentation.labels },
          p4: { schemaVersion: 1, companion: p4.companion, digest: p4.digest },
        } : {}),
      },
    }
  } catch { return null }
}

function summarizeScene(text?: string) {
  if (!text) return undefined
  try {
    const scene = decodeSceneDocument(text)
    return {
      projectId: scene.id, title: scene.title, revision: scene.revision,
      structureCount: scene.structures.length, measurementCount: scene.measurements.length,
      viewCount: scene.views.length,
      resources: scene.structures.map(item => item.title),
      formulas: scene.structures.flatMap(item => item.snapshot?.formula ? [item.snapshot.formula] : []),
      measurements: scene.measurements.map(item => ({
        id: item.id, kind: item.kind, value: item.value, unit: item.unit, method: item.method,
        structureTitle: scene.structures.find(structure => structure.id === item.structureId)?.title || '当前结构',
      })),
    }
  } catch { return undefined }
}

function nativeButton(host: HTMLElement | null, selector: string): HTMLButtonElement | null {
  return host?.querySelector<HTMLButtonElement>(selector) ?? null
}
async function setNativePanelButton(host: HTMLElement | null, label: '切换场景树' | '切换检查器', open: boolean) {
  const button = nativeButton(host, `button[aria-label="${label}"]`)
  if (button && (button.getAttribute('aria-pressed') === 'true') !== open) { button.click(); await delay(70) }
}

export function UI2ProjectWorkspace({ active = true, initialPrompt, initialProject = null, classicReturn = null, p3Enabled = false, p4Enabled = false, p5Enabled = false, onBackHome, onOpenClassic }: Props) {
  const [initialScope] = useState(() => initialProject ? scopeIdFromResult(initialProject) : newUnsavedScopeId())
  const initialCore = initialProject?.coreText ? canonicalProjectText(initialProject.coreText) : undefined
  const initialSaved = initialProject?.writable && initialProject.state !== 'unsaved' ? initialCore ?? null : null
  const initialP4ProjectId = initialProject?.projectId ?? decodeSceneDocumentSafe(initialCore ?? '')?.id ?? ''
  const initialP4Inspection = p4Enabled ? normalizeCompanion(initialProject?.companion, initialP4ProjectId) : null
  const [sceneText, setSceneText] = useState<string | undefined>(initialCore)
  const [savedText, setSavedText] = useState<string | null>(initialSaved)
  const [library, setLibrary] = useState<boolean>()
  const [inside, setInside] = useState(initialProject?.inLibrary ?? false)
  const savingRef = useRef(false)
  const closing = useRef(false)
  const exitDialog = useRef<HTMLDialogElement>(null)
  const [handle, setHandle] = useState<string | null>(initialProject?.handle ?? null)
  const [coreDigest, setCoreDigest] = useState<string | null>(initialProject?.coreDigest ?? null)
  const [projectId, setProjectId] = useState<string | null>(initialProject?.projectId ?? decodeSceneDocumentSafe(initialCore ?? '')?.id ?? null)
  const [scopeId, setScopeId] = useState(initialScope)
  const [assistantSessionKey, setAssistantSessionKey] = useState(initialScope)
  const [readOnlyMode, setReadOnlyMode] = useState(Boolean(initialProject && !initialProject.writable && !initialProject.forkable))
  const [forkable, setForkable] = useState(Boolean(initialProject?.forkable))
  const [reason, setReason] = useState<string | null>(initialProject?.reason ?? null)
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(
    initialProject?.recovery?.length ? '上次保存中断的内容已在打开时恢复为完整版本；原文件保持有效。' : null,
  )
  const [pendingDraft, setPendingDraft] = useState<Ui2DraftReaderResult | null>(null)
  const [draftState, setDraftState] = useState<AutosaveStatus | 'none'>('none')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [saveFailure, setSaveFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState<'open' | 'save' | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [sceneKey, setSceneKey] = useState(0)
  const [assistantWidth, setAssistantWidth] = useState(384)
  const [assistantCollapsed, setAssistantCollapsed] = useState(() => window.innerWidth < 1000)
  const [dragging, setDragging] = useState(false)
  const [assistantMeta, setAssistantMeta] = useState<TeachingAiMeta>({ status: 'checking' })
  const [externalChemistryResearch, setExternalChemistryResearch] = useState(readExternalChemistryConsent)
  const [standaloneLesson, setStandaloneLesson] = useState<string>()
  const [p3Preview, setP3Preview] = useState<P3Preview | null>(null)
  const [p3Running, setP3Running] = useState(false)
  const [p3Availability, setP3Availability] = useState<P3ModelAvailability | null>(null)
  const [manualAssistant, setManualAssistant] = useState(false)
  const [workingLabels, setWorkingLabels] = useState<{ left?: boolean; right?: boolean }>(() => initialP4Inspection?.companion.layers.teaching.presentation.labels ?? {})
  const [p4Companion, setP4Companion] = useState<P4Companion>(() => initialP4Inspection?.companion ?? emptyP4Companion(initialP4ProjectId || 'pending-project'))
  const [savedCompanionDigest, setSavedCompanionDigest] = useState<string | null>(() => initialP4Inspection ? overlayDigest(initialP4Inspection.companion) : null)
  const [p4CompanionWarning, setP4CompanionWarning] = useState<string | null>(() => initialP4Inspection?.warning ?? (initialP4Inspection?.legacyIncomplete && initialSaved ? '本工程尚无完整证据/教学伴随层；旧测量按“证据不完整”显示，不会编造时间或版本。' : null))
  const [p4Canvas, setP4Canvas] = useState<P4CanvasState | null>(null)
  const [p4LoadVersion, setP4LoadVersion] = useState(0)
  const [adoptedUndo, setAdoptedUndo] = useState<{ sceneText: string; labels: { left?: boolean; right?: boolean }; acceptedText: string } | null>(null)
  const [objectsOpen, setObjectsOpen] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [classroomPreflight, setClassroomPreflight] = useState<P5ClassroomProjection | null>(null)
  const [classroomSession, setClassroomSession] = useState<P5ClassroomProjection | null>(null)
  const [frameIndex, setFrameIndex] = useState(0)
  const frame = classroomSession?.frames[frameIndex]
  const overlayFrame = frame && frame.kind !== 'objects' ? frame : null
  const [classroomMeasurementsOpen, setClassroomMeasurementsOpen] = useState(true)
  const [classroomTeachingOpen, setClassroomTeachingOpen] = useState(false)
  const [classroomMeasurementToolOpen, setClassroomMeasurementToolOpen] = useState(false)
  const [classroomTemporaryMeasurements, setClassroomTemporaryMeasurements] = useState<import('../../scene/core').SceneMeasurement[]>([])
  const [workspaceTab, setWorkspaceTab] = useState<NativeTab>('探索')
  const [activeCanvasDetails, setActiveCanvasDetails] = useState<Pick<AgentCanvasContext, 'activeStructureId' | 'activeStructure' | 'pointLabels' | 'viewSummary'>>()
  const [agentMeasurementRequest, setAgentMeasurementRequest] = useState<AgentMeasurementDispatch>()
  const [agentMeasurementOutcome, setAgentMeasurementOutcome] = useState<AgentMeasurementOutcome>()
  const [projectLifecycle, setProjectLifecycle] = useState<ProjectLifecycleEvent>()
  const [sessionId] = useState(() => crypto.randomUUID())
  const [renameValue, setRenameValue] = useState(initialProject?.title ?? '')
  const playback = useRef<((id: string) => boolean) | null>(null)
  const reactionRuntimeRef = useRef<ReactionPlaybackRuntime | null>(null)
  if (!reactionRuntimeRef.current) reactionRuntimeRef.current = new ReactionPlaybackRuntime()
  const viewTool = useRef<import('../../native61/agentCanvasContext').ViewTool | null>(null)
  const root = useRef<HTMLElement>(null)
  const [plotClosed,closePlot]=useState('')
  const plotDoc=useMemo(()=>decodeSceneDocumentSafe(sceneText??''),[sceneText])
  const plotSpec=readSpec(plotDoc?.notes??[])
  const plotKey=JSON.stringify(plotSpec)
  // Keep local editor state and focus on our own writes. External changes re-seed it.
  const [echo,setEcho]=useState<{text:string;seed:typeof plotSpec;key:string}>()
  const editor=echo&&echo.text===sceneText?echo:{seed:plotSpec,key:sceneKey+':'+plotKey}
  const canvasHost = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLDetailsElement>(null)
  const settingsDialog = useRef<HTMLDialogElement>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const showModelSettings = () => {
    setSettingsOpen(true)
    settingsDialog.current?.showModal()
  }
  const p3Ref = useRef<P3AssistantHandle | null>(null)
  const p4CompanionRef = useRef<P4Companion>(p4Companion)
  const p4EnabledRef = useRef(p4Enabled); p4EnabledRef.current = p4Enabled
  const previewActiveRef = useRef(false)
  const drag = useRef<{ x: number; width: number } | undefined>(undefined)
  const handleRef = useRef<string | null>(handle)
  const scopeRef = useRef(initialScope)
  const pendingEditorMigrationRef = useRef<string | null>(null)
  const savedTextRef = useRef<string | null>(initialSaved)
  const coreDigestRef = useRef<string | null>(initialProject?.coreDigest ?? null)
  const readOnlyRef = useRef(readOnlyMode)
  const forkableRef = useRef(forkable)
  const lastSceneRef = useRef<string | undefined>(initialCore)
  const controllerRef = useRef<DraftAutosaveController | null>(null)
  const controllerProjectRef = useRef<string | null>(null)
  const feedbackTimer = useRef<number | undefined>(undefined)
  const draftReadToken = useRef(0)
  const lastClassicReturnId = useRef<number | null>(null)
  const [classicImportCandidate, setClassicImportCandidate] = useState<string | null>(null)
  const classroomSessionRef = useRef<P5ClassroomProjection | null>(null)
  const p5EnabledRef = useRef(p5Enabled); p5EnabledRef.current = p5Enabled

  const scene = useMemo(() => summarizeScene(sceneText), [sceneText])
  const agentRuntimeScopeId = reactionRuntimeScope(scene?.projectId ?? projectId ?? 'project', scopeId)
  const title = scene?.title || initialProject?.title || '未命名工程'
  const p4Digest = p4Enabled ? overlayDigest(p4Companion) : null
  const p4Dirty = p4Enabled && savedCompanionDigest !== null && p4Digest !== savedCompanionDigest
  const dirty = savedText === null || sceneText !== savedText || p4Dirty
  const canWrite = !readOnlyMode && !forkable
  const p3Bridge = ui2P1Bridge()
  const p3Ready = p3Enabled && Boolean(p3Bridge)
  const p3LineageId = p3Ready && scopeId.startsWith('lineage-') ? scopeId.slice('lineage-'.length) : null
  const p4ActiveCanvas = p4Enabled ? p4Canvas : null
  const previewActive = p4ActiveCanvas ? p4ActiveCanvas.previewActive : Boolean(p3Preview)
  previewActiveRef.current = previewActive
  const displayedScene = useMemo(() => p4ActiveCanvas ? summarizeScene(p4ActiveCanvas.sceneText) : p3Preview ? summarizeScene(p3Preview.sceneText) : scene, [p4ActiveCanvas, p3Preview, scene])
  const p4WorkingDoc = useMemo(() => p4Enabled && sceneText ? decodeSceneDocumentSafe(sceneText) : null, [p4Enabled, sceneText])
  const p4Validity = useMemo(() => p4Enabled && p4WorkingDoc ? measurementValidityById(p4Companion, p4WorkingDoc) : {}, [p4Enabled, p4Companion, p4WorkingDoc])
  // P4 keeps the P3 preview alive after auto-application. Only hand off a clip
  // that still exists in this task's actual working document (including after undo).
  const workingExperiment = useMemo(() => {
    const clipId = p3Preview?.presentation.experimentClipId
    if (!clipId || !p4ActiveCanvas || p4ActiveCanvas.previewActive || classroomSession ||
        p4ActiveCanvas.taskId !== p3Preview.taskId) return null
    const doc = decodeSceneDocumentSafe(p4ActiveCanvas.sceneText)
    const clip = doc?.experimentClips?.find(item => item.id === clipId)
    return clip && clip.modelId === p3Preview.presentation.experimentModelId
      ? { clip, modelId: clip.modelId as import('../../reactions/expansion/ExpansionWorkbench').Experiment } : null
  }, [p3Preview, p4ActiveCanvas, classroomSession])
  const previewExperimentClip = !p4ActiveCanvas && p3Preview?.presentation.experimentClipId
    ? p3Preview.document.experimentClips?.find(clip => clip.id === p3Preview.presentation.experimentClipId)
    : undefined
  const previewExperiment = !p4ActiveCanvas && p3Preview?.presentation.experimentModelId
    ? { ...(previewExperimentClip ? { clip: previewExperimentClip } : {}), modelId: p3Preview.presentation.experimentModelId as import('../../reactions/expansion/ExpansionWorkbench').Experiment }
    : null
  const workingReaction = useMemo(() => {
    if (!p3Preview || !p4ActiveCanvas || p4ActiveCanvas.previewActive || classroomSession ||
        p4ActiveCanvas.taskId !== p3Preview.taskId) return null
    const { playbackReactionId, playbackReactionClipId, secondaryPlaybackReactionId, secondaryPlaybackReactionClipId } = p3Preview.presentation
    if (!playbackReactionId || !playbackReactionClipId) return null
    const clips = decodeSceneDocumentSafe(p4ActiveCanvas.sceneText)?.reactionClips
    const primaryClip = clips?.find(c => c.id === playbackReactionClipId && c.reactionId === playbackReactionId)
    const secondaryClip = clips?.find(c => c.id === secondaryPlaybackReactionClipId && c.reactionId === secondaryPlaybackReactionId)
    return primaryClip ? { primaryClip, primaryReactionId: primaryClip.reactionId,
      ...(secondaryClip ? { secondaryClip, secondaryReactionId: secondaryClip.reactionId } : {}) } : null
  }, [p3Preview, p4ActiveCanvas, classroomSession])
  const previewReactionClip = !p4ActiveCanvas && p3Preview?.presentation.playbackReactionId
    ? p3Preview.document.reactionClips?.find(clip => clip.id === p3Preview.presentation.playbackReactionClipId && clip.reactionId === p3Preview.presentation.playbackReactionId)
    : undefined
  const previewSecondaryReactionClip = !p4ActiveCanvas && p3Preview?.presentation.secondaryPlaybackReactionId
    ? p3Preview.document.reactionClips?.find(clip => clip.id === p3Preview.presentation.secondaryPlaybackReactionClipId && clip.reactionId === p3Preview.presentation.secondaryPlaybackReactionId)
    : undefined
  const previewReaction = !p4ActiveCanvas && p3Preview?.presentation.playbackReactionId
    ? { primaryReactionId: p3Preview.presentation.playbackReactionId, ...(p3Preview.presentation.secondaryPlaybackReactionId ? { secondaryReactionId: p3Preview.presentation.secondaryPlaybackReactionId } : {}), ...(previewReactionClip ? { primaryClip: previewReactionClip } : {}), ...(previewSecondaryReactionClip ? { secondaryClip: previewSecondaryReactionClip } : {}) }
    : null
  const canvasPrepared = p4ActiveCanvas ? p4ActiveCanvas.sceneText : p3Preview ? p3Preview.sceneText : sceneText
  const diagramDoc = useMemo(()=>canvasPrepared ? decodeSceneDocumentSafe(canvasPrepared) : null,[canvasPrepared])
  const canvasLabels = p4ActiveCanvas ? p4ActiveCanvas.labels : p3Preview ? p3Preview.presentation.labels : workingLabels
  const canvasKey = p4ActiveCanvas
    ? `p4:${p4ActiveCanvas.token}`
    : previewExperimentClip && p3Preview
    ? 'experiment:' + p3Preview.taskId + ':' + docDigest([p3Preview.document, p3Preview.presentation])
    : p3Preview
    ? `ai:${p3Preview.taskId}:${p3Preview.draftRevision}:${p3Preview.presentation.labels.left ? 1 : 0}${p3Preview.presentation.labels.right ? 1 : 0}:${p3Preview.presentation.playbackReactionId ?? ''}:${p3Preview.presentation.secondaryPlaybackReactionId ?? ''}:${p3Preview.presentation.experimentClipId ?? ''}`
    : `work:${sceneKey}`
  const sceneContext = useMemo(() => scene ? {
    projectId: scene.projectId, scopeVersion: 2 as const, title: scene.title,
    resources: scene.resources, formulas: scene.formulas, measurements: scene.measurements.map(item => `${item.kind} ${item.value.toFixed(3)} ${item.unit}`),
    revision: scene.revision, sessionId, ...activeCanvasDetails,
  } : undefined, [activeCanvasDetails, scene, sessionId])
  const rootStyle = { '--ui11-assistant-width': assistantCollapsed ? '0px' : `${assistantWidth}px` } as CSSProperties

  useEffect(() => { handleRef.current = handle }, [handle])
  useEffect(() => { savedTextRef.current = savedText }, [savedText])
  useEffect(() => { coreDigestRef.current = coreDigest }, [coreDigest])
  useEffect(() => { readOnlyRef.current = readOnlyMode }, [readOnlyMode])
  useEffect(() => { forkableRef.current = forkable }, [forkable])
  useEffect(() => { setRenameValue(title) }, [title])
  useEffect(() => {
    const onFullscreen = () => {
      setDragging(false)
      if (classroomSessionRef.current && document.fullscreenElement !== root.current) {
        classroomSessionRef.current = null
        setClassroomSession(null)
        setClassroomMeasurementsOpen(true)
        setClassroomTeachingOpen(false)
        setClassroomMeasurementToolOpen(false)
        setClassroomTemporaryMeasurements([])
      }
    }
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => document.removeEventListener('fullscreenchange', onFullscreen)
  }, [])
  useEffect(() => { if (!moreOpen && moreRef.current?.open) moreRef.current.open = false }, [moreOpen])
  useEffect(() => {
    setStandaloneLesson(undefined)
    setP3Preview(null); setP3Running(false); setAdoptedUndo(null); setManualAssistant(false); setP4Canvas(null)
    if (!p4Enabled) setWorkingLabels({})
  }, [assistantSessionKey, p4Enabled])
  useEffect(() => {
    if (!p4Enabled) return
    const pid = scene?.projectId ?? projectId
    if (!pid || p4CompanionRef.current.projectId === pid) return
    const current = p4CompanionRef.current
    if (current.layers.evidence.records.length || current.layers.teaching.notes.length || current.layers.teaching.annotations.length || current.layers.review.batches.length) return
    const next = { ...current, projectId: pid }
    p4CompanionRef.current = next
    setP4Companion(next)
  }, [p4Enabled, scene?.projectId, projectId])
  useEffect(() => {
    if (!p3Enabled || !p3Availability) return
    setAssistantMeta(p3Availability.available
      ? { status: 'ready', modelName: p3Availability.modelName }
      : { status: p3Availability.code === 'offline' ? 'offline' : 'unconfigured' })
  }, [p3Enabled, p3Availability])
  const previewReactionId = p3Preview?.presentation.playbackReactionId
  const previewTaskId = p3Preview?.taskId
  const previewRevision = p3Preview?.draftRevision
  useEffect(() => {
    const reactionId = previewReactionId
    if (!previewTaskId || !reactionId) return
    let attempts = 0
    let timer = 0
    const tryPlay = () => {
      if (playback.current?.(reactionId)) return
      if (attempts++ < 20) timer = window.setTimeout(tryPlay, 120)
    }
    timer = window.setTimeout(tryPlay, 140)
    return () => window.clearTimeout(timer)
  }, [previewTaskId, previewRevision, previewReactionId])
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

  const showFeedback = useCallback((next: Feedback, autoHide = true) => {
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current)
    setFeedback(next)
    if (autoHide) feedbackTimer.current = window.setTimeout(() => setFeedback(null), next.kind === 'error' ? 9000 : 5200)
  }, [])
  const updateP4Companion = useCallback((next: P4Companion) => {
    p4CompanionRef.current = next
    setP4Companion(next)
  }, [])

  // Identity handover: first save / fork / save-as moves the same working
  // session to its new lineage scope without changing draft or conversation
  // identity of any other project. Opening/new project resets the session.
  const changeScope = useCallback((nextScope: string, options: { resetAssistant?: boolean; migrateEditor?: boolean; handoverTasks?: boolean } = {}) => {
    const old = scopeRef.current
    if (!isValidScopeId(nextScope) || nextScope === old) return
    pendingEditorMigrationRef.current = options.migrateEditor ? lastSceneRef.current ?? null : null
    scopeRef.current = nextScope
    setScopeId(nextScope)
    if (options.resetAssistant) setAssistantSessionKey(nextScope)
    if (options.handoverTasks) {
      const lineage = nextScope.startsWith('lineage-') ? nextScope.slice('lineage-'.length) : null
      void p3Ref.current?.handoverScope(nextScope, lineage).catch(() => {})
    }
  }, [])
  const blockP3Mutation = useCallback((allowP4PreviewSave = false) => {
    if (p3Running) { showFeedback({ kind: 'info', text: 'AI 任务正在执行；请先停止或等待完成，再操作工作副本。' }); return true }
    if (previewActive && !(allowP4PreviewSave && p4Enabled)) { showFeedback({ kind: 'info', text: p4Enabled ? '当前显示按所选成果生成的审核预览，不是工作副本；请先应用所选、取消选择或拒绝草稿，再切换项目。' : '当前显示 AI 草稿预览，不是工作副本；请先采用科学成果或拒绝草稿，再保存或切换项目。' }); return true }
    return false
  }, [p3Running, previewActive, showFeedback, p4Enabled])

  // The native assistant historically appends a log row for every "modified"
  // event. P2 keeps only meaningful opened/saved checkpoints so the right panel
  // stays a teaching conversation; the explicit P1 save event is injected below.
  const forwardedLifecycle = useCallback((event: ProjectLifecycleEvent) => {
    if (event.kind === 'modified') return
    setProjectLifecycle(event)
  }, [])

  // Draft ledger is attached to the native editor's real document stream.
  useEffect(() => {
    const pid = scene?.projectId ?? projectId
    const currentScope = scopeId
    const bridge = ui2P1Bridge()
    controllerRef.current?.dispose()
    controllerRef.current = null
    controllerProjectRef.current = null
    if (!pid || !bridge) { setDraftState('none'); return }
    const token = ++draftReadToken.current
    let cancelled = false
    void (async () => {
      let existing: Ui2DraftReaderResult | null = null
      try { existing = await bridge.readDraft(editorDraftId(currentScope)) } catch { /* a missing draft is normal */ }
      if (cancelled || token !== draftReadToken.current) return
      const controller = new DraftAutosaveController({
        initialRevision: existing?.revision ?? 0,
        persist: async (snapshot, context) => {
          const result = await bridge.saveDraft(snapshot, context.expectedRevision)
          return { revision: result.revision }
        },
        onChange: state => setDraftState(state.status),
      })
      controllerRef.current = controller
      controllerProjectRef.current = currentScope
      const migratedText = pendingEditorMigrationRef.current
      if (migratedText) {
        pendingEditorMigrationRef.current = null
        const snapshot = draftSnapshot(migratedText, currentScope, p4EnabledRef.current ? { companion: cloneCompanion(p4CompanionRef.current), digest: overlayDigest(p4CompanionRef.current) } : undefined)
        if (snapshot) controller.scheduleImmediate(snapshot as never)
        return
      }
      const draftText = existing?.snapshot.editor?.sceneText
      const draftP4 = (existing?.snapshot.editor as unknown as { p4?: { digest?: string; companion?: unknown } } | undefined)?.p4
      const overlayDiffers = p4EnabledRef.current && Boolean(existing) && Boolean(draftP4?.digest) && draftP4?.digest !== overlayDigest(p4CompanionRef.current)
      if (existing && ((draftText && draftText !== lastSceneRef.current) || overlayDiffers)) setPendingDraft(existing)
    })().catch(() => setDraftState('failed'))
    return () => { cancelled = true }
  }, [projectId, scene?.projectId, scopeId, p4LoadVersion])

  useEffect(() => () => {
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current)
    const controller = controllerRef.current
    controllerRef.current = null
    void controller?.flushBeforeClose()
    const current = handleRef.current
    if (current) void ui2P1Bridge()?.closeProject(current).catch(() => {})
  }, [])

  const scheduleDraft = useCallback((text: string) => {
    if (readOnlyRef.current) return
    const controller = controllerRef.current
    const pid = decodeSceneDocumentSafe(text)?.id
    if (!controller || !pid || controllerProjectRef.current !== scopeRef.current) return
    const snapshot = draftSnapshot(text, scopeRef.current, p4EnabledRef.current ? { companion: cloneCompanion(p4CompanionRef.current), digest: overlayDigest(p4CompanionRef.current) } : undefined)
    if (snapshot) controller.scheduleTextEdit(snapshot as never)
  }, [])

  const syncScene = useCallback((text: string) => {
    if (previewActiveRef.current) return
    if (text === lastSceneRef.current) return
    lastSceneRef.current = text
    setSceneText(text)
    setAdoptedUndo(previous => previous && text !== previous.acceptedText ? null : previous)
    scheduleDraft(text)
  }, [scheduleDraft])

  const updateActiveCanvasDetails = useCallback((details?: Pick<AgentCanvasContext, 'activeStructureId' | 'activeStructure' | 'pointLabels' | 'viewSummary'>) => {
    setActiveCanvasDetails(details)
  }, [])

  const continueWithClassicImport = async () => {
    if (!classicImportCandidate || busy || saving || blockP3Mutation()) return
    const incoming = decodeSceneDocumentSafe(classicImportCandidate)
    if (!incoming) { showFeedback({ kind: 'error', text: '待导入的经典工程无法安全读取。' }, false); return }
    if (!window.confirm(`将“${incoming.title || '未命名工程'}”作为新的 UI.2 工作副本继续？\n\n不会覆盖经典工程文件；之后需要在 UI.2 中另行保存。当前 AI 会话将切换到新工程范围。`)) return
    setBusy('open')
    try {
      await controllerRef.current?.flushBeforeClose()
      const oldHandle = handleRef.current
      if (oldHandle) await ui2P1Bridge()?.closeProject(oldHandle).catch(() => {})
      handleRef.current = null; setHandle(null)
      coreDigestRef.current = null; setCoreDigest(null)
      savedTextRef.current = null; setSavedText(null)
      readOnlyRef.current = false; setReadOnlyMode(false)
      forkableRef.current = false; setForkable(false); setReason(null)
      const imported = canonicalProjectText(classicImportCandidate)
      lastSceneRef.current = imported
      const nextProjectId = incoming.id
      const nextCompanion = emptyP4Companion(nextProjectId)
      p4CompanionRef.current = nextCompanion
      setP4Companion(nextCompanion)
      setSavedCompanionDigest(null)
      setWorkingLabels({})
      setP4CompanionWarning(p4Enabled ? '这是从经典工作台带回的独立工程副本；原伴随层未跨工程套用，测量证据需要重新核验。' : null)
      setP4Canvas(null); setAdoptedUndo(null); setPendingDraft(null); setSaveFailure(null)
      setProjectId(nextProjectId); setSceneText(imported); setSceneKey(value => value + 1)
      changeScope(newUnsavedScopeId(), { resetAssistant: true, migrateEditor: true, handoverTasks: true })
      setProjectLifecycle(undefined)
      setClassicImportCandidate(null)
      showFeedback({ kind: 'info', text: '已将经典工程作为独立 UI.2 工作副本打开', detail: '原文件未覆盖；保存时将由 UI.2 请求新的文件位置。' }, false)
    } catch (error) {
      showFeedback({ kind: 'error', text: '未能切换到经典工程副本', detail: errorMessage(error) }, false)
    } finally { setBusy(null) }
  }

  useEffect(() => {
    if (!classicReturn || lastClassicReturnId.current === classicReturn.id) return
    lastClassicReturnId.current = classicReturn.id
    requestAnimationFrame(() => root.current?.querySelector<HTMLButtonElement>('button[aria-label="返回首页"]')?.focus())
    const returnedText = classicReturn.document
    if (!returnedText) return
    const incoming = decodeSceneDocumentSafe(returnedText)
    const current = decodeSceneDocumentSafe(lastSceneRef.current ?? sceneText ?? '')
    if (!incoming || !current) {
      showFeedback({ kind: 'error', text: '经典工作台返回的工程内容无法安全读取', detail: '当前 UI.2 工作区保持不变；请在经典工作台重新检查工程后再返回。' }, false)
      return
    }
    if (incoming.id !== current.id) {
      setClassicImportCandidate(canonicalProjectText(returnedText))
      showFeedback({ kind: 'info', text: '经典工作台打开了另一个工程，当前 AI 工作区未被替换', detail: '可将该工程作为独立工作副本继续，或保留当前工程。' }, false)
      return
    }
    setClassicImportCandidate(null)
    const canonical = canonicalProjectText(returnedText)
    if (canonical === (lastSceneRef.current ?? sceneText)) {
      showFeedback({ kind: 'success', text: '已返回原工作区，项目与 AI 任务状态保持不变' })
      return
    }
    lastSceneRef.current = canonical
    setSceneText(canonical)
    setSceneKey(value => value + 1)
    setActiveCanvasDetails(undefined)
    setAgentMeasurementRequest(undefined)
    setAgentMeasurementOutcome(undefined)
    setP4Canvas(null)
    setAdoptedUndo(null)
    scheduleDraft(canonical)
    showFeedback({ kind: 'info', text: '已接回经典工作台的画布修改', detail: '内容仍是未保存工作副本；保存时会按原工程版本执行冲突检查。已有测量证据会按当前结构重新校验。' }, false)
  }, [classicReturn, sceneText, scheduleDraft, showFeedback])

  const requestMeasurement = useCallback((intent: AgentMeasurementIntent) => {
    const requestId = crypto.randomUUID()
    if (!sceneContext?.activeStructureId) {
      setAgentMeasurementOutcome({ requestId, status: 'failed', message: '当前画布没有已加载的活动结构，测量请求未运行。' })
      return
    }
    setAgentMeasurementOutcome(undefined)
    setAgentMeasurementRequest({ requestId, expectedRevision: sceneContext.revision, expectedStructureId: sceneContext.activeStructureId, intent })
  }, [sceneContext])

  const acceptScene = useCallback((text: string) => {
    if (sceneText) {
      try {
        const current = decodeSceneDocument(sceneText)
        const incoming = decodeSceneDocument(text)
        const sources = new Set(current.structures.map(item => item.sourceId))
        const occupiedViewIds = new Set(current.views.filter(view => view.structureId).map(view => view.id))
        const commands: SceneCommand[] = []
        for (const incomingStructure of incoming.structures) {
          if (sources.has(incomingStructure.sourceId)) continue
          const id = crypto.randomUUID()
          commands.push({ type: 'structure.add', structure: { ...incomingStructure, id } })
          sources.add(incomingStructure.sourceId)
          const incomingView = incoming.views.find(view => view.structureId === incomingStructure.id)
          if (incomingView && occupiedViewIds.size < 2) {
            const freeSlot = current.views.find(view => view.id === incomingView.id && !view.structureId) ?? current.views.find(view => !view.structureId)
            const viewId = freeSlot?.id ?? (!occupiedViewIds.has('left') ? 'left' : 'right')
            commands.push({ type: 'view.set', view: { ...incomingView, id: viewId, structureId: id } })
            occupiedViewIds.add(viewId)
          }
        }
        for (const clip of incoming.reactionClips || []) commands.push({ type: 'reaction.upsert', clip })
        for (const clip of incoming.experimentClips || []) commands.push({ type: 'experiment.upsert', clip })
        if (!commands.length) { showFeedback({ kind: 'info', text: '助手返回的成果已在当前画布中。' }); return }
        const nextText = encodeSceneDocument(executeSceneCommands(createSceneHistory(current), commands).document)
        lastSceneRef.current = nextText
        setSceneText(nextText)
        setSceneKey(value => value + 1)
        scheduleDraft(nextText)
        showFeedback({ kind: 'info', text: '助手成果已以原生草稿方式合并到当前画布，请检查后保存。' })
        return
      } catch {
        showFeedback({ kind: 'error', text: '合并失败，当前画布已保留。' })
        return
      }
    }
    lastSceneRef.current = text
    setSceneText(text)
    setSceneKey(value => value + 1)
    scheduleDraft(text)
  }, [sceneText, scheduleDraft, showFeedback])

  // ----- Native controls stay real: P2 chrome invokes the existing DOM buttons. -----
  const findNative = () => canvasHost.current
  useEffect(() => {
    let cancelled = false
    void (async () => {
      for (let attempt = 0; attempt < 50; attempt += 1) {
        if (cancelled) return
        if (findNative()?.querySelector('.mc-workspace')) break
        await delay(60)
      }
      if (cancelled) return
      await setNativePanelButton(canvasHost.current, '切换场景树', objectsOpen)
      await setNativePanelButton(canvasHost.current, '切换检查器', inspectorOpen)
    })()
    return () => { cancelled = true }
  }, [objectsOpen, inspectorOpen, sceneKey])

  const openLibrary = async () => {
    setMoreOpen(false)
    const host = findNative()
    if (!host) return
    const treeButton = nativeButton(host, 'button[aria-label="切换场景树"]')
    const wasTreeOpen = treeButton?.getAttribute('aria-pressed') === 'true'
    if (treeButton && !wasTreeOpen) { treeButton.click(); await delay(140) }
    const browse = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.trim() === '本地结构资料' || button.textContent?.trim() === '浏览结构资料')
    browse?.click()
    await delay(120)
    if (!wasTreeOpen && treeButton) { await setNativePanelButton(host, '切换场景树', objectsOpen) }
  }
  const openNativeTab = async (tab: NativeTab) => {
    setMoreOpen(false)
    setWorkspaceTab(tab)
    const button = Array.from(findNative()?.querySelectorAll<HTMLButtonElement>('.mc-navigation button') ?? []).find(item => item.textContent?.trim() === tab)
    button?.click()
    await delay(100)
  }
  const clickNativeTitle = async (titleText: string) => {
    const button = Array.from(findNative()?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(item => item.title.startsWith(titleText) || item.textContent?.trim() === titleText)
    if (!button || button.disabled) return false
    button.click(); setMoreOpen(false); await delay(80); return true
  }
  const undo = async () => { await clickNativeTitle('撤销') }
  const redo = async () => { await clickNativeTitle('重做') }

  const openProject = async (id?:string) => {
    if (id?.startsWith('unsaved-')) {
      const draft = (await ui2P1Bridge()?.unsavedChats?.())?.find(row=>row.scopeId===id)
      if (!draft) throw new Error('对话已迁移，请重新打开课件库。')
      return newProject(draft)
    }
    const bridge = ui2P1Bridge()
    if (!bridge || busy) return
    if (blockP3Mutation()) return
    if (meaningful && !window.confirm('当前画布有未保存修改，仍要打开另一个项目吗？本机草稿会保留。')) return
    setBusy('open'); setMoreOpen(false)
    try {
      await controllerRef.current?.flushBeforeApply()
      const result = id ? await bridge.library?.('open',id) as Ui2P1ProjectResult : await bridge.openProject()
      if (!result) return
      setInside(!!result.inLibrary)
      await applyProjectResult(result)
    } catch (error) { showFeedback({ kind: 'error', text: errorMessage(error) }) }
    finally { setBusy(null) }
  }

  const applyProjectResult = async (result: Ui2P1ProjectResult) => {
    const old = handleRef.current
    if (old && old !== result.handle) { await ui2P1Bridge()?.closeProject(old).catch(() => {}) }
    const decoded = result.coreText ? decodeSceneDocumentSafe(result.coreText) : null
    const canonical = result.coreText ? canonicalProjectText(result.coreText) : undefined
    const nextScope = scopeIdFromResult(result)
    handleRef.current = result.handle; setHandle(result.handle)
    savedTextRef.current = result.writable ? canonical ?? null : null
    setSavedText(result.writable ? canonical ?? null : null)
    coreDigestRef.current = result.coreDigest; setCoreDigest(result.coreDigest)
    setProjectId(result.projectId ?? decoded?.id ?? null)
    changeScope(nextScope, { resetAssistant: true, migrateEditor: false })
    lastSceneRef.current = canonical
    readOnlyRef.current = !result.writable && !result.forkable
    forkableRef.current = Boolean(result.forkable)
    setReadOnlyMode(!result.writable && !result.forkable); setForkable(Boolean(result.forkable))
    setReason(result.reason)
    setProjectLifecycle(undefined)
    setRecoveryNotice(result.recovery?.length ? '上次保存中断的内容已在打开时恢复为完整版本；原文件保持有效。' : null)
    setPendingDraft(null); setSaveFailure(null); setSceneText(canonical); setSceneKey(value => value + 1)
    if (p4Enabled) {
      const inspection = normalizeCompanion(result.companion, result.projectId ?? decoded?.id ?? '')
      updateP4Companion(inspection.companion)
      setSavedCompanionDigest(overlayDigest(inspection.companion))
      setWorkingLabels(inspection.companion.layers.teaching.presentation.labels)
      setP4CompanionWarning(inspection.warning ?? (inspection.legacyIncomplete && (decoded?.measurements.length ?? 0) > 0 ? '本工程伴随层尚无完整证据账本；旧测量按“证据不完整”显示，不会编造时间或版本。' : null))
      setP4LoadVersion(value => value + 1)
    }
    if (result.writable) showFeedback({ kind: 'success', text: result.state === 'legacy_core' ? '已打开 v1 工程；首次保存将建立伴随层' : '已打开工程并校验成对版本', detail: `修订 ${result.revision ?? decoded?.revision ?? 0}` })
    else if (result.forkable) showFeedback({ kind: 'info', text: '这是同源工程的独立副本；建立独立副本后才能保存。' })
    else showFeedback({ kind: 'error', text: result.reason || '工程处于只读保护，当前不会覆盖原文件。' })
  }

  const [unsavedChats, setUnsavedChats] = useState<{ projectId: string; scopeId: string; updatedAt: string }[]>([])
  useEffect(() => {
    if (!moreOpen) return
    let live = true
    void ui2P1Bridge()?.unsavedChats?.().then(rows => {
      if (live) setUnsavedChats(rows.filter(row => row.scopeId !== scopeId && isValidScopeId(row.scopeId)))
    }).catch(() => { if (live) setUnsavedChats([]) })
    return () => { live = false }
  }, [moreOpen, scopeId])
  const newProject = async (resume?: { projectId: string; scopeId: string }) => {
    if (busy) return
    if (blockP3Mutation()) return
    if (meaningful && !window.confirm('当前画布有未保存修改，仍要新建空白项目吗？本机草稿会保留。')) return
    setBusy('new'); setMoreOpen(false)
    try {
      await controllerRef.current?.flushBeforeApply()
      const old = handleRef.current
      if (old) { await ui2P1Bridge()?.closeProject(old).catch(() => {}); handleRef.current = null; setHandle(null) }
      const blank = encodeSceneDocument({ ...createSceneDocument(), ...(resume ? { id: resume.projectId } : {}) })
      const decoded = decodeSceneDocument(blank)
      const nextScope = resume?.scopeId ?? newUnsavedScopeId()
      lastSceneRef.current = blank; savedTextRef.current = null; coreDigestRef.current = null
      setSavedText(null); setCoreDigest(null); setReadOnlyMode(false); setForkable(false); setReason(null); setRecoveryNotice(null); setPendingDraft(null)
      setProjectId(decoded.id); setSceneText(blank); setSceneKey(value => value + 1); setSaveFailure(null)
      if (p4Enabled) {
        const empty = emptyP4Companion(decoded.id)
        updateP4Companion(empty)
        setSavedCompanionDigest(null); setWorkingLabels({}); setP4CompanionWarning(null); setP4LoadVersion(value => value + 1); setP4Canvas(null)
      }
      changeScope(nextScope, { resetAssistant: true, migrateEditor: false })
      setProjectLifecycle(undefined)
      showFeedback({ kind: 'info', text: resume ? '已切回未命名工程，若有画布草稿请确认恢复' : '已新建空白科学项目', detail: '保存时将选择文件位置' })
    } finally { setBusy(null) }
  }

  const saveProject = async (copy = false) => {
    const bridge = ui2P1Bridge()
    let text = sceneText
    if (!bridge || !text || busy || saving || savingRef.current) return
    if (blockP3Mutation(true)) return
    if (!canWrite) { showFeedback({ kind: 'error', text: forkable ? '请先建立独立副本，再保存。' : '当前工程为只读保护，不会覆盖原文件。' }); return }
    savingRef.current = true
    setSaving(true); setMoreOpen(false); setSaveFailure(null)
    try {
      await controllerRef.current?.flushBeforeApply()
      let decodedForSave = decodeSceneDocumentSafe(text)
      if (!handleRef.current && decodedForSave?.title === '未命名工程') {
        const name = decodedForSave.structures[0]?.title ||
          (decodedForSave.reactionClips?.length ? '反应演示' : decodedForSave.experimentClips?.length ? '虚拟实验' : '')
        if (name) {
          decodedForSave = { ...decodedForSave, title: name.slice(0, 120), revision: decodedForSave.revision + 1 }
          text = encodeSceneDocument(decodedForSave)
        }
      }
      const thumbnail = previewActive ? undefined : await lessonFrame(canvasHost.current, decodedForSave)
      const companionToSave = p4Enabled && decodedForSave ? companionForSave(p4CompanionRef.current, decodedForSave) : undefined
      const savedOverlayDigest = p4Enabled ? overlayDigest(p4CompanionRef.current) : null
      let digest: string | null
      let generation: number
      let nextScope: string | undefined
      let coverSaved: boolean | undefined
      let inLibrary = inside
      if (!handleRef.current || copy) {
        const created = await bridge.createProject(text, {thumbnail,companion:companionToSave})
        if (!created) return
        if (copy) {
          await bridge.closeProject(created.handle!)
          showFeedback({kind:'success', text:'副本已加入我的课件，当前工程位置未变'})
          return true
        }
        if (text !== sceneText && lastSceneRef.current === sceneText) {
          lastSceneRef.current = text
          setSceneText(text)
          setSceneKey(value => value + 1)
        }
        coverSaved = created.coverSaved
        inLibrary = !!created.inLibrary
        handleRef.current = created.handle; setHandle(created.handle)
        digest = created.coreDigest; generation = created.generation
        setProjectId(created.projectId)
        nextScope = created.scopeId ?? (created.lineageId ? scopeIdFromLineage(created.lineageId) : undefined)
      } else {
        const saved = await bridge.saveProject(handleRef.current, text, { thumbnail, ...(coreDigestRef.current ? { expectedBaseDigest: coreDigestRef.current } : {}), ...(companionToSave ? { companion: companionToSave } : {}) })
        coverSaved = saved.coverSaved
        inLibrary = !!saved.inLibrary
        digest = saved.coreDigest; generation = saved.generation
        nextScope = saved.scopeId ?? (saved.lineageId ? scopeIdFromLineage(saved.lineageId) : undefined)
      }
      if (nextScope && isValidScopeId(nextScope)) changeScope(nextScope, { migrateEditor: true, handoverTasks: true })
      coreDigestRef.current = digest; setCoreDigest(digest)
      savedTextRef.current = text; setSavedText(text)
      setPendingDraft(null)
      if (p4Enabled && savedOverlayDigest !== null) setSavedCompanionDigest(savedOverlayDigest)
      // P1 committed the pair; tell the existing native assistant about that
      // exact event instead of letting its last "modified/unsaved" note stand.
      setProjectLifecycle({ id: crypto.randomUUID(), kind: 'saved', title: scene?.title || '未命名工程', revision: scene?.revision ?? 0 })
      setInside(inLibrary)
      setFeedback({ kind: 'success', text: inLibrary ? '已保存至我的课件' : '已保存到文件并读回验证', detail: inLibrary && coverSaved === false ? '本次未取得画布封面。可在画面加载后再次保存。' : `成对版本 · 代 ${generation} · SHA-256 ${digest?.slice(0, 10)}…${p4Enabled ? ' · 已应用证据/已确认讲解随同一代提交' : ''}` })
      if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current)
      feedbackTimer.current = window.setTimeout(() => setFeedback(null), 5200)
      return true
    } catch (error) {
      const message = errorMessage(error)
      setSaveFailure(message)
      setFeedback(null)
    } finally { savingRef.current = false; setSaving(false) }
  }

  const saveAs = async () => {
    const bridge = ui2P1Bridge()
    if (!bridge || !handleRef.current || busy || saving || !canWrite) return
    if (blockP3Mutation()) return
    setMoreOpen(false); setSaving(true); try {
      await controllerRef.current?.flushBeforeApply()
      const doc = decodeSceneDocumentSafe(sceneText ?? '')
      const result = await bridge.saveProjectAs(handleRef.current, {coreText:sceneText,
        companion: p4Enabled && doc ? companionForSave(p4CompanionRef.current, doc) : undefined})
      if (!result) return
      if (handleRef.current && handleRef.current !== result.handle) await bridge.closeProject(handleRef.current).catch(() => {})
      handleRef.current = result.handle; setHandle(result.handle)
      const nextScope = result.scopeId ?? (result.lineageId ? scopeIdFromLineage(result.lineageId) : undefined)
      setInside(!!result.inLibrary)
      if (nextScope && isValidScopeId(nextScope)) changeScope(nextScope, { migrateEditor: true, resetAssistant: true })
      coreDigestRef.current = result.coreDigest; setCoreDigest(result.coreDigest)
      savedTextRef.current = sceneText ?? null; setSavedText(sceneText ?? null)
      setPendingDraft(null)
      if (p4Enabled) setSavedCompanionDigest(overlayDigest(p4CompanionRef.current))
      showFeedback({ kind: 'success', text: '已另存为新的独立项目', detail: `新血缘 · 代 ${result.generation}` })
    } catch (error) { showFeedback({ kind: 'error', text: '另存没有完成，原项目未被覆盖。', detail: errorMessage(error) }, false) }
    finally { setSaving(false) }
  }

  const forkCurrentCopy = async () => {
    const bridge = ui2P1Bridge(); if (!bridge || !handleRef.current || busy) return
    if (blockP3Mutation()) return
    setBusy('open')
    try {
      const result = await bridge.forkCopiedProject(handleRef.current)
      const nextScope = result.scopeId ?? scopeIdFromLineage(result.lineageId)
      changeScope(nextScope, { migrateEditor: true, handoverTasks: true })
      setForkable(false); forkableRef.current = false; setReadOnlyMode(false); readOnlyRef.current = false; setReason(null)
      if (sceneText) { savedTextRef.current = sceneText; setSavedText(sceneText) }
      setPendingDraft(null)
      if (p4Enabled) setSavedCompanionDigest(overlayDigest(p4CompanionRef.current))
      showFeedback({ kind: 'success', text: '已建立独立副本；可以保存，不会影响原工程。', detail: `新血缘 ${result.lineageId.slice(0, 8)}…` })
    } catch (error) { showFeedback({ kind: 'error', text: errorMessage(error) }) }
    finally { setBusy(null) }
  }

  const maybeDiscard = (message: string) => !meaningful || window.confirm(message)
  const backHome = async () => {
    if (p3Running) { showFeedback({ kind: 'info', text: 'AI 任务正在执行；请先停止或等待完成后再返回首页。' }); return }
    if (previewActive && !window.confirm('AI 草稿尚未处理，仍保存在本机任务账本中。确定返回首页吗？')) return
    if (!maybeDiscard('画布有未保存修改。离开后仍可恢复本机草稿，确定返回首页吗？')) return
    await controllerRef.current?.flushBeforeClose().catch(() => {})
    const current = handleRef.current
    handleRef.current = null; setHandle(null)
    if (current) await ui2P1Bridge()?.closeProject(current).catch(() => {})
    onBackHome()
  }
  const openClassic = async () => {
    if (p3Running) { showFeedback({ kind: 'info', text: 'AI 任务正在执行；请先停止或等待完成。' }); return }
    if (previewActive && !window.confirm('AI 草稿尚未处理。前往经典工作台不会应用它；仍保存在本机任务账本中。继续吗？')) return
    if (!maybeDiscard('当前画布尚未保存。切换到经典工作台时仍会保留本机草稿，继续吗？')) return
    setMoreOpen(false)
    if (moreRef.current?.open) moreRef.current.open = false
    await controllerRef.current?.flushBeforeClose().catch(() => {})
    onOpenClassic('#/scene', sceneText)
  }
  const restoreDraft = () => {
    const text = pendingDraft?.snapshot.editor?.sceneText
    if (!text) return
    if (p4Enabled) {
      const draftP4 = (pendingDraft?.snapshot.editor as unknown as { p4?: { companion?: unknown } } | undefined)?.p4
      if (draftP4?.companion) {
        const inspection = normalizeCompanion(draftP4.companion, decodeSceneDocumentSafe(text)?.id ?? projectId ?? '')
        if (inspection.warning) {
          showFeedback({ kind: 'error', text: '草稿的核心已恢复，但伴随层无效，未套用其证据/讲解', detail: inspection.warning }, false)
        } else {
          updateP4Companion(inspection.companion)
          setWorkingLabels(inspection.companion.layers.teaching.presentation.labels)
          setP4CompanionWarning(inspection.legacyIncomplete ? '恢复的草稿尚无完整证据账本；旧测量按“证据不完整”显示。' : null)
        }
      }
    }
    lastSceneRef.current = text
    setP4Canvas(null)
    setSceneText(text); setPendingDraft(null); setSceneKey(value => value + 1)
    showFeedback({ kind: 'info', text: '已恢复本机自动暂存的草稿', detail: '仍是有未保存修改；保存文件需要教师确认。' }, false)
  }
  const applyP4WorkingChange = useCallback((result: { document: SceneDocument; companion: P4Companion; taskId: string }) => {
    const text = encodeSceneDocument(result.document)
    lastSceneRef.current = text
    updateP4Companion(cloneCompanion(result.companion))
    setWorkingLabels(result.companion.layers.teaching.presentation.labels)
    setAdoptedUndo(null)
    setSceneText(text); setSceneKey(value => value + 1)
    setPendingDraft(null); setSaveFailure(null)
    scheduleDraft(text)
  }, [scheduleDraft, updateP4Companion])
  const recordPresentationCameraApplied = useCallback((result: { actionId: string; taskId: string; previousDocument: SceneDocument; document: SceneDocument }) => {
    if (!p4Enabled || result.document.id !== result.previousDocument.id || result.document.id !== p4CompanionRef.current.projectId) return
    const updatedCompanion = recordAppliedPresentationCamera({
      workingDocument: result.document, workingCompanion: p4CompanionRef.current, taskId: result.taskId,
      actionId: result.actionId, previousDocument: result.previousDocument,
    })
    if (updatedCompanion === p4CompanionRef.current) return
    updateP4Companion(updatedCompanion)
    const text = encodeSceneDocument(result.document)
    lastSceneRef.current = text
    setSceneText(text)
    scheduleDraft(text)
    // Preserve P4's exact undo guard. If another edit raced this camera command,
    // the helper leaves the old digest intact and undo remains safely blocked.
    const matchingBatch = [...updatedCompanion.layers.review.batches].reverse().find(batch => batch.taskId === result.taskId && batch.status === 'applied')
    if (matchingBatch && matchingBatch.appliedWorkingDigest !== docDigest(result.document)) {
      showFeedback({ kind: 'info', text: '视角已更新；工作副本在此之前还有其他改动，整批撤销将要求先核对。' }, false)
    }
  }, [p4Enabled, scheduleDraft, showFeedback, updateP4Companion])
  const adoptP3Science = (accepted: { sceneText: string; presentation: { labels: { left?: boolean; right?: boolean } }; teachingPending: number }) => {
    const beforeText = lastSceneRef.current ?? encodeSceneDocument(createSceneDocument())
    const beforeLabels = workingLabels
    const nextText = canonicalProjectText(accepted.sceneText)
    lastSceneRef.current = nextText
    setAdoptedUndo({ sceneText: beforeText, labels: beforeLabels, acceptedText: nextText })
    setWorkingLabels({ ...accepted.presentation.labels })
    setSceneText(nextText)
    setSceneKey(value => value + 1)
    setStandaloneLesson(undefined)
    setP3Preview(null)
    setPendingDraft(null); setSaveFailure(null)
    scheduleDraft(nextText)
  }
  const undoAdoptedScience = () => {
    if (!adoptedUndo) return
    const previous = adoptedUndo
    lastSceneRef.current = previous.sceneText
    setWorkingLabels(previous.labels)
    setSceneText(previous.sceneText)
    setSceneKey(value => value + 1)
    setAdoptedUndo(null)
    scheduleDraft(previous.sceneText)
    showFeedback({ kind: 'info', text: '已撤销本次“采用科学成果”；工作副本已恢复为采用前内容。' })
  }
  const renameProject = () => {
    const next = renameValue.trim()
    if (!next || next === title) { setRenameValue(title); return }
    if (!sceneText || readOnlyMode) return
    if (p3Running || previewActive) { setRenameValue(title); return }
    try {
      const doc = decodeSceneDocument(sceneText)
      const updated = encodeSceneDocument({ ...doc, title: next, revision: doc.revision + 1 })
      lastSceneRef.current = updated; setSceneText(updated); setPendingDraft(null); setSceneKey(value => value + 1)
      scheduleDraft(updated)
    } catch { setRenameValue(title) }
  }

  const beginResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (assistantCollapsed) return
    event.preventDefault(); drag.current = { x: event.clientX, width: assistantWidth }; setDragging(true)
  }
  const resizeByKeyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); setAssistantWidth(value => Math.min(540, value + 24)) }
    if (event.key === 'ArrowRight') { event.preventDefault(); setAssistantWidth(value => Math.max(320, value - 24)) }
  }
  const openClassroomPreflight = () => {
    if (!p5Enabled || !p4Enabled || !sceneText) {
      showFeedback({ kind: 'info', text: '课堂展示当前不可用', detail: '请先准备含已应用内容的 UI2/P4 科学工程。' })
      return
    }
    try { setClassroomPreflight(createP5ClassroomProjection(sceneText, p4CompanionRef.current)) }
    catch (error) { showFeedback({ kind: 'error', text: '无法生成课堂展示快照', detail: errorMessage(error) }) }
  }
  const enterClassroom = async () => {
    if (!p5Enabled || !p4Enabled || !sceneText) return
    const blocked = p3Running
      ? 'Agent 当前仍在执行任务。请等任务结束，再创建课堂快照。'
      : previewActive
        ? '当前画布是未应用的审核预览。先退出预览；课堂只读取已应用工作副本。'
        : null
    if (blocked) { showFeedback({ kind: 'info', text: '暂不能进入课堂展示', detail: blocked }); return }
    try {
      const projection = createP5ClassroomProjection(sceneText, p4CompanionRef.current)
      if (!projection.canPresent) { showFeedback({ kind: 'info', text: '当前没有可展示的已应用科学内容' }); return }
      if (p4Canvas && canonicalProjectText(p4Canvas.sceneText) !== projection.sceneText) {
        showFeedback({ kind: 'error', text: '课堂快照与当前工程不同步', detail: '请退出草稿/审核预览并等待画布同步后重试。' })
        return
      }
      const host = root.current
      if (!host?.requestFullscreen) { showFeedback({ kind: 'error', text: '此窗口不支持课堂全屏展示' }); return }
      if (document.fullscreenElement && document.fullscreenElement !== host) {
        showFeedback({ kind: 'info', text: '请先退出当前全屏模式', detail: '课堂展示不能嵌套在经典工作台的原生全屏中。' })
        return
      }
      setFrameIndex(0)
      classroomSessionRef.current = projection
      setClassroomMeasurementsOpen(true)
      setClassroomTeachingOpen(false)
      setClassroomMeasurementToolOpen(false)
      setClassroomTemporaryMeasurements([])
      await host.requestFullscreen()
      setClassroomSession(projection)
      setClassroomPreflight(null)
    } catch (error) {
      classroomSessionRef.current = null
      setClassroomSession(null)
      showFeedback({ kind: 'error', text: '未能进入课堂展示', detail: errorMessage(error) })
    }
  }
  async function exitClassroom() {
    try {
      if (document.fullscreenElement === root.current) await document.exitFullscreen()
      else {
        classroomSessionRef.current = null
        setClassroomSession(null)
      }
      setClassroomMeasurementToolOpen(false)
      setClassroomTemporaryMeasurements([])
    } catch (error) { showFeedback({ kind: 'error', text: '退出课堂展示失败', detail: errorMessage(error) }) }
  }
  const meaningful = dirty && (savedText !== null || !!scene?.revision || !!scene?.structureCount || !!scene?.measurementCount || title !== '未命名工程' || p4Dirty)
  useEffect(() => {
    if (!active) return
    const key = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's' || e.defaultPrevented) return
      e.preventDefault()
      e.stopPropagation()
      if (classroomSessionRef.current || library !== undefined) return
      if (document.activeElement?.classList.contains('ui2-title')) {
        ;(document.activeElement as HTMLElement).blur()
        window.setTimeout(() => root.current?.querySelector<HTMLButtonElement>('button[aria-label="保存"]')?.click(),0)
      } else void (e.shiftKey ? saveAs() : saveProject())
    }
    const leave = (e: BeforeUnloadEvent) => {
      if (closing.current || (!meaningful && !savingRef.current)) return
      e.preventDefault()
      e.returnValue = false
      if (!exitDialog.current?.open) exitDialog.current?.showModal()
    }
    window.addEventListener('keydown',key,true)
    window.addEventListener('beforeunload',leave)
    return () => { window.removeEventListener('keydown',key,true); window.removeEventListener('beforeunload',leave) }
  })
  const onRootKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (classroomSessionRef.current) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); void exitClassroom(); return }
      if ((event.ctrlKey || event.metaKey) && ['s', 'o', 'z'].includes(event.key.toLowerCase())) {
        event.preventDefault(); event.stopPropagation(); return
      }
    }
    if (classroomPreflight && event.key === 'Escape') { event.preventDefault(); setClassroomPreflight(null); return }
    if (!(event.ctrlKey || event.metaKey)) return
    const key = event.key.toLowerCase()
    if (key === 's') { event.preventDefault(); event.stopPropagation(); void (event.shiftKey ? saveAs() : saveProject()) }
    if (key === 'o') { event.preventDefault(); event.stopPropagation(); void openProject() }
  }

  const stateLabel = saving ? '正在保存…' : saveFailure ? '保存失败' : dirty ? (savedText === null ? '新项目 · 未保存' : '有未保存修改') : '已保存'
  const stateTone = saving ? 'saving' : saveFailure ? 'error' : dirty ? 'dirty' : 'saved'
  const draftLabel = draftState === 'failed' ? '草稿暂存失败' : draftState === 'persisted' ? '草稿已暂存' : draftState === 'saving' ? '草稿暂存中' : ''
  const classroomBlockedReason = p3Running
    ? 'Agent 正在执行任务；等待任务结束后再创建展示快照。'
    : previewActive
      ? '当前显示未应用的 AI 草稿预览。先处理或退出预览，课堂不会展示待审核内容。'
      : undefined

  return <>
    <main ref={root} className="ui11-task-workspace ui1-ui11 ui2-workspace" data-assistant-collapsed={assistantCollapsed} data-presentation={classroomSession ? 'true' : 'false'} data-dragging={dragging} style={rootStyle} onKeyDownCapture={onRootKeyDown}>
    <section className="ui11-science-column ui2-main-column" aria-label="科学项目工作区">
      <header className="ui2-topbar">
        <button className="ui2-back" onClick={() => void backHome()} aria-label="返回首页" title="返回首页"><ArrowLeft size={18} /></button>
        <button className="ui2-project-emblem" onClick={() => void openProject()} aria-label="打开项目" title="打开项目"><Box size={18} /></button>
        <div className="ui2-project-heading">
          <div className="ui2-title-row">
            <input className="ui2-title" aria-label="项目名称" value={renameValue} onChange={event => setRenameValue(event.target.value)} onBlur={renameProject}
              onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); if (event.key === 'Escape') { setRenameValue(title); (event.target as HTMLInputElement).blur() } }}
              disabled={readOnlyMode || forkable || previewActive || p3Running} maxLength={160} title={previewActive ? 'AI 草稿预览期间不能重命名工作副本' : '点击修改项目名称'} />
            <span className={`ui2-save-state ui2-save-${stateTone}`} role="status"><i />{stateLabel}</span>
          </div>
          <small>{previewActive ? `${p4ActiveCanvas ? '按所选成果生成的审核预览（未应用）' : 'AI 草稿预览（未应用到工作副本）'} · ${displayedScene?.structureCount ?? 0} 个对象 · ${displayedScene?.measurementCount ?? 0} 项测量` : `${scene?.structureCount ?? 0} 个科学对象 · ${scene?.viewCount ?? 0} 个视图 · ${scene?.measurementCount ?? 0} 项测量${draftLabel ? ` · ${draftLabel}` : ''}`}</small>
        </div>
        <div className="ui2-topbar-spacer" />
        <div className="ui2-topbar-actions">
          <button className="ui2-ghost-button" aria-label="打开" onClick={() => void openProject()} disabled={busy !== null || previewActive || p3Running} title={previewActive ? '请先处理 AI 草稿预览' : '打开工程 Ctrl+O'}><FolderOpen size={16} /><span>打开</span></button>
          <button className="ui2-primary-button" aria-label="保存" onClick={() => void saveProject()} disabled={!canWrite || saving || busy !== null || (previewActive && !p4Enabled) || p3Running} title={previewActive ? (p4Enabled ? '仅保存已应用到工作副本的内容；预览中的待审项不会写入文件' : '当前为 AI 草稿预览；保存工作副本前请先处理草稿') : '保存工程 Ctrl+S'}>{saving ? <span className="ui2-mini-spinner" /> : <Save size={16} />}<span>{saving ? '保存中' : '保存'}</span></button>
          <span className="ui2-top-divider" />
          <button className="ui2-icon-button" onClick={() => void undo()} aria-label="撤销" disabled={previewActive || p3Running} title="撤销 Ctrl+Z"><Undo2 size={17} /></button>
          <button className="ui2-icon-button" onClick={() => void redo()} aria-label="重做" disabled={previewActive || p3Running} title="重做 Ctrl+Shift+Z"><Redo2 size={17} /></button>
          <span className="ui2-top-divider" />
          <button className="ui2-focus-button" aria-label={assistantCollapsed ? '恢复助手' : '专注'} aria-pressed={assistantCollapsed} onClick={() => setAssistantCollapsed(value => !value)} title={assistantCollapsed ? '恢复助手' : '专注画布'}>{assistantCollapsed ? <PanelRightOpen size={16} /> : <PanelRightClose size={16} />}<span>{assistantCollapsed ? '恢复助手' : '专注'}</span></button>
          {p5Enabled && <button className="ui2-focus-button ui2-classroom-launch" onClick={openClassroomPreflight} disabled={!sceneText} title="只读展示已应用的科学内容"><Maximize2 size={16} /><span>课堂展示</span></button>}
          <details ref={moreRef} className="ui2-more" data-open={moreOpen} onToggle={event => setMoreOpen((event.currentTarget as HTMLDetailsElement).open)}>
            <summary aria-label="更多项目操作" title="更多项目操作"><MoreHorizontal size={17} /></summary>
            <div className="ui2-more-menu" role="menu">
              <button role="menuitem" onClick={()=>{setMoreOpen(false);setLibrary(false)}}>我的课件</button>
              <button role="menuitem" onClick={()=>{setMoreOpen(false);setLibrary(true)}}>最近对话</button>
              <button role="menuitem" onClick={()=>void saveProject()} disabled={saving || p3Running}>保存课件 · Ctrl+S</button>
              {handle && <button role="menuitem" disabled={saving || p3Running} onClick={()=>void saveProject(true)}>{inside?'保存副本到我的课件':'加入我的课件'}</button>}
              <button role="menuitem" onClick={() => void newProject()} disabled={previewActive || p3Running}><Plus size={15} />新建空白项目</button>
              {unsavedChats.map(row => <button key={row.scopeId} role="menuitem" disabled={previewActive || p3Running}
                onClick={() => void newProject(row)}>继续未命名对话 · {new Date(row.updatedAt).toLocaleString()}</button>)}
              <button role="menuitem" onClick={() => void saveAs()} disabled={!handle || !canWrite || previewActive || p3Running}><Save size={15} />另存为新项目…</button>
              <button role="menuitem" onClick={() => void openClassic()}><Columns2 size={15} />在经典工作台中继续</button>
              <span className="ui2-menu-sep" />
              <button role="menuitem" onClick={() => void openNativeTab('模拟')}><Ruler size={15} />原生实验模拟（NaCl 溶解）</button>
              <button role="menuitem" onClick={() => void openNativeTab('反应')}><Plus size={15} />反应与专题实验</button>
              <button role="menuitem" onClick={() => void openNativeTab('创作')}><PencilLine size={15} />教学步骤编辑</button>
              <button role="menuitem" onClick={() => void clickNativeTitle('恢复最近编辑')}><History size={15} />恢复经典工作台最近编辑点</button>
              <button role="menuitem" onClick={() => void clickNativeTitle('导出')}><FolderOpen size={15} />导出原生 PNG</button>
              <button role="menuitem" onClick={() => void clickNativeTitle('进入课堂')}><Maximize2 size={15} />进入原生课堂全屏</button>
            </div>
          </details>
        </div>
      </header>

      {(feedback || saveFailure || readOnlyMode || forkable || recoveryNotice || pendingDraft || adoptedUndo || p4CompanionWarning || classicImportCandidate) && <div className="ui2-notice-stack" aria-live="polite">
        {feedback && <div className={`ui2-feedback ui2-feedback-${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>
          <span className="ui2-feedback-icon">{feedback.kind === 'success' ? <Check size={15} /> : feedback.kind === 'error' ? <AlertTriangle size={15} /> : <History size={15} />}</span>
          <div><strong>{feedback.text}</strong>{feedback.detail && <small>{feedback.detail}</small>}</div>
          <button onClick={() => setFeedback(null)} aria-label="关闭提示"><X size={14} /></button>
        </div>}
        {forkable && <div className="ui2-feedback ui2-feedback-info"><AlertTriangle size={15} /><div><strong>这是同源工程的独立副本，不能直接覆盖原项目。</strong><small>{reason || '请先建立独立副本；原工程及其历史不会被修改。'}</small></div><button className="ui2-banner-action" onClick={() => void forkCurrentCopy()}>建立独立副本</button></div>}
        {readOnlyMode && !forkable && <div className="ui2-feedback ui2-feedback-error"><AlertTriangle size={15} /><div><strong>工程处于只读保护</strong><small>{reason || '核心与伴层状态需要教师对账；当前不会覆盖原文件。'}</small></div><button className="ui2-banner-action" onClick={() => void openProject()}>重新打开…</button></div>}
        {recoveryNotice && <div className="ui2-feedback ui2-feedback-info"><History size={15} /><div><strong>已恢复完整保存状态</strong><small>{recoveryNotice}</small></div><button onClick={() => setRecoveryNotice(null)} aria-label="关闭恢复提示"><X size={14} /></button></div>}
        {p4CompanionWarning && <div className="ui2-feedback ui2-feedback-info"><History size={15} /><div><strong>证据/教学伴随层提示</strong><small>{p4CompanionWarning}</small></div><button onClick={() => setP4CompanionWarning(null)} aria-label="关闭伴随层提示"><X size={14} /></button></div>}
        {classicImportCandidate && <div className="ui2-feedback ui2-feedback-info" data-p6="classic-import"><History size={15} /><div><strong>另一个经典工程已带回</strong><small>当前 UI.2 工程和 AI 会话保持不变。可另开为独立工作副本，之后由 UI.2 另存，不会覆盖经典工程。</small></div><button className="ui2-banner-action" onClick={() => void continueWithClassicImport()}>作为独立副本继续</button><button className="ui2-banner-link" onClick={() => setClassicImportCandidate(null)}>保留当前工程</button></div>}
        {pendingDraft && <div className="ui2-feedback ui2-feedback-draft"><History size={15} /><div><strong>发现上次未应用的本机草稿</strong><small>自动暂存于修订 {pendingDraft.revision}{pendingDraft.recovered ? '（从上一完整版本恢复）' : ''}。草稿不会自动覆盖已保存项目。</small></div><button className="ui2-banner-action" onClick={restoreDraft}>恢复草稿</button><button className="ui2-banner-link" onClick={() => setPendingDraft(null)}>保留已保存版本</button></div>}
        {adoptedUndo && <div className="ui2-feedback ui2-feedback-success"><Check size={15} /><div><strong>已采用 AI 科学成果到工作副本 · 尚未保存文件</strong><small>AI 讲解仍是独立待审草稿，未随采用进入。{adoptedUndo ? '可在继续操作前撤销本次采用。' : ''}</small></div><button className="ui2-banner-action" onClick={undoAdoptedScience}>撤销采用</button><button className="ui2-banner-link" onClick={() => setAdoptedUndo(null)}>知道了</button></div>}
        {saveFailure && <div className="ui2-feedback ui2-feedback-error"><AlertTriangle size={15} /><div><strong>保存未完成，当前工作副本仍保留</strong><small>{saveFailure}</small></div><button className="ui2-banner-action" onClick={() => void saveProject()}>重试保存</button><button className="ui2-banner-link" onClick={()=>setLibrary(false)}>选择课件目录</button><button className="ui2-banner-link" onClick={() => void openProject()}>重新打开工程</button></div>}
      </div>}

      <div ref={canvasHost} inert={Boolean(overlayFrame)} className="ui11-science-workspace ui2-canvas-host">
        {active && <Suspense fallback={<div className="ui11-canvas-loading" role="status">正在准备原生科学工作空间…</div>}>
          <ScientificWorkbench key={canvasKey} prepared={canvasPrepared} onBack={() => void backHome()} onDocumentChange={syncScene}
            onDirtyChange={() => { /* P2 tracks saved digest; native dirty is intentionally hidden */ }} initiallyDirty={false}
            agentMeasurementRequest={agentMeasurementRequest} onAgentMeasurementOutcome={setAgentMeasurementOutcome}
            onAgentContextChange={updateActiveCanvasDetails} onProjectLifecycle={forwardedLifecycle} playback={playback} viewTool={viewTool}
            presentationLabels={p3Enabled ? canvasLabels : undefined}
            presentationCameraActions={p3Enabled ? (p4ActiveCanvas?.cameraActions ?? p3Preview?.presentation.cameraActions) : undefined}
            onPresentationCameraApplied={recordPresentationCameraApplied} reactionRuntime={reactionRuntimeRef.current ?? undefined} runtimeScopeId={agentRuntimeScopeId}
            openSavedLesson={p3Enabled && !p3Preview && !p4ActiveCanvas && savedText !== null && !dirty}
            lessonFocus={p3Enabled && !classroomSession ? p3Preview?.presentation.lessonFocus ?? standaloneLesson ?? null : undefined}
            experimentPreview={classroomSession ? null : previewExperiment ?? workingExperiment} reactionPreview={classroomSession ? null : previewReaction ?? workingReaction}
            classroomSequence={Boolean(classroomSession?.frames.length || classroomSession?.excludedSteps)}
            classroomStep={frame?.kind === 'objects' ? frame.step : undefined}
            classroomMode={Boolean(classroomSession)} classroomMeasurementIds={classroomSession && classroomMeasurementsOpen ? validMeasurementIds(classroomSession) : []}
            classroomMeasurementToolOpen={classroomMeasurementToolOpen}
            onClassroomTemporaryMeasurement={(measurement) => setClassroomTemporaryMeasurements(current => [...current, measurement])} />
        </Suspense>}
        {plotSpec&&plotDoc&&!overlayFrame&&(classroomSession||plotKey!==plotClosed?<div className="plot-overlay">
          {!classroomSession&&<button className="plot-launch" onClick={()=>closePlot(plotKey)}>返回画布</button>}
          <PlotPanel key={editor.key} initial={editor.seed} save={classroomSession||previewActive?undefined:spec=>{
            const next=readSpec([{id:'plot-main',text:JSON.stringify(spec)}])
            if(!next||JSON.stringify(next)===plotKey)return
            const updated=encodeSceneDocument({...plotDoc,revision:plotDoc.revision+1,notes:plotDoc.notes.map(n=>n.id==='plot-main'?{...n,text:JSON.stringify(spec)}:n)})
            setEcho({text:updated,key:editor.key,seed:editor.seed})
            lastSceneRef.current=updated;setSceneText(updated);setSceneKey(v=>v+1);scheduleDraft(updated)
          }}/>
        </div>:<button style={{position:'absolute',left:20,bottom:80,zIndex:10}} className="plot-launch" onClick={()=>closePlot('')}>打开图表</button>)}
        {!sceneText && !p3Preview && !p4ActiveCanvas && <div className="ui2-canvas-loading" role="status"><span className="ui2-mini-spinner" />正在读取本机科学资源…</div>}

        {p4ActiveCanvas && p4ActiveCanvas.previewActive && <div className="ui2-draft-ribbon" role="status" data-review-access="open_for_review" data-p4="true">
          <span className="ui2-draft-ribbon-mark"><Eye size={14} /></span>
          <div><strong>审核预览 · 已选 {p4ActiveCanvas.selectedCount} 项 · 尚未应用</strong><small>只预览所选草稿项；未选/受阻项不会出现；项目文件未改变</small></div>
          <span className="ui2-draft-ribbon-chip">待审预览</span>
        </div>}
        {!p4ActiveCanvas && p3Preview && <div className="ui2-draft-ribbon" role="status" data-review-access={p3Preview.reviewAccess}>
          <span className="ui2-draft-ribbon-mark"><Eye size={14} /></span>
          <div><strong>AI 草稿预览 · {p3Preview.reviewAccess === 'open_for_review' ? '待教师审核' : '正在准备中'}</strong><small>只读隔离草稿；尚未应用到工作副本，项目文件未改变</small></div>
          <span className="ui2-draft-ribbon-chip">AI 草稿</span>
        </div>}

        {!classroomSession && !previewExperiment && !previewReaction && !overlayFrame &&
          <StructureDiagram doc={diagramDoc} />}
        <div className="ui2-canvas-chips" aria-label="项目摘要">
          <button onClick={() => setObjectsOpen(value => !value)} aria-pressed={objectsOpen}><Box size={14} /><span>对象 {displayedScene?.structureCount ?? 0}</span></button>
          <button onClick={() => setInspectorOpen(value => !value)} aria-pressed={inspectorOpen}><Eye size={14} /><span>属性</span></button>
        </div>
        {displayedScene && displayedScene.measurements.length > 0 && <div className="ui2-readouts" aria-label="本机测量读数">
          {displayedScene.measurements.slice(0, 4).map(item => {
            const evidenceState = p4Enabled && !previewActive ? p4Validity[item.id] : undefined
            const invalid = Boolean(evidenceState && evidenceState.validity.state !== 'valid')
            return <div className={`ui2-readout${invalid ? ' ui2-readout-invalid' : ''}`} key={item.id} data-evidence-state={evidenceState?.validity.state ?? 'none'} title={invalid ? `${evidenceState?.validity.reasons[0] ?? '证据已失效'} · 旧值 ${item.value.toFixed(4)} ${item.unit}` : `${item.method} · ${item.value.toFixed(4)} ${item.unit}`}>
              <span className="ui2-readout-label">{item.kind === 'angle' ? '键角' : item.kind === 'dihedral' ? '二面角' : '距离'} · {item.structureTitle}</span>
              {invalid ? <><strong className="ui2-readout-invalid-label">已失效</strong><small>需重新计算 · 旧值仅历史</small></> : <><strong>{item.value.toFixed(1)}<small>{item.unit}</small></strong><small>{p4Enabled ? previewActive ? '审核预览 · 待审草稿' : evidenceState?.legacyIncomplete ? '旧测量 · 证据不完整' : '本机计算 · 有效' : '本机坐标计算'}</small></>}
            </div>
          })}
        </div>}
        <nav className="ui2-tool-dock" aria-label="科学画布工具">
          <button aria-label="选择" aria-pressed={workspaceTab === '探索'} onClick={() => void openNativeTab('探索')} title="科学画布与原生工具"><Box size={16} /><span>选择</span></button>
          <button aria-label="测量" onClick={() => { setInspectorOpen(true); void openNativeTab('探索') }} title="打开属性检查器中的本机测量"><Ruler size={16} /><span>测量</span></button>
          <button aria-label="显示" onClick={() => setInspectorOpen(value => !value)} title="打开显示与属性检查器"><Eye size={16} /><span>显示</span></button>
          <button aria-label="标注" aria-pressed={workspaceTab === '笔记'} onClick={() => void openNativeTab('笔记')} title="探究笔记与画布标注"><PencilLine size={16} /><span>标注</span></button>
          <span className="ui2-dock-divider" />
          <button className="ui2-dock-add" aria-label="添加" onClick={() => void openLibrary()} title="临时打开本机资源库"><Plus size={17} /><span>添加</span></button>
        </nav>
        <button className="ui2-focus-fab" onClick={() => setAssistantCollapsed(value => !value)} aria-label={assistantCollapsed ? '恢复 AI 助手' : '收起 AI 助手，专注画布'} title={assistantCollapsed ? '恢复 AI 助手' : '专注画布'}>{assistantCollapsed ? <PanelRightOpen size={18} /> : <PanelRightClose size={18} />}</button>
      </div>
    </section>

    <button className="ui11-resize-handle" onPointerDown={beginResize} onKeyDown={resizeByKeyboard}
      aria-label="拖动调整 AI 助手宽度" aria-orientation="vertical" aria-valuemin={320} aria-valuemax={540} aria-valuenow={assistantWidth} role="separator" tabIndex={assistantCollapsed ? -1 : 0} />

    <aside className="ui11-assistant-panel ui2-assistant-panel" aria-label="AI 教学助手" aria-hidden={assistantCollapsed} inert={assistantCollapsed}>
      <header className="ui11-assistant-head ui2-assistant-head">
        <div className="ui11-assistant-identity"><span className="ui11-assistant-mark"><i /></span><span><strong>教学助手</strong><small>科学项目协作</small></span></div>
        <div className="ui11-assistant-head-actions">
          {p5Enabled && <button className="ui11-icon-action ui2-classroom-assistant-launch" onClick={openClassroomPreflight} disabled={!sceneText} aria-label="课堂展示" title="课堂展示"><Maximize2 size={16} /></button>}
          <span className={`ui11-assistant-runtime ui11-assistant-runtime-${assistantMeta.status}`} title={assistantMeta.modelName || teachingStatusLabel(assistantMeta.status)}><i aria-hidden="true" />{assistantMeta.modelName && <strong>{assistantMeta.modelName}</strong>}<small>{teachingStatusLabel(assistantMeta.status)}</small></span>
          <details className="ui11-assistant-menu"><summary aria-label="更多助手操作" title="更多助手操作"><MoreHorizontal size={17} /></summary><div role="menu">
            <button role="menuitem" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); showModelSettings() }}>AI 模型设置</button>
            {p3Ready && !manualAssistant && p3Preview && <button role="menuitem" disabled={p3Running} onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); p3Ref.current?.manual() }}>切换到手动操作</button>}
            <button role="menuitemcheckbox" aria-checked={externalChemistryResearch} title={externalChemistryConsentNotice}
              onClick={() => {
                const next = !externalChemistryResearch
                if (writeExternalChemistryConsent(next)) setExternalChemistryResearch(next)
                else setFeedback({ kind: 'error', text: '未能保存公开化学数据库设置', detail: '本次仍按关闭处理，没有开放外部查询。' })
              }}>
              公共化学数据库查询 · {externalChemistryResearch ? '已启用' : '关闭'}
            </button>
            <button role="menuitem" onClick={() => setAssistantCollapsed(true)}>收起为专注画布</button>
          </div></details>
          <button className="ui11-icon-action" onClick={() => setAssistantCollapsed(true)} aria-label="收起 AI 助手" title="收起 AI 助手"><PanelRightClose size={17} /></button>
        </div>
      </header>
      {sceneContext && <div className="ui11-canvas-context ui2-canvas-context">
        {p3Ready && !manualAssistant && <button type="button" className="ui2-new-chat" onClick={() => p3Ref.current?.newChat()}>＋ 新对话</button>}
        <span className="ui11-context-label">当前项目</span><strong title={sceneContext.title}>{sceneContext.title || '未命名工程'}</strong>
        {sceneContext.resources.length > 0 && <small>{sceneContext.resources.slice(0, 2).join(' · ')}{sceneContext.resources.length > 2 ? ` +${sceneContext.resources.length - 2}` : ''}</small>}
      </div>}
      <div className="ui11-assistant-content ui2-assistant-content">
        {p3Ready && !manualAssistant ? (p3Bridge && scene?.projectId ? <P3AssistantPanel key={assistantSessionKey} ref={p3Ref} bridge={p3Bridge}
          identity={{ scopeId, projectId: scene.projectId, lineageId: p3LineageId }} initialGoal={assistantSessionKey === initialScope ? initialPrompt : ''} workingSceneText={sceneText}
          p4Enabled={p4Enabled} allowExternalChemistryResearch={externalChemistryResearch} ownerId={sessionId} workingCompanion={p4Enabled ? p4Companion : undefined} onP4Apply={applyP4WorkingChange} onP4CanvasState={setP4Canvas} reactionRuntime={reactionRuntimeRef.current ?? undefined} reactionRuntimeScopeId={agentRuntimeScopeId}
          onPreviewChange={preview => {
            const standalone = preview && !preview.artifacts.length ? preview.presentation.lessonFocus : undefined
            setStandaloneLesson(standalone)
            setP3Preview(standalone ? null : preview)
            if (preview && !standalone) setAdoptedUndo(null)
          }} onAdoptScience={adoptP3Science} onRunningChange={setP3Running}
          onAvailability={setP3Availability} onManualTakeover={() => setManualAssistant(true)} onOpenSettings={showModelSettings} />
          : <div className="ui11-assistant-loading" role="status">正在准备项目任务身份…</div>)
          : <>
            {p3Ready && manualAssistant && <div className="ui2-manual-return"><span>AI 已停止自动执行 · 当前为原生手动助手</span><button type="button" onClick={() => setManualAssistant(false)}>返回 AI 任务面板</button></div>}
            <Suspense fallback={<div className="ui11-assistant-loading" role="status">正在载入本地助手…</div>}>
              <NativeWorkspace key={assistantSessionKey} inline initialPrompt={p3Ready && manualAssistant ? '' : initialPrompt} playback={playback} viewTool={viewTool} sceneContext={active ? sceneContext : undefined}
                conversationScope={scopeId}
                onTextOnlyChange={() => { /* P2 never hides the scientific canvas for a chat-first state. */ }} onAssistantMeta={setAssistantMeta}
                onSceneOpen={acceptScene} onMeasurementRequest={requestMeasurement} measurementOutcome={agentMeasurementOutcome}
                projectLifecycle={projectLifecycle} openClassic={path => onOpenClassic(path, sceneText)} />
            </Suspense>
          </>}
      </div>
    </aside>
    {assistantCollapsed && <button className="ui11-reopen-assistant ui2-reopen-assistant" onClick={() => setAssistantCollapsed(false)} aria-label="重新展开 AI 助手"><PanelRightOpen size={16} /><span>AI 助手</span></button>}
    {classroomPreflight && !classroomSession && <P5ClassroomPreflight projection={classroomPreflight} dirty={dirty} blockedReason={classroomBlockedReason} onCancel={() => setClassroomPreflight(null)} onEnter={() => void enterClassroom()} />}
    {classroomSession && overlayFrame && <section className="ui2-p5-sequence" aria-label="课堂教学步骤">
      <Suspense fallback={<p role="status">正在载入本地教学素材…</p>}>
        <P5SequenceStage key={frameIndex} frame={overlayFrame} text={classroomSession.sceneText} />
      </Suspense>
    </section>}
    {classroomSession && <P5ClassroomControls projection={classroomSession} frameIndex={frameIndex}
      onFrameChange={index => { setClassroomMeasurementToolOpen(false); setClassroomTeachingOpen(false); setFrameIndex(index) }} showMeasurements={classroomMeasurementsOpen} showTeaching={classroomTeachingOpen}
      measurementToolOpen={classroomMeasurementToolOpen} temporaryMeasurements={classroomTemporaryMeasurements}
      onToggleMeasurements={() => setClassroomMeasurementsOpen(value => !value)} onToggleTeaching={() => setClassroomTeachingOpen(value => !value)}
      onToggleMeasurementTool={() => setClassroomMeasurementToolOpen(value => !value)} onExit={() => void exitClassroom()} />}
  </main>
    <dialog className="mc-lessons" style={{height:'auto',width:400}} ref={exitDialog}>
      <strong>关闭前保存当前课件？</strong>
      {saveFailure && <p role="alert">{saveFailure}</p>}
      <section><button disabled={saving || p3Running} onClick={async()=>{if(await saveProject()){closing.current=true;window.close()}}}>保存并关闭</button>
      <button disabled={saving} onClick={async()=>{await controllerRef.current?.flushBeforeClose();closing.current=true;window.close()}}>不保存关闭</button>
      <button onClick={()=>exitDialog.current?.close()}>取消</button></section>
    </dialog>
    {library !== undefined && <LessonLibrary conversations={library} activeScope={scopeId} open={openProject} close={()=>setLibrary(undefined)}/>}

    <dialog ref={settingsDialog} className="ui2-model-settings" aria-label="AI 模型设置" onClose={() => setSettingsOpen(false)}>
      <header><strong>AI 模型设置</strong><button type="button" onClick={() => settingsDialog.current?.close()}>关闭设置</button></header>
      {settingsOpen && <Suspense fallback={<p>正在读取设置…</p>}><AiSettingsPanel /></Suspense>}
    </dialog>
  </>
}

function decodeSceneDocumentSafe(text: string) {
  try { return decodeSceneDocument(text) } catch { return null }
}

function canonicalProjectText(text: string) {
  try { return encodeSceneDocument(decodeSceneDocument(text)) } catch { return text }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作未完成，请重试。'
}
