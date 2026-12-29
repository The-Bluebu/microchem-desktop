import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv, type ComputedChart } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { equationText } from '../../ui/equationText'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { defaultPeroxide, peroxideBoundary, peroxideControls, peroxideStages, planPeroxide, type PeroxideInputs } from './peroxideModel'

const steps = 120
const keys = Object.keys(peroxideControls) as (keyof PeroxideInputs)[]
const plotted = [['sodium-peroxide', 'Na₂O₂'], ['hydrogen-peroxide', 'H₂O₂'], ['sodium-hydroxide', 'NaOH'], ['oxygen', 'O₂']] as const
const format = formatPlotValue
const primary = peroxideStages[0].sources?.[0]
const chartSource = primary?.url && primary.locator
  ? { title: primary.title, url: primary.url, locator: primary.locator } : undefined

export default function SodiumPeroxideWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [input, setInput] = useState<PeroxideInputs>(() => readCheckpoint('sodiumPeroxide', checkpoint) ?? defaultPeroxide)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(12_000)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const surface = useRef<HTMLCanvasElement>(null)
  const plan = useMemo(() => planPeroxide(input), [input])
  const point = plan.at(progress)
  const chart = useMemo<Pick<ComputedChart, 'preset' | 'points' | 'yRange' | 'parameters' | 'marker'>>(() => ({
    preset: {
      title: '过氧化物与各产物的计量份数', version: 'ideal-sodium-peroxide-two-net-reactions-v1',
      x: { label: '计量进度', unit: '%' }, y: { label: '虚拟份数' },
      series: plotted.map(([, label]) => ({ label, unit: '份' })),
      diagnostics: [{ label: '水', unit: '份' }, { label: 'Na 守恒余差' }, { label: 'H 守恒余差' }, { label: 'O 守恒余差' },
        { label: '失电子', unit: '份' }, { label: '得电子', unit: '份' }],
      parameters: keys.map((id) => ({ id, initial: defaultPeroxide[id], ...peroxideControls[id] })),
      assumptions: `${peroxideBoundary} 两个来源：${peroxideStages.map((stage) => stage.sources?.[0]?.url).join('；')}`,
      source: chartSource,
    },
    points: Array.from({ length: steps + 1 }, (_, index) => {
      const sample = plan.at(index / steps)
      return { x: 100 * index / steps, values: plotted.map(([id]) => sample.amounts[id]),
        diagnostics: [sample.amounts.water, sample.atomResidual.Na, sample.atomResidual.H, sample.atomResidual.O,
          sample.electronsFromOxidation, sample.electronsFromReduction] }
    }),
    yRange: [0, Math.max(1, input.sodium, 2 * plan.limit)], parameters: input, marker: { x: 50, label: '阶段交界' },
  }), [input, plan])

  useEffect(() => {
    const canvas = surface.current
    if (!canvas) return
    let lastUpdate = -Infinity
    const draw = (fraction: number) => drawChemistryChart(canvas, chart, Math.round(fraction * steps))
    const unsubscribe = timeline.subscribe(({ progress: fraction, playing: active }) => {
      draw(fraction)
      const now = performance.now()
      if (!active || now - lastUpdate >= 75) { lastUpdate = now; setProgress(fraction); setPlaying(active) }
    })
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    resize?.observe(canvas)
    return () => { unsubscribe(); resize?.disconnect() }
  }, [chart, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(value: number) {
    timeline.pause()
    timeline.seek(value)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="过氧化钠与水的计量工作台">
    <header className="chemistry-chart-header">
      <div><h2>过氧化钠与水的计量</h2><p>先算生成的 H₂O₂，再选择有多少 H₂O₂ 纳入第二步分解账目。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => { timeline.pause(); onSave(input, timeline.snapshot.progress) }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-sodium-peroxide.csv')}>导出两步计量 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="虚拟过氧化物计量设置">
        {keys.map((id) => {
          const { label, min, max, step } = peroxideControls[id]
          return <label key={id}>{label}
            <input type="range" aria-label={label} min={min} max={max} step={step} value={input[id]}
              onChange={(event) => { timeline.pause(); setInput({ ...input, [id]: event.currentTarget.valueAsNumber }) }} />
            <output>{format(input[id])}{id === 'decomposition' ? '%' : ' 份'}</output>
          </label>
        })}
        <p>{peroxideBoundary}</p>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="过氧化物曲线图例">
          {plotted.map(([id, formula], index) => <span key={id}><i data-line={index} aria-hidden="true" style={{ color: chartColours[index] }} />{formula}</span>)}
        </div>
        <canvas className="chemistry-chart-canvas" ref={surface} role="img" aria-label="两步虚拟反应的四种物质计量曲线"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height) / steps)
          }} />
        <label className="chemistry-chart-position"><span>计量进度 · {format(100 * progress)}%</span>
          <input type="range" aria-label="过氧化钠两步计量进度" min={0} max={1000} step={1} value={Math.round(progress * 1000)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>初态</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停' : '播放'}</button>
          <button type="button" onClick={() => seek(.5)}>生成 H₂O₂ 终态</button>
          <button type="button" onClick={() => seek(1)}>两步计量终态</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="过氧化物当前物料">
          {plotted.map(([id, formula]) => <div key={id}><dt>{formula}</dt><dd>{format(point.amounts[id])} 份</dd></div>)}
          <div><dt>水</dt><dd>{format(point.amounts.water)} 份</dd></div>
          <div><dt>第一步限制项</dt><dd>{plan.limiting.map((id) => id === 'water' ? '水' : '过氧化钠').join('、')}</dd></div>
        </dl>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics"><summary>净式、电子账目与出处</summary>
      {peroxideStages.map((stage) => <p key={stage.id}>{equationText(stage)}。 {stage.sources?.map(({ id, url, title, locator }) =>
        <span key={id}>{locator} · <a href={url} target="_blank" rel="noreferrer">{title}</a></span>)}</p>)}
      <p>分解账目中氧的形式氧化数从 −1 分别到 −2 和 0。失电子 {format(point.electronsFromOxidation)} 份，得电子 {format(point.electronsFromReduction)} 份。</p>
      <p>Na、H、O 守恒余差依次是 {Object.values(point.atomResidual).map(format).join('、')} 份。</p>
    </details>
  </section>
}
