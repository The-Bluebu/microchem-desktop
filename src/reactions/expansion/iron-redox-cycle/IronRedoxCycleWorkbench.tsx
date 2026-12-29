import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { equationText } from '../../ui/equationText'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  defaultIronCycle, ironCycleBoundary, ironCycleControlKeys, ironCycleControls, ironCycleCsv,
  ironCycleOrderLabels, ironCycleOrders, ironCycleSpecies, ironCycleStages, ironRedoxCycleCheckpoint,
  ironRedoxCycleId, prepareIronCycle, type IronCycleSettings,
} from './ironRedoxCycleModel'
import './iron-redox-cycle.css'

const stageMarkers = [
  { label: '初始库存', position: 0 },
  { label: '第一步终点', position: .5 },
  { label: '第二步终点', position: 1 },
] as const
const plotLabels = ['Fe²⁺', 'Fe³⁺'] as const
const format = formatPlotValue

function createChart(model: ReturnType<typeof prepareIronCycle>, initial: IronCycleSettings): Parameters<typeof drawChemistryChart>[1] {
  return {
    preset: {
      title: '两阶段铁离子库存', version: 'iron-redox-cycle-v1',
      x: { label: '全程图示进度', unit: '%' },
      y: { label: '铁离子物质的量', unit: 'mmol' },
      series: plotLabels.map((label) => ({ label, unit: 'mmol' })),
      diagnostics: [], parameters: [], assumptions: ironCycleBoundary,
    },
    points: Array.from({ length: 101 }, (_, x) => {
      const { iron } = model.sample(x / 100)
      return { x, values: [iron.ferrous, iron.ferric], diagnostics: [] }
    }),
    yRange: [0, Math.max(1, initial.ferrous + initial.ferric)],
    marker: { x: 50, label: '铁账交接' },
  }
}

