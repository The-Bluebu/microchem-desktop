import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import type { ComputedChart } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  defaultExtraction, extractionBoundary, extractionControls, extractionCsv, extractionPoint, extractionSource, planExtraction,
} from './extractionModel'

const steps = 1000
const plotSteps = 200
const phaseLabels = [
  ['aqueous', '原水相'], ['organic', '有机相合计'], ['recovered', '反萃水相'],
] as const

export default function LiquidExtractionWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [input, setInput] = useState(() => readCheckpoint('extraction', checkpoint) ?? defaultExtraction)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(14_000)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const plan = useMemo(() => planExtraction(input), [input])
  const point = extractionPoint(plan, progress)
  const lastForward = input.portions / plan.stages.length
  const chart = useMemo<Pick<ComputedChart, 'preset' | 'points' | 'yRange'>>(() => ({
    preset: {
      title: '各液相的溶质分配', version: 'ideal-monoprotic-liquid-extraction-v1',
      x: { label: '操作完成度', unit: '%' }, y: { label: '溶质量', unit: 'mmol' },
      series: phaseLabels.map(([, label]) => ({ label })), diagnostics: [], parameters: [], assumptions: extractionBoundary,
    },
    points: Array.from({ length: plotSteps + 1 }, (_, index) => {
      const sample = extractionPoint(plan, index / plotSteps)
      return { x: 100 * index / plotSteps, values: phaseLabels.map(([key]) => sample[key]), diagnostics: [] }
    }),
    yRange: [0, Math.max(1, input.amount)],
  }), [input.amount, plan])

  useEffect(() => {
    let lastReadout = -Infinity
    const surface = canvas.current
    if (!surface) return
    const draw = (cursor: number) => drawChemistryChart(surface, chart, Math.round(cursor * plotSteps))
    const unsubscribe = timeline.subscribe(({ progress: cursor, playing: active }) => {
      draw(cursor)
      const now = performance.now()
      if (!active || now - lastReadout >= 80) {
        lastReadout = now
        setProgress(cursor)
        setPlaying(active)
      }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    observer?.observe(surface)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [chart, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(value: number) {
    timeline.pause()
    timeline.seek(value)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="萃取与反萃">
    <header className="chemistry-chart-header">
      <div><h2>萃取与反萃</h2><p>用同样总量的有机相比较一次与分次萃取，追踪溶质如何回到新的水相。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(input, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([extractionCsv(plan)], { type: 'text/csv;charset=utf-8' }),
          'microchem-liquid-extraction.csv')}>导出分配 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="虚拟溶质与相体积">
        <label>等体积分配份数
          <select value={input.portions} onChange={(event) => {
            timeline.reset()
            setInput({ ...input, portions: Number(event.currentTarget.value) })
          }}>{[1, 2, 3, 4, 5].map((count) => <option key={count} value={count}>{count} 份</option>)}</select>
        </label>
        {(Object.keys(extractionControls) as (keyof typeof extractionControls)[]).map((key) => {
          const { label, unit, min, max, step } = extractionControls[key]
          return <label key={key}>{label}
            <input type="range" aria-label={label} aria-valuetext={`${input[key]} ${unit}`.trim()}
              min={min} max={max} step={step} value={input[key]} onChange={(event) => {
                timeline.pause()
                setInput({ ...input, [key]: event.currentTarget.valueAsNumber })
              }} /> <span>{input[key]} {unit}</span>
          </label>
        })}
        <button type="button" onClick={() => { timeline.reset(); setInput(defaultExtraction) }}>恢复默认</button>
      </aside>

      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="各相曲线图例">
          {phaseLabels.map(([key, label], index) => <span key={key}>
            <i aria-hidden="true" data-line={index} style={{ color: chartColours[index] }} />{label}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas" width={920} height={350} ref={canvas}
          role="img" aria-label="溶质量随操作阶段在原水相、有机相和反萃水相之间转移"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height) / plotSteps)
          }} />
        <label className="chemistry-chart-position">
          <span>{point.operation} · {formatPlotValue(progress * 100)}%</span>
          <input type="range" aria-label="萃取与反萃进度" min={0} max={steps} step={1} value={Math.round(progress * steps)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / steps)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停' : '播放'}</button>
          <button type="button" onClick={() => seek(Math.min(1, (Math.floor(point.phase + 1e-10) + 1) / plan.stages.length))}>下一阶段</button>
          <button type="button" onClick={() => seek(lastForward)}>萃取完成</button>
          <button type="button" onClick={() => seek(1)}>反萃终态</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="当前各相溶质账目">
          {phaseLabels.map(([key, label]) => <div key={key}>
            <dt>{label}</dt><dd aria-label={label + '溶质量'}>{formatPlotValue(point[key])} mmol</dd>
          </div>)}
          <div><dt>物料残差</dt><dd>{Math.abs(point.residual) < 1e-12 ? '0' : point.residual.toExponential(2)} mmol</dd></div>
        </dl>
        <dl className="chemistry-chart-point" aria-label="等溶剂量与酸度对照">
          <div><dt>一次萃取</dt><dd>{formatPlotValue(plan.single)} mmol</dd></div>
          <div><dt>{input.portions} 份萃取</dt><dd>{formatPlotValue(plan.beforeRecovery)} mmol</dd></div>
          <div><dt>萃取分配比 D</dt><dd>{formatPlotValue(plan.forwardRatio)}</dd></div>
          <div><dt>反萃分配比 D</dt><dd>{formatPlotValue(plan.backRatio)}</dd></div>
        </dl>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>模型、边界与证据</summary>
      <p>HA 表示中性弱酸。D 是有机相溶质总浓度与水相溶质总浓度之比。水相 pH 升高时，中性 HA 的占比降低，D 随之降低。</p>
      <p>D = K ÷ (1 + 10^(pH − pKa))。单次接触后，水相占参与接触溶质的比例为水相体积 ÷ (水相体积 + D × 有机相体积)。每份新鲜有机相只取走原水相中剩余的一部分。</p>
      <p>{extractionBoundary}</p>
      <p>{extractionSource.locator}。 <a href={extractionSource.url} target="_blank" rel="noreferrer">{extractionSource.title}</a></p>
    </details>
  </section>
}
