import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { downloadBlob } from '../../../export/exportUtils'
import { SimulationTimeline } from '../../simulation/timeline'
import type { CheckpointProps } from '../experimentCheckpoint'
import { SelectivePredictionEvidence, SelectivePredictionForm } from './SelectiveLesson'
import { classroomSamples, initialSelectiveLesson, selectiveCheckpointSchema, selectiveModelId,
  type SelectiveCheckpoint, type SelectiveLesson } from './selectiveCheckpoint'
import { canvasSize, concentration, drawSelective, type SelectiveChart } from './selectiveDrawing'
import {
  boundary, chlorideKsp, firstSaturation, iodideKsp, presets, renderSelectiveCsv, selectiveSweep, silverEquivalentsRange, sourceJ,
  type PhaseState, type SelectiveParameters, type SelectiveSolid, type SelectiveSweep,
} from './selectiveModel'
import './selective.css'

const states: Record<PhaseState, string> = { solid: '有固相', boundary: '饱和边界', unsaturated: '未饱和' }
const defaultParameters = presets[0].parameters
const charts: ReadonlyArray<{ id: SelectiveChart; name: string }> = [
  { id: 'fraction', name: '固相比例' }, { id: 'saturation', name: '对比 Qsp/Ksp' },
]

function editorFields({ chloride, iodide, silverEquivalents }: SelectiveParameters) {
  return {
    chloride: String(Number((chloride * 1e6).toPrecision(14))),
    iodide: String(Number((iodide * 1e6).toPrecision(14))),
    silverEquivalents: String(silverEquivalents),
  }
}

function viewNumber(value: number) {
  return value === 0 ? '0' : value.toExponential(4)
}

function stateName(solid: SelectiveSolid) {
  return solid.total ? states[solid.state] : '无初始卤离子'
}

function onsetsText(sweep: SelectiveSweep) {
  const first = firstSaturation(sweep.onsets)
  if (!first) return '仅有一种初始卤离子。'
  if (first === 'simultaneous') return '两相在同一游离 Ag⁺ 浓度达饱和（计算容限内）。'
  return first + ' 先到饱和，随后是 ' + (first === 'AgCl' ? 'AgI' : 'AgCl') + '。'
}

function SolidReadout({ phase }: { phase: SelectiveSolid }) {
  return <section className="rx-selective-readout" data-phase={phase.phase} data-state={phase.state}>
    <header><h3>{phase.phase} · {phase.phase === 'AgCl' ? '氯化银' : '碘化银'}</h3><strong>{stateName(phase)}</strong></header>
    <dl>
      <div><dt>水相浓度（mol/L）</dt><dd>{viewNumber(phase.dissolved)}</dd></div>
      <div><dt>固相折算量（mol/L）</dt><dd>{viewNumber(phase.solid)}</dd></div>
      <div><dt>固相所占比例</dt><dd>{(phase.fraction * 100).toFixed(3)}%</dd></div>
      <div><dt>Qsp/Ksp</dt><dd>{viewNumber(phase.saturation)}</dd></div>
    </dl>
  </section>
}

