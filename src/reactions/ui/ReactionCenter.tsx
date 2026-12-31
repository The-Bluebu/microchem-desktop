import {tabs} from './reactionTabs'
import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Play, Bookmark, BookOpen, Columns2, FlaskConical, FolderOpen, Plus, Redo2, Save, Search, Undo2 } from 'lucide-react'
import { downloadBlob } from '../../export/exportUtils'
import {
  createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument, executeSceneCommands,
  MAX_PROJECT_BYTES, redoScene, undoScene, type SceneExperimentClip, type SceneReactionClip,
} from '../../scene/core'
import { authoredScene, checkUserEquation } from '../data/custom'
import type { Flagship } from '../data/flagships'
import { playableScenes } from '../data/playable-scenes'
import { validateReaction, type CurriculumScope, type ReactionModelKind, type ReactionRecord } from '../core'
import { referenceReactions, candidateReactions } from '../data/library'
import type { Experiment } from '../expansion/ExpansionWorkbench'
import { isSavableExperiment, readCheckpoint } from '../expansion/experimentCheckpoint'
import { CurriculumPanel } from './CurriculumPanel'
import { ReactionPlayer } from './ReactionPlayer'
import type { ReactionPlaybackRuntime } from '../agent/runtime'
import { equationText } from './equationText'
import { teacherReviewText } from './reviewText'
import { matchesReactionQuery } from './reactionSearch'
import './reaction.css'

const ChartPanel = lazy(() => import('../charts/ChemistryChartPanel').then((module) => ({ default: module.ChemistryChartPanel })))
const AiPanel = lazy(() => import('./ReactionAgentPanel').then((module) => ({ default: module.ReactionAgentPanel })))
const ReactionReviewQueue = lazy(() => import('./ReactionReviewQueue'))
const ReactionNetwork = lazy(() => import('../network/ReactionNetwork'))
const ElementsWorkbench = lazy(() => import('../elements/ElementsWorkbench'))
const ThermalWorkbench = lazy(() => import('../thermal/ThermalWorkbench'))
const ExpansionWorkbench = lazy(() => import('../expansion/ExpansionWorkbench'))

type View = keyof typeof tabs
const categories = {
  'ferrous-hydroxide-oxidation': '氧化还原与限量试剂',
  'acidic-permanganate-iron': '酸性氧化还原计量',
  'ethanol-to-ethanal': '有机官能团氧化',
  'acetic-acid-dilution': '稀释与共同离子',
  'phosphate-titration': '多元酸滴定',
  'ester-addition': '酯化与水解平衡',
  'ammonia-buffer-dosing': '酸碱缓冲',
  'weak-acid-titration': '弱酸强碱滴定',
  'limewater-carbon-sweep': '投碳与固相平衡',
  'iron-copper-displacement': '铁铜置换', 'copper-silver-cell-net': '铜银置换',
  'aniline-dilution': '极稀溶液', 'methylamine-acid': '弱碱滴定', 'dimethylamine-salt': '共同离子',
  'nacl-hydration': '溶解与水合',
  'aluminum-amphoteric-sweep': '两性氢氧化物',
  precipitation: '沉淀', neutralization: '中和', 'iron-redox': '氧化还原',
  'bond-mapping': '有机键变化', 'water-mapping': '原子守恒', galvanic: '电化学', equilibrium: '理想平衡',
  'ammonia-equilibrium': '合成氨平衡', 'calcite-mass': '热分解与质量守恒', 'silver-exchange': '固液转化', 'barium-sulfate-phase': '离子积与沉淀', 'fluorite-phase': '有限溶解与共同离子', 'alkaline-zinc-manganese-carrier': '碱性电池分账',
} as Record<string, string>
const modelTypes: Record<ReactionModelKind, string> = {
  stoichiometry: '反应计量', particle_illustration: '粒子示意', bond_mapping: '有机键变化', electrochemical: '电化学',
  equilibrium: '平衡', kinetics: '动力学', verified_mechanism: '已有依据的机理',
}
const curriculumScopes: Record<CurriculumScope, string> = {
  classroom_core: '课堂核心', jiangsu_context: '江苏情境', advanced_reference: '拓展参考',
}

