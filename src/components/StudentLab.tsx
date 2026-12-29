import { useMemo, useState } from 'react'
import { ArrowLeft, Atom, BookOpenCheck, CheckCircle2, CircleHelp, Download, Eraser, History, LayoutTemplate, Minus, Plus, Redo2, RotateCcw, Send, Trash2, Undo2 } from 'lucide-react'
import { addAtom, cloneGraph, graphFormula, moveAtom, netCharge, removeAtom, removeBond, setAtomProperty, setBond, suggestedLayout } from '../student/graph'
import { createHistory, currentGraph, execute, redo, undo, type GraphHistory } from '../student/history'
import { evaluateGraph } from '../student/rules'
import { recordValidationConflict, validateStudentSubmission } from '../student/api'
import { EMPTY_GRAPH, RULE_VERSION, type Attempt, type BondOrder, type ElementSymbol, type HintEvent, type MolecularGraph, type StudentTask, type ValidationResult, type Verdict } from '../student/schema'
import { builtinTasks, loadUserTasks } from '../student/tasks'

interface StudentLabProps { initialTask?:StudentTask; onBack: () => void }
type Mode = 'task' | 'free'

const ELEMENT_COLORS: Record<ElementSymbol, string> = { H: '#f4f1ea', C: '#33413d', N: '#4169a8', O: '#c94c43', F: '#5b9d68', P: '#c47b2e', S: '#c8a72d', Cl: '#4b9560' }
const verdictText: Record<Verdict, string> = { invalid: '结构不合法', 'valid-non-target': '结构合法但不是目标', 'correct-exact': '目标结构正确', 'correct-equivalent': '目标正确，属于等价画法', 'out-of-scope': '超出当前判定范围' }

function initialHistory(task: StudentTask | null): GraphHistory { return createHistory(task?.initialGraph ?? EMPTY_GRAPH) }

function downloadJson(filename: string, data: unknown) {
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }))
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(anchor.href)
}

function lineOffsets(order: number): number[] { return order === 1 ? [0] : order === 2 ? [-4, 4] : [-6, 0, 6] }

