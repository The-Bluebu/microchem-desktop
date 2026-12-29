import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  defaultPlatingSettings, electroplatingChart, platingBoundary, platingControlKeys, platingControls,
  platingMetalIds, platingMetals, platingSources, platingViewLabels, platingViews, prepareElectroplating,
  type PlatingSettings,
} from './electroplatingModel'
import './electroplating-lab.css'

const format = formatPlotValue
const metrics = [
  { key: 'metalMmol', label: '金属沉积量', unit: 'mmol' },
  { key: 'ionsLeftMmol', label: '剩余金属离子', unit: 'mmol' },
  { key: 'mass', label: '沉积质量', unit: 'mg' },
  { key: 'thickness', label: '理想膜厚', unit: 'μm' },
  { key: 'depositionCharge', label: '计入沉积的电荷', unit: 'C' },
  { key: 'efficiencyLossCharge', label: '因预设效率未计入的电荷', unit: 'C' },
  { key: 'stockLossCharge', label: '因库存上限未计入的电荷', unit: 'C' },
] as const

export default function ElectroplatingWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState(() => readCheckpoint('electroplatingLab', checkpoint) ?? defaultPlatingSettings)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(8000)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const surface = useRef<HTMLCanvasElement>(null)
  const model = useMemo(() => prepareElectroplating(settings), [settings])
  const chart = useMemo(() => electroplatingChart(settings, model), [settings, model])
  const point = model.sample(snapshot.progress)

  useEffect(() => {
    const canvas = surface.current
    if (!canvas) return
    const draw = (position: number) => {
      const target = position * settings.charge
      const index = chart.points.findIndex(({ x }) => x >= target)
      drawChemistryChart(canvas, chart, index < 0 ? chart.points.length - 1 : index)
    }
    let last = -Infinity
    const unsubscribe = timeline.subscribe((state) => {
      draw(state.progress)
      const now = performance.now()
      if (!state.playing || now - last >= 60) {
        last = now
        setSnapshot(state)
      }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    observer?.observe(canvas)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [chart, settings.charge, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function configure(patch: Partial<PlatingSettings>) {
    timeline.pause()
    setSettings((previous) => ({ ...previous, ...patch }))
  }

  function seek(position: number) {
    timeline.pause()
    timeline.seek(position)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart electroplating-lab" aria-label="电镀与电子计量工作台">
    <header className="chemistry-chart-header">
      <div><h2>电镀与电子计量</h2><p>对照相同电荷下的铜和银，找出不同的沉积量与库存耗尽点。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(settings, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-electroplating.csv')}>导出电镀计量 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="电镀模型参数">
        {platingControlKeys.map((key) => {
          const { label, unit, min, max, step } = platingControls[key]
          return <label key={key}>{label}
            <input type="range" aria-label={label} min={min} max={max} step={step} value={settings[key]}
              onChange={(event) => configure({ [key]: event.currentTarget.valueAsNumber })} />
            <output>{format(settings[key])} {unit}</output>
          </label>
        })}
        <div className="chemistry-chart-choices" role="group" aria-label="图像显示量">
          {platingViews.map((view) => <button type="button" key={view} aria-pressed={settings.view === view}
            onClick={() => configure({ view })}>{platingViewLabels[view].label}</button>)}
        </div>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="铜银计量曲线">
          {platingMetalIds.map((metal, index) => <span key={metal}>
            <i aria-hidden="true" style={{ color: chartColours[index] }} data-line={index} />{platingMetals[metal].label}
          </span>)}
        </div>
        <canvas ref={surface} className="chemistry-chart-canvas" role="img" aria-label="铜和银随累计电荷变化的对照曲线"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            const index = chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height)
            seek(chart.points[index]!.x / settings.charge)
          }} />
        <label className="chemistry-chart-position">累计模型电荷 · {format(point.totalCharge)} C
          <input type="range" min={0} max={1000} step={1} aria-label="电镀计量进度"
            aria-valuetext={format(point.totalCharge) + ' C'} value={Math.round(snapshot.progress * 1000)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>
            {snapshot.playing ? '暂停' : '播放电荷累计'}
          </button>
          {platingMetalIds.map((metal) => {
            const limitCharge = model.stockLimitCharge(metal)
            const fraction = limitCharge === null ? null : limitCharge / settings.charge
            return <button type="button" key={metal} disabled={fraction === null || fraction > 1}
              onClick={() => { if (fraction !== null) seek(fraction) }}>{platingMetals[metal].label}离子库存用尽点</button>
          })}
          <button type="button" onClick={() => seek(1)}>所设电荷终点</button>
        </div>
        <div className="plating-ledger-wrap">
          <table className="plating-ledger" aria-label="铜银沉积与电荷账目">
            <thead><tr><th scope="col">读数</th><th scope="col">铜</th><th scope="col">银</th></tr></thead>
            <tbody>
              {metrics.map(({ key, label, unit }) => <tr key={key}>
                <th scope="row">{label}（{unit}）</th>{platingMetalIds.map((metal) => <td key={metal}>{format(point[metal][key])}</td>)}
              </tr>)}
            </tbody>
          </table>
        </div>
        <p>累计电子 {format(point.totalElectronMmol)} mmol。先比较曲线斜率，再找出在哪个电荷范围内加电荷仍能增加沉积。</p>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics"><summary>阴极半反应、单位换算与出处</summary>
      <ul>{platingMetalIds.map((metal) => <li key={metal}>{platingMetals[metal].halfReaction}。
        摩尔质量 {platingMetals[metal].molarMass} g/mol，体相密度 {platingMetals[metal].bulkDensity} g/cm³。</li>)}</ul>
      <p>由 Q/F 求电子物质的量，再用每摩尔金属所需的电子数换算沉积上限。理想膜厚等于沉积质量除以体相密度和单面面积。</p>
      <p>{platingBoundary}</p>
      <p>铜和银各自电荷余差为 {format(point.copper.chargeResidual)} C 与 {format(point.silver.chargeResidual)} C，
        物料余差为 {format(point.copper.inventoryResidual)} mmol 与 {format(point.silver.inventoryResidual)} mmol。</p>
      {platingSources.map(({ title, url, locator }) => <p key={url}>{locator}。<a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
    </details>
  </section>
}
