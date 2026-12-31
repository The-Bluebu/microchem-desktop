import { LessonLibrary } from '../ui2/shell/LessonLibrary'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowLeft, ArrowRight, ArrowUp, Atom, BookOpen, Check, ChevronDown, CircleHelp,
  Clock3, FlaskConical, Layers2, MoreHorizontal, PanelLeft, Plus, Settings2, SlidersHorizontal, Sparkles, X,
} from 'lucide-react'
import { ConformerViewer } from '../components/ConformerViewer'
import { classroomSources, loadModel } from '../scene/ui/sources'
import { measureGeometry, type Vec3 } from '../scene/science/measurements'
import { buildLesson } from '../native61/structureLesson'
import { encodeSceneDocument } from '../scene/core'
import { ControlShowcase } from './ControlShowcase'
import { AiServiceStatusBadge } from './AiServiceStatusBadge'

type Concept = 'deep' | 'paper' | 'moss'
type UI1HomeProps = {
  onLibraryOpen?: (id: string) => Promise<void>
  onOpenAssistant: (prompt?: string) => void
  onOpenSettings: () => void
  onOpenClassic: () => void
  onOpenScience: (document: string) => void
  onStartTask: (prompt: string) => void
  /** Optional P2 lightweight continue/recent entries; absent keeps the original UI.1.5 homepage unchanged. */
  recentProjects?: Array<{ title: string; projectId: string; revision: number; lastOpenedAt: string; available: boolean }>
  removeRecent?: (index:number)=>void
  onResumeRecent?: (index: number) => void
}

const concepts: Array<{ id: Concept; title: string; eyebrow: string; description: string; swatch: string }> = [
  { id: 'deep', title: 'A · 深海分子工作室', eyebrow: 'NOCTURNE', description: '墨色画布 · 矿物青 · 冷光材质', swatch: 'ui1-swatch-deep' },
  { id: 'paper', title: 'B · 纸本科学编辑台', eyebrow: 'FIELD NOTES', description: '暖纸底 · 钴蓝 · 编辑式排版', swatch: 'ui1-swatch-paper' },
  { id: 'moss', title: 'C · 苔影实验室', eyebrow: 'MOSS & MINERAL', description: '石灰白 · 松针绿 · 柚绿点睛', swatch: 'ui1-swatch-moss' },
]

type AtomPoint = { element: string; point: Vec3 }
type MoleculeData = { sdf: string; atoms: AtomPoint[]; angle: number; citation: string; limitation: string }

function xyzAsSdf(input: string) {
  const lines = input.trim().split(/\r?\n/)
  const count = Number(lines[0]?.trim())
  if (!Number.isInteger(count) || count < 2 || lines.length < count + 2) throw new Error('坐标文件格式不完整。')
  const atoms: AtomPoint[] = []
  for (const line of lines.slice(2, 2 + count)) {
    const [element, x, y, z] = line.trim().split(/\s+/)
    const point = [Number(x), Number(y), Number(z)] as const
    if (!/^[A-Z][a-z]?$/.test(element ?? '') || point.some(value => !Number.isFinite(value))) throw new Error('坐标文件包含无法识别的原子记录。')
    atoms.push({ element: element!, point })
  }
  const atomRows = atoms.map(({ element, point }) => `${point[0].toFixed(4).padStart(10)}${point[1].toFixed(4).padStart(10)}${point[2].toFixed(4).padStart(10)} ${element.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`).join('\n')
  const sdf = `水\n Microchem 教师版教学坐标\n\n${String(count).padStart(3)}  0  0  0  0  0            999 V2000\n${atomRows}\nM  END\n$$$$\n`
  return { sdf, atoms }
}

