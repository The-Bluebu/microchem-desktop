import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { defaultGasCompetition, gasCompetitionBoundary, gasCompetitionSecondarySource, gasCompetitionSpecies, gasCompetitionTheory, gasCompetitionTopic,
  methaneEquation, monoxideEquation, type GasCompetitionInput } from './gasCompetitionModel'
import { competitionScans, makeCompetitionPlot, type CompetitionScan } from './gasCompetitionPlot'
import './gas-competition.css'

const scanKeys = Object.keys(competitionScans) as CompetitionScan[]
const format = formatPlotValue
const percent = (fraction: number) => format(100 * fraction) + '%'

export default function GasCompetitionWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => {
    const restored = readCheckpoint('gasCompetition', checkpoint)
    if (!restored) return { scan: 'hydrogen' as const, input: defaultGasCompetition }
    const { scan, ...input } = restored
    return { scan, input }
  })
  const [scan, setScan] = useState<CompetitionScan>(initial.scan)
  const [input, setInput] = useState<GasCompetitionInput>(initial.input)
  const [timeline] = useState(() => {
    const created = new SimulationTimeline(12_000)
    created.seek(checkpoint?.progress ?? 0)
    return created
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const surface = useRef<HTMLCanvasElement>(null)
  const { chart, samples, positions, initialIndex } = useMemo(() => makeCompetitionPlot(scan, input), [scan, input])
  const last = samples.length - 1
  const index = Math.round(last * progress)
  const { coupled, methaneOnly } = samples[index]!
  const position = positions[index]!

  useEffect(() => {
    const canvas = surface.current
    if (!canvas) return
    let previous = -1
    function draw() {
      if (!canvas) return
      drawChemistryChart(canvas, chart, Math.round(timeline.snapshot.progress * last))
    }
    const cancel = timeline.subscribe((state) => {
      const sample = Math.round(state.progress * last)
      if (sample !== previous || !state.playing) {
        draw()
        setProgress(state.progress)
        previous = sample
      }
      setPlaying(state.playing)
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(draw)
    observer?.observe(canvas)
    return () => { cancel(); observer?.disconnect() }
  }, [chart, last, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(sample: number) {
    timeline.pause()
    timeline.seek(sample / last)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart gas-competition-workbench" aria-label="CO₂ 加氢竞争平衡工作台">
    <header className="chemistry-chart-header">
      <div><h2>CO₂ 加氢竞争平衡</h2><p>两条通道共享 CO₂、H₂ 和产物水。比较甲烷产量、CO₂ 转化率及甲烷选择性。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => onSave({ ...input, scan }, timeline.snapshot.progress)}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-gas-competition-' + scan + '.csv')}>导出平衡扫描 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="理想模型参数">
        <div className="chemistry-chart-choices" role="group" aria-label="扫描变量">
          {scanKeys.map((key) => <button key={key} type="button" aria-pressed={scan === key}
            onClick={() => { if (key !== scan) { timeline.reset(); setScan(key) } }}>{competitionScans[key].title}</button>)}
        </div>
        {chart.preset.parameters.map(({ label, id, min, max, step }) => <label key={id}>
          {label}
          <input type="range" aria-label={label} min={min} max={max} step={step} value={input[id]}
            onChange={(event) => { timeline.pause(); setInput({ ...input, [id]: event.currentTarget.valueAsNumber }) }} />
          <output>{format(input[id])}</output>
        </label>)}
        <button type="button" onClick={() => { timeline.reset(); setInput(defaultGasCompetition) }}>恢复模型参数</button>
        <p>{methaneEquation}</p>
        <p>{monoxideEquation}</p>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="反应通道图例">
          {chart.preset.series.map(({ label }, series) => <span key={label}>
            <i aria-hidden="true" data-line={series} style={{ color: chartColours[series] }} />{label}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas" ref={surface} role="img" aria-label="两条耦合反应和单通道对照的平衡产物曲线"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height))
          }} />
        <label className="chemistry-chart-position">
          <span>{competitionScans[scan].label} · {format(position)}</span>
          <input type="range" aria-label="竞争平衡扫描样点" aria-valuetext={`${competitionScans[scan].label} ${format(position)}`}
            min={0} max={last} step={1} value={index} onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="扫描播放与取样">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停扫描' : '播放扫描'}</button>
          <button type="button" disabled={index >= last} onClick={() => seek(index + 1)}>单步</button>
          <button type="button" onClick={() => seek(initialIndex)}>定位基准条件</button>
        </div>
        <table className="gas-competition-table" aria-label="同输入条件的平衡对照">
          <thead><tr><th scope="col">物种与指标</th><th scope="col">双通道</th><th scope="col">仅甲烷化</th></tr></thead>
          <tbody>
            {gasCompetitionSpecies.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>
              <td>{format(coupled.amounts[key])}</td><td>{format(methaneOnly.amounts[key])}</td>
            </tr>)}
            <tr><th scope="row">CO₂ 平衡转化率</th><td>{percent(coupled.conversion)}</td><td>{percent(methaneOnly.conversion)}</td></tr>
            <tr><th scope="row">CH₄ 碳选择性</th><td>{percent(coupled.methaneSelectivity)}</td><td>{percent(methaneOnly.methaneSelectivity)}</td></tr>
          </tbody>
        </table>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>平衡残差、物料与出处</summary>
      <p>{gasCompetitionBoundary}</p>
      <p>转化率是消耗的 CO₂ 占初始 CO₂ 的比例。甲烷碳选择性是甲烷中的碳占两种产物含碳总量的比例。对照固定 CO 通道反应进度为零。</p>
      <dl className="chemistry-chart-point" aria-label="双通道残差">
        <div><dt>甲烷通道 log₁₀(Q₁/K₁)</dt><dd>{coupled.methaneLogResidual.toExponential(2)}</dd></div>
        <div><dt>一氧化碳通道 log₁₀(Q₂/K₂)</dt><dd>{coupled.monoxideLogResidual?.toExponential(2)}</dd></div>
        {(['carbon', 'hydrogen', 'oxygen'] as const).map((key, position) => <div key={key}>
          <dt>{['C', 'H', 'O'][position]} 物料余差</dt><dd>{coupled.conservation[key].toExponential(2)}</dd>
        </div>)}
      </dl>
      <p>{gasCompetitionTopic.locator} <a href={gasCompetitionTopic.url} target="_blank" rel="noreferrer">{gasCompetitionTopic.title}</a></p>
      <p>{gasCompetitionSecondarySource.locator} <a href={gasCompetitionSecondarySource.url} target="_blank" rel="noreferrer">{gasCompetitionSecondarySource.title}</a></p>
      <p>{gasCompetitionTheory.locator} <a href={gasCompetitionTheory.url} target="_blank" rel="noreferrer">{gasCompetitionTheory.title}</a></p>
    </details>
  </section>
}
