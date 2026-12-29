import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  fuelCellBoundary, fuelCellCases, fuelCellControls, fuelCellCsv, fuelCellEquations, fuelCellPoint, fuelCellSources,
  type FuelCellInventory,
} from './fuelCellModel'
import './fuel-cell.css'

const formatted = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4, useGrouping: false })
const read = (value: number) => formatted.format(Math.abs(value) < 1e-12 ? 0 : value)
const mmol = (value: number) => `${read(value)} mmol`
const limits = { matched: '氢和氧恰好消耗', 'oxygen-limited': '氧是限量反应物', 'hydrogen-limited': '氢是限量反应物' }

function CarrierTrack({ carrier, phase, active }: { carrier: 'e⁻' | 'H⁺'; phase: number; active: boolean }) {
  return <div className="fuel-cell-track" aria-hidden="true">
    {active && [0, 1 / 3, 2 / 3].map((offset) => <span className="fuel-cell-carrier" key={offset}
      style={{ left: `${6 + 84 * ((phase * 4 + offset) % 1)}%` }}>{carrier}</span>)}
  </div>
}

export default function FuelCellWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => readCheckpoint('fuelCell', checkpoint))
  const [inventory, setInventory] = useState<FuelCellInventory>(() => initial
    ? { hydrogen: initial.hydrogen, oxygen: initial.oxygen } : fuelCellCases[0].inventory)
  const [showLimit, setShowLimit] = useState(initial?.showLimit ?? false)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(12_000)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [state, setState] = useState(timeline.snapshot)
  const point = useMemo(() => fuelCellPoint(inventory, state.progress), [inventory, state.progress])
  const showingTransfer = point.maxExtent > 0 && state.progress > 0 && state.progress < 1
  const finish = point.maxExtent === 0 ? '当前库存不能推进净反应' : limits[point.limiting]

  useEffect(() => {
    let last = -Infinity
    return timeline.subscribe((frame) => {
      const now = performance.now()
      if (!frame.playing || now - last >= 16) {
        last = now
        setState(frame)
      }
    })
  }, [timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(progress: number) {
    timeline.pause()
    timeline.seek(progress)
  }

  function configure(next: FuelCellInventory) {
    timeline.reset()
    setInventory(next)
  }

  const matter = [
    ['余下 H₂(g)', point.hydrogenRemaining], ['余下 O₂(g)', point.oxygenRemaining], ['生成 H₂O(l)', point.waterProduced],
    ['外路输送 e⁻', point.electronReleased], ['膜内迁移 H⁺', point.protonProduced], ['反应进度 ξ', point.extent],
  ] as const

  useExperimentTimeline(timeline, point.maxExtent > 0)
  return <section className="chemistry-chart fuel-cell" aria-label="氢氧燃料电池工作台">
    <header className="chemistry-chart-header">
      <div><h2>氢氧燃料电池</h2><p>追踪电子与质子从阳极到阴极的两条路径，并核算产水和剩余气体。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ ...inventory, showLimit }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([fuelCellCsv(inventory)], { type: 'text/csv;charset=utf-8' }),
          'microchem-hydrogen-fuel-cell.csv')}>导出燃料电池 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="氢氧虚拟库存">
        <div className="chemistry-chart-choices" role="group" aria-label="比较库存情境">
          {fuelCellCases.map(({ id, label, inventory: example }) => <button key={id} type="button"
            aria-pressed={inventory.hydrogen === example.hydrogen && inventory.oxygen === example.oxygen}
            onClick={() => configure(example)}>{label}</button>)}
        </div>
        {fuelCellControls.map(({ id, label, min, max, step }) => <label key={id}>{label}
          <input type="range" aria-label={label} min={min} max={max} step={step} value={inventory[id]}
            aria-valuetext={mmol(inventory[id])}
            onChange={(event) => configure({ ...inventory, [id]: event.currentTarget.valueAsNumber })} />
          <output>{mmol(inventory[id])}</output>
        </label>)}
        <p>这些物质的量是虚拟账目。预测哪一种气体会先用完，再到终态核对。</p>
        <div>
          <button type="button" aria-expanded={showLimit} onClick={() => setShowLimit(!showLimit)}>
            {showLimit ? '收起限量核对' : '核对限量'}
          </button>
          {showLimit && <p>{finish}。反应进度上限 {mmol(point.maxExtent)}。</p>}
        </div>
      </aside>
      <article className="chemistry-chart-main">
        <section className="fuel-cell-stage" aria-label="电子与质子的路径图">
          <div className="fuel-cell-external" role="group" aria-label="外电路电子流">
            <p><b>外电路 e⁻</b><span>阳极 → 阴极</span></p>
            <CarrierTrack carrier="e⁻" phase={state.progress} active={showingTransfer} />
          </div>
          <div className="fuel-cell-stack">
            <div className="fuel-cell-electrode"><b>阳极 −</b><span>H₂(g) 氧化</span></div>
            <div className="fuel-cell-membrane" role="group" aria-label="膜内质子流">
              <b>膜内 H⁺</b>
              <CarrierTrack carrier="H⁺" phase={state.progress} active={showingTransfer} />
            </div>
            <div className="fuel-cell-electrode"><b>阴极 +</b><span>O₂(g) 还原，生成 H₂O(l)</span></div>
          </div>
          <p className="chemistry-chart-boundary">示意标记只显示迁移方向。H⁺ 代表膜内质子，外电路由电子传递电荷。</p>
        </section>
        <label className="chemistry-chart-position">模型进度 {read(state.progress * 100)}%
          <input type="range" aria-label="燃料电池模型进度" min={0} max={1000} step={1}
            value={Math.round(state.progress * 1000)} aria-valuetext={`${read(state.progress * 100)}%`}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="燃料电池回放">
          <button type="button" disabled={point.maxExtent === 0}
            onClick={() => state.playing ? timeline.pause() : timeline.play()}>{state.playing ? '暂停计量' : '播放计量'}</button>
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => seek(.5)}>中点</button>
          <button type="button" onClick={() => seek(1)}>计量终态</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="燃料电池物料账目">
          {matter.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{mmol(value)}</dd></div>)}
          <div><dt>累计外路电荷</dt><dd>{read(point.circuitCharge)} C</dd></div>
        </dl>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>半反应、守恒与出处</summary>
      <ul>
        <li>阳极氧化 · {fuelCellEquations.anode}</li><li>阴极还原 · {fuelCellEquations.cathode}</li>
        <li>总反应 · {fuelCellEquations.net}</li>
      </ul>
      <dl className="chemistry-chart-point" aria-label="燃料电池守恒余差">
        <div><dt>氢原子余差</dt><dd>{mmol(point.residuals.hydrogen)}</dd></div>
        <div><dt>氧原子余差</dt><dd>{mmol(point.residuals.oxygen)}</dd></div>
        <div><dt>两侧电子余差</dt><dd>{mmol(point.residuals.electrons)}</dd></div>
        <div><dt>两侧质子余差</dt><dd>{mmol(point.residuals.protons)}</dd></div>
        <div><dt>阴极电荷余差</dt><dd>{mmol(point.residuals.cathodeCharge)} 电荷当量</dd></div>
      </dl>
      <p>{fuelCellBoundary}</p>
      <ul>{fuelCellSources.map(({ title, url, locator }) => <li key={url}>
        {locator} · <a href={url} target="_blank" rel="noreferrer">{title}</a>
      </li>)}</ul>
    </details>
  </section>
}