export default function IronRedoxCycleWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState(() => {
    if (!checkpoint) return defaultIronCycle
    if (checkpoint.modelId !== ironRedoxCycleId || checkpoint.modelRevision !== 1) {
      throw new RangeError('当前版本无法恢复此铁离子转化专题。')
    }
    return ironRedoxCycleCheckpoint.parse(checkpoint.parameters)
  })
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(8800)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const canvas = useRef<HTMLCanvasElement>(null)
  const comparison = useMemo(() => ({
    'oxidation-first': prepareIronCycle({ ...settings, order: 'oxidation-first' }),
    'reduction-first': prepareIronCycle({ ...settings, order: 'reduction-first' }),
  }), [settings])
  const model = comparison[settings.order]
  const chart = useMemo(() => createChart(model, settings), [model, settings])
  const point = model.sample(snapshot.progress)

  useEffect(() => {
    const surface = canvas.current
    if (!surface) return
    const draw = () => drawChemistryChart(surface, chart, Math.round(timeline.snapshot.progress * 100))
    let last = -Infinity
    const unsubscribe = timeline.subscribe((state) => {
      draw()
      const now = performance.now()
      if (!state.playing || now - last >= 55) {
        setSnapshot(state)
        last = now
      }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(draw)
    observer?.observe(surface)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [timeline, chart])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(position: number) {
    timeline.pause()
    timeline.seek(position)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart iron-redox-cycle" aria-label="二价铁与三价铁转化工作台">
    <header className="chemistry-chart-header">
      <div><h2>二价铁与三价铁转化</h2><p>跟踪同一份虚拟铁库存，比较两段转化的顺序与限量。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(settings, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([ironCycleCsv(settings, model)], { type: 'text/csv;charset=utf-8' }),
          'microchem-iron-redox-cycle.csv')}>导出铁转化与守恒 CSV</button>
      </div>
    </header>

    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="铁转化计量条件">
        <label>转化顺序
          <select aria-label="转化顺序" value={settings.order} onChange={(event) => {
            seek(0)
            const order = ironRedoxCycleCheckpoint.shape.order.parse(event.currentTarget.value)
            setSettings((previous) => ({ ...previous, order }))
          }}>
            {ironCycleOrders.map((order) => <option key={order} value={order}>{ironCycleOrderLabels[order]}</option>)}
          </select>
        </label>
        {ironCycleControlKeys.map((id) => {
          const { title, ...range } = ironCycleControls[id]
          return <label key={id}>{title}
            <input aria-label={title} type="range" {...range} value={settings[id]} onChange={(event) => {
              timeline.pause()
              const value = event.currentTarget.valueAsNumber
              setSettings((previous) => ({ ...previous, [id]: value }))
            }} />
            <output>{format(settings[id])} mmol</output>
          </label>
        })}
        <button type="button" onClick={() => { seek(0); setSettings(defaultIronCycle) }}>恢复默认库存</button>
      </aside>

      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend iron-cycle-legend" aria-label="铁库存曲线图例">
          {plotLabels.map((label, index) => <span key={label}>
            <i aria-hidden="true" style={{ color: chartColours[index] }} />{label}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas" ref={canvas} role="img" aria-label="两个阶段的铁离子库存曲线"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - rect.left, rect.width, rect.height) / 100)
          }} />
        <label className="chemistry-chart-position">当前阶段 · {ironCycleStages[point.activeStage].title}
          <input type="range" aria-label="铁转化图示进度" aria-valuetext={format(snapshot.progress * 100) + '%'}
            min={0} max={1000} step={1} value={Math.round(snapshot.progress * 1000)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
          <output>{format(snapshot.progress * 100)}%</output>
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="铁转化读数定位">
          {stageMarkers.map(({ label, position }) => <button type="button" key={position}
            onClick={() => seek(position)}>{label}</button>)}
          <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>
            {snapshot.playing ? '暂停图示' : '播放图示'}
          </button>
        </div>
        <dl className="chemistry-chart-point" aria-label="当前铁库存">
          <div><dt>Fe²⁺</dt><dd>{format(point.iron.ferrous)} mmol</dd></div>
          <div><dt>Fe³⁺</dt><dd>{format(point.iron.ferric)} mmol</dd></div>
          <div><dt>合计 Fe</dt><dd>{format(point.iron.ferrous + point.iron.ferric)} mmol</dd></div>
        </dl>

        <div className="iron-stage-grid" aria-label="两阶段独立计量账">
          {model.order.map((id, index) => {
            const stage = ironCycleStages[id]
            const sample = point.stagePoints[id]
            const limit = model.limits[id]
            return <section key={id} className="iron-stage" aria-label={stage.title + '计量账'}>
              <h3>{index === 0 ? '第一步' : '第二步'} · {stage.title}</h3>
              <p>{equationText(stage.reaction)}</p>
              <p>进度上限 {format(limit.extent)} mmol。限量项 {limit.limiting.map((term) => ironCycleSpecies[term]).join('、')}。</p>
              <p>现时形式电子 · 供出 {format(sample.donated)} mmol，接受 {format(sample.accepted)} mmol。</p>
              <table aria-label={stage.title + '非铁库存'}>
                <thead><tr><th scope="col">非铁物种</th><th scope="col">库存 / mmol</th></tr></thead>
                <tbody>{stage.nonIron.map((term) => <tr key={term}>
                  <th scope="row">{ironCycleSpecies[term]}{term === 'water' && '（净生成）'}</th>
                  <td>{format(sample.amounts[term]!)}</td>
                </tr>)}</tbody>
              </table>
            </section>
          })}
        </div>

        <table className="iron-order-table" aria-label="两种顺序的同库存终点">
          <thead><tr><th scope="col">转化顺序</th><th scope="col">Fe²⁺ / mmol</th><th scope="col">Fe³⁺ / mmol</th></tr></thead>
          <tbody>{ironCycleOrders.map((order) => {
            const { iron } = comparison[order].sample(1)
            return <tr key={order}><th scope="row">{ironCycleOrderLabels[order]}</th>
              <td>{format(iron.ferrous)}</td><td>{format(iron.ferric)}</td></tr>
          })}</tbody>
        </table>
      </article>
    </div>

    <details className="chemistry-chart-diagnostics">
      <summary>铁账交接、守恒及出处</summary>
      <p>两段电子账差 · 氧化 {format(point.stagePoints.oxidation.electronResidual)} mmol，还原 {format(point.stagePoints.reduction.electronResidual)} mmol。</p>
      <p>原子账差 · {['Fe', 'Mn', 'H', 'O', 'I'].map((atom, index) => atom + ' ' + format(point.atomResiduals[index]!)).join('，')} mmol。</p>
      <p>形式电荷账差 {format(point.chargeResidual)} mmol 单位电荷。</p>
      <p>{ironCycleBoundary}</p>
      {Object.values(ironCycleStages).map(({ title, reaction }) => <div key={reaction.id}>
        <h3>{title}</h3>
        {reaction.conditions?.map((condition) => <p key={condition}>{condition}</p>)}
        {reaction.sources?.map(({ id, title: source, locator, url }) => <p key={id}>{locator}。{' '}
          {url ? <a href={url} target="_blank" rel="noreferrer">{source}</a> : source}</p>)}
      </div>)}
    </details>
  </section>
}
