import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, ChevronRight, FlaskConical, Info, LoaderCircle, OctagonAlert, PenTool, Search, ShieldAlert, Upload, X } from 'lucide-react'
import type { LessonTemplate, ChemicalEntity } from '../schema/lessonSchema'
import { registerUserEntity } from '../data/entities'
import { registerUserTemplate } from '../data/templates'
import { cancelConformerJob, createConformerJob, getConformerJob, searchSubstances, validateStructure } from '../chemistry/api'
import type { ChemistryInput, ConformerJob, InputFormat, SearchCandidate, SearchResult, ValidationResult } from '../chemistry/types'
import type { KetcherPanelHandle } from './KetcherPanel'
import { ConformerResults } from './ConformerResults'
import { conformerProvenance, convergenceLabel } from '../chemistry/conformer'
import { graphFromMolfile } from '../student/graph'
import { ApiRequestError } from '../chemistry/http'

const KetcherPanel = lazy(() => import('./KetcherPanel'))
type InputMode = 'draw' | 'smiles' | 'file' | 'search'
const FINAL_JOBS = new Set(['completed', 'failed', 'cancelled', 'timeout'])

export interface ConformerSceneResult {
  title: string
  formula: string
  sdf: string
  provenance: string
  normalizedSmiles: string
}

interface CreateStructureWizardProps {
  proposal?:{name:string;smiles:string;sourceNote?:string}
  embedded?:boolean
  onBack: () => void
  onOpenLesson?: (template: LessonTemplate) => void
  onAddToScene?: (result: ConformerSceneResult) => boolean
}
interface CheckedInput { input: ChemistryInput; revision: number; validation: ValidationResult }
interface ConformerRun { checked: CheckedInput; job: ConformerJob }

function blankTemplate(entity: ChemicalEntity, provenance: string, convergence: string): LessonTemplate {
  const baseState = { style: 'ball-stick' as const, showLabels: true, showAngles: false, showLonePairs: false, background: '#f7faf8' }
  return {
    schemaVersion: '1.0.0', id: `user-lesson-${entity.id}`, title: `${entity.nameZh}：自建结构演示`, category: '有机物结构',
    gradeChapter: '用户自建课程', knowledgePoints: [entity.nameZh, entity.formula, '三维构象'],
    learningObjectives: ['观察并描述分子的三维结构', '说明自动生成构象的适用边界'], durationMinutes: 2,
    entityIds: [entity.id], version: '1.0.0', boundaryNote: `用户自建、待教师审核。${provenance}。温度、溶剂和实验条件可能改变构象分布。`,
    accent: '#6b5f38', contentOrigin: 'user', steps: [
      { id: 'observe', title: '观察三维骨架', narration: `旋转观察 ${entity.nameZh} 的三维骨架与原子连接。`, durationMs: 5000, pauseOnEnter: false, camera: { rotation: [0, 0, 0], zoom: 1 }, modelState: baseState, actions: [{ type: 'modelStyle', style: 'ball-stick' }, { type: 'show', target: 'labels' }, { type: 'wait', durationMs: 4300 }] },
      { id: 'boundary', title: '说明模型边界', narration: `该坐标来自本机力场计算，${convergence}。温度、溶剂和实验条件可能改变构象分布。`, durationMs: 6000, pauseOnEnter: true, camera: { rotation: [10, 35, 0], zoom: 1.1 }, modelState: baseState, actions: [{ type: 'camera', rotation: [10, 35, 0], zoom: 1.1, durationMs: 700 }, { type: 'wait', durationMs: 5300 }] },
    ],
  }
}

