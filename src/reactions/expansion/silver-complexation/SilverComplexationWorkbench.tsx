import { useExperimentTimeline } from '../experimentRuntime'
import { nearestSample } from '../experimentPositions'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  defaultSilverInputs, ligandControls, ligandKeys, ligandScans, silverCompetitionSeries,
  silverComplexationConstants, silverComplexationScope, silverComplexationSources, silverSeries,
  type LigandScan, type SilverInputs,
} from './silverComplexationModel'
import './silver-complexation.css'

const phaseNames = { solid: '存在 AgCl 固相', boundary: '饱和边界', unsaturated: '未达饱和' } as const
const balanceLabels = { silver: '银库存', chloride: '氯库存', ammonia: '氨库存', charge: '电荷' } as const
const fmt = formatPlotValue

export default function SilverComplexationWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => {
    const restored = readCheckpoint('silverComplexation', checkpoint)
    if (!restored) return { input: defaultSilverInputs, scan: 'chloride' as const }
    const { scan, ...input } = restored
    return { input, scan }
  })
  const [input, setInput] = useState<SilverInputs>(initial.input)
  const [scan, setScan] = useState<LigandScan>(initial.scan)
  const [timeline] = useState(() => {
    const instance = new SimulationTimeline(9000)
    const key = ligandScans[initial.scan].key
    instance.seek(checkpoint?.progress ?? initial.input[key] / ligandControls[key].max)
    return instance
  })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const surface = useRef<HTMLCanvasElement>(null)
  const lastDrawing = useRef(0)
  const { chart, positions, samples } = useMemo(() => silverCompetitionSeries(input, scan), [input, scan])
  const key = ligandScans[scan].key
  const control = ligandControls[key]
  const position = nearestSample(positions, snapshot.progress * control.max)
  const point = samples[position]!
  const amount = positions[position]!

  useEffect(() => {
    const unsubscribe = timeline.subscribe(setSnapshot)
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

  function seekFraction(fraction: number) {
    timeline.pause()
    timeline.seek(fraction)
  }

  function chooseScan(next: LigandScan) {
    if (scan === next) return
    setScan(next)
    const nextKey = ligandScans[next].key
    seekFraction(input[nextKey] / ligandControls[nextKey].max)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart silver-complexation-workbench" aria-label="银盐沉淀与配位竞争工作台">
    <header className="chemistry-chart-header">
      <div><h2>银盐沉淀与配位竞争</h2><p>比较 AgCl 固相、游离 Ag⁺ 和两种水相配合物，观察同一份银如何在各形态间分配。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          seekFraction(amount / control.max)
          onSave({ ...input, scan }, amount / control.max)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-silver-complexation.csv')}>导出银形态扫描 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="银盐模型设置">
        <h3>基准库存与扫描量</h3>
        {ligandKeys.map((id) => {
          const { label, unit, min, max, step } = ligandControls[id]
          return <label key={id}>{label} · {fmt(input[id])} {unit}
            <input aria-label={label} type="range" min={min} max={max} step={step} value={input[id]} onChange={(event) => {
              const value = event.currentTarget.valueAsNumber
              timeline.pause()
              setInput({ ...input, [id]: value })
              if (id === key) timeline.seek(value / max)
            }} />
          </label>
        })}
        <div className="chemistry-chart-choices" role="group" aria-label="扫描量">
          <button type="button" aria-pressed={scan === 'chloride'} onClick={() => chooseScan('chloride')}>扫总氯化物</button>
          <button type="button" aria-pressed={scan === 'ammonia'} onClick={() => chooseScan('ammonia')}>扫总氨配体</button>
        </div>
        <button type="button" aria-pressed={input.includeChlorideComplex} onClick={() => {
          timeline.pause()
          setInput({ ...input, includeChlorideComplex: !input.includeChlorideComplex })
        }}>计入二氯合银</button>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="银形态曲线图例">
          {silverSeries.map(({ key: species, label }, index) => <span key={species}>
            <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" /> {label}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas" ref={surface} role="img" aria-label="银物种随所选配体库存的平衡扫描"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            const index = chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height)
            seekFraction(positions[index]! / control.max)
          }} />
        <label className="chemistry-chart-position">
          <span>当前样点 · {control.label} {fmt(amount)} {control.unit}</span>
          <input type="range" min={0} max={positions.length - 1} step={1} value={position} aria-label="银形态扫描样点"
            aria-valuetext={fmt(amount) + ' ' + control.unit}
            onChange={(event) => seekFraction(positions[event.currentTarget.valueAsNumber]! / control.max)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seekFraction(0)}>起点</button>
          <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>{snapshot.playing ? '暂停扫描' : '播放扫描'}</button>
          <button type="button" onClick={() => seekFraction(input[key] / control.max)}>定位基准库存</button>
          <button type="button" onClick={() => seekFraction(1)}>终点</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="银盐平衡读数">
          <div><dt>相态判断</dt><dd>{phaseNames[point.phase]}</dd></div>
          {silverSeries.map(({ key: species, label, unit }) => <div key={species}>
            <dt>{label}</dt><dd>{fmt(point[species] * 1e6)} {unit}</dd>
          </div>)}
          <div><dt>Qsp/Ksp</dt><dd>{fmt(point.saturation)}</dd></div>
        </dl>
        <details className="chemistry-chart-diagnostics">
          <summary>来源、适用条件与守恒</summary>
          <p>{silverComplexationScope}</p>
          <p>每个样点独立求解。存在固相时，Qsp/Ksp 等于 1。固相耗尽时，溶液允许未饱和。电荷账目包含随银、氯化物投入的等量反号旁观电荷。</p>
          <dl className="chemistry-chart-point" aria-label="库存与电荷余差">
            <div><dt>游离 Cl⁻</dt><dd>{fmt(point.freeChloride * 1e3)} mmol/L</dd></div>
            <div><dt>游离 NH₃</dt><dd>{fmt(point.freeAmmonia * 1e3)} mmol/L</dd></div>
            {(Object.keys(balanceLabels) as Array<keyof typeof balanceLabels>).map((label) => <div key={label}>
              <dt>{balanceLabels[label]}余差</dt><dd>{point.balances[label].toExponential(2)} mol/L</dd>
            </div>)}
          </dl>
          <p>AgCl(s) ⇌ Ag⁺ + Cl⁻ · Ksp = {silverComplexationConstants.chlorideKsp.toExponential(1)}。</p>
          <p>Ag⁺ + 2 NH₃ ⇌ [Ag(NH₃)₂]⁺ · Kf = {silverComplexationConstants.diamminesilver.toExponential(1)}。</p>
          <p>Ag⁺ + 2 Cl⁻ ⇌ [AgCl₂]⁻ · Kf = {silverComplexationConstants.dichloridoargentate.toExponential(1)}。</p>
          {Object.values(silverComplexationSources).map(({ url, title, locator }) =>
            <p key={url}>{locator} <a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
        </details>
        <details className="chemistry-chart-diagnostics">
          <summary>课堂预测</summary>
          <p>先按默认基准找出 AgCl 固相存在的样点，再比较氯化物扫描的起点与终点。切换二氯合银选项，观察高氯端的变化。切换氨扫描后，哪些量能解释固相减少？</p>
        </details>
      </article>
    </div>
  </section>
}