const favoriteKey = 'microchem:reaction-favorites:v1'
const pageSize = 24

const referenceExperiments: Readonly<Record<string, Experiment | undefined>> = {
  'rx-reviewed-diamminesilver-formation': 'silverComplexation',
  'rx-reviewed-dichloridoargentate-formation': 'silverComplexation',
  'rx-reviewed-iron-iii-iodide-water': 'ironRedoxCycle',
  'rx-reviewed-ammonium-hydrolysis': 'ammoniaBuffer',
  'rx-reviewed-proton-transfer-phosphoric-acid': 'phosphate',
  'rx-reviewed-proton-transfer-dihydrogen-phosphate': 'phosphate',
  'rx-reviewed-proton-transfer-hydrogen-phosphate': 'phosphate',
  'rx-reviewed-carbon-dioxide-methanation': 'gasCompetition',
  'rx-reviewed-water-gas-shift': 'gasCompetition',
  'rx-reviewed-sulfur-dioxide-oxygen-equilibrium': 'sulfurCatalysis',
  'rx-reviewed-hydrogen-sulfite-ionization': 'sulfurAqueous',
  'rx-reviewed-proton-transfer-hypochlorous-acid': 'hypochlorousAcid',
  'rx-reviewed-thermochemical-barium-sulfate-from-elements': 'formationEnthalpy',
  'rx-reviewed-iron-corrosion-oxygen-ledger': 'ironCorrosion',
  'rx-reviewed-zinc-sacrificial-oxygen-ledger': 'ironCorrosion',
  'rx-reviewed-copper-nitric-oxide-ionic': 'copperNitrate',
  'rx-reviewed-copper-nitrogen-dioxide-ionic': 'copperNitrate',
  'rx-reviewed-sn2-bromobutane-inversion': 'organicPathways',
  'rx-reviewed-e2-bromobutane-but-2-ene': 'organicPathways',
  'rx-reviewed-ethyl-acetate-fischer': 'esterEquilibrium',
  'rx-reviewed-sodium-peroxide-hydrolysis': 'sodiumPeroxide',
  'rx-reviewed-hydrogen-peroxide-decomposition': 'sodiumPeroxide',
}

function favoritesFromDisk() {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(favoriteKey) || '[]')
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch { return [] }
}

function matchesFilters(record: ReactionRecord, query: string, scope: string, topic?: string) {
  return (!scope || record.scope === scope) && (!topic || record.topics?.includes(topic)) && matchesReactionQuery(record, query)
}

export function recordForClip(clip: SceneReactionClip): Flagship | undefined {
  if (clip.reactionId.startsWith('rx-net-')) {
    if (clip.reactionRevision !== 1 || !clip.equation) return undefined
    return authoredScene(clip.equation, clip.title, clip.reactionId)
  }
  if (clip.equation && clip.reactionId === 'rx-user-equation') return checkUserEquation(clip.equation, clip.title, false)
  const flagship = playableScenes.find((item) => item.reaction.id === clip.reactionId)
  return flagship?.reaction.revision === clip.reactionRevision ? flagship : undefined
}

interface Props {
  playbackId?: string
  secondaryPlaybackId?: string
  startScene?: Flagship
  startClip?: SceneReactionClip
  secondaryClip?: SceneReactionClip
  experimentDraft?: SceneExperimentClip
  startExperiment?: Experiment
  initialView?: View
  onBack?: () => void
  hostClips?: SceneReactionClip[]
  hostExperimentClips?: SceneExperimentClip[]
  onAttach?: (clip: SceneReactionClip) => void
  onDetach?: (id: string) => void
  onAttachExperiment?: (clip: SceneExperimentClip) => void
  onDetachExperiment?: (id: string) => void
  readOnly?: boolean
  runtime?: ReactionPlaybackRuntime
  runtimeScopeId?: string
}

interface Selected { flagship: Flagship; clip?: SceneReactionClip }

