import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import { SimulationTimeline } from '../../simulation/timeline'
import { limewaterAssumptions, limewaterCurves, limewaterFields } from './limewaterCurves'
import { defaultLimewater, limewaterConstants, limewaterSources, limewaterSteps } from './limewaterModel'
import '../../charts/chemistry-chart.css'
import './limewater.css'

function mmol(value: number) {
  return formatPlotValue(Number((value * 1000).toPrecision(3))) + ' mmol/L'
}

export default function LimewaterWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('limewater',checkpoint)
  const [setup, setSetup] = useState(saved ? {calciumMmolPerL:saved.calciumMmolPerL,alkalinityOffsetMmolPerL:saved.alkalinityOffsetMmolPerL,carbonMaximumMmolPerL:saved.carbonMaximumMmolPerL} : ({ ...defaultLimewater }))
  const [plotMode, setPlotMode] = useState<'calciums' | 'ph'>(saved ? saved.plotMode : 'calciums')
  const [timeline] = useState(() => { const player=new SimulationTimeline(11_000); player.seek(checkpoint?.progress??0); return player })
  const [{ index, playing }, setClock] = useState({ index: 0, playing: false })
  const { samples, calciums, ph, peakIndex } = useMemo(() => limewaterCurves(setup), [setup])
  const chart = plotMode === 'calciums' ? calciums : ph
  const point = samples[index]!
  const peak = samples[peakIndex]!
  const ratio = point.solid / point.totalCalcium
  const id = useId()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawn = useRef(0)

  useEffect(() => {
    let previousIndex = -1
    let previousPlaying = false
    const unsubscribe = timeline.subscribe(({ progress, playing }) => {
      const index = Math.round(progress * limewaterSteps)
      if (index === previousIndex && playing === previousPlaying) return
      previousIndex = index
      previousPlaying = playing
      setClock({ index, playing })
    })
    return () => { unsubscribe(); timeline.pause() }
  }, [timeline])

  useEffect(() => {
    drawn.current = index
    if (canvas.current) drawChemistryChart(canvas.current, chart, index)
  }, [chart, index])

  useEffect(() => {
    const element = canvas.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => drawChemistryChart(element, chart, drawn.current))
    observer.observe(element)
    return () => observer.disconnect()
  }, [chart])

  function seek(step: number) {
    timeline.pause()
    timeline.seek(step / limewaterSteps)
  }

  const phase = point.solid > 0
    ? index > peakIndex ? '固相减少' : index === peakIndex ? '当前扫描的固相峰值' : '有固相'
    : peak.solid > 0 && index > peakIndex ? '固相已消失' : '未形成固相'
  const carbon = formatPlotValue(point.carbonMmolPerL)

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart limewater" aria-labelledby={id}>
      {onSave&&<button type="button" onClick={()=>onSave({...setup,plotMode},timeline.snapshot.progress)}>保存实验到课件</button>}
    <header className="chemistry-chart-header">
      <div><h2 id={id}>CO₂ 与石灰水的过量效应</h2><p>跟踪总投碳、碳酸钙和水相钙，比较析出与再溶解。</p></div>
      <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(calciums)],
        { type: 'text/csv; charset=utf-8' }), 'microchem-limewater-calcite.csv')}>导出计算数据 CSV</button>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="石灰水模型参数">
        <h3>分析量设定</h3>
        {limewaterFields.map(({ id, label, unit, min, max, step }) => <label key={id}>
          {label}（{unit}）
          <input type="range" aria-label={label} aria-valuetext={setup[id] + ' ' + unit}
            min={min} max={max} step={step} value={setup[id]} onChange={(event) => {
              timeline.pause()
              const value = event.currentTarget.valueAsNumber
              setSetup((previous) => ({ ...previous, [id]: value }))
            }} />
          <span>{setup[id]} {unit}</span>
        </label>)}
        <p>起始总碱度 {mmol(point.initialAlkalinity)}（按电荷当量计），由两倍总钙与偏移量之和给出。偏移以净背景强离子电荷表示，零偏移对应理想石灰水。</p>
        <button type="button" onClick={() => { timeline.reset(); setSetup({ ...defaultLimewater }) }}>恢复默认</button>
      </aside>

      <article className="chemistry-chart-main">
        <div className="chemistry-chart-toolbar">
          <div className="chemistry-chart-choices" role="group" aria-label="选择曲线">
            <button type="button" aria-pressed={plotMode === 'calciums'} onClick={() => setPlotMode('calciums')}>钙的分配</button>
            <button type="button" aria-pressed={plotMode === 'ph'} onClick={() => setPlotMode('ph')}>pH 曲线</button>
          </div>
          <span>{limewaterConstants.temperatureC} °C · 理想化学平衡</span>
        </div>
        <div className="limewater-body">
          <div>
            <div className="chemistry-chart-legend" aria-label="曲线图例">
              {chart.preset.series.map(({ label }, line) => <span key={label}>
                <i style={{ color: chartColours[line] }} data-line={line} aria-hidden="true" />{label}
              </span>)}
            </div>
            <canvas className="chemistry-chart-canvas limewater-chart" ref={canvas} role="img"
              aria-label={plotMode === 'calciums' ? '固态方解石和溶解态钙随总投碳变化' : 'pH 随总投碳变化'}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                seek(chartPointAt(chart, event.clientX - rect.left, rect.width, rect.height))
              }} />
          </div>
          <figure className="limewater-figure">
            <div className="limewater-vessel" aria-hidden="true"
              style={{ '--cloud': .75 * ratio, '--sediment': (100 * ratio) + '%' } as CSSProperties}>
              <div className="limewater-liquid"><div className="limewater-cloud" /><div className="limewater-sediment" /></div>
            </div>
            <figcaption><strong>{phase}</strong><span>浑浊与沉积示意</span></figcaption>
          </figure>
        </div>
        <label className="chemistry-chart-position">
          <span>累计总投碳 {carbon} mmol/L</span>
          <input type="range" aria-label="石灰水总投碳" aria-valuetext={carbon + ' mmol/L'} min={0} max={limewaterSteps}
            step={1} value={index} onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="石灰水扫描">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停扫描' : '播放扫描'}</button>
          <button type="button" onClick={() => seek(index + 1)} disabled={index === limewaterSteps}>单步</button>
          <button type="button" onClick={() => seek(peakIndex)} disabled={peak.solid === 0}>查看固相峰值</button>
          <button type="button" onClick={() => seek(limewaterSteps)}>终点</button>
          <label>扫描速度 <select defaultValue={1} onChange={(event) => timeline.setSpeed(Number(event.target.value))}>
            <option value={.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
          </select></label>
        </div>
        <dl className="chemistry-chart-point" aria-label="当前石灰水平衡">
          <div><dt>pH</dt><dd>{point.pH.toFixed(2)}</dd></div>
          <div><dt>固体碳酸钙折算量</dt><dd>{mmol(point.solid)}</dd></div>
          <div><dt>溶解钙</dt><dd>{mmol(point.calcium)}</dd></div>
          <div><dt>水相无机碳</dt><dd>{mmol(point.dissolvedTotal)}</dd></div>
          <div><dt>饱和比 Q/Ksp</dt><dd>{formatPlotValue(point.saturationRatio)}</dd></div>
        </dl>
        <details className="chemistry-chart-diagnostics">
          <summary>反应式、守恒与数据出处</summary>
          <div className="limewater-equations">
            <p><strong>析出与溶解</strong> Ca²⁺(aq) + CO₃²⁻(aq) ⇌ CaCO₃(s)</p>
            <p><strong>过量溶解态 CO₂ 耦合</strong> CaCO₃(s) + CO₂(aq) + H₂O(l) ⇌ Ca²⁺(aq) + 2 HCO₃⁻(aq)</p>
          </div>
          <dl className="chemistry-chart-point">
            <div><dt>碳物料残差</dt><dd>{point.carbonResidual.toExponential(2)} mol/L</dd></div>
            <div><dt>钙物料残差</dt><dd>{point.calciumResidual.toExponential(2)} mol/L</dd></div>
            <div><dt>电荷残差</dt><dd>{point.charge.toExponential(2)} mol/L 电荷当量</dd></div>
            <div><dt>碱度残差</dt><dd>{point.alkalinityResidual.toExponential(2)} mol/L 电荷当量</dd></div>
          </dl>
          <p>{limewaterAssumptions} CO₂* 包括水相 CO₂ 及少量 H₂CO₃。模型忽略其他钙固相、离子缔合和活度偏差。
            敞口体系还受外界分压与气液传质影响。扫描时间线用于读图，浑浊现象未模拟成核、生长或沉降时间。</p>
          <p>本模型的 pKa₁、pKa₂、pKsp 分别为 {limewaterConstants.pKa1}、{limewaterConstants.pKa2}、{limewaterConstants.pKsp.toFixed(3)}，pKw 为 {limewaterConstants.pKw}。</p>
          <ul className="limewater-sources">
            {limewaterSources.map(({ title, locator, url }) => <li key={url}>
              {locator} · <a href={url} target="_blank" rel="noopener noreferrer">{title}</a>
            </li>)}
          </ul>
        </details>
      </article>
    </div>
  </section>
}
