import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { SimulationTimeline } from '../../simulation/timeline'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  carbonateOpenBoundary, carbonateOpenConstants, carbonateOpenControls, carbonateOpenSources, carbonateOpenSystemCheckpointSchema,
  carbonateOpenSystemCsv, carbonateOpenSystemModelId, carbonatePressureLogAxis, compareCarbonateBoundaries,
  defaultCarbonateOpenSettings, defaultCarbonatePressureIndex, type CarbonateOpenSettings,
} from './carbonateOpenSystemModel'
import '../../charts/chemistry-chart.css'
import './carbonate-open-system.css'

const controls = [
  { key: 'calcium', label: '初始总钙' },
  { key: 'initialSolid', label: '初始方解石' },
  { key: 'preloadedCarbon', label: '额外预装 CO₂ 碳' },
] as const
const modes = [
  { id: 'calcium', label: '固相与液相钙', y: '钙的分配', unit: 'mmol/L',
    series: ['开放方解石', '封闭方解石', '开放液相钙', '封闭液相钙'] },
  { id: 'pH', label: '酸碱对照', y: 'pH', unit: undefined,
    series: ['开放 pH', '封闭 pH'] },
  { id: 'carbon', label: '碳的分配', y: '无机碳浓度', unit: 'mmol C/L',
    series: ['开放水固总碳', '封闭水固总碳', '开放气库净输入'] },
] as const
const finalIndex = carbonatePressureLogAxis.length - 1
const milli = (value: number) => 1000 * value
const format = formatPlotValue

function restoredSettings(checkpoint: CheckpointProps['checkpoint']) {
  if (checkpoint === undefined) return defaultCarbonateOpenSettings
  if (checkpoint.modelId !== carbonateOpenSystemModelId || checkpoint.modelRevision !== 1) {
    throw new RangeError('当前版本无法恢复此方解石开放气库课件。')
  }
  return carbonateOpenSystemCheckpointSchema.parse(checkpoint.parameters)
}

