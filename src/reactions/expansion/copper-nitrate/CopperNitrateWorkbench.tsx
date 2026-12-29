import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import type { ComputedChart } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { equationText } from '../../ui/equationText'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  compareCopperNitrate, copperNitrateBoundary, copperNitrateControls, copperNitrateCsv, copperNitrateKeys, copperNitrateLimit,
  defaultCopperNitrate, type CopperNitrateInput,
} from './copperNitrateModel'

const steps = 120
const format = formatPlotValue

export default function CopperNitrateWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => readCheckpoint('copperNitrate', checkpoint))
  const [input, setInput] = useState<CopperNitrateInput>(() => initial
    ? { copper: initial.copper, nitrate: initial.nitrate, acid: initial.acid } : defaultCopperNitrate)
  const [revealed, setRevealed] = useState(initial?.revealed ?? false)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(10_000)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const surface = useRef<HTMLCanvasElement>(null)
  const cases = useMemo(() => compareCopperNitrate(input), [input])
  const chart = useMemo<Pick<ComputedChart, 'preset' | 'points' | 'yRange'>>(() => ({
    preset: {
      title: '两条净式的气体计量', version: 'ideal-copper-nitrate-branches-v1',
      x: { label: '相对计量进度', unit: '%' }, y: { label: '指定气体份数' },
      series: cases.map(({ product }) => ({ label: product })), parameters: [], diagnostics: [], assumptions: copperNitrateBoundary,
    },
    points: Array.from({ length: steps + 1 }, (_, index) => ({ x: 100 * index / steps,
      values: cases.map((branch) => branch.at(index / steps).gas), diagnostics: [] })),
    yRange: [0, Math.max(1, ...cases.map((branch) => branch.at(1).gas))],
  }), [cases])
  const points = cases.map((branch) => branch.at(progress))

  useEffect(() => {
    const canvas = surface.current
    if (!canvas) return
    let last = -Infinity
    const draw = (fraction: number) => drawChemistryChart(canvas, chart, Math.round(fraction * steps))
    const unsubscribe = timeline.subscribe(({ progress: fraction, playing: active }) => {
      draw(fraction)
      const now = performance.now()
      if (!active || now - last >= 75) { last = now; setProgress(fraction); setPlaying(active) }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    observer?.observe(canvas)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [chart, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(value: number) {
    timeline.pause()
    timeline.seek(value)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="铜与硝酸条件对照工作台">
    <header className="chemistry-chart-header">
      <div><h2>铜与硝酸的条件差异</h2><p>用相同虚拟库存比较两条课本支路。读出各自的气体计量和电子数。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ ...input, revealed }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob(['\uFEFF', copperNitrateCsv(input, cases)], { type: 'text/csv;charset=utf-8' }),
          'microchem-copper-nitrate.csv')}>导出两支计量 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="虚拟计量库存">
        {copperNitrateKeys.map((key) => {
          const { label, min, max, step } = copperNitrateControls[key]
          return <label key={key}>{label}
            <input type="range" aria-label={label} min={min} max={max} step={step} value={input[key]}
              onChange={(event) => { timeline.pause(); setInput({ ...input, [key]: event.currentTarget.valueAsNumber }) }} />
            <output>{format(input[key])} 计量份</output>
          </label>
        })}
        <button type="button" onClick={() => { timeline.pause(); setInput({ ...defaultCopperNitrate, acid: 4 }) }}>对照酸当量受限</button>
        <button type="button" onClick={() => { timeline.reset(); setInput(defaultCopperNitrate) }}>恢复默认</button>
        <p>{copperNitrateBoundary}</p><p>{copperNitrateLimit}</p>
      </aside>

      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="气体曲线图例">
          {cases.map((branch, index) => <span key={branch.id}>
            <i aria-hidden="true" data-line={index} style={{ color: chartColours[index] }} />{branch.label} · {branch.product}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas" ref={surface} role="img" aria-label="NO 和 NO₂ 的两支气体计量曲线"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height) / steps)
          }} />
        <label className="chemistry-chart-position"><span>相对计量进度 · {format(progress * 100)}%</span>
          <input type="range" aria-label="两支相对计量进度" aria-valuetext={`${format(progress * 100)}%`}
            min={0} max={1000} step={1} value={Math.round(1000 * progress)} onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停' : '播放'}</button>
          <button type="button" onClick={() => seek(Math.min(1, progress + .01))}>步进 1%</button>
          <button type="button" onClick={() => seek(1)}>计量终态</button>
        </div>
        {cases.map((branch, index) => {
          const point = points[index]!
          return <section className="chemistry-chart-diagnostics" key={branch.id} aria-label={branch.label}>
            <h3>{branch.label} · {branch.product}</h3>
            <p>{equationText(branch.record)}</p>
            <dl className="chemistry-chart-point">
              <div><dt>指定气体产物</dt><dd>{format(point.gas)} 份</dd></div>
              <div><dt>生成铜离子</dt><dd>{format(point.copperIon)} 份</dd></div>
              <div><dt>剩余铜</dt><dd>{format(point.remainingCopper)} 份</dd></div>
              <div><dt>剩余酸当量</dt><dd>{format(point.remainingAcid)} 份</dd></div>
              <div><dt>终态限制项</dt><dd>{branch.limiting.join('、')}</dd></div>
              {revealed && <>
                <div><dt>铜失电子</dt><dd>{format(point.released)} 份</dd></div>
                <div><dt>氮得电子</dt><dd>{format(point.accepted)} 份</dd></div>
                <div><dt>每份硝酸根氮得电子</dt><dd>{branch.electronsPerN} 份</dd></div>
              </>}
            </dl>
            {revealed && <p>氮从 +5 变为 {branch.oxidation}。Cu、N、H、O 原子残差依次为 {Object.values(point.atomResidual).map(format).join('、')}。
              电子残差 {format(point.electronResidual)}，净式电荷残差 {format(point.chargeResidual)}。</p>}
          </section>
        })}
        <p>先比较酸当量受限时两支各剩多少铜，再预测哪条支路每个氮获得的电子更多。</p>
        <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>{revealed ? '收起电子核对' : '展开电子核对'}</button>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics"><summary>课本净式出处</summary>
      {cases.map((branch) => <p key={branch.id}>{branch.stoichiometricPremise} {branch.record.sources?.map(({ id, url, title, locator }) =>
        <span key={id}>{locator}。 <a href={url} target="_blank" rel="noreferrer">{title}</a></span>)}</p>)}
    </details>
  </section>
}
