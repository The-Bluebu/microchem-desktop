import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { compareEsterEquilibrium, defaultEsterInput, esterBoundary, esterControls, esterEquation, esterInputs, esterSource,
  esterSpecies, makeEsterScan, type EsterInput, type Perturbation } from './esterEquilibriumModel'

import './ester-equilibrium.css'

const format = formatPlotValue

export default function EsterEquilibriumWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => {
    const restored = readCheckpoint('esterEquilibrium', checkpoint)
    if (!restored) return { input: defaultEsterInput, variable: 'ethanol' as const, revealed: false }
    const { variable, revealed, ...input } = restored
    return { input, variable, revealed }
  })
  const [input, setInput] = useState<EsterInput>(initial.input)
  const [variable, setVariable] = useState<Perturbation>(initial.variable)
  const [revealed, setRevealed] = useState(initial.revealed)
  const surface = useRef<HTMLCanvasElement>(null)
  const chart = useMemo(() => makeEsterScan(input, variable), [input, variable])
  const { baseline, mixed, shifted, mixedLogRatio } = compareEsterEquilibrium(input, variable)
  const direction = input.increase === 0 ? '原平衡无移动' : mixedLogRatio < 0 ? '向酯化方向移动' : '向水解方向移动'
  const index = chart.points.findIndex(({ x }) => x === input.increase)

  useEffect(() => {
    const canvas = surface.current
    if (!canvas) return
    const draw = () => drawChemistryChart(canvas, chart, index)
    draw()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(draw)
    observer?.observe(canvas)
    return () => observer?.disconnect()
  }, [chart, index])

  return <section className="chemistry-chart" aria-label="乙酸乙酯的酯化与水解工作台">
    <header className="chemistry-chart-header">
      <div><h2>乙酸乙酯的酯化与水解</h2><p>{esterEquation}</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => onSave({ ...input, variable, revealed },
          input.increase / esterControls.increase.max)}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-ethyl-acetate-equilibrium.csv')}>导出平衡扫描 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="理想液体模型参数">
        <div className="chemistry-chart-choices" role="group" aria-label="加入平衡混合物的组分">
          <button type="button" aria-pressed={variable === 'ethanol'} onClick={() => setVariable('ethanol')}>加入乙醇</button>
          <button type="button" aria-pressed={variable === 'water'} onClick={() => setVariable('water')}>加入水</button>
        </div>
        {esterInputs.map((key) => {
          const { label, min, max, step } = esterControls[key]
          return <label key={key}>{label}
            <input type="range" aria-label={label} min={min} max={max} step={step} value={input[key]}
              onChange={(event) => setInput({ ...input, [key]: event.currentTarget.valueAsNumber })} />
            <output>{format(input[key])}</output>
          </label>
        })}
        <button type="button" onClick={() => {
          setInput(defaultEsterInput)
          setVariable('ethanol')
          setRevealed(false)
        }}>恢复模型参数</button>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="扰动前后平衡曲线">
          {chart.preset.series.map(({ label }, series) => <span key={label}>
            <i aria-hidden="true" data-line={series} style={{ color: chartColours[series] }} />{label}
          </span>)}
        </div>
        <canvas ref={surface} className="chemistry-chart-canvas" role="img" aria-label="不同加入量下的乙酸乙酯平衡曲线"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            const sample = chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height)
            setInput({ ...input, increase: chart.points[sample]!.x })
          }} />
        <table className="ester-equilibrium-table" aria-label="从原平衡到新平衡的分段物料">
          <thead><tr><th scope="col">物种</th><th scope="col">原平衡</th><th scope="col">混合即刻</th><th scope="col">新平衡</th></tr></thead>
          <tbody>{esterSpecies.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>
            <td>{format(baseline.amounts[key])}</td><td>{format(mixed[key])}</td><td>{format(shifted.amounts[key])}</td>
          </tr>)}</tbody>
        </table>
        <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
          {revealed ? '收起平衡方向核对' : '核对平衡移动方向'}
        </button>
        {revealed && <dl className="chemistry-chart-point" aria-label="平衡移动核对">
          <div><dt>混合即刻 log₁₀(Q/K)</dt><dd>{format(mixedLogRatio)}</dd></div>
          <div><dt>模型判断</dt><dd>{direction}</dd></div>
          <div><dt>重新平衡的净进度</dt><dd>{format(shifted.extent)}</dd></div>
        </dl>}
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>模型假设、守恒与出处</summary>
      <p>{esterBoundary}</p>
      <p>横轴改变加入量。每一个点都独立求解两次平衡，中间一列代表加入后尚未发生净反应的状态。</p>
      <dl className="chemistry-chart-point" aria-label="重新平衡的残差">
        <div><dt>新平衡 log₁₀(Q/K)</dt><dd>{shifted.logResidual.toExponential(2)}</dd></div>
        {(['carbon', 'hydrogen', 'oxygen'] as const).map((key, position) => <div key={key}>
          <dt>{['C', 'H', 'O'][position]} 物料余差</dt><dd>{shifted.conservation[key].toExponential(2)}</dd>
        </div>)}
      </dl>
      <p>{esterSource.locator} <a href={esterSource.url} target="_blank" rel="noreferrer">{esterSource.title}</a></p>
    </details>
  </section>
}
