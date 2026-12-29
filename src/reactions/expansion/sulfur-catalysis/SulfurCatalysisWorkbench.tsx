import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv, type ComputedChart } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { planSulfurCatalysis, sulfurCatalysisBoundary, sulfurCatalysisLimits, sulfurCatalysisSources, type SulfurCatalysisInput } from './sulfurCatalysisModel'

const format = formatPlotValue
const horizon = 12
const samples = 120
const defaults = { temperature: 750, dioxide: 24, oxygen: 12, multiplier: 4 }
const controls = {
  temperature: { label: '气相模型温度', unit: 'K', step: 10 },
  dioxide: { label: '起始 SO₂ 模型量', unit: 'mmol', step: 1 },
  oxygen: { label: '起始 O₂ 模型量', unit: 'mmol', step: 1 },
  multiplier: { label: '催化速率示意倍数', unit: '倍', step: .25 },
} as const
const keys = ['temperature', 'dioxide', 'oxygen', 'multiplier'] as const

function makeChart(input: SulfurCatalysisInput, plan: ReturnType<typeof planSulfurCatalysis>) {
  return {
    parameters: { ...input },
    points: Array.from({ length: samples + 1 }, (_, index) => {
      const x = index / 10
      const ordinary = plan.pointAt(x, false)
      const catalyzed = plan.pointAt(x, true)
      return { x, values: [ordinary.trioxide, catalyzed.trioxide, plan.equilibrium.trioxide],
        diagnostics: [ordinary.quotient, catalyzed.quotient, plan.equilibrium.equilibriumConstant,
          ordinary.sulfurResidual, ordinary.oxygenResidual, catalyzed.sulfurResidual, catalyzed.oxygenResidual] }
    }),
    preset: {
      title: '二氧化硫氧化的催化与共同平衡', version: 'equilibrium-with-illustrative-relaxation-v1',
      x: { label: '无量纲教学时间' }, y: { label: '生成 SO₃', unit: 'mmol' },
      series: ['基准曲线', '催化示意曲线', '共同平衡上限'].map((label) => ({ label, unit: 'mmol' })),
      diagnostics: ['基准 Q', '催化 Q', 'K', '基准 S 余差', '基准 O 余差', '催化 S 余差', '催化 O 余差'].map((label) => ({ label })),
      parameters: keys.map((id) => ({ id, initial: defaults[id], ...controls[id], ...sulfurCatalysisLimits[id] })),
      source: sulfurCatalysisSources[0],
      assumptions: sulfurCatalysisBoundary + ' 数据表 ' + sulfurCatalysisSources.map(({ url }) => url).join('、'),
    },
    yRange: [0, Math.max(1, plan.equilibrium.trioxide) * 1.1],
  } satisfies Pick<ComputedChart, 'parameters' | 'points' | 'preset' | 'yRange'>
}