export function ReactionCenter({ playbackId, secondaryPlaybackId, startScene, startClip, secondaryClip, experimentDraft, startExperiment, initialView, onBack, hostClips, hostExperimentClips, onAttach, onDetach,
  onAttachExperiment, onDetachExperiment, readOnly = false, runtime, runtimeScopeId }: Props) {
  const [view, setView] = useState<View>(startExperiment ? 'experiments' : initialView || 'library')
  const [initialExperiment, setInitialExperiment] = useState<Experiment | undefined>(startExperiment)
  const [openExperiment, setOpenExperiment] = useState<SceneExperimentClip|undefined>(experimentDraft)
  const [history, setHistory] = useState(() => createSceneHistory(createSceneDocument('反应教学工程')))
  const [aiOpen, setAiOpen] = useState(false)
  const [aiMounted, setAiMounted] = useState(false)
  const [current, setCurrent] = useState<Selected | null>(() => {
    const clip = startClip ?? hostClips?.find(item => item.reactionId === (playbackId ?? startScene?.reaction.id))
    let flagship = playableScenes.find(item=>item.reaction.id===playbackId) ?? startScene
    if (clip && clip.reactionId === playbackId && playbackId.startsWith('rx-net-')) {
      try { flagship = recordForClip(clip) } catch { return null }
    }
    return flagship ? {flagship,clip} : null
  })
  const [secondary, setSecondary] = useState<Selected | null>(() => {
    const flagship = playableScenes.find(item => item.reaction.id === secondaryPlaybackId)
    const clip = secondaryClip ?? hostClips?.find(item => item.reactionId === secondaryPlaybackId)
    return flagship ? { flagship, clip } : null
  })
  const [compare, setCompare] = useState(Boolean(secondaryPlaybackId))
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [scope, setScope] = useState('')
  const [topic, setTopic] = useState<{ id: string; title: string } | null>(null)
  const [favorites, setFavorites] = useState(favoritesFromDisk)
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [includeCandidates, setIncludeCandidates] = useState(false)
  const [limit, setLimit] = useState(pageSize)
  const [referenceLimit, setReferenceLimit] = useState(pageSize)
  const [checkedCandidate, setCheckedCandidate] = useState<ReactionRecord | null>(null)
  const [equation, setEquation] = useState('')
  const [title, setTitle] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [handle, setHandle] = useState<string>()
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement | null>(null)
  const clips = hostClips || history.document.reactionClips || []
  const experimentClips = hostExperimentClips || history.document.experimentClips || []
  const { references, candidates, rows } = useMemo(() => {
    const model = kind.startsWith('model:') ? kind.slice(6) : undefined
    const accepts = (record: ReactionRecord) => (!model || record.modelKind === model) && matchesFilters(record, query, scope, topic?.id)
    const showReferences = (!kind || model) && !onlyFavorites
    return {
      references: showReferences ? referenceReactions.filter(accepts) : [],
      candidates: showReferences && includeCandidates ? candidateReactions.filter(accepts) : [],
      rows: playableScenes.filter(({ reaction, kind: sceneKind }) => (!kind || model || kind === sceneKind)
        && (!onlyFavorites || favorites.includes(reaction.id)) && accepts(reaction)),
    }
  }, [query, kind, scope, topic, favorites, onlyFavorites, includeCandidates])

  function resetListing() {
    setLimit(pageSize)
    setReferenceLimit(pageSize)
  }

  function setMode(mode: View, experiment?: Experiment) {
    setView(mode)
    setInitialExperiment(experiment)
    setOpenExperiment(undefined)
    setCurrent(null)
    setCompare(false)
    setSecondary(null)
    setCheckedCandidate(null)
    setStatus('')
    setError('')
  }

  function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter((candidate) => candidate !== id) : [...favorites, id]
    setFavorites(next)
    try { localStorage.setItem(favoriteKey, JSON.stringify(next)) }
    catch { setError('当前会话可使用收藏，本机存储暂不可写。') }
  }

  function addClip(clip: SceneReactionClip, side: 'primary' | 'secondary' = 'primary') {
    if (readOnly) { setError('课堂展示为只读状态；退出展示后才能保存反应场景。'); return }
    if (onAttach) onAttach(clip)
    else setHistory((previous) => executeSceneCommands(previous, [{ type: 'reaction.upsert', clip }]))
    const select = side === 'primary' ? setCurrent : setSecondary
    select((previous) => previous && { ...previous, clip })
    setStatus('场景已加入课件。')
  }

  function openClip(clip: SceneReactionClip) {
    try {
      const flagship = recordForClip(clip)
      if (!flagship) throw new Error('当前版本缺少此反应或其对应修订。已保留工程中的场景参数。')
      setCurrent({ flagship, clip })
      setSecondary(null)
      setCompare(false)
      setError('')
    } catch (failure) { setError(failure instanceof Error ? failure.message : '这个反应场景暂不可读。') }
  }

  function saveExperiment(clip: SceneExperimentClip) {
    if (readOnly) { setError('课堂展示为只读状态；退出展示后才能保存实验。'); return }
    setError('')
    try {
      if (onAttachExperiment) onAttachExperiment(clip)
      else setHistory(executeSceneCommands(history, [{ type: 'experiment.upsert', clip }]))
      setOpenExperiment(clip)
      setStatus('实验参数和进度已保存到课件。')
    } catch (failure) {
      setStatus('')
      setError(failure instanceof Error ? failure.message : '无法保存实验。')
    }
  }

  function replayExperiment(clip: SceneExperimentClip) {
    try {
      if (!isSavableExperiment(clip.modelId)) throw new Error('此版本缺少对应实验。工程中的实验数据已保留。')
      readCheckpoint(clip.modelId, clip)
      setMode('experiments', clip.modelId)
      setOpenExperiment(clip)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法恢复实验。')
    }
  }

  function removeExperiment(id: string) {
    if (readOnly) { setError('课堂展示为只读状态；退出展示后才能修改已存实验。'); return }
    if (onDetachExperiment) onDetachExperiment(id)
    else setHistory(executeSceneCommands(history, [{ type: 'experiment.remove', id }]))
    setError('')
  }

  function openLibraryScene(id: string) {
    const flagship = playableScenes.find((item) => item.reaction.id === id)
    if (!flagship) { setError('此条反应暂无可播放场景。'); return }
    setError('')
    setStatus('')
    setCurrent({ flagship })
  }

  function restore(text: string, nextHandle?: string) {
    const document = decodeSceneDocument(text)
    setHistory(createSceneHistory(document))
    setHandle(nextHandle)
    setMode('drafts')
    setStatus('已打开课件。')
  }

  async function open() {
    setError('')
    if (!window.microchemProject) { file.current?.click(); return }
    try {
      setBusy(true)
      if (window.microchemProject.openTracked) {
        const opened = await window.microchemProject.openTracked()
        if (opened) restore(opened.text, opened.handle)
      } else {
        const contents = await window.microchemProject.open()
        if (contents) restore(contents)
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法读取课件。') }
    finally { setBusy(false) }
  }

  async function save(asCopy = false) {
    setError('')
    try {
      setBusy(true)
      const text = encodeSceneDocument(history.document)
      if (window.microchemProject?.saveTracked) {
        const saved = await window.microchemProject.saveTracked(text, asCopy ? undefined : handle)
        if (!saved) return
        setHandle(saved)
      } else if (window.microchemProject) {
        if (!await window.microchemProject.save(text)) return
      } else {
        downloadBlob(new Blob([text], { type: 'application/json' }), 'microchem-reaction-lesson.microchem')
      }
      setStatus('工程文件已保存。')
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存课件。') }
    finally { setBusy(false) }
  }

  function draft(autobalance: boolean) {
    setError('')
    try {
      const authored = checkUserEquation(equation, title, autobalance)
      if (autobalance) setEquation(equationText(authored.reaction))
      setCurrent({ flagship: authored })
      setCompare(false)
      setSecondary(null)
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法校验方程式。') }
  }

  return (
    <div className="rx-workspace" data-authored-playback={Boolean(playbackId && current?.flagship.reaction.id.startsWith('rx-net-'))}>
      <header className="rx-hub-header">
        {onBack && <button onClick={onBack}><ArrowLeft size={17} /> 首页</button>}
        <div><span>MICROCHEM</span><h1>化学反应工作台</h1></div>
        {!onAttach && <div className="rx-actions">
          <button disabled={busy} onClick={open}><FolderOpen size={16} /> 打开工程</button>
          <button disabled={busy} onClick={() => void save()}><Save size={16} /> 保存工程</button>
          <button disabled={busy} onClick={() => void save(true)}>另存工程</button>
          <button aria-label="撤销反应场景" disabled={!history.past.length} onClick={() => { setHistory(undoScene(history)); setMode('drafts') }}><Undo2 size={17} /></button>
          <button aria-label="重做反应场景" disabled={!history.future.length} onClick={() => { setHistory(redoScene(history)); setMode('drafts') }}><Redo2 size={17} /></button>
          <input hidden ref={file} type="file" accept=".microchem,application/json" onChange={async (event) => {
            const element = event.currentTarget
            const source = element.files?.[0]
            element.value = ''
            if (!source) return
            try {
              if (source.size > MAX_PROJECT_BYTES) throw new Error('工程超过 4 MiB。')
              restore(await source.text())
            } catch (failure) { setError(failure instanceof Error ? failure.message : '无法打开工程。') }
          }} />
        </div>}
      </header>
      <nav className="rx-tabs" aria-label="反应工作台导航">
        {(Object.keys(tabs) as View[]).map((tab) => <button aria-pressed={tab === view} key={tab} onClick={() => setMode(tab)}>
          {tab === 'equation' ? <Plus size={17} /> : tab === 'textbooks' ? <BookOpen size={17} /> : null}{tabs[tab]}
          {tab === 'drafts' && <span> {clips.length + experimentClips.length}</span>}
        </button>)}
        {window.microchemReactionAgent && <button aria-pressed={aiOpen} onClick={() => { setAiMounted(true); setAiOpen(!aiOpen) }}>AI 反应草稿</button>}
      </nav>
      {aiMounted && <div hidden={!aiOpen} className="rx-agent-container"><Suspense fallback={<p>正在载入 AI 设施…</p>}>
        <AiPanel active={aiOpen} onPreview={(clip) => { openClip(clip); setAiOpen(false) }} />
      </Suspense></div>}
      {error && <p className="rx-banner failure" role="alert">{error}</p>}
      {status && <p className="rx-banner" role="status">{status}</p>}

      {current && <div className="rx-stage-host">
        <div className="rx-stage-switch">
          <button onClick={() => { setCurrent(null); setSecondary(null); setCompare(false) }}><ArrowLeft size={16} /> 返回{tabs[view]}</button>
          {current.flagship.kind !== 'net-model' && <button aria-pressed={compare} onClick={() => {
            setCompare(!compare)
            if (compare) setSecondary(null)
            else setSecondary({ flagship: playableScenes.find((item) => item !== current.flagship) ?? current.flagship })
          }}><Columns2 size={16} /> A/B 对照</button>}
          {compare && <select aria-label="对照反应" value={secondary?.flagship.reaction.id || ''} onChange={(event) => {
            const selected = playableScenes.find((item) => item.reaction.id === event.target.value)
            setSecondary(selected ? { flagship: selected } : null)
          }}>
            {playableScenes.map((item) => <option key={item.reaction.id} value={item.reaction.id}>
              {item.reaction.titleZh}{item === current.flagship ? '（相同反应）' : ''}
            </option>)}
          </select>}
        </div>
        <div className="rx-play-grid" data-compare={Boolean(secondary)}>
          <ReactionPlayer autoPlay={playbackId===current.flagship.reaction.id} key={'primary:' + current.flagship.reaction.id + (current.clip?.id || 'initial')} flagship={current.flagship} clip={current.clip} onSaveClip={addClip} readOnly={readOnly} runtime={runtime} runtimeScopeId={runtimeScopeId} />
          {secondary && <ReactionPlayer autoPlay={secondaryPlaybackId===secondary.flagship.reaction.id} key={'secondary:' + secondary.flagship.reaction.id + (secondary.clip?.id || 'initial')}
            flagship={secondary.flagship} clip={secondary.clip} secondary onSaveClip={(clip) => addClip(clip, 'secondary')} readOnly={readOnly} runtime={runtime} runtimeScopeId={runtimeScopeId} />}
        </div>
      </div>}

      {!current && (view === 'textbooks' || view === 'jiangsu') && <CurriculumPanel mode={view} onReadingCase={() => setMode('experiments', 'unknownReaction')} onTopic={(id, name) => {
        setMode('library'); setTopic({ id, title: name }); setQuery(''); setKind(''); setScope(''); resetListing()
      }} />}
      {!current && view === 'charts' && <section className="rx-library">
        <Suspense fallback={<p role="status">正在载入本地模型…</p>}><ChartPanel /></Suspense>
      </section>}
      {(view === 'elements' || view === 'network' || view === 'thermal') && <div className="rx-library" hidden={Boolean(current)}>
        <Suspense fallback={<p role="status">正在载入本地资源…</p>}>
          {view === 'elements' && <ElementsWorkbench onOpenReaction={openLibraryScene} />}
          {view === 'network' && <ReactionNetwork onOpenReaction={openLibraryScene} />}
          {view === 'thermal' && <ThermalWorkbench />}
        </Suspense>
      </div>}
      {!current && view === 'experiments' && <div className="rx-library">
        <Suspense fallback={<p role="status">正在载入本地资源…</p>}>
          <ExpansionWorkbench runtime={readOnly ? undefined : runtime} runtimeScopeId={runtimeScopeId} key={initialExperiment} initial={initialExperiment} checkpoint={openExperiment} onSave={readOnly ? undefined : saveExperiment} />
        </Suspense>
      </div>}
      {!current && view === 'review' && <Suspense fallback={<p role="status">正在载入审核清单…</p>}>
        <ReactionReviewQueue />
      </Suspense>}
      {!current && view === 'drafts' && <section className="rx-panel rx-drafts"><h2>反应场景</h2>
        {!clips.length && <p>可从反应中心打开场景，保存当前参数，也可以自编方程式。</p>}
        {clips.map((clip) => <div className="rx-draft-row" key={clip.id}>
          <div><strong>{clip.title}</strong><small>{clip.origin === 'ai' ? 'AI 草稿' : '课件场景'} · 时间轴 {Math.round(clip.progress * 100)}%</small></div>
          <div className="rx-actions">
            <button onClick={() => openClip(clip)}>打开场景</button>
            {!readOnly && <button onClick={() => { if (onDetach) onDetach(clip.id); else setHistory(executeSceneCommands(history, [{ type: 'reaction.remove', id: clip.id }])) }}>移出课件</button>}
          </div>
        </div>)}
        <h2>已存实验</h2>
        {!experimentClips.length && <p>可在支持保存的专题实验中记录当前模型参数和进度。</p>}
        {experimentClips.map((clip) => <div className="rx-draft-row" key={'experiment-' + clip.id}>
          <div><strong>{clip.title}</strong><small>实验进度 {Math.round(clip.progress * 100)}%</small></div>
          <div className="rx-actions">
            <button type="button" onClick={() => replayExperiment(clip)}>打开实验</button>
            {!readOnly && <button type="button" onClick={() => removeExperiment(clip.id)}>移出实验</button>}
          </div>
        </div>)}
      </section>}
      {!current && view === 'equation' && <form className="rx-panel rx-create" onSubmit={(event) => { event.preventDefault(); draft(false) }}>
        <h2>新建方程式草稿</h2>
        <label>名称 <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} /></label>
        <label>化学方程式 <textarea aria-label="化学方程式" value={equation} onChange={(event) => setEquation(event.target.value)} maxLength={750}
          placeholder="例如 H₂ + O₂ → H₂O。加号两侧留空格。" required /></label>
        <div className="rx-actions">
          <button className="rx-primary" type="submit">校验并预览</button>
          <button type="button" disabled={!equation.trim()} onClick={() => draft(true)}>尝试整数配平</button>
        </div>
      </form>}
      {!current && view === 'library' && <section className="rx-library" aria-label="反应资料">
        <div className="rx-search-row">
          <label className="rx-search"><Search size={19} />
            <input aria-label="搜索反应" placeholder="搜索反应、化学式或物质" value={query}
              onChange={(event) => { setQuery(event.target.value); resetListing() }} />
          </label>
          <select aria-label="反应类型" value={kind} onChange={(event) => { setKind(event.target.value); resetListing() }}>
            <option value="">全部反应类型</option>
            <optgroup label="可播放场景">{Object.entries(categories).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</optgroup>
            <optgroup label="化学模型">{Object.entries(modelTypes).map(([code, label]) => <option key={code} value={'model:' + code}>{label}</option>)}</optgroup>
          </select>
          <select aria-label="课程范围" value={scope} onChange={(event) => { setScope(event.target.value); resetListing() }}>
            <option value="">全部课程范围</option>
            {Object.entries(curriculumScopes).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
          <label><input type="checkbox" checked={onlyFavorites} onChange={(event) => setOnlyFavorites(event.target.checked)} /> 只看收藏</label>
          <label><input type="checkbox" checked={includeCandidates} onChange={(event) => { setIncludeCandidates(event.target.checked); setLimit(pageSize) }} /> 方程式候选</label>
        </div>
        {topic && <p>主题 {topic.title} <button onClick={() => setTopic(null)}>清除主题</button></p>}
        {topic?.id === 'structure' && <div className="rx-panel rx-actions" role="group" aria-label="分子空间结构课堂活动">
          <button type="button" onClick={() => setMode('experiments', 'molecularShapes')}>打开分子构型测量</button>
          <a href="#/lesson/vsepr-comparison">播放甲烷、氨和水的构型对比课</a>
        </div>}
        <div className="rx-cards">
          {rows.map((flagship) => <article className="rx-card" key={flagship.reaction.id}>
            <div className="rx-card-head"><FlaskConical size={21} /><span>{categories[flagship.kind]}</span>
              <button aria-label={'收藏 ' + flagship.reaction.titleZh} aria-pressed={favorites.includes(flagship.reaction.id)} onClick={() => toggleFavorite(flagship.reaction.id)}><Bookmark size={17} /></button></div>
            <h2>{flagship.reaction.titleZh}</h2>
            <p className="rx-card-equation">{equationText(flagship.reaction).split(/( [→⇌+] )/u).map((part, i) =>
              i % 2 ? part : <span className="rx-formula-unit" key={i}>{part}</span>)}</p>
            <p>{flagship.reaction.phenomenon}</p>
            <div className="rx-card-options">
              <button className="rx-primary" aria-label={'打开' + flagship.reaction.titleZh} onClick={() => { setCurrent({ flagship }); setSecondary(null) }}><Play size={14} aria-hidden />打开演示</button>
              {flagship.kind === 'ferrous-hydroxide-oxidation' && <button type="button" onClick={() => setMode('experiments', 'ironHydroxide')}>打开专题实验</button>}
              {flagship.kind === 'acidic-permanganate-iron' && <button type="button" onClick={() => setMode('experiments', 'permanganate')}>打开专题实验</button>}
              {flagship.kind === 'ester-addition' && <button type="button" onClick={() => setMode('experiments', 'esterEquilibrium')}>打开专题实验</button>}
              {flagship.kind === 'ammonia-buffer-dosing' && <button type="button" onClick={() => setMode('experiments', 'ammoniaBuffer')}>打开专题实验</button>}
              {flagship.kind === 'limewater-carbon-sweep' && <button type="button" onClick={() => setMode('experiments', 'limewater')}>打开专题实验</button>}
              {flagship.kind === 'aluminum-amphoteric-sweep' && <button type="button" onClick={() => setMode('experiments', 'amphoteric')}>打开专题实验</button>}
              {flagship.kind === 'nacl-hydration' && <button type="button" onClick={() => setMode('experiments', 'naclHydration')}>打开专题实验</button>}
              {flagship.kind === 'ethanol-to-ethanal' && <button type="button" onClick={() => setMode('experiments', 'ethanolOxidation')}>比较两步氧化专题</button>}
              {flagship.kind === 'alkaline-zinc-manganese-carrier' && <button type="button" onClick={() => setMode('experiments', 'unknownReaction')}>
                打开江苏卷电池读图
              </button>}
              {flagship.kind === 'barium-sulfate-phase' && <button type="button" onClick={() => setMode('experiments', 'bariumSulfate')}>
                比较硫酸钡稀释平衡
              </button>}
              {flagship.kind === 'silver-exchange' && <button type="button" onClick={() => setMode('experiments', 'silverExchange')}>
                比较银盐平衡组成
              </button>}
              {flagship.reaction.id === 'rx-zinc-copper-cell' && <button type="button" onClick={() => setMode('experiments', 'daniellCell')}>
                比较外电路与盐桥库存
              </button>}
              {flagship.reaction.id === 'rx-no2-dimer-equilibrium' && <button type="button" onClick={() => setMode('experiments', 'nitrogenDimer')}>
                比较压缩与升温
              </button>}
            </div>
          </article>)}
        </div>
        {references.length > 0 && <section className="rx-panel rx-candidate-list" aria-label="来源复核方程式">
          <h2>已核对来源的方程式</h2>
          {references.slice(0, referenceLimit).map((record) => {
            const experiment = referenceExperiments[record.id]
            return <article key={record.id}>
              <details><summary>{record.titleZh} · {equationText(record)}</summary>
                {record.phenomenon && <p>{record.phenomenon}</p>}
                <p>{record.conditions?.join(' · ')}</p>
                {record.limitations?.map((description) => <p key={description}>{description}</p>)}
                {record.sources?.map((entry) => <p key={entry.id}>{entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">{entry.title}</a> : entry.title} · {entry.locator}</p>)}
                <p>{record.scope && `${curriculumScopes[record.scope]} · `}
                  {teacherReviewText(record.reviewState)}</p>
                <button onClick={() => setCheckedCandidate(record)}>检查计量守恒</button>
                {experiment && <button onClick={() => setMode('experiments', experiment)}>打开专题实验</button>}
                {checkedCandidate?.id === record.id && <output>实际校验 {validateReaction(record).valid ? '原子和电荷守恒' : '存在不守恒项'}</output>}
              </details>
            </article>
          })}
          {references.length > referenceLimit && <button onClick={() => setReferenceLimit((previous) => previous + pageSize)}>
            显示更多已核对方程式（{references.length} 条）</button>}
        </section>}
        {!rows.length && !references.length && !includeCandidates && topic?.id !== 'structure' &&
          <p className="rx-panel">没有符合当前筛选的反应场景或来源方程式。</p>}
        {includeCandidates && <section className="rx-panel"><h2>待核验的方程式</h2>
          <p>候选按计量守恒分层。来源证据或场景模型仍需各自复核。</p>
          <div className="rx-candidate-list" aria-label="方程式候选列表">
            {!candidates.length && <p>没有匹配的候选。</p>}
            {candidates.slice(0, limit).map((record) => <article key={record.id}>
              <details><summary>{record.titleZh} · {equationText(record)}</summary>
                <p>{record.conditions?.join(' · ') || '条件和相态仍待细化。'}</p>
                {record.sources?.map((entry) => <small key={entry.id}>{entry.title} · {entry.locator}</small>)}
                {record.equationVariants?.map((variant, index) => <p key={index}>{typeof variant === 'string' ? variant : variant.expression}</p>)}
                <button onClick={() => setCheckedCandidate(record)}>检查计量守恒</button>
                {checkedCandidate?.id === record.id && <output>实际校验 {validateReaction(record).valid ? '原子和电荷守恒' : '存在不守恒项'}</output>}
              </details>
            </article>)}
            {candidates.length > limit && <button onClick={() => setLimit(limit + pageSize)}>显示更多（{candidates.length} 条）</button>}
          </div>
        </section>}
      </section>}
    </div>
  )
}