export function CreateStructureWizard({ proposal, embedded=false, onBack, onOpenLesson, onAddToScene }: CreateStructureWizardProps) {
  const [step, setStep] = useState(1)
  const [mode, setMode] = useState<InputMode>('smiles')
  const [smiles, setSmiles] = useState(proposal?.smiles??'')
  const [fileContent, setFileContent] = useState('')
  const [fileFormat, setFileFormat] = useState<InputFormat>('molfile')
  const [fileName, setFileName] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null)
  const [selectedCandidate, setSelectedCandidate] = useState<SearchCandidate | null>(null)
  const [advanced, setAdvanced] = useState(false)
  const [drawMounted, setDrawMounted] = useState(false)
  const [checked, setChecked] = useState<CheckedInput | null>(null)
  const [warningConfirmed, setWarningConfirmed] = useState(false)
  const [run, setRun] = useState<ConformerRun | null>(null)
  const [history, setHistory] = useState<ConformerRun[]>([])
  const [historyId, setHistoryId] = useState<string>()
  const [pollAttempt, setPollAttempt] = useState(0)
  const [selectedConformer, setSelectedConformer] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pollError, setPollError] = useState('')
  const [form, setForm] = useState({ nameZh: proposal?.name??'', nameEn: '', source: proposal?.sourceNote??(proposal?'AI 辅助选材，经本机 RDKit 生成':'用户绘制/输入，经本机 RDKit 生成'), notes: '', teachingUse: '' })
  const ketcherRef = useRef<KetcherPanelHandle>(null)
  const revisionRef = useRef(0)
  const [revision, setRevision] = useState(0)
  const modeRef = useRef<InputMode>('smiles')
  const markEdited = useCallback(() => { setRevision(++revisionRef.current) }, [])
  const markDrawingEdited = useCallback(() => {
    if (modeRef.current === 'draw') markEdited()
  }, [markEdited])
  const validation = checked?.validation
  const jobId = run?.job.job_id
  const activeJobStatus = run?.job.status
  const activeRun = activeJobStatus !== undefined && !FINAL_JOBS.has(activeJobStatus)
  const displayed = historyId ? history.find(item => item.job.job_id === historyId) ?? null : run
  const job = displayed?.job
  const stale = displayed !== null && displayed.checked.revision !== revision
  const checkedRun = displayed?.checked
  const canSave = job?.status === 'completed' && !stale && Boolean(job.conformers[selectedConformer])

  const updateRun = useCallback((snapshot: CheckedInput, current: ConformerJob) => {
    setRun(previous => previous?.job.job_id === current.job_id && !FINAL_JOBS.has(previous.job.status)
      ? { checked: snapshot, job: current } : previous)
    if (current.status === 'completed') {
      setHistory(previous => previous.some(result => result.job.job_id === current.job_id) ? previous : [...previous, { checked: snapshot, job: current }])
    }
  }, [])

  useEffect(() => {
    const snapshot = run?.checked
    if (!jobId || !snapshot || !activeRun) return
    let stopped = false
    let timer = 0
    let failures = 0
    const poll = async () => {
      try {
        const current = await getConformerJob(jobId)
        if (stopped) return
        updateRun(snapshot, current)
        setPollError('')
        failures = 0
        if (!FINAL_JOBS.has(current.status)) timer = window.setTimeout(poll, 1000)
      } catch (cause) {
        if (stopped) return
        const message = cause instanceof Error ? cause.message : '任务状态读取失败'
        if (cause instanceof ApiRequestError && cause.status === 404) {
          setRun(previous => previous?.job.job_id === jobId && !FINAL_JOBS.has(previous.job.status)
            ? { ...previous, job: { ...previous.job, status: 'failed', message, error_code: 'JOB_NOT_FOUND' } } : previous)
          setPollError('')
          return
        }
        setPollError(message)
        if (cause instanceof ApiRequestError && (cause.status === 0 || cause.status === 429 || cause.status === 503) && ++failures <= 3) {
          timer = window.setTimeout(poll, Math.max(cause.retryAfter * 1000, 1000 * 2 ** failures))
        }
      }
    }
    timer = window.setTimeout(poll, 1000)
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [activeRun, jobId, pollAttempt, run?.checked, updateRun])

  const chooseMode = (next: InputMode) => {
    if (next === mode) return
    modeRef.current = next
    setMode(next)
    if (next === 'draw') setDrawMounted(true)
    setError('')
    markEdited()
  }

  const doSearch = async (external = false) => {
    if (!searchQuery.trim()) return
    setBusy(true); setError('')
    try { setSearchResult(await searchSubstances(searchQuery, external)) }
    catch (cause) { setError(cause instanceof Error ? cause.message : '搜索失败') }
    finally { setBusy(false) }
  }

  const check = async () => {
    setBusy(true); setError(''); setWarningConfirmed(false)
    const checkedRevision = revisionRef.current
    try {
      let structure = smiles
      let format: InputFormat = 'smiles'
      if (mode === 'draw') {
        if (!ketcherRef.current) throw new Error('二维编辑器仍在初始化，请稍候。')
        structure = await ketcherRef.current.getMolfile()
        format = 'molfile'
      }
      if (mode === 'file') { structure = fileContent; format = fileFormat }
      if (mode === 'search') {
        if (!selectedCandidate) throw new Error('请先从候选列表中选择一个明确结构，不能只凭分子式唯一生成。')
        structure = selectedCandidate.smiles
      }
      const result = await validateStructure(structure, format)
      if (checkedRevision !== revisionRef.current) throw new Error('输入在检查时发生更改，请重新检查。')
      setChecked({ input: { structure, format }, revision: checkedRevision, validation: result }); setStep(2)
      if (mode === 'search' && result.properties) setForm((current) => ({ ...current, nameZh: selectedCandidate?.name_zh ?? current.nameZh, nameEn: selectedCandidate?.name_en ?? current.nameEn }))
    } catch (cause) { setError(cause instanceof Error ? cause.message : '结构检查失败') }
    finally { setBusy(false) }
  }

  const readFile = async (file: File | undefined) => {
    if (!file) return
    setError('')
    const suffix = file.name.split('.').pop()?.toLowerCase()
    if (suffix !== 'mol' && suffix !== 'sdf') { setError('只接受 .mol 或 .sdf 文件。'); return }
    if (file.size > 200_000) { setError('文件超过 200 KB 限制，未读取。'); return }
    setBusy(true)
    try {
      const content = await file.text()
      setFileContent(content); setFileFormat(suffix === 'sdf' ? 'sdf' : 'molfile'); setFileName(file.name)
      markEdited()
    } catch {
      setError('文件读取失败。')
    } finally { setBusy(false) }
  }

  const generate = async () => {
    if (!checked || checked.revision !== revisionRef.current || !validation?.valid || !validation.normalized || activeRun) return
    setBusy(true); setError('')
    try {
      const id = await createConformerJob(validation.normalized.canonical_smiles, 3, checked.input)
      setRun({ checked, job: { job_id: id, status: 'queued', progress: 0, message: '任务已进入本机计算队列', method: null, hydrogens_added: false, optimized: false, stereochemistry_preserved: null, conformers: [], error_code: null, limitation: '这些结果是合理构象。' } })
      setHistoryId(undefined); setSelectedConformer(0); setPollError(''); setStep(3)
    } catch (cause) { setError(cause instanceof Error ? cause.message : '无法创建任务') }
    finally { setBusy(false) }
  }

  const cancel = async () => {
    if (!jobId || !run) return
    try { updateRun(run.checked, await cancelConformerJob(jobId)) } catch (cause) { setError(cause instanceof Error ? cause.message : '取消失败') }
  }

  const saveAndOpen = () => {
    const conformer = job?.conformers[selectedConformer]
    const generatedValidation = checkedRun?.validation
    const title = form.nameZh.trim()
    if (!canSave || !job || !conformer || !generatedValidation?.properties || !generatedValidation.normalized || !title) {
      setError('请填写中文名，并选择一个当前构象。')
      return
    }
    const normalizedSmiles = generatedValidation.normalized.canonical_smiles
    if(proposal && normalizedSmiles!==proposal.smiles && title===proposal.name){
      setError('结构已修改，请核对实际结构并更新名称。')
      return
    }
    const provenance = [form.source.trim(), conformerProvenance(job, conformer)].filter(Boolean).join(' · ')
    if (onAddToScene) {
      const added = onAddToScene({ title, formula: generatedValidation.properties.formula, sdf: conformer.sdf, provenance, normalizedSmiles })
      if (added) onBack()
      else setError('当前工程未接收该构象，可以继续查看并重试。')
      return
    }
    if (!onOpenLesson || !form.nameEn.trim()) {
      setError('请填写英文名后保存。')
      return
    }
    const id = `${Date.now().toString(36)}-${normalizedSmiles.replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'structure'}`
    const entity: ChemicalEntity = {
      id, nameZh: title, nameEn: form.nameEn.trim(), formula: generatedValidation.properties.formula,
      structurePath: `/structures/user-${id}.sdf`, format: 'sdf', sourceNote: provenance,
      reviewStatus: 'pending', sourceKind: 'user', version: '1.0.0', notes: form.notes, teachingUse: form.teachingUse,
      molecularGraph: generatedValidation.normalized ? graphFromMolfile(generatedValidation.normalized.molfile) ?? undefined : undefined,
    }
    registerUserEntity(entity, conformer.sdf)
    const template = registerUserTemplate(blankTemplate(entity, provenance, convergenceLabel(conformer)))
    onOpenLesson(template)
  }

  const warnings = validation?.diagnostics.filter((item) => item.severity === 'warning') ?? []
  const Container = onAddToScene ? 'section' : 'main'
  return (
    <Container className={`create-page${embedded?' create-page-embedded':''}`}>
      <header className="create-header"><button className="icon-button" onClick={onBack} aria-label={onAddToScene ? '返回工程' : '返回模板库'}><ArrowLeft /></button><span className="mini-brand"><FlaskConical /> 微观化学</span><div><h1>创建三维结构</h1></div><span className="draft-badge">用户自建 · 待审核</span></header>
      <nav className="wizard-steps" aria-label="创建结构步骤">{['选择输入', '结构检查', '生成三维', '保存使用'].map((label, index) => <span className={step === index + 1 ? 'active' : step > index + 1 ? 'done' : ''} key={label}><b>{step > index + 1 ? '✓' : index + 1}</b>{label}</span>)}</nav>
      <section className="wizard-card">
        {step === 1 && <>
          <div className="wizard-title"><span>01</span><div><h2>结构从哪里来？</h2><p>分子式不能唯一决定结构；存在异构体时请选择明确候选。</p></div></div>
          <div className="input-mode-grid">
            <button className={mode === 'draw' ? 'active' : ''} onClick={() => chooseMode('draw')}><PenTool /><b>绘制二维结构</b><small>Ketcher 简洁模式</small></button>
            <button className={mode === 'smiles' ? 'active' : ''} onClick={() => chooseMode('smiles')}><ChevronRight /><b>粘贴 SMILES</b><small>适合已有结构表示</small></button>
            <button className={mode === 'file' ? 'active' : ''} onClick={() => chooseMode('file')}><Upload /><b>导入 MOL / SDF</b><small>最大 200 KB</small></button>
            <button className={mode === 'search' ? 'active' : ''} onClick={() => chooseMode('search')}><Search /><b>搜索常用物质</b><small>本地审核词典优先</small></button>
          </div>
        </>}
        {drawMounted && <div hidden={mode !== 'draw' || step !== 1}>
          <div className="draw-panel"><div className="mode-bar"><b>Ketcher 二维编辑器</b><label><input type="checkbox" checked={advanced} onChange={(event) => setAdvanced(event.target.checked)} /> 高级模式</label></div>
            <Suspense fallback={<div className="editor-loading"><LoaderCircle className="spin" /> 正在加载本地二维编辑器…</div>}>
              <KetcherPanel ref={ketcherRef} advanced={advanced} onDraftChange={markDrawingEdited} />
            </Suspense>
            <p className="support-note">简洁模式保留常用元素、单双三键、楔线/虚线键、环、撤销、重做与清空；高级模式显示完整 Ketcher。</p>
          </div>
        </div>}
        {step === 1 && <>
          {mode === 'smiles' && <label className="field-block"><b>SMILES</b><textarea value={smiles} onChange={(event) => { setSmiles(event.target.value); markEdited() }} rows={5} maxLength={10_000} aria-label="SMILES 输入" placeholder="例如：CCO" /><small>示例：乙醇 CCO；带立体信息的 L-乳酸 C[C@@H](O)C(=O)O</small>{proposal?.sourceNote&&<small role="status">结构来源与机器校验：{proposal.sourceNote}</small>}</label>}
          {mode === 'file' && <label className="file-drop"><Upload /><b>{fileName || '选择 MOL 或 SDF 文件'}</b><small>仅在浏览器读取文本，不执行文件中的代码；上限 200 KB。</small><input type="file" accept=".mol,.sdf,chemical/x-mdl-molfile,chemical/x-mdl-sdfile" onChange={(event) => void readFile(event.target.files?.[0])} /></label>}
          {mode === 'search' && <div className="search-panel"><div className="search-row"><input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="中文名、英文名或分子式，如 C₂H₆O" aria-label="搜索常用物质" /><button onClick={() => void doSearch(false)} disabled={busy}><Search /> 查本地词典</button></div>{searchResult?.ambiguity_notice && <div className="ambiguity"><ShieldAlert />{searchResult.ambiguity_notice}</div>}<div className="candidate-list">{searchResult?.candidates.map((candidate) => <button className={selectedCandidate?.id === candidate.id ? 'selected' : ''} onClick={() => { if (selectedCandidate?.id !== candidate.id) markEdited(); setSelectedCandidate(candidate) }} key={candidate.id}><span><b>{candidate.name_zh}</b><small>{candidate.name_en}</small></span><strong>{candidate.formula}</strong><code>{candidate.smiles}</code><em>{candidate.review_status === 'reviewed' ? '本地已审核' : '外部未审核'}</em></button>)}</div>{searchResult && searchResult.candidates.length === 0 && <div className="no-candidate"><p>本地词典没有结果。绘制/导入与本地生成不受外部服务影响。</p><button onClick={() => void doSearch(true)}>尝试 PubChem（3 秒超时）</button>{searchResult.external_status === 'unavailable' && <small>外部服务不可用，请改用绘制、SMILES 或导入。</small>}</div>}</div>}
          {error && <div className="inline-error" role="alert"><OctagonAlert />{error}</div>}
          <footer className="wizard-actions"><button className="primary-button" onClick={() => void check()} disabled={busy}>{busy ? <LoaderCircle className="spin" /> : <CheckCircle2 />} 检查结构</button></footer>
        </>}
        {step === 2 && <>
          <div className="wizard-title"><span>02</span><div><h2>结构检查</h2><p>所有判断来自后端 RDKit，不在浏览器伪造化学正确性。</p></div></div>
          {validation?.properties && <div className="property-grid"><span><small>分子式</small><b>{validation.properties.formula}</b></span><span><small>净电荷</small><b>{validation.properties.net_charge}</b></span><span><small>原子 / 重原子</small><b>{validation.properties.atom_count} / {validation.properties.heavy_atom_count}</b></span><span><small>化学键</small><b>{validation.properties.bond_count}</b></span><span><small>立体化学</small><b>{validation.properties.stereochemistry_summary}</b></span></div>}
          <div className="diagnostic-list">{validation?.diagnostics.map((item, index) => <div className={`chem-diagnostic ${item.severity}`} key={`${item.code}-${index}`}>{item.severity === 'error' ? <OctagonAlert /> : item.severity === 'warning' ? <ShieldAlert /> : <Info />}<span><b>{item.severity === 'error' ? '错误' : item.severity === 'warning' ? '警告' : '提示'} · {item.code}</b>{item.message}{item.atom_indices.length > 0 && <small>定位：原子 {item.atom_indices.map((value) => value + 1).join('、')}</small>}</span></div>)}</div>
          {warnings.length > 0 && validation?.valid && <label className="warning-confirm"><input type="checkbox" checked={warningConfirmed} onChange={(event) => setWarningConfirmed(event.target.checked)} /> 我已阅读并确认以上警告，理解生成结果的教学边界。</label>}
          {error && <div className="inline-error" role="alert"><OctagonAlert />{error}</div>}
          <footer className="wizard-actions">
            <button className="secondary-button" disabled={busy} onClick={() => setStep(1)}>返回修改</button>
            {activeRun && <button className="secondary-button" onClick={() => { setHistoryId(undefined); setStep(3) }}>查看运行中的任务</button>}
            <button className="primary-button" disabled={!validation?.valid || checked?.revision !== revision || (warnings.length > 0 && !warningConfirmed) || busy || activeRun} onClick={() => void generate()}><FlaskConical /> 生成三维构象</button>
          </footer>
        </>}
        {step === 3 && <>
          <div className="wizard-title"><span>03</span><div><h2>生成与选择构象</h2><p>ETKDGv3 建模，MMFF94s 优化；不适用时明确回退 UFF。</p></div></div>
          {job && job.status !== 'completed' && <div className={`job-status ${job.status}`}><LoaderCircle className={FINAL_JOBS.has(job.status) ? '' : 'spin'} /><div><b>{job.message}</b><progress value={job.progress} max="100" /><small>{job.progress}% · 20 秒超时保护</small></div>{!FINAL_JOBS.has(job.status) && <button onClick={() => void cancel()}><X /> 取消</button>}</div>}
          {stale && <div className="draft-warning" role="status"><ShieldAlert /><span><b>旧构象已过期</b>该结果来自先前的输入，可继续查看。保存当前输入前请重新检查并生成构象。</span></div>}
          {job?.status === 'completed' && <ConformerResults key={job.job_id} job={job} normalizedMolfile={checkedRun?.validation.normalized?.molfile ?? ''} selectedConformer={selectedConformer} onConformerChange={setSelectedConformer} />}
          {error && <div className="inline-error" role="alert"><OctagonAlert />{error}</div>}
          {!historyId && pollError && <div className="inline-error" role="alert"><OctagonAlert />{pollError}<button onClick={() => { setPollError(''); setPollAttempt((value) => value + 1) }}>重新读取任务</button></div>}
          <footer className="wizard-actions">
            <button className="secondary-button" onClick={() => { setHistoryId(undefined); setStep(checked?.revision === revision ? 2 : 1) }}>{checked?.revision === revision ? '返回检查' : '返回修改'}</button>
            <button className="primary-button" disabled={!canSave} onClick={() => setStep(4)}>使用所选构象 <ChevronRight /></button>
          </footer>
        </>}
        {step === 4 && <>
          <div className="wizard-title"><span>04</span><div><h2>{onAddToScene ? '加入工程前确认' : '保存并进入教学模式'}</h2><p>{onAddToScene ? '为选中的计算构象填写场景名称。' : '保存计算构象并建立可用于课堂演示的课程。'}</p></div></div>
          <div className="save-grid">
            <label><b>中文名 *</b><input value={form.nameZh} onChange={(event) => setForm({ ...form, nameZh: event.target.value })} /></label>
            {!onAddToScene && <label><b>英文名 *</b><input value={form.nameEn} onChange={(event) => setForm({ ...form, nameEn: event.target.value })} /></label>}
            <label><b>分子式</b><input value={checkedRun?.validation.properties?.formula ?? ''} readOnly /></label>
            <label><b>来源</b><input value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} /></label>
            {!onAddToScene && <><label className="wide"><b>备注</b><textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={3} /></label><label className="wide"><b>教学用途</b><textarea value={form.teachingUse} onChange={(event) => setForm({ ...form, teachingUse: event.target.value })} rows={3} /></label></>}
          </div>
          <div className="draft-warning"><ShieldAlert /><span><b>用户自建 · 待审核</b>该结构不会被标记为“内置已审核”。正式课堂使用前请完成教师复核。</span></div>
          {error && <div className="inline-error" role="alert"><OctagonAlert />{error}</div>}
          <footer className="wizard-actions"><button className="secondary-button" onClick={() => setStep(3)}>返回选构象</button><button className="primary-button" disabled={!canSave} onClick={saveAndOpen}><CheckCircle2 /> {proposal?'教师确认保存计算构象课件':onAddToScene ? '加入当前工程' : '保存并进入教学模式'}</button></footer>
        </>}
        {history.length > 0 && <details className="conformer-history">
          <summary>本次构象记录（{history.length}）</summary>
          <ul>{history.map((item, index) => <li key={item.job.job_id}><button disabled={busy} className="secondary-button"
            onClick={() => { setHistoryId(item.job.job_id); setSelectedConformer(0); setError(''); setStep(3) }}>
            {index + 1}. {item.checked.validation.properties?.formula ?? '计算构象'}{item.checked.revision !== revision ? ' · 已过期' : ''}
          </button></li>)}</ul>
        </details>}
      </section>
      <aside className="chem-boundary"><b>第一版支持边界</b>重点支持常见小分子以及 H、C、N、O、F、P、S、Cl；自由基、金属配合物、聚合物、复杂盐和晶体结构会被拒绝或明确警告。</aside>
    </Container>
  )
}
