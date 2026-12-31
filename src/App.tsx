import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { LessonTemplate } from './schema/lessonSchema'
import { templateById } from './data/templates'
import { LibraryPage } from './components/LibraryPage'
import { StudioPage } from './components/StudioPage'
import { CreateStructureWizard } from './components/CreateStructureWizard'
import { StudentLab } from './components/StudentLab'
import { TeacherTaskEditor } from './components/TeacherTaskEditor'
import { CatalogPage } from './catalog/components/CatalogPage'
import './ui1/ui11-layout.css'
import './ui2/shell/ui2-p2.css'
import './ui1/workbench-polish.css'
import './ui1/classic-details.css'
import { Library, Boxes, FlaskConical, Cuboid } from 'lucide-react'
import { isUi2P2Enabled, isUi2P3Enabled, isUi2P4Enabled, isUi2P5Enabled, isUi2P6Enabled, isUi2P6ClassicShellEnabled } from './ui2/shell/featureFlag'
import { ui2P1Bridge, type Ui2P1ProjectResult, type Ui2RecentProject } from './ui2/shell/p1Bridge'

const ReactionCenter = lazy(() => import('./reactions/ui/ReactionCenter').then((module) => ({ default: module.ReactionCenter })))
const ScientificWorkbench = lazy(() => import('./scene/ui/ScientificWorkbench').then((module) => ({ default: module.ScientificWorkbench })))
const WorkbenchPage = lazy(() => import('./workbench/WorkbenchPage').then((module) => ({ default: module.WorkbenchPage })))