export default function CarbonateOpenSystemWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState<CarbonateOpenSettings>(() => restoredSettings(checkpoint))
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(8200)
    clock.seek(checkpoint?.progress ?? defaultCarbonatePressureIndex / finalIndex)
    return clock
  })
  const [position, setPosition] = useState(() => ({ index: Math.round(timeline.snapshot.progress * finalIndex), playing: false }))
  const drawn = useRef(position.index)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { index, playing } = position
  const mode = modes.find(({ id }) => id === settings.chart)!
  const calculation = useMemo(() => compareCarbonateBoundaries(settings), [settings])
  const { closed, initialCarbonMmol, initialAqueousCalciumMmol } = calculation
  const samples = useMemo(() => carbonatePressureLogAxis.map(calculation.openAt), [calculation])
  const current = samples[index]!
  const openRatio = current.saturationRatio
  const chart: Parameters<typeof drawChemistryChart>[1] = useMemo(() => {
    const points = samples.map((sample) => {
      let values: number[]
      switch (mode.id) {
        case 'calcium':
          values = [milli(sample.solid), milli(closed.solid), milli(sample.calcium), milli(closed.calcium)]
          break
        case 'pH':
          values = [sample.pH, closed.pH]
          break
        case 'carbon':
          values = [milli(sample.totalInternalCarbon), initialCarbonMmol, milli(sample.gasCarbonInput)]
          break
      }
      return { x: sample.logPressure, values, diagnostics: [] }
    })
    const values = points.flatMap(({ values: row }) => row)
    const yRange: readonly [number, number] = mode.id === 'calcium'
      ? [0, settings.calcium]
      : [Math.floor(Math.min(...values)), Math.ceil(Math.max(...values))]
    return {
      points, yRange,
      preset: {
        title: mode.label, version: 'fixed-co2-calcite-v1',
        x: { label: 'log₁₀(pCO₂/atm)' }, y: { label: mode.y, unit: mode.unit },
        series: mode.series.map((label) => ({ label, unit: mode.unit })),
        parameters: [], diagnostics: [], assumptions: carbonateOpenBoundary, source: carbonateOpenSources[0],
      },
    }
  }, [closed, initialCarbonMmol, mode, samples, settings.calcium])

  useEffect(() => {
    const unsubscribe = timeline.subscribe((snapshot) => {
      const nextIndex = Math.round(snapshot.progress * finalIndex)
      setPosition((previous) => previous.index === nextIndex && previous.playing === snapshot.playing
        ? previous : { index: nextIndex, playing: snapshot.playing })
    })
    return () => { unsubscribe(); timeline.dispose() }
  }, [timeline])

  useEffect(() => {
    drawn.current = index
    if (canvas.current) drawChemistryChart(canvas.current, chart, index)
  }, [chart, index])

  useEffect(() => {
    const surface = canvas.current
    if (!surface || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => drawChemistryChart(surface, chart, drawn.current))
    observer.observe(surface)
    return () => observer.disconnect()
  }, [chart])

  function seek(sampleIndex: number) {
    timeline.pause()
    timeline.seek(sampleIndex / finalIndex)
  }

  const ledger = [
    ['pH', current.pH, closed.pH],
    ['液相 Ca²⁺（mmol/L）', milli(current.calcium), milli(closed.calcium)],
    ['方解石（mmol/L）', milli(current.solid), milli(closed.solid)],
    ['中性溶解 CO₂（mmol/L）', milli(current.neutral), milli(closed.neutral)],
    ['水相总无机碳（mmol C/L）', milli(current.dissolvedTotal), milli(closed.dissolvedTotal)],
    ['水固总无机碳（mmol C/L）', milli(current.totalInternalCarbon), initialCarbonMmol],
    ['气库净输入（mmol C/L）', milli(current.gasCarbonInput), 0],
    ['方解石饱和比 Q/Ksp', openRatio, closed.saturationRatio],
  ] as const

  const direction = Math.abs(current.gasCarbonInput) < 1e-10
    ? '所示点没有可分辨的净碳交换。'
    : current.gasCarbonInput > 0 ? '开放分支从气库净吸收 CO₂。' : '开放分支向气库净释放 CO₂。'

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart carbonate-open-system" aria-label="方解石与开放二氧化碳气库工作台">
    <header className="chemistry-chart-header">
      <div><h2>方解石与开放二氧化碳气库</h2><p>从同一份初始库存出发，比较固定分压与有限碳投料的平衡结果。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(settings, Math.round(timeline.snapshot.progress * finalIndex) / finalIndex)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([carbonateOpenSystemCsv(settings, index)],
          { type: 'text/csv;charset=utf-8' }), 'microchem-carbonate-boundaries.csv')}>导出碳边界对照 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="两分支初始库存">
        <h3>两分支初始库存</h3>
        {controls.map(({ key, label }) => <label key={key}>{label}（mmol/L）
          <input type="range" aria-label={label} {...carbonateOpenControls[key]} value={settings[key]}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber
              timeline.pause()
              setSettings((previous) => ({ ...previous, [key]: value }))
            }} />
          <output>{format(settings[key])} mmol/L</output>
        </label>)}
        <p>初始液相钙分析量 {format(initialAqueousCalciumMmol)} mmol/L，按 Ca(OH)₂ 投料计。初始固相带入同量碳。</p>
        <p>总预装无机碳 {format(initialCarbonMmol)} mmol C/L。</p>
      </aside>

      <article className="chemistry-chart-main">
        <div className="chemistry-chart-toolbar">
          <div className="chemistry-chart-choices" role="group" aria-label="选择碳边界对照图">
            {modes.map(({ id, label }) => <button key={id} type="button" aria-pressed={settings.chart === id}
              onClick={() => setSettings((previous) => ({ ...previous, chart: id }))}>{label}</button>)}
          </div>
          <span>25 °C 理想平衡</span>
        </div>
        <div className="chemistry-chart-legend" aria-label="碳边界图例">
          {mode.series.map((label, line) => <span key={label}>
            <i style={{ color: chartColours[line] }} data-line={line} aria-hidden="true" />{label}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas" ref={canvas} role="img" aria-label={mode.label + '随开放气库分压的对照曲线'}
          onClick={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height))
          }} />
        <label className="chemistry-chart-position">
          开放气库 CO₂ 分压 {format(current.pressureAtm * 1e6)} μatm
          <input type="range" min={0} max={finalIndex} step={1} aria-label="开放气库 CO₂ 分压"
            aria-valuetext={format(current.pressureAtm * 1e6) + ' μatm'} value={index}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="定位开放分压">
          <button type="button" onClick={() => seek(0)}>较低分压</button>
          <button type="button" onClick={() => seek(defaultCarbonatePressureIndex)}>近空气参考</button>
          <button type="button" onClick={() => seek(finalIndex)}>较高分压</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停分压扫描' : '播放分压扫描'}</button>
        </div>
        <p aria-label="气库碳交换方向">{direction}</p>
        <div className="carbon-boundary-ledger">
          <table aria-label="开放与封闭的物料账">
            <thead><tr><th scope="col">读数</th><th scope="col">开放恒分压</th><th scope="col">封闭有限投碳</th></tr></thead>
            <tbody>{ledger.map(([label, open, retained]) =>
              <tr key={label}><th scope="row">{label}</th><td>{format(open)}</td><td>{format(retained)}</td></tr>
            )}</tbody>
          </table>
        </div>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>守恒核对、模型边界与出处</summary>
      <p>{carbonateOpenBoundary}</p>
      <p>开放气库净输入等于平衡水固总碳减去预装总碳。正值为吸收，负值为释放。</p>
      <p>PHREEQC 的 CO₂(g) log K 为 {carbonateOpenConstants.logHenry}。以 1 atm 为分压标准态，近似换算中性溶解 CO₂。</p>
      <p>开放分支 Ca、电荷、含气库碳和总碱度残差依次为{' '}
        {[current.calciumResidual, current.chargeResidual, current.carbonResidual, current.alkalinityResidual]
          .map((value) => Math.abs(value) < 1e-12 ? '0' : format(value)).join('，')} mol/L。</p>
      {carbonateOpenSources.map(({ title, locator, url }) => <p key={url}>{locator}。 <a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
    </details>
  </section>
}
