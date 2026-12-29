import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import { SimulationTimeline } from '../../simulation/timeline'
import {
  carbonateConstants, carbonateDefaultInput, carbonateDoseMaximum, carbonateDoseSteps, carbonateSources, type CarbonBoundary,
} from './carbonate'
import { carbonAssumptions, carbonBoundaries, carbonateCurves, carbonSpecies } from './carbonateCurves'
import '../../charts/chemistry-chart.css'
import './carbonate.css'

const positions = [0, 1, 2] as const
const round = formatPlotValue
const toMmol = (amount: number) => round(Number((amount * 1000).toPrecision(3))) + ' mmol/L'

function useDosePlayer(start:number) {
  const [timeline] = useState(() => { const player=new SimulationTimeline(11_000); player.seek(start); return player })
  const [display, setDisplay] = useState({ sampleIndex: 0, playing: false })
  useEffect(() => {
    let lastIndex = -1
    let wasPlaying = false
    const unsubscribe = timeline.subscribe(({ playing, progress }) => {
      const sampleIndex = Math.round(progress * carbonateDoseSteps)
      if (sampleIndex !== lastIndex || playing !== wasPlaying) {
        setDisplay({ sampleIndex, playing })
        lastIndex = sampleIndex
        wasPlaying = playing
      }
    })
    return () => { unsubscribe(); timeline.pause() }
  }, [timeline])

  function selectSample(index: number) {
    timeline.pause()
    timeline.seek(index / carbonateDoseSteps)
  }

  return { timeline, ...display, selectSample }
}