function templateFromLocation(): LessonTemplate | null {
  const match = window.location.hash.match(/^#\/lesson\/(.+)$/)
  return match?.[1] ? templateById.get(match[1]) ?? null : null
}

const AiSettingsPanel = lazy(() => import('./scene/ai/OptionalAi').then(m => ({ default: m.AiSettingsPanel })))
const UI1Home = lazy(() => import('./ui1/UI1Home'))
const UI11TaskWorkspace = lazy(() => import('./ui1/UI11TaskWorkspace').then(module => ({ default: module.UI11TaskWorkspace })))
const UI2ProjectWorkspace = lazy(() => import('./ui2/shell/UI2ProjectWorkspace').then(module => ({ default: module.UI2ProjectWorkspace })))

type Surface = 'home' | 'task' | 'classic' | 'ui2'

export default function App() {
  const p2Enabled = isUi2P2Enabled()
  const p3Enabled = p2Enabled && isUi2P3Enabled()
  const p4Enabled = p3Enabled && isUi2P4Enabled()
  const p5Enabled = p4Enabled && isUi2P5Enabled()
  const p6Enabled = p2Enabled && isUi2P6Enabled()
  const p6ClassicShellEnabled = p2Enabled && isUi2P6ClassicShellEnabled()
  const directRoute = window.location.hash.length > 1
  const directUi2 = p2Enabled && window.location.hash === '#/ui2'
  const [surface, setSurface] = useState<Surface>(directUi2 ? 'ui2' : directRoute ? 'classic' : 'home')
  const [classicLoaded, setClassicLoaded] = useState(directRoute && !directUi2)
  const [classicPath, setClassicPath] = useState(() => window.location.hash)
  const [initialPrompt, setInitialPrompt] = useState('')
  const [prepared, setPrepared] = useState<string>()
  const [resumeScene, setResumeScene] = useState(false)
  const [returnToTask, setReturnToTask] = useState(false)
  const [classicReturn, setClassicReturn] = useState<{ id: number; document?: string } | null>(null)
  const classicReturnId = useRef(0)
  const classicSnapshotReader = useRef<(() => string) | null>(null)
  const registerClassicSnapshotReader = useCallback((reader: (() => string) | null) => { classicSnapshotReader.current = reader }, [])
  const [taskLoaded, setTaskLoaded] = useState(false)
  const [taskKey, setTaskKey] = useState(0)
  const [ui2Project, setUi2Project] = useState<Ui2P1ProjectResult | null>(null)
  const [recentProjects, setRecentProjects] = useState<Ui2RecentProject[]>([])

  useEffect(() => {
    if (surface !== 'classic') return
    const onHashChange = () => setClassicPath(window.location.hash)
    onHashChange()
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [surface])

  const openUi2 = (prompt = '', project: Ui2P1ProjectResult | null = null) => {
    setReturnToTask(false)
    setInitialPrompt(prompt)
    setUi2Project(project)
    setTaskKey(value => value + 1)
    if (window.location.hash !== '#/ui2') window.location.hash = '#/ui2'
    setSurface('ui2')
  }
  const openTask = (prompt: string, preservePrepared = false) => {
    if (p2Enabled) { openUi2(prompt); return }
    setReturnToTask(false)
    if (!preservePrepared) setPrepared(undefined)
    setInitialPrompt(prompt)
    setTaskLoaded(true)
    setTaskKey(value => value + 1)
    setSurface('task')
  }
  const openAssistant = (prompt = '') => openTask(prompt, true)
  const openClassic = (path = '', currentDocument?: string, fromTask = false) => {
    setReturnToTask(fromTask)
    setPrepared(currentDocument)
    window.location.hash = path
    setClassicLoaded(true)
    setSurface('classic')
  }
  const homeSettings = useRef<HTMLDialogElement>(null)
  const [showSettings, setShowSettings] = useState(false)
  const openAiSettings = () => {
    if (p2Enabled) {
      setShowSettings(true)
      homeSettings.current?.showModal()
      return
    }
    setResumeScene(false)
    openClassic('#/scene/ai-settings')
  }
  const openScience = (document: string) => {
    setReturnToTask(false)
    setPrepared(document)
    setResumeScene(true)
    window.location.hash = '#/scene'
    setClassicLoaded(true)
    setSurface('classic')
  }
  useEffect(() => {
    if (surface !== 'home' || !p2Enabled) return
    let cancelled = false
    const bridge = ui2P1Bridge()
    if (!bridge) return
    bridge.listRecentProjects().then((result) => { if (!cancelled) setRecentProjects(result.projects) }).catch(() => { if (!cancelled) setRecentProjects([]) })
    return () => { cancelled = true }
  }, [p2Enabled, surface, taskKey])
  const resumeRecent = async (index: number) => {
    const bridge = ui2P1Bridge()
    if (!bridge) return
    try {
      const result = await bridge.openRecentProject(index)
      if (result) openUi2('', result)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : '无法打开最近项目。')
    }
  }
  return <div className="ui1-app-root">
    {p2Enabled && surface === 'home' && <dialog ref={homeSettings} className="ui2-model-settings" aria-label="AI 模型设置" onClose={() => setShowSettings(false)}>
      <header><strong>AI 模型设置</strong><button type="button" onClick={() => homeSettings.current?.close()}>关闭设置</button></header>
      {showSettings && <Suspense fallback={<p>正在读取设置…</p>}><AiSettingsPanel /></Suspense>}
    </dialog>}
    {surface === 'home' && <Suspense fallback={<div className="ui1-loading">Microchem 正在准备本地资源…</div>}>
      <UI1Home onLibraryOpen={p2Enabled ? async id => {
        if (id.startsWith('unsaved-')) {
          const draft = (await ui2P1Bridge()?.unsavedChats?.())?.find(row=>row.scopeId===id)
          if (!draft) throw new Error('对话已迁移，请重新打开课件库。')
          const {createSceneDocument,encodeSceneDocument} = await import('./scene/core')
          openUi2('', {handle:null,reason:null,scopeId:id,state:'unsaved',projectId:draft.projectId,
            coreText:encodeSceneDocument({...createSceneDocument(),id:draft.projectId}),coreDigest:null,
            title:'未命名工程',revision:0,lineageId:null,companion:null,readOnly:false,writable:true,forkable:false,recovery:[]})
          return
        }
        const result = await ui2P1Bridge()?.library?.('open', id) as Ui2P1ProjectResult | undefined
        if (result) openUi2('', result)
      } : undefined} onOpenAssistant={openAssistant} onOpenSettings={openAiSettings} onOpenClassic={() => openClassic()} onOpenScience={openScience} onStartTask={openTask}
        removeRecent={index=>void ui2P1Bridge()?.library?.('removeRecent',String(index),recentProjects[index]?.lastOpenedAt).then(rows=>setRecentProjects(rows as Ui2RecentProject[])).catch(()=>{})}
        recentProjects={p2Enabled ? recentProjects : []} onResumeRecent={p2Enabled ? resumeRecent : undefined} />
    </Suspense>}
    {p2Enabled && (surface === 'ui2' || (p6Enabled && surface === 'classic' && returnToTask)) && <div className="ui1-ui2-route-host" style={{ display: surface === 'ui2' ? 'contents' : 'none' }} aria-hidden={surface !== 'ui2'}>
      <Suspense fallback={<div className="ui1-loading">正在准备 UI.2 科学工作区…</div>}>
      <UI2ProjectWorkspace key={taskKey} active={surface === 'ui2'} initialPrompt={initialPrompt} initialProject={ui2Project} classicReturn={classicReturn} p3Enabled={p3Enabled} p4Enabled={p4Enabled} p5Enabled={p5Enabled}
        onBackHome={() => { setUi2Project(null); setInitialPrompt(''); setSurface('home'); window.history.replaceState(null, '', window.location.pathname + window.location.search) }}
        onOpenClassic={(path, currentDocument) => {
          setClassicReturn(null)
          setPrepared(currentDocument)
          if (currentDocument) setResumeScene(true)
          openClassic(path, currentDocument, true)
        }} />
      </Suspense>
    </div>}
    {taskLoaded && <div className="ui11-task-host" style={{ display: surface === 'task' ? 'block' : 'none' }}>
      <Suspense fallback={<div className="ui1-loading">正在准备科学工作空间…</div>}>
      <UI11TaskWorkspace key={taskKey} active={surface === 'task'} initialPrompt={initialPrompt} prepared={prepared} onPreparedChange={setPrepared}
        onBackHome={() => setSurface('home')} onOpenClassic={(path, currentDocument) => {
          setPrepared(currentDocument)
          if (currentDocument) setResumeScene(true)
          openClassic(path, currentDocument, true)
        }} />
      </Suspense>
    </div>}
    {surface === 'classic' && classicLoaded && <div className={`ui1-full-surface ui1-classic-shell ui1-ui11${p6ClassicShellEnabled && returnToTask ? ' ui1-p6-classic-shell' : ''}`}>
      <header className="ui1-classic-bar">
        <button className="ui1-classic-brand" onClick={() => { if (/^#\/scene(?:\/(?:recover|ai-settings))?$/.test(window.location.hash)) setResumeScene(true); setPrepared(undefined); setSurface('home') }} aria-label="返回 Microchem 首页">
          <span className="ui1-brand-mark"><span /></span><span>Microchem</span>
        </button>
        <span className="ui1-classic-divider" />
        <strong>经典工作台</strong>
        <nav aria-label="专业工作台快捷入口">
          <button aria-current={classicPath === '' ? 'page' : undefined} onClick={() => { window.location.hash = ''; }}><Library size={16} aria-hidden />资源</button>
          <button aria-current={classicPath.startsWith('#/catalog') || classicPath.startsWith('#/workbench') ? 'page' : undefined} onClick={() => { window.location.hash = '#/catalog'; }}><Boxes size={16} aria-hidden />分子与晶体</button>
          <button aria-current={classicPath.startsWith('#/reactions') ? 'page' : undefined} onClick={() => { window.location.hash = '#/reactions'; }}><FlaskConical size={16} aria-hidden />实验与反应</button>
          <button aria-current={classicPath.startsWith('#/scene') ? 'page' : undefined} onClick={() => { setResumeScene(Boolean(prepared) || resumeScene); window.location.hash = '#/scene'; }}><Cuboid size={16} aria-hidden />科学工作台</button>
        </nav>
        <button className="ui1-classic-ai" onClick={() => {
          if (returnToTask) {
            let returnedDocument = prepared
            if (p6Enabled) {
              try { returnedDocument = classicSnapshotReader.current?.() ?? prepared }
              catch { window.alert('无法安全读取当前科学画布状态。请先在经典工作台保存工程，当前 AI 工作区未打开。'); return }
            }
            window.location.hash = p6Enabled ? '#/ui2' : ''
            setResumeScene(false)
            if (p6Enabled) {
              setPrepared(returnedDocument)
              setClassicReturn({ id: ++classicReturnId.current, document: returnedDocument })
              classicSnapshotReader.current = null
            }
            setSurface(p2Enabled ? 'ui2' : 'task')
            return
          }
          openAssistant(initialPrompt)
        }}>{returnToTask ? '返回当前任务' : '回到 AI 对话'}</button>
      </header>
      <div className="ui1-classic-content"><Classic prepared={prepared} resumeScene={resumeScene} onDocumentChange={setPrepared} onSnapshotReaderChange={registerClassicSnapshotReader} /></div>
    </div>}
  </div>
}

function Classic({ prepared, resumeScene, onDocumentChange, onSnapshotReaderChange }: { prepared?: string; resumeScene: boolean; onDocumentChange: (value: string) => void; onSnapshotReaderChange: (reader: (() => string) | null) => void }) {
  const preparedSeed = useRef(prepared && window.location.hash === '#/scene' ? prepared : undefined)
  const [sceneRecovery, setSceneRecovery] = useState(resumeScene)
  const [reactionRoute, setReactionRoute] = useState(() => window.location.hash.match(/^#\/reactions(?:\/(textbooks|jiangsu))?$/))
  const [activeTemplate, setActiveTemplate] = useState<LessonTemplate | null>(() => templateFromLocation())
  const [creating, setCreating] = useState(() => window.location.hash === '#/create')
  const [studentLab, setStudentLab] = useState(() => window.location.hash === '#/student')
  const [teacherTasks, setTeacherTasks] = useState(() => window.location.hash === '#/teacher-tasks')
  const [catalog, setCatalog] = useState(() => window.location.hash.startsWith('#/catalog'))
  const [settingsRoute, setSettingsRoute] = useState(window.location.hash === '#/scene/ai-settings')
  const [scientific, setScientific] = useState(() => /^#\/scene(?:\/(?:recover|ai-settings))?$/.test(window.location.hash))
  const [workbench, setWorkbench] = useState(() => window.location.hash.startsWith('#/workbench'))
  const useSeed = Boolean(preparedSeed.current)
  useEffect(() => {
    const onHashChange = () => {
      if (!/^#\/scene(?:\/(?:recover|ai-settings))?$/.test(window.location.hash)) preparedSeed.current = undefined
      setReactionRoute(window.location.hash.match(/^#\/reactions(?:\/(textbooks|jiangsu))?$/))
      setSettingsRoute(window.location.hash === '#/scene/ai-settings')
      setScientific(/^#\/scene(?:\/(?:recover|ai-settings))?$/.test(window.location.hash))
      setCreating(window.location.hash === '#/create')
      setStudentLab(window.location.hash === '#/student')
      setTeacherTasks(window.location.hash === '#/teacher-tasks')
      setCatalog(window.location.hash.startsWith('#/catalog'))
      setWorkbench(window.location.hash.startsWith('#/workbench'))
      setActiveTemplate(templateFromLocation())
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  const open = (template: LessonTemplate) => { window.location.hash = `#/lesson/${template.id}`; setCreating(false); setActiveTemplate(template); window.scrollTo(0, 0) }
  const back = () => { if (/^#\/scene(?:\/(?:recover|ai-settings))?$/.test(window.location.hash)) setSceneRecovery(true); window.location.hash = ''; setReactionRoute(null); setScientific(false); setCreating(false); setStudentLab(false); setTeacherTasks(false); setCatalog(false); setWorkbench(false); setActiveTemplate(null) }
  const create = () => { window.location.hash = '#/create'; setCreating(true); setActiveTemplate(null); window.scrollTo(0, 0) }
  const openStudentLab = () => { window.location.hash = '#/student'; setStudentLab(true); setTeacherTasks(false); setCreating(false); setActiveTemplate(null); window.scrollTo(0, 0) }
  const openTeacherTasks = () => { window.location.hash = '#/teacher-tasks'; setTeacherTasks(true); setStudentLab(false); setCreating(false); setActiveTemplate(null); window.scrollTo(0, 0) }
  const openCatalog = () => { window.location.hash = '#/catalog'; setCatalog(true); setTeacherTasks(false); setStudentLab(false); setCreating(false); setActiveTemplate(null); window.scrollTo(0, 0) }
  const openWorkbench = () => { window.location.hash = '#/workbench'; setWorkbench(true); setCatalog(false); setTeacherTasks(false); setStudentLab(false); setCreating(false); setActiveTemplate(null); window.scrollTo(0, 0) }
  if (reactionRoute) return <Suspense fallback={<main className="route-loading">正在装载反应工作台…</main>}>
    <ReactionCenter key={reactionRoute[0]} initialView={reactionRoute[1] as 'textbooks' | 'jiangsu' | undefined} onBack={back} />
  </Suspense>
  if (scientific && settingsRoute) return <Suspense fallback={<p>正在读取设置…</p>}><AiSettingsPanel /></Suspense>
  if (scientific) return <Suspense fallback={<main className="route-loading">正在装载科学工作台…</main>}><ScientificWorkbench key={window.location.hash} onBack={back} prepared={useSeed ? prepared : undefined} onDocumentChange={onDocumentChange} onSnapshotReaderChange={onSnapshotReaderChange} startWithRecovery={!useSeed && (sceneRecovery || window.location.hash === '#/scene/recover')} /></Suspense>
  if (workbench) return <Suspense fallback={<main className="route-loading">正在装载结构认知工作台…</main>}><WorkbenchPage onBack={back} /></Suspense>
  if (catalog) return <CatalogPage onBack={back} />
  if (studentLab) return <StudentLab onBack={back} />
  if (teacherTasks) return <TeacherTaskEditor onBack={back} />
  if (creating) return <CreateStructureWizard onBack={back} onOpenLesson={open} />
  return activeTemplate ? <StudioPage template={activeTemplate} onBack={back} /> : <LibraryPage onOpen={open} onCreate={create} onStudentLab={openStudentLab} onTeacherTasks={openTeacherTasks} onCatalog={openCatalog} onWorkbench={openWorkbench} onScientific={(restore) => { setSceneRecovery(!!restore); window.location.hash = restore ? '#/scene/recover' : '#/scene'; setScientific(true); window.scrollTo(0, 0) }} />
}
