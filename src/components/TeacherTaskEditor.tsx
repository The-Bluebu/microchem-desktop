import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, Download, Eye, FileJson, Save, ShieldCheck, Upload } from 'lucide-react'
import { chemicalEntities } from '../data/entities'
import { graphFormula, netCharge } from '../student/graph'
import { RuleIdSchema, StudentTaskSchema, type ElementSymbol, type RuleId, type StudentTask } from '../student/schema'
import { builtinTasks, chemicalEntityToTask, loadUserTasks, saveUserTask } from '../student/tasks'

interface TeacherTaskEditorProps { onBack: () => void }
const elements: ElementSymbol[] = ['H', 'C', 'N', 'O', 'F', 'P', 'S', 'Cl']
const ruleLabels: Record<RuleId, string> = { 'scope.supported': '支持范围', 'graph.integrity': '图结构与连通性', 'valence.common': '常见价态', 'charge.formal': '形式电荷/净电荷', 'electrons.octet': '二电子/八隅体与例外', 'lone-pairs.count': '孤电子对', 'vsepr.geometry': 'VSEPR 构型建议', 'formula.match': '分子式', 'graph.target': '目标图同构/子结构' }

function downloadTask(task: StudentTask) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(task, null, 2)], { type: 'application/json;charset=utf-8' }))
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${task.id}-v${task.taskVersion}.json`; anchor.click(); URL.revokeObjectURL(url)
}

export function TeacherTaskEditor({ onBack }: TeacherTaskEditorProps) {
  const [userTasks, setUserTasks] = useState<StudentTask[]>(() => loadUserTasks())
  const allTasks = useMemo(() => [...builtinTasks, ...userTasks], [userTasks])
  const [draft, setDraft] = useState<StudentTask>(() => ({ ...structuredClone(builtinTasks[0]!), id: `user-task-${Date.now().toString(36)}`, title: `${builtinTasks[0]!.title}（副本）`, reviewStatus: 'pending', contentOrigin: 'user' }))
  const [preview, setPreview] = useState(false)
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const chooseTask = (task: StudentTask) => { setDraft({ ...structuredClone(task), id: task.contentOrigin === 'builtin' ? `user-${task.id}-${Date.now().toString(36)}` : task.id, title: task.contentOrigin === 'builtin' ? `${task.title}（副本）` : task.title, reviewStatus: task.contentOrigin === 'builtin' ? 'pending' : task.reviewStatus, contentOrigin: 'user' }); setNotice('') }
  const chooseEntity = (id: string) => {
    const entity = chemicalEntities.find((item) => item.id === id); if (!entity) return
    try { setDraft(chemicalEntityToTask(entity)); setNotice(`已从 ChemicalEntity ${entity.id} 无损复制目标 MolecularGraph。`) } catch (cause) { setNotice(cause instanceof Error ? cause.message : '该结构不能转成任务') }
  }
  const patch = <K extends keyof StudentTask>(key: K, value: StudentTask[K]) => setDraft((current) => ({ ...current, [key]: value }))
  const save = () => {
    const parsed = StudentTaskSchema.safeParse(draft)
    if (!parsed.success) { setNotice(`保存失败：${parsed.error.issues[0]?.path.join('.') || '任务'} ${parsed.error.issues[0]?.message}`); return }
    const saved = saveUserTask(parsed.data); setUserTasks((current) => [...current.filter((item) => item.id !== saved.id), saved]); setNotice('任务已按版本化 Schema 保存在本机。')
  }
  const importFile = async (file?: File) => {
    if (!file) return
    try { const parsed = StudentTaskSchema.parse(JSON.parse(await file.text())); setDraft(parsed); setNotice(`已导入 ${parsed.id}；保存前可继续审核和编辑。`) } catch { setNotice('导入失败：文件不是兼容的 Stage 3 StudentTask JSON。') }
  }

  return <main className="teacher-editor"><header className="lab-header"><button onClick={onBack}><ArrowLeft /> 返回模板库</button><div><h1>教师任务编辑</h1><p>从明确结构出发，配置可审阅的规则、提示与解析。</p></div><span className="review-badge"><ShieldCheck /> {draft.reviewStatus === 'reviewed' ? '化学教师已审核' : '待化学教师审核'}</span></header>
    <section className="teacher-source"><label><b>从内置/已有任务创建</b><select aria-label="选择已有任务" value="" onChange={(event) => { const task = allTasks.find((item) => item.id === event.target.value); if (task) chooseTask(task) }}><option value="">选择任务模板…</option>{allTasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label><label><b>从第二阶段 ChemicalEntity 创建</b><select aria-label="选择 ChemicalEntity" value="" onChange={(event) => chooseEntity(event.target.value)}><option value="">选择明确结构…</option>{chemicalEntities.map((entity) => <option key={entity.id} value={entity.id} disabled={!entity.molecularGraph}>{entity.nameZh} · {entity.formula}{entity.molecularGraph ? '' : '（缺少拓扑）'}</option>)}</select></label><div className="json-actions"><button onClick={() => fileRef.current?.click()}><Upload /> 导入 JSON</button><input ref={fileRef} hidden type="file" accept=".json,application/json" onChange={(event) => void importFile(event.target.files?.[0])} /><button onClick={() => downloadTask(draft)}><Download /> 导出 JSON</button></div></section>
    {notice && <div className="teacher-notice" role="status">{notice}</div>}
    <div className="teacher-layout"><section className="author-form"><div className="form-heading"><FileJson /><div><h2>任务内容与判定</h2><p>任务版本 {draft.taskVersion} · 规则版本 {draft.ruleVersion}</p></div></div><div className="field-grid"><label><span>任务标题</span><input value={draft.title} onChange={(event) => patch('title', event.target.value)} /></label><label><span>任务 ID</span><input value={draft.id} onChange={(event) => patch('id', event.target.value.replace(/[^a-z0-9-]/gi, '-'))} /></label><label className="wide"><span>题目</span><textarea rows={3} value={draft.prompt} onChange={(event) => patch('prompt', event.target.value)} /></label><label><span>目标分子式（可留空）</span><input value={draft.targetFormula ?? ''} onChange={(event) => patch('targetFormula', event.target.value || null)} /></label><label><span>目标净电荷（可留空）</span><input type="number" value={draft.targetNetCharge ?? ''} onChange={(event) => patch('targetNetCharge', event.target.value === '' ? null : Number(event.target.value))} /></label><label><span>最大提交次数</span><input type="number" min="1" max="20" value={draft.maxAttempts} onChange={(event) => patch('maxAttempts', Number(event.target.value))} /></label><label><span>提示次数</span><input type="number" min="0" max="20" value={draft.hintLimit} onChange={(event) => patch('hintLimit', Number(event.target.value))} /></label><label><span>判定严格程度</span><select value={draft.strictness} onChange={(event) => patch('strictness', event.target.value as StudentTask['strictness'])}><option value="guided">引导</option><option value="standard">标准</option><option value="strict">严格（含孤对/电荷）</option></select></label><label><span>审核状态</span><select value={draft.reviewStatus} onChange={(event) => patch('reviewStatus', event.target.value as StudentTask['reviewStatus'])}><option value="pending">待审核</option><option value="reviewed">化学教师已审核</option></select></label></div>
      <label className="field-block"><b>学习目标（每行一项）</b><textarea rows={3} value={draft.learningObjectives.join('\n')} onChange={(event) => patch('learningObjectives', event.target.value.split('\n').map((item) => item.trim()).filter(Boolean))} /></label>
      <div className="field-grid author-boundary"><label><span>系统范围</span><select value={draft.scope} onChange={(event) => patch('scope', event.target.value as StudentTask['scope'])}><option value="supported">模型支持</option><option value="out-of-scope">明确范围外</option></select></label><label><span>答案关系</span><select value={draft.acceptedRelationship} onChange={(event) => patch('acceptedRelationship', event.target.value as StudentTask['acceptedRelationship'])}><option value="exact">目标图同构</option><option value="substructure">包含目标子结构</option><option value="any-valid">任一模型内合法结构</option></select></label><label className="wide"><span>范围说明</span><textarea rows={2} value={draft.scopeNote} onChange={(event) => patch('scopeNote', event.target.value)} /></label></div>
      <fieldset><legend>允许元素</legend><div className="check-grid">{elements.map((element) => <label key={element}><input type="checkbox" checked={draft.allowedElements.includes(element)} onChange={(event) => patch('allowedElements', event.target.checked ? [...draft.allowedElements, element] : draft.allowedElements.filter((item) => item !== element))} /> {element}</label>)}</div></fieldset>
      <fieldset><legend>启用判定规则</legend><div className="rule-checks">{RuleIdSchema.options.map((id) => <label key={id}><input type="checkbox" checked={draft.enabledRuleIds.includes(id)} onChange={(event) => patch('enabledRuleIds', event.target.checked ? [...draft.enabledRuleIds, id] : draft.enabledRuleIds.filter((item) => item !== id))} /><span><b>{ruleLabels[id]}</b><small>{id}</small></span></label>)}</div></fieldset>
      <fieldset><legend>三级提示</legend>{draft.hints.map((hint, index) => <label className="hint-edit" key={index}><span>第 {index + 1} 层{index === 0 ? '（只描述现象）' : index === 1 ? '（知识方向）' : '（指出修改对象）'}</span><textarea rows={2} value={hint} onChange={(event) => { const hints = [...draft.hints] as [string, string, string]; hints[index] = event.target.value; patch('hints', hints) }} /></label>)}</fieldset>
      <label className="field-block"><b>答案解析</b><textarea rows={4} value={draft.answerExplanation} onChange={(event) => patch('answerExplanation', event.target.value)} /></label><div className="author-actions"><button onClick={() => setPreview((value) => !value)}><Eye /> {preview ? '关闭' : '打开'}学生视角预览</button><button className="primary-button" onClick={save}><Save /> 保存任务</button></div></section>
      <aside className="task-inspector"><h2>目标结构</h2>{draft.targets.map((target) => <article key={target.id}><b>{target.label}</b><span>{graphFormula(target.graph)} · 净电荷 {netCharge(target.graph)}</span><small>{target.graph.atoms.length} 原子 / {target.graph.bonds.length} 键</small><p>{target.note}</p></article>)}<h2>内容状态</h2><dl><div><dt>来源</dt><dd>{draft.sourceEntityId ? `ChemicalEntity ${draft.sourceEntityId}` : '任务模板'}</dd></div><div><dt>等价答案</dt><dd>{draft.allowMultipleAnswers ? '允许' : '单目标'}</dd></div><div><dt>系统边界</dt><dd>{draft.scope === 'supported' ? '模型支持' : '明确范围外'}</dd></div></dl></aside>
    </div>
    {preview && <section className="student-preview" aria-label="学生视角预览"><small>学生视角预览</small><h2>{draft.title}</h2><p>{draft.prompt}</p><div><b>允许元素</b>{draft.allowedElements.join(' · ')}</div><div><b>学习目标</b>{draft.learningObjectives.join('；')}</div><button disabled>开始搭建（预览）</button></section>}
  </main>
}
