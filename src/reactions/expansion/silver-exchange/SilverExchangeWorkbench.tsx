import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import { SimulationTimeline } from '../../simulation/timeline'
import { exchangeBoundary, exchangeConstant, exchangeSource, exchangeSteps, silverExchangeSeries } from './silverExchangeModel'
import '../../charts/chemistry-chart.css'

const fmt = formatPlotValue

export default function SilverExchangeWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('silverExchange',checkpoint)
  const [timeline] = useState(() => { const player=new SimulationTimeline(10_000); player.seek(checkpoint?.progress??0); return player })
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [input, setInput] = useState(saved ? saved : { initialMillimolar: 1, endIodideEquivalents: 1.5 })
  const surface = useRef<HTMLCanvasElement>(null)
  const lastDrawing = useRef(0)
  const { chart, samples } = useMemo(() => silverExchangeSeries(input.initialMillimolar, input.endIodideEquivalents), [input])
  const point = samples[position]!

  useEffect(() => {
    const unsubscribe = timeline.subscribe((snapshot) => {
      setPosition(Math.round(snapshot.progress * exchangeSteps))
      setPlaying(snapshot.playing)
    })
    return () => { unsubscribe(); timeline.pause() }
  }, [timeline])

  useEffect(() => {
    lastDrawing.current = position
    if (surface.current) drawChemistryChart(surface.current, chart, position)
  }, [chart, position])

  useEffect(() => {
    const canvas = surface.current
    if (!canvas || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => drawChemistryChart(canvas, chart, lastDrawing.current))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [chart])

  function seek(index: number) {
    timeline.pause()
    timeline.seek(index / exchangeSteps)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="氯化银与碘化银转化">
      {onSave&&<button type="button" onClick={()=>onSave({...input},timeline.snapshot.progress)}>保存实验到课件</button>}
    <header className="chemistry-chart-header">
      <div><h2>氯化银与碘化银转化</h2><p>从已投入 AgCl 固相的体系开始，追踪加入 I⁻ 后两种固相各留下多少。</p></div>
      <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }), 'microchem-silver-halide-exchange.csv')}>导出转化数据 CSV</button>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="银盐转化条件">
        <h3>模型条件</h3>
        {chart.preset.parameters.map(({ id, label, unit, min, max, step }) => {
          const key = id === 'initialMillimolar' ? 'initialMillimolar' : 'endIodideEquivalents'
          return <label key={id}>{label} · {fmt(input[key])}{unit ? ' ' + unit : ''}
            <input aria-label={label} type="range" min={min} max={max} step={step} value={input[key]}
              onChange={(event) => { timeline.pause(); setInput({ ...input, [key]: event.currentTarget.valueAsNumber }) }} />
          </label>
        })}
        <p>AgCl(s) + I⁻(aq) ⇌ AgI(s) + Cl⁻(aq)</p>
        <p>净式的 K = {exchangeConstant.toExponential(3)}，由两种银盐的溶度积推导。</p>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="固相曲线图例">
          {chart.preset.series.map(({ label }, index) => <span key={label}>
            <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" /> {label}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas" ref={surface} role="img" aria-label="氯化银和碘化银的固相量随碘离子投入量变化"
          onClick={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height))
          }} />
        <label className="chemistry-chart-position">
          <span>相对 I⁻ 投入量 · {fmt(point.iodideEquivalents)} 倍</span>
          <input type="range" min={0} max={exchangeSteps} value={position} step={1} aria-label="银盐转化进度"
            onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停' : '播放'}</button>
          <button type="button" disabled={position === exchangeSteps} onClick={() => seek(position + 1)}>单步</button>
          <button type="button" onClick={() => seek(exchangeSteps)}>终点</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="银盐固相与平衡读数">
          <div><dt>AgCl 固相</dt><dd aria-label="AgCl 固相量">{fmt(1000 * point.chlorideSolid)} mmol/L</dd></div>
          <div><dt>AgI 固相</dt><dd aria-label="AgI 固相量">{fmt(1000 * point.iodideSolid)} mmol/L</dd></div>
          <div><dt>净式 Q（Cl⁻／I⁻）</dt><dd>{point.exchangeQuotient === undefined ? 'I⁻ 为零' : point.exchangeQuotient.toExponential(3)}</dd></div>
        </dl>
        <details className="chemistry-chart-diagnostics">
          <summary>来源、适用条件与守恒</summary>
          <p>{exchangeBoundary}</p>
          <p>两种纯固相共存时，Q 与 K 相等。若一侧固相耗尽，只能按剩余固相与溶液的平衡状态判断，不能要求这个两固相净式的 Q 始终为 K。</p>
          <dl className="chemistry-chart-point">
            <div><dt>银物料残差</dt><dd>{point.silverResidual.toExponential(2)} mol/L</dd></div>
            <div><dt>氯物料残差</dt><dd>{point.chlorineResidual.toExponential(2)} mol/L</dd></div>
            <div><dt>碘物料残差</dt><dd>{point.iodineResidual.toExponential(2)} mol/L</dd></div>
            <div><dt>电荷残差</dt><dd>{point.chargeResidual.toExponential(2)} mol/L</dd></div>
          </dl>
          <p><a href={exchangeSource.url} target="_blank" rel="noreferrer">{exchangeSource.title}</a> · {exchangeSource.locator}</p>
        </details>
        <details className="chemistry-chart-diagnostics">
          <summary>课堂预测</summary>
          <p>先比较起点和终点的两种固相量，再拖动进度寻找两相共存的范围。检查固相耗尽前后，Q 是否一直等于 K。</p>
        </details>
      </article>
    </div>
  </section>
}