function StructureCanvas({ graph, rotation, selectedAtoms, selectedBond, findings, onAtomPointerDown, onAtomClick, onBondClick, onCanvasPointerMove, onCanvasPointerUp }: {
  graph: MolecularGraph; rotation: number; selectedAtoms: string[]; selectedBond: string | null; findings: ValidationResult[]
  onAtomPointerDown: (id: string, event: React.PointerEvent<SVGGElement>) => void; onAtomClick: (id: string) => void; onBondClick: (id: string) => void
  onCanvasPointerMove: (event: React.PointerEvent<SVGSVGElement>) => void; onCanvasPointerUp: (event: React.PointerEvent<SVGSVGElement>) => void
}) {
  const problemAtoms = new Set(findings.filter((item) => item.severity === 'error' || item.severity === 'warning').flatMap((item) => item.atomIds))
  const problemBonds = new Set(findings.filter((item) => item.severity === 'error' || item.severity === 'warning').flatMap((item) => item.bondIds))
  const atoms = new Map(graph.atoms.map((atom) => [atom.id, atom]))
  return <svg className="builder-canvas" viewBox="0 0 620 430" role="application" aria-label="分子拓扑编辑画布；点击原子选择，拖动原子移动" onPointerMove={onCanvasPointerMove} onPointerUp={onCanvasPointerUp} onPointerCancel={onCanvasPointerUp}>
    <rect width="620" height="430" rx="24" fill="#fbfcf9" />
    <g style={{ transform: `rotate(${rotation}deg)`, transformOrigin: '310px 215px' }}>
      {graph.bonds.map((bond) => {
        const left = atoms.get(bond.atom1Id); const right = atoms.get(bond.atom2Id)
        if (!left || !right) return null
        const dx = right.x - left.x; const dy = right.y - left.y; const length = Math.hypot(dx, dy) || 1; const px = -dy / length; const py = dx / length
        return <g key={bond.id} role="button" aria-label={`${left.element} 与 ${right.element} 的${bond.order === 1 ? '单' : bond.order === 2 ? '双' : '三'}键`} onClick={(event) => { event.stopPropagation(); onBondClick(bond.id) }} className={`canvas-bond ${selectedBond === bond.id ? 'selected' : ''} ${problemBonds.has(bond.id) ? 'problem' : ''}`}>
          <line x1={left.x} y1={left.y} x2={right.x} y2={right.y} stroke="transparent" strokeWidth="18" />
          {lineOffsets(bond.order).map((offset) => <line key={offset} x1={left.x + px * offset} y1={left.y + py * offset} x2={right.x + px * offset} y2={right.y + py * offset} />)}
        </g>
      })}
      {graph.atoms.map((atom) => {
        const selected = selectedAtoms.includes(atom.id); const problem = problemAtoms.has(atom.id)
        return <g key={atom.id} role="button" tabIndex={0} aria-label={`${atom.element} 原子，孤电子对 ${atom.lonePairs}，形式电荷 ${atom.formalCharge}`} className={`canvas-atom ${selected ? 'selected' : ''} ${problem ? 'problem' : ''}`} onPointerDown={(event) => onAtomPointerDown(atom.id, event)} onClick={(event) => { event.stopPropagation(); onAtomClick(atom.id) }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') onAtomClick(atom.id) }}>
          <circle cx={atom.x} cy={atom.y} r="25" fill={ELEMENT_COLORS[atom.element]} />
          <text x={atom.x} y={atom.y + 6}>{atom.element}</text>
          {atom.formalCharge !== 0 && <text className="charge" x={atom.x + 20} y={atom.y - 20}>{atom.formalCharge > 0 ? '+' : ''}{atom.formalCharge}</text>}
          {Array.from({ length: atom.lonePairs }, (_, index) => { const angle = -Math.PI / 2 + index * Math.PI / 2; const x = atom.x + Math.cos(angle) * 35; const y = atom.y + Math.sin(angle) * 35; return <g key={index}><circle cx={x - 2.7} cy={y} r="2.1" /><circle cx={x + 2.7} cy={y} r="2.1" /></g> })}
          {problem && <text className="problem-mark" x={atom.x - 32} y={atom.y - 27}>!</text>}
        </g>
      })}
    </g>
    {graph.atoms.length === 0 && <g className="canvas-empty"><text x="310" y="205">从左侧元素面板添加第一个原子</text><text x="310" y="232">支持点击、触摸与拖动</text></g>}
  </svg>
}

function SpatialPreview({ graph, rotation }: { graph: MolecularGraph; rotation: number }) {
  const evaluation = evaluateGraph(graph, null, true)
  const suggestion = evaluation.results.find((item) => item.ruleId === 'vsepr.geometry')?.studentMessage ?? '添加并连接原子后显示 VSEPR 建议。'
  return <section className="spatial-preview" aria-label="三维构型预览层"><div className="preview-orbit" style={{ transform: `rotateY(${rotation}deg) rotateX(58deg)` }}><span className="preview-core">{graph.atoms[0]?.element ?? '∴'}</span>{graph.atoms.slice(1, 7).map((atom, index) => <i key={atom.id} style={{ '--angle': `${index * (360 / Math.max(1, graph.atoms.length - 1))}deg`, '--radius': `${Math.min(88, 40 + graph.atoms.length * 5)}px`, background: ELEMENT_COLORS[atom.element] } as React.CSSProperties}>{atom.element}</i>)}</div><p>{suggestion}</p><small>预览只提供基础 VSEPR 方向建议，不会修改学生拓扑答案。</small></section>
}

export function StudentLab({ onBack, initialTask }: StudentLabProps) {
  const allTasks = useMemo(() => [...builtinTasks, ...loadUserTasks()], [])
  const [mode, setMode] = useState<Mode>('task')
  const [task, setTask] = useState<StudentTask | null>(initialTask??null)
  const [history, setHistory] = useState<GraphHistory>(() => initialHistory(initialTask??null))
  const [liveGraph, setLiveGraph] = useState<MolecularGraph | null>(null)
  const [selectedAtoms, setSelectedAtoms] = useState<string[]>([])
  const [selectedBond, setSelectedBond] = useState<string | null>(null)
  const [rotation, setRotation] = useState(0)
  const [pendingLayout, setPendingLayout] = useState<MolecularGraph | null>(null)
  const [dragging, setDragging] = useState<{ id: string; startX: number; startY: number; graph: MolecularGraph } | null>(null)
  const [hintEvents, setHintEvents] = useState<HintEvent[]>([])
  const [submissionCount, setSubmissionCount] = useState(0)
  const [final, setFinal] = useState<{ verdict: Verdict; results: ValidationResult[]; conflict: boolean; backendUnavailable?: boolean } | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const graph = liveGraph ?? currentGraph(history)
  const realtime = useMemo(() => evaluateGraph(graph, task, true), [graph, task])

  const commit = (label: string, next: MolecularGraph) => { setHistory((value) => execute(value, label, next)); setLiveGraph(null); setFinal(null) }
  const openTask = (nextTask: StudentTask) => { setTask(nextTask); setMode('task'); setHistory(initialHistory(nextTask)); setSelectedAtoms([]); setSelectedBond(null); setHintEvents([]); setSubmissionCount(0); setFinal(null) }
  const startFree = () => { setMode('free'); setTask(null); setHistory(initialHistory(null)); setSelectedAtoms([]); setSelectedBond(null); setHintEvents([]); setFinal(null) }
  const add = (element: ElementSymbol) => commit(`添加 ${element} 原子`, addAtom(graph, element))
  const chooseAtom = (id: string) => { setSelectedBond(null); setSelectedAtoms((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current.slice(-1), id]) }
  const bond = (order: BondOrder) => { if (selectedAtoms.length === 2) { commit(`建立或改变${order === 1 ? '单' : order === 2 ? '双' : '三'}键`, setBond(graph, selectedAtoms[0]!, selectedAtoms[1]!, order)); setSelectedAtoms([]) } }
  const deleteSelected = () => {
    if (selectedBond) { commit('删除化学键', removeBond(graph, selectedBond)); setSelectedBond(null); return }
    if (selectedAtoms.length) { let next = graph; selectedAtoms.forEach((id) => { next = removeAtom(next, id) }); commit('删除原子', next); setSelectedAtoms([]) }
  }
  const updateAtom = (kind: 'lonePairs' | 'formalCharge', delta: number) => {
    const atom = graph.atoms.find((item) => item.id === selectedAtoms[0]); if (!atom || selectedAtoms.length !== 1) return
    const value = Math.max(kind === 'formalCharge' ? -3 : 0, Math.min(kind === 'formalCharge' ? 3 : 6, atom[kind] + delta))
    commit(`${kind === 'lonePairs' ? '调整孤电子对' : '调整形式电荷'}为 ${value}`, setAtomProperty(graph, atom.id, { [kind]: value }))
  }
  const onPointerDown = (id: string, event: React.PointerEvent<SVGGElement>) => { const atom = graph.atoms.find((item) => item.id === id); if (!atom) return; event.currentTarget.setPointerCapture(event.pointerId); setDragging({ id, startX: event.clientX, startY: event.clientY, graph: cloneGraph(graph) }) }
  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => { if (!dragging) return; const atom = dragging.graph.atoms.find((item) => item.id === dragging.id)!; const scaleX = 620 / event.currentTarget.getBoundingClientRect().width; const scaleY = 430 / event.currentTarget.getBoundingClientRect().height; setLiveGraph(moveAtom(dragging.graph, dragging.id, atom.x + (event.clientX - dragging.startX) * scaleX, atom.y + (event.clientY - dragging.startY) * scaleY)) }
  const onPointerUp = () => { if (!dragging) return; if (liveGraph) commit('拖动原子', liveGraph); setDragging(null) }
  const useHint = () => {
    if (!task || hintEvents.length >= task.hintLimit) return
    const finding = realtime.results.find((item) => item.hints && (item.severity === 'error' || item.severity === 'warning'))
    const level = Math.min(3, hintEvents.filter((item) => item.ruleId === (finding?.ruleId ?? 'task')).length + 1) as 1 | 2 | 3
    const message = finding?.hints?.[level - 1] ?? task.hints[level - 1]!
    setHintEvents((events) => [...events, { id: crypto.randomUUID(), timestamp: new Date().toISOString(), level, ruleId: finding?.ruleId ?? 'task', message }])
  }
  const submit = async () => {
    const frontend = evaluateGraph(graph, task, false)
    setSubmissionCount((count) => count + 1)
    try {
      const backend = await validateStudentSubmission(graph, task)
      recordValidationConflict(frontend.verdict, backend.verdict, task?.id ?? null)
      const backendIsSuccess = backend.verdict === 'correct-exact' && frontend.verdict === 'correct-equivalent'
      const verdict = backendIsSuccess ? 'correct-equivalent' : backend.verdict
      setFinal({ verdict, results: [...frontend.results, ...backend.results], conflict: frontend.verdict !== backend.verdict && !backendIsSuccess })
    } catch {
      setFinal({ verdict: frontend.verdict, results: frontend.results, conflict: false, backendUnavailable: true })
    }
  }
  const exportAttempt = () => {
    const attempt: Attempt = { schemaVersion: '1.0.0', id: crypto.randomUUID(), taskId: task?.id ?? null, taskVersion: task?.taskVersion ?? null, ruleVersion: task?.ruleVersion ?? RULE_VERSION, startedAt: history.entries[0]!.timestamp, submittedAt: final ? new Date().toISOString() : null, graph, history: history.entries, hintEvents, submissionCount, verdict: final?.verdict ?? null, results: final?.results ?? [], backendVerdict: final?.verdict ?? null, frontendBackendConflict: final?.conflict ?? false }
    downloadJson(`微观化学作答-${task?.id ?? '自由探索'}.json`, attempt)
  }

  if (mode === 'task' && !task) return <main className="student-home"><header className="lab-header"><button onClick={onBack} aria-label="返回模板库"><ArrowLeft /> 返回</button><div><h1>学生探索实验室</h1><p>操作结构，读懂每一条可解释反馈。</p></div><button className="free-button" onClick={startFree}><Atom /> 自由探索模式</button></header><section className="scope-banner"><BookOpenCheck /><div><b>当前为有限、明确的高中常见范围</b><p>支持 H、C、N、O、F、P、S、Cl 的常见小分子基础规则；复杂共振、自由基、配位体系和完整立体化学会诚实标注范围外。</p></div></section><section className="task-gallery"><div className="section-heading"><div><h2>10 个首批任务</h2></div><p>{allTasks.filter((item) => item.reviewStatus === 'reviewed').length} 题已审核</p></div><div className="task-grid">{allTasks.map((item, index) => <article key={item.id} className={item.scope === 'out-of-scope' ? 'scope-task' : ''}><span className="task-number">{String(index + 1).padStart(2, '0')}</span><div className="task-flags"><em>{item.reviewStatus === 'reviewed' ? '教师已审核' : '待审核'}</em>{item.allowMultipleAnswers && <em>允许多个答案</em>}</div><h3>{item.title}</h3><p>{item.prompt}</p><ul>{item.learningObjectives.map((objective) => <li key={objective}>{objective}</li>)}</ul><button onClick={() => openTask(item)}>开始任务 <Send size={16} /></button></article>)}</div></section></main>

  return <main className="student-lab" data-testid="student-lab"><header className="lab-header compact"><button onClick={() => { setTask(null); setMode('task') }} aria-label="返回任务列表"><ArrowLeft /> 任务列表</button><div><h1>{mode === 'free' ? '自由探索' : task?.title}</h1><p>{mode === 'free' ? '系统实时提示，但不强迫唯一答案。' : task?.prompt}</p></div><span className="rule-chip">规则 {task?.ruleVersion ?? RULE_VERSION}</span></header>
    <section className="live-summary" aria-live="polite"><div><span>分子式</span><b data-testid="live-formula">{graphFormula(graph)}</b></div><div><span>净电荷</span><b data-testid="live-charge">{netCharge(graph) > 0 ? '+' : ''}{netCharge(graph)}</b></div><div className={realtime.problemCount ? 'has-problem' : ''}><span>待解决问题</span><b data-testid="problem-count">{realtime.problemCount}</b></div><div><span>已用提示</span><b>{hintEvents.length}/{task?.hintLimit ?? '∞'}</b></div></section>
    <div className="lab-workspace"><aside className="builder-tools" aria-label="搭建工具"><section><h2>1. 添加原子</h2><div className="element-grid">{commonElements.map((element) => { const allowed = !task || task.allowedElements.includes(element); return <button key={element} disabled={!allowed} onClick={() => add(element)} aria-label={`添加 ${element} 原子`}><i style={{ background: ELEMENT_COLORS[element] }}>{element}</i><span>{allowed ? '添加' : '本题禁用'}</span></button> })}</div></section><section><h2>2. 建立化学键</h2><p>选择两个原子，再选择键级。</p><div className="bond-buttons"><button disabled={selectedAtoms.length !== 2} onClick={() => bond(1)}>— 单键</button><button disabled={selectedAtoms.length !== 2} onClick={() => bond(2)}>= 双键</button><button disabled={selectedAtoms.length !== 2} onClick={() => bond(3)}>≡ 三键</button></div></section><section><h2>3. 原子电子</h2><div className="stepper"><span>孤电子对</span><button aria-label="删除一对孤电子对" onClick={() => updateAtom('lonePairs', -1)} disabled={selectedAtoms.length !== 1}><Minus /></button><b>{graph.atoms.find((item) => item.id === selectedAtoms[0])?.lonePairs ?? '—'}</b><button aria-label="添加一对孤电子对" onClick={() => updateAtom('lonePairs', 1)} disabled={selectedAtoms.length !== 1}><Plus /></button></div><div className="stepper"><span>形式电荷</span><button aria-label="形式电荷减一" onClick={() => updateAtom('formalCharge', -1)} disabled={selectedAtoms.length !== 1}><Minus /></button><b>{graph.atoms.find((item) => item.id === selectedAtoms[0])?.formalCharge ?? '—'}</b><button aria-label="形式电荷加一" onClick={() => updateAtom('formalCharge', 1)} disabled={selectedAtoms.length !== 1}><Plus /></button></div></section></aside>
      <section className="builder-main"><div className="edit-toolbar" aria-label="编辑命令"><button onClick={() => { setHistory((value) => undo(value)); setFinal(null) }} disabled={history.index === 0} aria-label="撤销上一步"><Undo2 /> 撤销</button><button onClick={() => { setHistory((value) => redo(value)); setFinal(null) }} disabled={history.index === history.entries.length - 1} aria-label="重做下一步"><Redo2 /> 重做</button><button onClick={deleteSelected} disabled={!selectedBond && selectedAtoms.length === 0} aria-label="删除所选原子或化学键"><Trash2 /> 删除所选</button><button onClick={() => setPendingLayout(suggestedLayout(graph))} disabled={graph.atoms.length < 2} aria-label="预览自动布局建议"><LayoutTemplate /> 布局建议</button><button onClick={() => commit('清空画布', EMPTY_GRAPH)} disabled={!graph.atoms.length} aria-label="清空全部结构"><Eraser /> 清空</button></div>
        <StructureCanvas graph={pendingLayout ?? graph} rotation={rotation} selectedAtoms={selectedAtoms} selectedBond={selectedBond} findings={realtime.results} onAtomPointerDown={onPointerDown} onAtomClick={chooseAtom} onBondClick={(id) => { setSelectedBond(id); setSelectedAtoms([]) }} onCanvasPointerMove={onPointerMove} onCanvasPointerUp={onPointerUp} />
        {pendingLayout && <div className="layout-confirm" role="dialog" aria-label="布局建议确认"><p>这是预览，尚未修改答案。是否采用？</p><button onClick={() => { commit('确认自动布局建议', pendingLayout); setPendingLayout(null) }}><CheckCircle2 /> 确认采用</button><button onClick={() => setPendingLayout(null)}>取消</button></div>}
        <label className="rotation-control"><RotateCcw /> 整体旋转 <input type="range" min="-180" max="180" value={rotation} onChange={(event) => setRotation(Number(event.target.value))} aria-label="整体旋转角度" /><output>{rotation}°</output></label>
      </section>
      <aside className="feedback-panel"><SpatialPreview graph={graph} rotation={rotation} /><section><h2>实时解释</h2><div className="finding-list">{realtime.results.filter((item) => item.severity !== 'success').slice(0, 5).map((item, index) => <article key={`${item.ruleId}-${index}`} className={item.severity}><span aria-hidden="true">{item.severity === 'error' ? '!' : item.severity === 'warning' ? '△' : 'i'}</span><div><b>{item.studentMessage}</b><small>{item.ruleId}</small></div></article>)}{realtime.problemCount === 0 && graph.atoms.length > 0 && <article className="success"><CheckCircle2 /><div><b>当前实时规则没有发现待解决问题。</b><small>提交时仍以后端最终校验为准。</small></div></article>}</div></section>{task && <section className="hint-section"><button onClick={useHint} disabled={hintEvents.length >= task.hintLimit}><CircleHelp /> 获取下一层提示</button>{hintEvents.map((event) => <p key={event.id}><b>第 {event.level} 层</b>{event.message}</p>)}</section>}</aside>
    </div>
    <section className="lab-bottom"><button onClick={() => setShowHistory((value) => !value)}><History /> {showHistory ? '收起' : '查看'}修改历史（{history.entries.length - 1}）</button><button className="submit-button" onClick={() => void submit()} disabled={!!task && submissionCount >= task.maxAttempts}><Send /> 提交检查 {task && `(${submissionCount}/${task.maxAttempts})`}</button><button onClick={exportAttempt}><Download /> 导出单次作答报告</button></section>
    {showHistory && <section className="history-list"><h2>修改历史</h2>{history.entries.map((entry, index) => <button className={index === history.index ? 'active' : ''} key={entry.id} onClick={() => { const reset = createHistory(entry.graph); setHistory(reset); setFinal(null) }}><b>{index}. {entry.label}</b><span>{new Date(entry.timestamp).toLocaleTimeString('zh-CN')}</span></button>)}</section>}
    {final && <section className={`submission-result verdict-${final.verdict}`} aria-live="assertive"><div className="result-heading"><span>{final.verdict === 'correct-exact' || final.verdict === 'correct-equivalent' ? '✓' : final.verdict === 'out-of-scope' ? '?' : '!'}</span><div><small>提交结果</small><h2>{verdictText[final.verdict]}</h2></div></div>{final.backendUnavailable && <p className="backend-warning">后端最终校验不可用：下面仅是本地暂存反馈，不能视为最终成绩。</p>}{final.conflict && <p className="backend-warning">前后端判定存在差异，已按后端最终校验显示并记录匿名差异日志。</p>}{task && <p className="answer-explanation">{task.answerExplanation}</p>}<div className="full-results">{final.results.filter((item, index, list) => list.findIndex((other) => other.ruleId === item.ruleId && other.studentMessage === item.studentMessage) === index).map((item, index) => <article key={`${item.ruleId}-${index}`}><b>{item.studentMessage}</b><p>{item.teacherMessage}</p><small>涉及原子：{item.atomIds.join('、') || '无特定原子'} · 规则 {item.ruleId}</small></article>)}</div></section>}
  </main>
}

const commonElements: ElementSymbol[] = ['H', 'C', 'N', 'O', 'F', 'P', 'S', 'Cl']