export default function SelectivePrecipitationWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [prior] = useState(() => {
    if (!checkpoint) return undefined
    if (checkpoint.modelId !== selectiveModelId || checkpoint.modelRevision !== 1) {
      throw new RangeError('当前版本无法恢复此选择性沉淀课件修订。')
    }
    return selectiveCheckpointSchema.parse(checkpoint.parameters)
  })
  const [parameters, setParameters] = useState<SelectiveParameters>(() => prior
    ? { chloride: prior.chloride, iodide: prior.iodide, silverEquivalents: prior.silverEquivalents } : defaultParameters)
  const [fields, setFields] = useState(() => editorFields(parameters))
  const [presetId, setPresetId] = useState<SelectiveCheckpoint['presetId']>(prior?.presetId ?? presets[0].id)
  const [chart, setChart] = useState<SelectiveChart>(prior?.chart ?? 'fraction')
  const [lesson, setLesson] = useState<SelectiveLesson>(() => prior
    ? { lessonStage: prior.lessonStage, reason: prior.reason, prediction: prior.prediction } : initialSelectiveLesson)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(14_000)
    if (prior?.lessonStage !== 'predict') clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const [message, setMessage] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const sweep = useMemo(() => selectiveSweep(parameters), [parameters])
  const { state } = useMemo(() => sweep.sample(progress), [progress, sweep])
  const largestMassResidual = Math.max(Math.abs(state.silverResidual), Math.abs(state.chloride.massResidual), Math.abs(state.iodide.massResidual))
  const buttonProgress = Math.round(100 * progress * 10) / 10
  const awaitingPrediction = lesson.lessonStage === 'predict'
  const revealed = lesson.lessonStage === 'revealed'
  const applied = editorFields(parameters)
  const pending = fields.chloride !== applied.chloride || fields.iodide !== applied.iodide || fields.silverEquivalents !== applied.silverEquivalents

  useEffect(() => {
    if (awaitingPrediction) return
    let lastRender = -Infinity
    const unsubscribe = timeline.subscribe(({ progress: cursor, playing: active }) => {
      if (canvas.current) drawSelective(canvas.current, sweep, sweep.sample(cursor), chart)
      const now = performance.now()
      if (!active || now - lastRender > 80) {
        setProgress(cursor)
        setPlaying(active)
        lastRender = now
      }
    })
    return () => { unsubscribe() }
  }, [awaitingPrediction, chart, timeline, sweep])

  useEffect(() => () => timeline.dispose(), [timeline])

  function setCaseParameters(requested: SelectiveParameters, id: SelectiveCheckpoint['presetId']) {
    timeline.reset()
    setPresetId(id)
    setParameters(requested)
    setFields(editorFields(requested))
    setMessage('')
    if (lesson.lessonStage !== 'explore') setLesson({ lessonStage: 'predict' })
  }

  function startPrediction() {
    if (!parameters.chloride || !parameters.iodide) setCaseParameters(defaultParameters, presets[0].id)
    else {
      timeline.reset()
      setFields(editorFields(parameters))
      setMessage('')
    }
    setLesson({ lessonStage: 'predict' })
  }

  function save() {
    timeline.pause()
    const { lessonStage, prediction, reason } = lesson
    onSave?.(selectiveCheckpointSchema.parse({
      ...parameters, presetId, chart, lessonStage,
      ...(prediction === undefined ? {} : { prediction }), ...(reason === undefined ? {} : { reason }),
    }), timeline.snapshot.progress)
  }

  function seek(cursor: number) {
    timeline.pause()
    timeline.seek(cursor)
  }

  function applyFields() {
    const read = (field: string) => field.trim() ? Number(field) : NaN
    const requested = { chloride: read(fields.chloride) * 1e-6, iodide: read(fields.iodide) * 1e-6,
      silverEquivalents: read(fields.silverEquivalents) }
    try {
      selectiveSweep(requested)
      if (lesson.lessonStage !== 'explore' && (!requested.chloride || !requested.iodide)) {
        throw new RangeError('比较两种饱和边界需要初始 Cl⁻ 和 I⁻ 都大于 0。单一卤离子可在自由探索中查看。')
      }
      setCaseParameters(requested, 'custom')
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : '参数无法应用。') }
  }

  function exportFrame() {
    const image = canvas.current
    if (!image) return
    setMessage('')
    drawSelective(image, sweep, sweep.sample(timeline.snapshot.progress), chart)
    image.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'microchem-selective-precipitation.png')
      else setMessage('当前画面无法编码。')
    }, 'image/png')
  }

  useExperimentTimeline(timeline, !awaitingPrediction)
  return <section className="rx-selective" aria-label="银盐选择性沉淀工作台">
    <header className="rx-selective-head">
      <h2>选择性沉淀</h2>
      <p>25 °C · 固定体积理想平衡，从同一个 Ag⁺ 池观察 AgCl 与 AgI 的饱和和共存。</p>
      <div className="rx-actions">
        {lesson.lessonStage === 'explore' && <button type="button" onClick={startPrediction}>开始沉淀预判</button>}
        {revealed && <button type="button" onClick={startPrediction}>重新预判</button>}
        {lesson.lessonStage !== 'explore' && <button type="button" onClick={() => setLesson(initialSelectiveLesson)}>返回自由探索</button>}
        {onSave && <button type="button" disabled={pending} onClick={save}>保存实验到课件</button>}
      </div>
    </header>
    <div className="rx-selective-controls">
      <div className="rx-actions" role="group" aria-label={lesson.lessonStage === 'explore' ? '选择沉淀预设' : '选择课堂样品'}>
        {presets.map(({ id, title, parameters: sample }, index) => <button type="button" key={id} aria-pressed={presetId === id}
          onClick={() => setCaseParameters(sample, id)}>{lesson.lessonStage === 'explore' ? title : classroomSamples[index]}</button>)}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); applyFields() }}>
        <label>初始 Cl⁻（μmol/L）
          <input type="number" required min={0} max={10000} step="any" value={fields.chloride}
            onChange={(event) => setFields({ ...fields, chloride: event.currentTarget.value })} /></label>
        <label>初始 I⁻（μmol/L）
          <input type="number" required min={0} max={10000} step="any" value={fields.iodide}
            onChange={(event) => setFields({ ...fields, iodide: event.currentTarget.value })} /></label>
        <label>扫描终点（总卤离子当量）
          <input type="number" required min={silverEquivalentsRange.min} max={silverEquivalentsRange.max} step="any" value={fields.silverEquivalents}
            onChange={(event) => setFields({ ...fields, silverEquivalents: event.currentTarget.value })} /></label>
        <button type="submit">应用参数</button>
      </form>
      {message && <p role="alert">{message}</p>}
      {!awaitingPrediction && pending && <p>当前视图依据已应用的浓度和扫描范围。应用参数后更新。</p>}
      {!awaitingPrediction && <>
      <p><b>{onsetsText(sweep)}</b> 每个饱和边界由游离浓度决定，受已经生成的固相影响时需增加折算总银。</p>
      <div className="rx-actions" aria-label="饱和边界定位">
        {sweep.onsets.map((transition) => transition.progress <= 1
          ? <button type="button" key={transition.phase} onClick={() => seek(transition.progress)}>
            定位 {transition.phase} 饱和点 <small>{concentration(transition.silverTotal)} mol/L 总银</small></button>
          : <span key={transition.phase}>{transition.phase} 饱和点在当前范围之外（{concentration(transition.silverTotal)} mol/L 总银）</span>)}
      </div>
      </>}
    </div>
    {awaitingPrediction ? <>
      <SelectivePredictionForm lesson={lesson} pending={pending} onChange={(change) => setLesson((previous) => ({ ...previous, ...change }))} />
      <p><a href={sourceJ.url} target="_blank" rel="noreferrer">{sourceJ.title}</a> · {sourceJ.locator}。{boundary}</p>
    </> : <>
    {revealed && <SelectivePredictionEvidence lesson={lesson} sweep={sweep} />}
    <section className="rx-selective-stage" aria-label="沉淀动画和曲线">
      <div className="rx-actions" role="group" aria-label="选择曲线量">
        {charts.map(({ id, name }) => <button type="button" key={id} aria-pressed={chart === id} onClick={() => setChart(id)}>{name}</button>)}
      </div>
      <canvas ref={canvas} width={canvasSize.width} height={canvasSize.height} role="img"
        aria-label="两种银盐的归一化固相图和计算曲线，精确数值见物种表" />
      <div className="rx-actions rx-selective-playbar">
        <button type="button" className="rx-primary" onClick={() => { if (timeline.snapshot.playing) timeline.pause(); else timeline.play() }}>
          {playing ? <><Pause size={16} aria-hidden="true" /> 暂停扫描</> : <><Play size={16} aria-hidden="true" /> 播放扫描</>}
        </button>
        <button type="button" onClick={() => seek(timeline.snapshot.progress + .01)}><StepForward size={16} aria-hidden="true" /> 步进 1%</button>
        <button type="button" onClick={() => timeline.reset()}><RotateCcw size={16} aria-hidden="true" /> 重置扫描</button>
        <label>对数扫描进度
          <input aria-label="沉淀扫描进度" aria-valuetext={buttonProgress + '%'} type="range" min={0} max={1000} step={1}
            value={Math.round(progress * 1000)} onChange={(event) => seek(Number(event.currentTarget.value) / 1000)} />
          <output>{buttonProgress}%</output>
        </label>
      </div>
    </section>

    <div className="rx-selective-panels">
      <SolidReadout phase={state.chloride} />
      <SolidReadout phase={state.iodide} />
      <section className="rx-selective-readout" aria-label="离子余额">
        <header><h3>共同水相</h3></header>
        <dl>
          <div><dt>总银折算（mol/L）</dt><dd>{viewNumber(state.silverTotal)}</dd></div>
          <div><dt>游离 Ag⁺（mol/L）</dt><dd>{viewNumber(state.silver)}</dd></div>
          <div><dt>旁观 Na⁺（mol/L）</dt><dd>{viewNumber(state.sodium)}</dd></div>
          <div><dt>旁观 NO₃⁻（mol/L）</dt><dd>{viewNumber(state.nitrate)}</dd></div>
        </dl>
      </section>
    </div>

    <div className="rx-selective-panels rx-selective-footer">
      <section className="rx-selective-readout">
        <h3>课堂探究</h3>
        <ol>
          <li>比较两种卤离子的初始浓度。先预测哪种盐较早达到饱和，再定位边界找证据。</li>
          <li>比较边界前后 Qsp/Ksp。到达 1 表示饱和。只有进入后续区域才形成可计量固相。</li>
          <li>切换到碘离子极少的预设。判断较小的 Ksp 是否足以决定单独的沉淀次序。</li>
        </ol>
        <details><summary>核对预测</summary><p>第一种固相到来的临界游离 [Ag⁺] 由 Ksp 除以该物种初始阴离子浓度决定。两种阈值相同则同点达饱和。两相共存时分别满足各自 Ksp。</p></details>
      </section>
      <section className="rx-selective-readout">
        <h3>守恒、来源与局限</h3>
        <p>AgCl(s) ⇌ Ag⁺(aq) + Cl⁻(aq)  ·  Ksp = {concentration(chlorideKsp)}</p>
        <p>AgI(s) ⇌ Ag⁺(aq) + I⁻(aq)  ·  Ksp = {concentration(iodideKsp)}</p>
        <p>最大物料残差 {viewNumber(largestMassResidual)} mol/L，电荷残差 {viewNumber(state.chargeResidual)} mol/L。水的 H₃O⁺ 与 OH⁻ 为净电荷相消的背景。</p>
        <p>{boundary} 银盐处理和真实实验安全需按教师指导，当前模型没有成核、废液或操作流程。</p>
        <p><a href={sourceJ.url} target="_blank" rel="noreferrer">{sourceJ.title}</a> · {sourceJ.locator}</p>
        <p>教师待复核 · 示意颜色与粒子归一化是否容易误读，及痕量场景与课程使用的适切性。</p>
        <div className="rx-actions">
          <button type="button" onClick={exportFrame}><Download size={16} aria-hidden="true" /> 导出当前画面 PNG</button>
          <button type="button" onClick={() => {
            const evidence = revealed && lesson.prediction && lesson.reason ? { prediction: lesson.prediction, reason: lesson.reason } : undefined
            downloadBlob(new Blob([renderSelectiveCsv(parameters, sweep, evidence)], { type: 'text/csv;charset=utf-8' }),
              'microchem-selective-precipitation.csv')
          }}><Download size={16} aria-hidden="true" /> 导出沉淀曲线 CSV</button>
        </div>
      </section>
    </div>
    </>}
  </section>
}
