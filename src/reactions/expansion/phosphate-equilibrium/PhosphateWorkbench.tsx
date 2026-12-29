import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv, type ComputedChart } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { phosphateAtPh, phosphateBoundary, phosphateControls, phosphatePka, phosphateSource, phosphateSpecies, titratePhosphate } from './phosphateModel'

const modes = {
  ph: { title: '固定 pH 的物种分布', x: { label: '设定 pH' }, limit: 14, stops: phosphatePka,
    note: '每个 pH 由模型背景电荷维持。pH 等于某一级 pKₐ 时，该步相邻两种形态的浓度相等。' },
  titration: { title: '强碱逐步中和', x: { label: '强碱当量', unit: 'mol/mol' }, limit: 3.6, stops: [1, 2, 3],
    note: '模型把加入强碱的旁观阳离子纳入电荷守恒，按体积可加和求 pH 和所有形态。三个当量位置由投料确定。' },
}
type Mode = keyof typeof modes
const fields = Object.keys(phosphateControls) as Array<keyof typeof phosphateControls>
const format = formatPlotValue

function modelChart(mode: Mode, input: Record<keyof typeof phosphateControls, number>) {
  const scan = modes[mode]
  const select = mode === 'ph' ? ['total'] as const : fields
  const positions = [...new Set([...scan.stops, ...Array.from({ length: 161 }, (_, index) => index * scan.limit / 160)])]
    .sort((a, b) => a - b)
  const samples = positions.map((position) => mode === 'ph' ? { ...phosphateAtPh(input.total, position), baseVolume: 0 }
    : titratePhosphate(input.total, input.acid, input.base, position))
  const points = samples.map((sample, index) => ({
    x: positions[index]!, values: sample.fractions.map((fraction) => 100 * fraction),
    diagnostics: [sample.pH, sample.total, sample.countercharge, sample.phosphateResidual, sample.chargeResidual,
      ...(mode === 'titration' ? [sample.baseVolume] : [])],
  }))
  const chart = {
    preset: {
      title: scan.title, version: 'ideal-triprotic-phosphate-' + mode + '-v1', x: scan.x,
      y: { label: '磷酸族占比', unit: '%' }, series: phosphateSpecies.map((label) => ({ label, unit: '%' })),
      diagnostics: [{ label: '求解 pH' }, { label: '总磷酸族', unit: 'mol/L' }, { label: '背景净电荷', unit: 'mol/L' },
        { label: '磷酸族残差', unit: 'mol/L' }, { label: '电荷残差', unit: 'mol/L' },
        ...(mode === 'titration' ? [{ label: '强碱模型体积', unit: 'mL' }] : [])],
      parameters: select.map((id) => ({ id, ...phosphateControls[id] })),
      assumptions: `${phosphateBoundary} ${scan.note}`, source: phosphateSource,
    },
    points, yRange: [0, 100], parameters: input,
  } satisfies Pick<ComputedChart, 'preset' | 'points' | 'yRange' | 'parameters'>
  return { chart, samples, positions }
}