async function loadWater(): Promise<MoleculeData> {
  const source = classroomSources.find(record => record.id === 'h2o')
  if (!source) throw new Error('教师版本地资源中没有水分子结构记录。')
  const result = await loadModel(source, AbortSignal.timeout(12000))
  if (result.kind !== 'molecule' || result.format !== 'xyz') throw new Error('水分子坐标类型与预期不符。')
  const { sdf, atoms } = xyzAsSdf(result.data)
  if (atoms.length !== 3 || atoms.map(atom => atom.element).join(',') !== 'O,H,H') throw new Error('水分子坐标不符合教师版结构记录。')
  const measured = measureGeometry('angle', [atoms[1]!.point, atoms[0]!.point, atoms[2]!.point])
  if (!measured.ok) throw new Error('当前坐标无法完成键角计算。')
  return {
    sdf, atoms, angle: measured.value,
    citation: source.references[0]?.label ?? '教师版水分子坐标',
    limitation: source.limitation,
  }
}

export default function UI1Home({ onLibraryOpen, onOpenAssistant, onOpenSettings, onOpenClassic, onOpenScience, onStartTask, recentProjects = [], removeRecent, onResumeRecent }: UI1HomeProps) {
  const [concept, setConcept] = useState<Concept>('moss')
  const [query, setQuery] = useState('')
  const [chatQuery, setChatQuery] = useState('')
  const [chat, setChat] = useState(false)
  const [showConcepts, setShowConcepts] = useState(false)
  const [library, setLibrary] = useState<boolean>()
  const [showHistory, setShowHistory] = useState(false)
  const [showAttach, setShowAttach] = useState(false)
  const [showControls, setShowControls] = useState(false)
  useEffect(() => {
    if (!showControls) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setShowControls(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [showControls])
  const [water, setWater] = useState<MoleculeData>()
  const [loadingWater, setLoadingWater] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [selectedSerial, setSelectedSerial] = useState<number>()
  const [pickedAtoms, setPickedAtoms] = useState<number[]>([])
  const [selectionNote, setSelectionNote] = useState('')

  useEffect(() => {
    if (!chat || !/水分子|h₂o|h2o/i.test(chatQuery)) return
    let active = true
    setLoadingWater(true)
    setLoadError('')
    void loadWater().then(result => { if (active) setWater(result) })
      .catch(error => { if (active) setLoadError(error instanceof Error ? error.message : '本地结构载入失败。') })
      .finally(() => { if (active) setLoadingWater(false) })
    return () => { active = false }
  }, [chat, chatQuery])

  const pickedAngle = useMemo(() => {
    if (!water || pickedAtoms.length !== 3) return undefined
    const atoms = pickedAtoms.map(serial => water.atoms[serial - 1])
    if (atoms.some(atom => !atom)) return undefined
    const result = measureGeometry('angle', [atoms[0]!.point, atoms[1]!.point, atoms[2]!.point])
    return result.ok ? result.value : undefined
  }, [pickedAtoms, water])

  const begin = (value: string) => {
    const prompt = value.trim()
    if (!prompt) return
    setQuery('')
    onStartTask(prompt)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    begin(query)
  }

  const selectAtom = (serial: number) => {
    setSelectedSerial(serial)
    const next = [...pickedAtoms, serial].slice(-3)
    setPickedAtoms(next)
    if (next.length === 3) {
      const elements = next.map(index => water?.atoms[index - 1]?.element).join('-')
      setSelectionNote(elements === 'H-O-H' ? '已按 H—O—H 顺序重算。' : '请按 H—O—H 顺序选择两个氢原子和中心氧原子。')
    } else setSelectionNote(`已选择 ${next.length} 个原子，还需 ${3 - next.length} 个。`)
  }

  const openNativeMolecule = async () => {
    const source = classroomSources.find(record => record.id === 'h2o')
    if (!source) { setLoadError('教师版本地资源中没有水分子结构记录。'); return }
    try {
      const document = await buildLesson([source], AbortSignal.timeout(12000), true)
      onOpenScience(encodeSceneDocument(document))
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '无法打开原生科学工作台。')
    }
  }

  const continueInAgent = () => onOpenAssistant(chat ? chatQuery : query)

  return <main className={`ui1-shell ui1-ui11 ui1-theme-${concept}`}>
    <header className="ui1-topbar">
      <div className="ui1-topbar-left">
        <button className="ui1-icon-button ui1-menu-trigger" aria-label={showHistory ? '关闭侧边栏' : '打开侧边栏'} onClick={() => setShowHistory(value => !value)}>
          {showHistory ? <X size={18} /> : <PanelLeft size={18} />}
        </button>
        <button className="ui1-brand" onClick={() => { setChat(false); setChatQuery('') }} aria-label="回到 Microchem 首页">
          <span className="ui1-brand-mark"><span /></span><span>Microchem</span>
          <span className="ui1-brand-version">6.1</span>
        </button>
      </div>
      <div className="ui1-topbar-right">
        <button className={`ui1-concept-trigger ${showConcepts ? 'is-open' : ''}`} onClick={() => setShowConcepts(value => !value)} aria-expanded={showConcepts}>
          设计探索 <ChevronDown size={14} />
        </button>
        <button className="ui1-icon-button" aria-label="打开 AI 设置" title="AI 设置" onClick={onOpenSettings}><Settings2 size={17} /></button>
      </div>
    </header>

    {library !== undefined && onLibraryOpen && <LessonLibrary conversations={library} close={()=>setLibrary(undefined)} open={onLibraryOpen}/>}
    {showHistory && <aside className="ui1-history-drawer" aria-label="会话与资源入口">
      <div className="ui1-drawer-heading"><span>工作空间</span><button className="ui1-icon-button" aria-label="关闭侧边栏" onClick={() => setShowHistory(false)}><X size={16} /></button></div>
      <button className="ui1-drawer-action" onClick={() => { setChat(false); setChatQuery(''); setShowHistory(false) }}><Plus size={16} /> 新对话</button>
      {onLibraryOpen && <>
        <button className="ui1-history-row" onClick={()=>setLibrary(false)}><BookOpen size={15}/>我的课件</button>
        <button className="ui1-history-row" onClick={()=>setLibrary(true)}><Clock3 size={15}/>最近对话</button>
      </>}
      <p className="ui1-drawer-caption">{recentProjects.length ? '最近项目' : '最近查看'}</p>
      {recentProjects.length ? recentProjects.slice(0, 5).map((project, index) => <div style={{display:"flex",alignItems:"center"}} key={`${project.projectId}:${project.lastOpenedAt}`}><button className="ui1-history-row" disabled={!project.available || !onResumeRecent} onClick={() => { setShowHistory(false); onResumeRecent?.(index) }}><Clock3 size={15} /><span>{project.title || '未命名工程'}</span><small>修订 {project.revision}</small></button>{removeRecent && <button title="移出最近列表，保留文件" aria-label={"移出最近列表 "+project.title} onClick={()=>removeRecent(index)}>×</button>}</div>)
        : chatQuery ? <button className="ui1-history-row" onClick={() => setShowHistory(false)}><Clock3 size={15} /><span>{chatQuery}</span></button>
          : <p className="ui1-empty-history">本次预览的对话会显示在这里。</p>}
      <div className="ui1-drawer-rule" />
      <button className="ui1-history-row" onClick={onOpenClassic}><BookOpen size={15} /><span>浏览本地资源库</span></button>
      <button className="ui1-history-row" onClick={() => onOpenAssistant()}><Sparkles size={15} /><span>教学助手</span></button>
      <button className="ui1-history-row" onClick={onOpenSettings}><Settings2 size={15} /><span>AI 服务设置</span></button>
    </aside>}

    {showConcepts && <section className="ui1-concept-popover" aria-label="三套首页设计方案">
      <div className="ui1-concept-popover-head"><div><span className="ui1-kicker">UI.1 · 首页设计探索</span><h2>选择一种视觉方向</h2></div><button className="ui1-icon-button" aria-label="关闭设计探索" onClick={() => setShowConcepts(false)}><X size={16} /></button></div>
      <div className="ui1-concept-list">
        {concepts.map(option => <button key={option.id} className={`ui1-concept-option ${option.swatch} ${concept === option.id ? 'is-selected' : ''}`} onClick={() => { setConcept(option.id); setShowConcepts(false) }} aria-pressed={concept === option.id}>
          <span className="ui1-concept-swatch" aria-hidden="true"><i /><i /><i /></span>
          <span className="ui1-concept-copy"><small>{option.eyebrow}</small><strong>{option.title}</strong><span>{option.description}</span></span>
          {concept === option.id && <Check className="ui1-concept-check" size={17} />}
        </button>)}
      </div>
      <p className="ui1-concept-note">GPT 推荐 C · 苔影实验室：明亮底色让原子颜色与课堂内容保持突出，松针绿承担操作层级。</p>
      <button className="ui1-open-controls" onClick={() => { setShowControls(true); setShowConcepts(false) }}><SlidersHorizontal size={14} />预览按钮与交互控件样板 <ArrowRight size={13} /></button>
    </section>}

    {showControls && <div className="ui1-modal-scrim" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowControls(false) }}>
      <section className="ui1-control-dialog" role="dialog" aria-modal="true" aria-labelledby="ui1-control-dialog-title">
        <header><div><span className="ui1-kicker">UI.1 · 控件样板</span><h2 id="ui1-control-dialog-title">让每个操作都有清晰反馈</h2></div><button className="ui1-icon-button" aria-label="关闭控件样板" onClick={() => setShowControls(false)}><X size={17} /></button></header>
        <p>这些示例展示按钮层级、输入聚焦、控件状态与减少动态效果设置；它们只改变本地样板状态。</p>
        <ControlShowcase />
      </section>
    </div>}

    {!chat ? <section className="ui1-home-stage">
      <div className="ui1-orbit-art" aria-hidden="true">
        <span className="ui1-orbit ui1-orbit-one" /><span className="ui1-orbit ui1-orbit-two" />
        <span className="ui1-orbit-node ui1-orbit-node-a" /><span className="ui1-orbit-node ui1-orbit-node-b" />
        <span className="ui1-orbit-core"><Atom size={35} strokeWidth={1.25} /></span>
        <span className="ui1-art-caption">STRUCTURE · MOTION · EVIDENCE</span>
      </div>
      <div className="ui1-home-copy">
        <div className="ui1-home-overline"><span className="ui1-overline-dot" />面向课堂的化学探索空间</div>
        <h1>今天，想和学生<br className="ui1-title-break" />一起看见什么？</h1>
        <p className="ui1-home-subtitle">查找资源、操作实验，或把你想展示的化学现象告诉我。</p>
      </div>
      <form className="ui1-composer ui1-home-composer" onSubmit={submit}>
        <label className="ui1-sr-only" htmlFor="ui1-home-prompt">描述你想在课堂上完成的化学任务</label>
        <textarea id="ui1-home-prompt" rows={2} maxLength={512} value={query} onChange={event => setQuery(event.target.value)} placeholder="描述一个课堂中想展示或操作的内容…" onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); begin(query) } }} />
        <div className="ui1-composer-bottom">
          <div className="ui1-composer-tools">
            <div className="ui1-attach-wrap">
              <button type="button" className="ui1-round-action" aria-label="打开资源入口" onClick={() => setShowAttach(value => !value)}><Plus size={18} /></button>
              {showAttach && <div className="ui1-attach-menu"><button type="button" onClick={onOpenClassic}><BookOpen size={15} /> 浏览本地资源库</button><button type="button" onClick={onOpenSettings}><Settings2 size={15} /> 配置 AI 服务</button></div>}
            </div>
            <span className="ui1-local-chip"><span />本机资源可离线使用</span>
            <AiServiceStatusBadge onOpenSettings={onOpenSettings} />
          </div>
          <button type="submit" className="ui1-send-button" aria-label="开始任务" disabled={!query.trim()}><ArrowUp size={19} /></button>
        </div>
      </form>
      <div className="ui1-shortcuts" aria-label="快捷入口">
        <button onClick={() => begin('展示水分子结构，并测量 H—O—H 键角')}><span className="ui1-shortcut-icon ui1-shortcut-molecule"><Atom size={17} /></span><span><strong>分子结构</strong><small>旋转 · 测量 · 比较</small></span><ArrowRight size={14} className="ui1-shortcut-arrow" /></button>
        <button onClick={() => begin('我想找一个适合课堂演示的反应过程')}><span className="ui1-shortcut-icon ui1-shortcut-reaction"><FlaskConical size={16} /></span><span><strong>反应演示</strong><small>查找原生动画</small></span><ArrowRight size={14} className="ui1-shortcut-arrow" /></button>
        <button onClick={onOpenClassic}><span className="ui1-shortcut-icon ui1-shortcut-library"><Layers2 size={17} /></span><span><strong>浏览资源</strong><small>打开内置资源库</small></span><ArrowRight size={14} className="ui1-shortcut-arrow" /></button>
      </div>
      {recentProjects.length > 0 && onResumeRecent && <div className="ui1-recent-strip" role="region" aria-label="最近科学项目">
        <span className="ui1-continue-label"><Clock3 size={14} />继续上次项目</span>
        <button className="ui1-continue-project" disabled={!recentProjects[0]?.available} onClick={() => onResumeRecent(0)}>
          <strong>{recentProjects[0]?.title || '未命名工程'}</strong><ArrowRight size={14} />
        </button>
        <span className="ui1-continue-meta">{recentProjects[0]?.available ? `修订 ${recentProjects[0]?.revision ?? 0}` : '文件已移动'}</span>
        {recentProjects.length > 1 && <div className="ui1-recent-others" aria-label="其他最近项目">
          {recentProjects.slice(1, 3).map((project, offset) => <button key={`${project.projectId}:${project.lastOpenedAt}`} disabled={!project.available} onClick={() => onResumeRecent(offset + 1)} title={`${project.title} · 修订 ${project.revision}`}>{project.title || '未命名工程'}</button>)}
        </div>}
      </div>}
      <div className="ui1-home-footnote"><span>Microchem · 结构与变化的课堂工具</span><span><CircleHelp size={14} />AI 建议可检查，保存由教师确认</span></div>
    </section> : <section className="ui1-chat-stage">
      <div className="ui1-chat-heading"><button className="ui1-back-link" onClick={() => { setChat(false); setWater(undefined) }}><ArrowLeft size={16} />首页</button><span className="ui1-chat-heading-title">新对话</span><button className="ui1-more-button" aria-label="更多对话选项"><MoreHorizontal size={19} /></button></div>
      <div className={`ui1-chat-content ${water ? 'has-preview' : ''}`}>
        <div className="ui1-dialog-column">
          <article className="ui1-user-message"><span className="ui1-user-avatar">师</span><p>{chatQuery}</p></article>
          {loadingWater && <div className="ui1-task-state"><span className="ui1-pulse" /><span>正在读取本机水分子结构…</span></div>}
          {loadError && <div className="ui1-error-state" role="alert">{loadError}</div>}
          {water && <article className="ui1-result-summary">
            <div className="ui1-result-kicker"><span><Atom size={15} /></span><span>本机结构任务 · 已完成</span><span className="ui1-offline-indicator">离线可用</span></div>
            <h2>水分子 · 结构与键角</h2>
            <p>使用教师版内置理想教学坐标，按 H—O—H 原子顺序调用本机几何测量函数计算。</p>
            <div className="ui1-measurement-card"><div><span>H—O—H 键角</span><strong>{water.angle.toFixed(2)}<small>°</small></strong></div><span className="ui1-measurement-check"><Check size={16} /> 坐标已计算</span></div>
            <details className="ui1-evidence-details"><summary>结构依据与适用范围</summary><p>{water.citation}。{water.limitation} 此读数来自理想教学模型的坐标几何计算，不代表本轮对真实 AI 服务的调用，也不等同于实验测量。</p></details>
            <div className="ui1-result-actions"><button className="ui1-primary-button" onClick={() => void openNativeMolecule()}><Layers2 size={16} />在科学工作台中打开</button><button className="ui1-secondary-button" onClick={() => onOpenClassic()}><BookOpen size={16} />浏览其他资源</button></div>
          </article>}
          {!water && !loadingWater && !loadError && <article className="ui1-handoff-card"><span className="ui1-handoff-icon"><Sparkles size={18} /></span><div><strong>继续到教学助手</strong><p>完整助手会先做本地检索，再由你确认是否发送给已配置的 DeepSeek 服务。</p></div><button className="ui1-secondary-button" onClick={continueInAgent}>继续 <ArrowRight size={15} /></button></article>}
        </div>
        {water && <aside className="ui1-molecule-panel">
          <div className="ui1-molecule-panel-head"><div><span className="ui1-kicker">NATIVE MOLECULE</span><strong>H₂O <span>弯曲形</span></strong></div><button className="ui1-panel-menu" aria-label="分子预览选项"><MoreHorizontal size={18} /></button></div>
          <div className="ui1-molecule-view"><ConformerViewer sdf={water.sdf} label="水分子三维交互预览" selectedSerial={selectedSerial} onAtomSelect={selectAtom} /><span className="ui1-view-hint">拖动旋转 · 滚轮缩放 · 点击原子</span></div>
          <div className="ui1-measurement-toolbar"><span className="ui1-toolbar-label">测量键角 <span>按 H → O → H 选择原子</span></span><button onClick={() => { setPickedAtoms([]); setSelectedSerial(undefined); setSelectionNote('选择已清除。') }}><X size={14} />清除</button></div>
          <div className="ui1-atom-steps">
            {pickedAtoms.map((serial,index) => <span key={`${serial}-${index}`} className="ui1-atom-step"><i>{index + 1}</i>{water.atoms[serial - 1]?.element} <small>{serial}</small></span>)}
            {pickedAtoms.length < 3 && <span className="ui1-atom-placeholder">{3 - pickedAtoms.length} 个原子待选</span>}
          </div>
          {pickedAngle !== undefined && water.atoms[pickedAtoms[0]! - 1]?.element === 'H' && water.atoms[pickedAtoms[1]! - 1]?.element === 'O' && water.atoms[pickedAtoms[2]! - 1]?.element === 'H' && <div className="ui1-live-measurement"><span>当前选取的 H—O—H</span><strong>{pickedAngle.toFixed(2)}°</strong></div>}
          <p className="ui1-selection-note">{selectionNote || '也可以直接在分子上点击原子，重新计算所选角度。'}</p>
          <div className="ui1-panel-footer"><span><span className="ui1-source-dot" />教师版理想坐标</span><button onClick={() => void openNativeMolecule()}>专业编辑 <ArrowRight size={14} /></button></div>
        </aside>}
      </div>
      <form className="ui1-composer ui1-chat-composer" onSubmit={event => { event.preventDefault(); if (!query.trim()) return; begin(query) }}>
        <label className="ui1-sr-only" htmlFor="ui1-follow-up">继续描述修改或新任务</label>
        <textarea id="ui1-follow-up" rows={1} maxLength={512} value={query} onChange={event => setQuery(event.target.value)} placeholder="继续描述修改或下一个教学任务…" onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); begin(query) } }} />
        <div className="ui1-composer-bottom"><div className="ui1-composer-tools"><button type="button" className="ui1-round-action" aria-label="更多资源入口" onClick={() => setShowAttach(value => !value)}><Plus size={17} /></button><span className="ui1-local-chip"><span />本机资源可离线使用</span><AiServiceStatusBadge onOpenSettings={onOpenSettings} /></div><button className="ui1-send-button" type="submit" disabled={!query.trim()} aria-label="发送后续任务"><ArrowUp size={18} /></button></div>
        {showAttach && <div className="ui1-chat-handoff"><button type="button" onClick={continueInAgent}><Sparkles size={15} />在教学助手中继续此对话</button><button type="button" onClick={onOpenClassic}><BookOpen size={15} />打开经典工作台</button></div>}
      </form>
      <button className="ui1-classic-float" onClick={onOpenClassic}><BookOpen size={15} /><span>经典工作台</span><ArrowRight size={14} /></button>
    </section>}

    {!chat && <button className="ui1-classic-float" onClick={onOpenClassic}><BookOpen size={15} /><span>经典工作台</span><ArrowRight size={14} /></button>}
  </main>
}