export default function CarbonateWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('carbonate',checkpoint)
  const [boundary, setBoundary] = useState<CarbonBoundary>(saved ? saved.boundary : carbonateDefaultInput.boundary)
  const [initial, setInitial] = useState(saved ? saved.initial : carbonateDefaultInput.initialMmolPerL)
  const [pressure, setPressure] = useState(saved ? saved.pressure : carbonateDefaultInput.co2Microbar)
  const [view, setView] = useState<'species' | 'pH'>(saved ? saved.view : 'species')
  const { timeline, sampleIndex, playing, selectSample } = useDosePlayer(checkpoint?.progress??0)
  const heading = useId()
  const plot = useRef<HTMLCanvasElement>(null)
  const drawnSample = useRef(0)
  const computed = useMemo(() => carbonateCurves({ boundary, initialMmolPerL: initial, co2Microbar: pressure }), [boundary, initial, pressure])
  const chart = computed[view]
  const point = computed.samples[sampleIndex]!
  const views = computed.species.points[sampleIndex]!.values
  const waterAmounts = [point.neutral, point.bicarbonate, point.carbonate]
  const minExchange = 1e-12
  const exchange = point.netOut > minExchange ? '净逸出'
    : point.netOut < -minExchange ? '净吸收' : '净交换'

  useEffect(() => {
    drawnSample.current = sampleIndex
    if (plot.current) drawChemistryChart(plot.current, chart, sampleIndex)
  }, [chart, sampleIndex])

  useEffect(() => {
    const element = plot.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => drawChemistryChart(element, chart, drawnSample.current))
    observer.observe(element)
    return () => observer.disconnect()
  }, [chart])

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart carbonate-workbench" aria-labelledby={heading}>
      {onSave&&<button type="button" onClick={()=>onSave({boundary,initial,pressure,view},timeline.snapshot.progress)}>保存实验到课件</button>}
    <header className="chemistry-chart-header">
      <div>
        <h2 id={heading}>碳酸盐逐步酸化</h2>
        <p>逐步增加强酸分析当量，比较 pH、无机碳形态和气相边界。</p>
      </div>
      <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(computed.species)],
        { type: 'text/csv; charset=utf-8' }), 'microchem-carbonate-acidification.csv')}>导出计算数据 CSV</button>
    </header>

    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="碳酸盐模型参数">
        <h3>模型参数</h3>
        <div className="chemistry-chart-choices" role="group" aria-label="碳交换边界">
          {(Object.keys(carbonBoundaries) as CarbonBoundary[]).map((mode) => <button key={mode} type="button"
            aria-pressed={mode === boundary} onClick={() => { timeline.pause(); setBoundary(mode) }}>{carbonBoundaries[mode]}</button>)}
        </div>
        <label>起始碳酸盐分析浓度（mmol/L）
          <input type="range" aria-label="起始碳酸盐分析浓度（mmol/L）" min={1} max={20} step={1} value={initial} aria-valuetext={initial + ' mmol/L'}
            onChange={(event) => { timeline.pause(); setInitial(event.currentTarget.valueAsNumber) }} />
          <span>{initial} mmol/L</span>
        </label>
        {boundary === 'external' && <label>外界 CO₂ 分压（µbar）
          <input type="range" min={10} max={20_000} step={10} value={pressure} aria-valuetext={pressure + ' µbar'}
            onChange={(event) => { timeline.pause(); setPressure(event.currentTarget.valueAsNumber) }} />
          <span>{pressure} µbar</span>
        </label>}
        <p className="chemistry-chart-boundary">{carbonAssumptions[boundary]}</p>
      </aside>

      <article className="chemistry-chart-main">
        <div className="chemistry-chart-toolbar">
          <div className="chemistry-chart-choices" role="group" aria-label="曲线选择">
            <button type="button" aria-pressed={view === 'species'} onClick={() => setView('species')}>物种分布</button>
            <button type="button" aria-pressed={view === 'pH'} onClick={() => setView('pH')}>pH 曲线</button>
          </div>
          <p className="chemistry-chart-boundary">理想水溶液 · {computed.temperatureC} °C</p>
        </div>
        {view === 'species' && <div className="chemistry-chart-legend" aria-label="物种图例">
          {carbonSpecies.map((name, index) => <span key={name}>
            <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" />{name}
          </span>)}
        </div>}
        <canvas ref={plot} className="chemistry-chart-canvas carbonate-chart" role="img"
          aria-label={(view === 'species' ? '碳酸族物种分布' : 'pH') + '随加酸当量变化的曲线'}
          onClick={(event) => {
            const size = event.currentTarget.getBoundingClientRect()
            selectSample(chartPointAt(chart, event.clientX - size.left, size.width, size.height))
          }} />

        <label className="chemistry-chart-position">
          <span>加入酸量 {round(point.dose)} 当量</span>
          <input aria-label="加入酸量" aria-valuetext={round(point.dose) + ' 当量'} type="range" min={0}
            max={carbonateDoseMaximum} step={carbonateDoseMaximum / carbonateDoseSteps} value={point.dose}
            onChange={(event) => selectSample(event.currentTarget.valueAsNumber * carbonateDoseSteps / carbonateDoseMaximum)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="逐步酸化时间轴">
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停扫描' : '播放扫描'}</button>
          <button type="button" disabled={sampleIndex === carbonateDoseSteps} onClick={() => selectSample(sampleIndex + 1)}>单步</button>
          <label>扫描速度 <select defaultValue={1} onChange={(event) => timeline.setSpeed(Number(event.target.value))}>
            <option value={.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
          </select></label>
          {positions.map((dose) => <button type="button" key={dose} aria-pressed={point.dose === dose}
            onClick={() => selectSample(dose * carbonateDoseSteps / carbonateDoseMaximum)}>{dose} 当量</button>)}
        </div>

        <dl className="chemistry-chart-point" aria-label="当前水相与交换量">
          <div><dt>pH</dt><dd data-carbonate-ph>{point.pH.toFixed(2)}</dd></div>
          <div><dt>水相总无机碳</dt><dd>{toMmol(point.dissolved)}</dd></div>
          {boundary === 'external' && <div><dt>相对起始碳{exchange}</dt><dd>{toMmol(Math.abs(point.netOut))}</dd></div>}
        </dl>
        <div className="carbonate-distribution" role="group" aria-label="当前物种组成">
          {carbonSpecies.map((name, index) => <div key={name} className="carbonate-distribution-row">
            <span>{name}</span>
            <div className="carbonate-bar" aria-hidden="true">
              <div style={{ width: views[index] + '%', background: chartColours[index] }} />
            </div>
            <span>{views[index]!.toFixed(1)}% · {toMmol(waterAmounts[index]!)}</span>
          </div>)}
        </div>
        <details className="chemistry-chart-diagnostics">
          <summary>物料、总电荷与模型出处</summary>
          <dl className="chemistry-chart-point">
            <div><dt>起始分析碳</dt><dd>{toMmol(point.initial)}</dd></div>
            <div><dt>钠离子分析浓度</dt><dd>{toMmol(point.sodium)}</dd></div>
            <div><dt>氯离子分析浓度</dt><dd>{toMmol(point.counterion)}</dd></div>
            <div><dt>碳账目残差</dt><dd>{round(point.carbonResidual)} mol/L</dd></div>
            <div><dt>电荷残差</dt><dd>{round(point.chargeResidual)} mol/L</dd></div>
          </dl>
          <p>净计量两步为 CO₃²⁻ + H₃O⁺ ⇌ HCO₃⁻ + H₂O 与 HCO₃⁻ + H₃O⁺ ⇌ CO₂(aq) + 2 H₂O。CO₂* 合计溶解 CO₂ 和水合的 H₂CO₃。</p>
          <p>假定单一均匀水相，碳酸钠与强酸按分析量完全解离，采用浓度近似活度。扫描顺序表示加酸当量的变化。温度固定，开放边界给定外界分压，气相可接收或补给 CO₂。起始分析量指与气相接触前的投料，零当量时也可能发生净吸收。模型未求气液传质、真实气泡和达到平衡所需时间。</p>
          <p>Kₐ₁ = {round(carbonateConstants.ka1)}，Kₐ₂ = {round(carbonateConstants.ka2)}，K<sub>w</sub> = {round(carbonateConstants.kw)}。各平衡常数以标准态活度定义。</p>
          <ul className="carbonate-sources">
            {carbonateSources.map(({ title, locator, url }) => <li key={url}>{locator} · <a href={url} target="_blank" rel="noopener noreferrer">{title}</a></li>)}
          </ul>
        </details>
      </article>
    </div>
  </section>
}
