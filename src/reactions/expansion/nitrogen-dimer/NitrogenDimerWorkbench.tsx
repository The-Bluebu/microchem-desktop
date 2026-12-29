import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { dimerBoundary, dimerEquation, dimerSource, dimerThermochemistry } from '../../data/nitrogen-dimer-evidence'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  defaultDimerInput, dimerBaseline, dimerChart, dimerControls, dimerKeys, dimerReactionEnthalpy, dimerReactionEntropy,
  dimerSamples, planDimer, type DimerInput, type DimerPrediction,
} from './nitrogenDimerModel'
import './nitrogen-dimer.css'

const format = formatPlotValue
const directionLabels = { forward: '向二聚方向移动', reverse: '向解离方向移动', unchanged: '平衡组成不变' }
const sourceLinks = [dimerSource, dimerThermochemistry.monomer.source, dimerThermochemistry.dimer.source]

function Swatch({ label, concentration }: { label: string; concentration: number }) {
  const level = .74 * (1 - Math.exp(-concentration / 10))
  return <div className="dimer-swatch" style={{ backgroundColor: 'rgba(140, 63, 30, ' + level + ')' }}>
    <b>{label}</b><span>{format(concentration)} mmol/L NO₂</span>
  </div>
}

export default function NitrogenDimerWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => {
    const restored = readCheckpoint('nitrogenDimer', checkpoint)
    if (!restored) return { input: defaultDimerInput, prediction: 'none' as const, revealed: false }
    const { prediction, revealed, ...input } = restored
    return { input, prediction, revealed }
  })
  const [input, setInput] = useState(initial.input)
  const [prediction, setPrediction] = useState<DimerPrediction>(initial.prediction)
  const [revealed, setRevealed] = useState(initial.revealed)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(8500)
    clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const surface = useRef<HTMLCanvasElement>(null)
  const plan = useMemo(() => planDimer(input), [input])
  const chart = useMemo(() => dimerChart(input, plan), [input, plan])
  const state = plan.pointAt(progress)

  useEffect(() => {
    const canvas = surface.current
    if (!canvas) return
    const draw = (fraction: number) => drawChemistryChart(canvas, chart, Math.round(fraction * dimerSamples))
    let lastUpdate = -Infinity
    const unsubscribe = timeline.subscribe(({ progress: fraction, playing: active }) => {
      draw(fraction)
      const now = performance.now()
      if (!active || now - lastUpdate >= 60) {
        setProgress(fraction)
        setPlaying(active)
        lastUpdate = now
      }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    observer?.observe(canvas)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [chart, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(position: number) {
    timeline.pause()
    timeline.seek(position)
  }

  function configure(values: Partial<DimerInput>) {
    timeline.reset()
    setInput((previous) => ({ ...previous, ...values }))
    setRevealed(false)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="二氧化氮二聚平衡工作台">
    <header className="chemistry-chart-header">
      <div><h2>二氧化氮二聚平衡</h2><p>{dimerEquation}</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ ...input, prediction, revealed }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-nitrogen-dimer-equilibrium.csv')}>导出二聚平衡 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="二聚平衡参数">
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => configure({ ...dimerBaseline, volume: 1.5 })}>仅压缩</button>
          <button type="button" onClick={() => configure({ ...dimerBaseline, kelvin: 323.15 })}>仅升温</button>
          <button type="button" onClick={() => configure(dimerBaseline)}>恢复基准</button>
        </div>
        {dimerKeys.map((id) => {
          const { label, min, max, step, unit } = dimerControls[id]
          return <label key={id}>{label}
            <input aria-label={label} type="range" min={min} max={max} step={step} value={input[id]}
              onChange={(event) => configure({ [id]: event.currentTarget.valueAsNumber })} />
            <output>{format(input[id])} {unit}</output>
          </label>
        })}
        <p>基准气体在 298.15 K、3 L 达到平衡。改变温度或体积的即刻，两种物质的量保持原值。</p>
      </aside>
      <article className="chemistry-chart-main">
        <div className="dimer-swatches" aria-label="同一示意光程的棕色对照">
          <Swatch label="扰动前" concentration={plan.baseline.monomerConcentration} />
          <Swatch label={progress === 0 ? '扰动即刻' : '当前样点'} concentration={state.monomerConcentration} />
        </div>
        <div className="chemistry-chart-legend" aria-label="气相物质的量曲线">
          {chart.preset.series.map(({ label }, index) => <span key={label}>
            <i aria-hidden="true" style={{ color: chartColours[index] }} data-line={index} />{label}
          </span>)}
        </div>
        <canvas ref={surface} className="chemistry-chart-canvas" role="img" aria-label="二聚平衡的两条计量曲线"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height) / dimerSamples)
          }} />
        <label className="chemistry-chart-position">扰动后教学进度 · {Math.round(progress * 100)}%
          <input type="range" aria-label="扰动后教学进度" min={0} max={1000} step={1} value={Math.round(progress * 1000)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>扰动即刻</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停' : '播放趋近平衡示意'}</button>
          <button type="button" onClick={() => seek(1)}>新平衡</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="二聚平衡当前读数">
          <div><dt>NO₂</dt><dd>{format(state.monomerMmol)} mmol</dd></div>
          <div><dt>N₂O₄</dt><dd>{format(state.dimerMmol)} mmol</dd></div>
          <div><dt>总压</dt><dd>{format(state.totalBar)} bar</dd></div>
          <div><dt>当前 Q/K</dt><dd>{format(state.quotient / plan.equilibrium.constant)}</dd></div>
        </dl>
      </article>
    </div>
    <div className="chemistry-chart-choices">
      <label>预测平衡移动方向
        <select value={prediction} onChange={(event) => { setPrediction(event.currentTarget.value as DimerPrediction); setRevealed(false) }}>
          <option value="none">请选择</option><option value="forward">二聚</option><option value="reverse">解离</option>
          <option value="unchanged">组成不变</option>
        </select>
      </label>
      <button type="button" disabled={prediction === 'none'} aria-expanded={revealed}
        onClick={() => setRevealed(!revealed)}>{revealed ? '收起平衡解释' : '核对平衡预测'}</button>
    </div>
    {revealed && <p role="status" aria-label="预测核对">{prediction === plan.direction ? '预测与模型一致。' : '比较扰动即刻的 Q 和新条件下的 K。'}
      {' '}{directionLabels[plan.direction]}。扰动即刻 Q/K = {format(plan.instant.quotient / plan.equilibrium.constant)}。</p>}
    <details className="chemistry-chart-diagnostics">
      <summary>分压、守恒、假设与来源</summary>
      <p>{dimerBoundary}</p>
      <p>K = exp(−ΔᵣG° / RT)，采用 ΔᵣH° {format(dimerReactionEnthalpy)} kJ/mol 和 ΔᵣS° {format(dimerReactionEntropy)} J/(mol·K)。</p>
      <p>NO₂ 分压 {format(state.monomerBar)} bar，N₂O₄ 分压 {format(state.dimerBar)} bar。
        氮原子账目余差为 {state.nitrogenResidual.toExponential(2)} mmol，当前温度对应二聚 K 为 {format(plan.equilibrium.constant)}。</p>
      {sourceLinks.map(({ id, url, title, locator }) => <p key={id}>{locator}。 <a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
    </details>
  </section>
}