export default function SulfurCatalysisWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => {
    const restored = readCheckpoint('sulfurCatalysis', checkpoint)
    if (!restored) return { input: defaults, revealed: false }
    const { revealed, ...input } = restored
    return { input, revealed }
  })
  const [input, setInput] = useState<SulfurCatalysisInput>(initial.input)
  const [revealed, setRevealed] = useState(initial.revealed)
  const surface = useRef<HTMLCanvasElement>(null)
  const [track] = useState(() => {
    const timeline = new SimulationTimeline(9000)
    timeline.seek(checkpoint?.progress ?? 0)
    return timeline
  })
  const [progress, setProgress] = useState(track.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const plan = useMemo(() => planSulfurCatalysis(input), [input])
  const chart = useMemo(() => makeChart(input, plan), [input, plan])
  const ordinary = plan.pointAt(progress * horizon, false)
  const catalyzed = plan.pointAt(progress * horizon, true)

  useEffect(() => {
    const canvas = surface.current
    if (!canvas) return
    const draw = (fraction: number) => drawChemistryChart(canvas, chart, Math.round(fraction * samples))
    let lastUpdate = -Infinity
    const unsubscribe = track.subscribe(({ progress: fraction, playing: active }) => {
      draw(fraction)
      const now = performance.now()
      if (!active || now - lastUpdate >= 65) { setProgress(fraction); setPlaying(active); lastUpdate = now }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(track.snapshot.progress))
    observer?.observe(canvas)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [track, chart])
  useEffect(() => () => track.dispose(), [track])

  function seek(value: number) {
    track.pause()
    track.seek(value)
  }

  useExperimentTimeline(track)
  return <section className="chemistry-chart" aria-label="二氧化硫催化氧化工作台">
    <header className="chemistry-chart-header">
      <div><h2>二氧化硫催化氧化</h2><p>2 SO₂(g) + O₂(g) ⇌ 2 SO₃(g)</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          track.pause()
          onSave({ ...input, revealed }, track.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-sulfur-catalysis.csv')}>导出氧化对照 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="硫氧化模型参数">
        {keys.map((id) => {
          const { label, unit, step } = controls[id]
          return <label key={id}>{label}
            <input aria-label={label} type="range" {...sulfurCatalysisLimits[id]} step={step} value={input[id]}
              onChange={(event) => { track.pause(); setInput({ ...input, [id]: event.currentTarget.valueAsNumber }) }} />
            <output>{format(input[id])} {unit}</output>
          </label>
        })}
        <button type="button" onClick={() => { track.reset(); setInput(defaults); setRevealed(false) }}>恢复模型参数</button>
        <p>比较同一温度下的速率因子。共同平衡由热力学及气相库存确定。</p>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="硫氧化曲线图例">
          {chart.preset.series.map(({ label }, index) => <span key={label}>
            <i aria-hidden="true" data-line={index} style={{ color: chartColours[index] }} />{label}
          </span>)}
        </div>
        <canvas ref={surface} className="chemistry-chart-canvas" role="img" aria-label="两条趋近平衡曲线及共同上限"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height) / samples)
          }} />
        <label className="chemistry-chart-position">教学时间 · {format(progress * horizon)}
          <input aria-label="氧化模型进度" type="range" min={0} max={1000} step={1} value={Math.round(progress * 1000)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => playing ? track.pause() : track.play()}>{playing ? '暂停' : '播放速率对照'}</button>
          <button type="button" onClick={() => seek(1 / 4)}>取样教学时间 3</button>
          <button type="button" onClick={() => seek(1)}>最后样点</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="硫氧化模型读数">
          <div><dt>基准路径 SO₃</dt><dd>{format(ordinary.trioxide)} mmol</dd></div>
          <div><dt>催化示意 SO₃</dt><dd>{format(catalyzed.trioxide)} mmol</dd></div>
          <div><dt>两路径平衡 SO₃</dt><dd>{format(plan.equilibrium.trioxide)} mmol</dd></div>
          <div><dt>条件对应 K</dt><dd>{format(plan.equilibrium.equilibriumConstant)}</dd></div>
        </dl>
        <div className="chemistry-chart-choices">
          <p>预测提高催化倍数后，读数和平衡水平各怎样变化。</p>
          <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
            {revealed ? '收起解释' : '核对速率与平衡'}
          </button>
        </div>
        {revealed && <p role="status">加快趋近速度会增加同一教学时刻的产物量。相同温度与库存对应同一个平衡量。</p>}
      </article>
    </div>
    <details className="chemistry-chart-diagnostics"><summary>模型范围、守恒与资料</summary>
      <p>{sulfurCatalysisBoundary}</p>
      <p>当前标准反应焓 {format(plan.equilibrium.enthalpy)} kJ/mol。两条路径分别累计元素账目，
        用共同的 K 和 Q 复核平衡，未用指数曲线决定平衡组成。</p>
      {sulfurCatalysisSources.map(({ title, locator, url }) => <p key={url}>{locator}。 <a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
    </details>
  </section>
}