export default function PhosphateWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => readCheckpoint('phosphate', checkpoint))
  const [mode, setMode] = useState<Mode>(initial?.mode ?? 'ph')
  const [input, setInput] = useState<Record<keyof typeof phosphateControls, number>>(() => ({
    total: initial?.total ?? phosphateControls.total.initial,
    acid: initial?.acid ?? phosphateControls.acid.initial,
    base: initial?.base ?? phosphateControls.base.initial,
  }))
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(13_000)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const plot = useRef<HTMLCanvasElement>(null)
  const { chart, samples, positions } = useMemo(() => modelChart(mode, input), [mode, input])
  const endIndex = positions.length - 1
  const index = Math.round(progress * endIndex)
  const current = samples[index]!
  const position = positions[index]!
  const scan = modes[mode]

  useEffect(() => {
    const canvas = plot.current
    if (!canvas) return
    let lastUpdate = -Infinity
    const draw = (fraction: number) => drawChemistryChart(canvas, chart, Math.round(fraction * endIndex))
    const unsubscribe = timeline.subscribe(({ playing: active, progress: fraction }) => {
      draw(fraction)
      const now = performance.now()
      if (!active || now - lastUpdate >= 75) {
        lastUpdate = now
        setProgress(fraction)
        setPlaying(active)
      }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    observer?.observe(canvas)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [chart, endIndex, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(sample: number) {
    timeline.pause()
    timeline.seek(sample / endIndex)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="磷酸逐级电离工作台">
    <header className="chemistry-chart-header">
      <div><h2>磷酸逐级电离</h2><p>沿两种坐标观察四种磷酸形态何时占优势。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ ...input, mode }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-phosphate-' + mode + '.csv')}>导出物种分布 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="扫描与投料参数">
        <div className="chemistry-chart-choices" role="group" aria-label="选择磷酸扫描方式">
          {(Object.keys(modes) as Mode[]).map((name) => <button key={name} type="button" aria-pressed={mode === name}
            onClick={() => { if (name !== mode) { timeline.reset(); setMode(name) } }}>{modes[name].title}</button>)}
        </div>
        {chart.preset.parameters.map(({ label, unit, id, min, max, step }) => <label key={id}>{label}
          <input type="range" aria-label={label} min={min} max={max} step={step} value={input[id]}
            onChange={(event) => { timeline.pause(); setInput({ ...input, [id]: event.currentTarget.valueAsNumber }) }} />
          <output>{format(input[id])} {unit}</output>
        </label>)}
        <p>{scan.note}</p>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="质子化形态图例">
          {phosphateSpecies.map((formula, colour) => <span key={formula}>
            <i aria-hidden="true" data-line={colour} style={{ color: chartColours[colour] }} />{formula}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas" ref={plot} role="img" aria-label="四种磷酸形态的计算比例曲线"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height))
          }} />
        <label className="chemistry-chart-position">
          <span>{scan.x.label} · {format(position)}</span>
          <input type="range" aria-label="磷酸扫描样点" aria-valuetext={`${scan.x.label} ${format(position)}`}
            min={0} max={endIndex} step={1} value={index} onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="播放与特征点">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停' : '播放'}</button>
          <button type="button" disabled={index >= endIndex} onClick={() => seek(index + 1)}>单步</button>
          {scan.stops.map((stop, number) => <button type="button" key={stop} onClick={() => seek(positions.indexOf(stop))}>
            {mode === 'ph' ? `第 ${number + 1} 级 pKₐ` : `第 ${number + 1} 当量点`}
          </button>)}
        </div>
        <dl className="chemistry-chart-point" aria-label="当前磷酸形态与 pH">
          {phosphateSpecies.map((formula, species) => <div key={formula}>
            <dt>{formula}</dt><dd>{format(100 * current.fractions[species]!)}%</dd>
          </div>)}
          <div><dt>复算 pH</dt><dd>{current.pH.toFixed(4)}</dd></div>
          {mode === 'titration' && <div><dt>强碱模型体积</dt><dd>{format(current.baseVolume)} mL</dd></div>}
        </dl>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>物料、电荷与数据出处</summary>
      <dl className="chemistry-chart-point">
        <div><dt>磷酸族残差</dt><dd>{current.phosphateResidual.toExponential(2)} mol/L</dd></div>
        <div><dt>电荷残差</dt><dd>{current.chargeResidual.toExponential(2)} mol/L</dd></div>
      </dl>
      <p>{phosphateBoundary} 第三个当量点按投料确定。能否在实际滴定曲线上辨清，须另外取证。</p>
      <p>{phosphateSource.locator}。 <a href={phosphateSource.url} target="_blank" rel="noreferrer">{phosphateSource.title}</a></p>
    </details>
  </section>
}
