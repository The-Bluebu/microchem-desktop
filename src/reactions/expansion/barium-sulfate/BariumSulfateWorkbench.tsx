import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import {
  bariumAssumptions, bariumKsp, bariumLogKsp, bariumModelId, bariumSource, bariumTemperatureC,
  createBariumScan, defaultBariumInputs, maxBariumInput, type BariumInputs, type BariumMode, type BariumPoint,
} from './bariumSulfateModel'
import './barium-sulfate.css'

const samples = 501
const referenceUnit = 'µmol/L（按起始体积折合）'
const modes = { mixing: '投料扫描', dilution: '稀释扫描' } as const
const modeAssumptions = {
  mixing: '体积不变。各位置计算给定投料在没有预存固体时的离子积，再求达到平衡后的固体量。',
  dilution: '以投料终点的平衡样品为共同起点，每个位置单独增大体积。先求稀释瞬间的离子积，再求新的平衡。',
} as const
const views = {
  material: {
    label: '物料分配',
    y: { label: '按起始体积折合的物料量', unit: 'µmol/L' },
    series: ['固体 BaSO₄', '水相 Ba²⁺', '水相 SO₄²⁻'],
  },
  saturation: {
    label: '过饱和与饱和',
    y: { label: '离子积与溶度积之比 Qsp/Ksp' },
    series: ['重新平衡前', '平衡后', '饱和线'],
  },
} as const

type View = keyof typeof views
type Plot = Parameters<typeof drawChemistryChart>[1]

function buildChart(points: readonly BariumPoint[], mode: BariumMode, view: View, inputs: BariumInputs): Plot {
  const selected = views[view]
  const rows = points.map((point, index) => ({
    x: mode === 'mixing' ? 100 * index / (points.length - 1) : point.dilution,
    values: view === 'material'
      ? [point.solidMicromolarReference, point.aqueousBariumMicromolar * point.dilution, point.aqueousSulfateMicromolar * point.dilution]
      : [point.qBefore / bariumKsp, point.qAfter / bariumKsp, 1],
    diagnostics: [],
  }))
  const top = view === 'material'
    ? Math.max(5, Math.ceil(Math.max(inputs.barium, inputs.sulfate) / 10) * 10)
    : Math.max(1.25, Math.ceil(Math.max(...rows.map(({ values }) => values[0]!)) * 2) / 2)
  return {
    preset: {
      title: selected.label,
      version: bariumModelId,
      x: mode === 'mixing' ? { label: '投料扫描位置', unit: '%' } : { label: '体积倍数 V/V₀' },
      y: selected.y,
      series: selected.series.map((label) => ({ label })),
      diagnostics: [],
      parameters: [],
      assumptions: bariumAssumptions,
    },
    points: rows,
    yRange: [0, top],
  }
}

function downloadData(points: readonly BariumPoint[], mode: BariumMode) {
  const encode = (cell: string | number) => typeof cell === 'number' ? String(cell) : '"' + cell.replaceAll('"', '""') + '"'
  const header = [
    '模型', '扫描方式', '温度（°C）', 'Ksp', 'Ksp 来源', '来源定位', '模型边界', '扫描位置（%）', '体积倍数',
    'Ba 投料（' + referenceUnit + '）', '硫酸根投料（' + referenceUnit + '）',
    'Ba²⁺ 平衡浓度（µmol/L）', 'SO₄²⁻ 平衡浓度（µmol/L）', 'BaSO₄ 固体（' + referenceUnit + '）',
    '固体变化（' + referenceUnit + '）', '重平衡前 Qsp', '平衡后 Qsp', '电荷残差（mol/L）',
    'Ba 物料残差（mol/L 起始体积）', '硫酸根物料残差（mol/L 起始体积）',
  ]
  const rows = points.map((point, index) => [
    bariumModelId, modes[mode], bariumTemperatureC, bariumKsp, bariumSource.url, bariumSource.locator,
    bariumAssumptions + ' ' + modeAssumptions[mode], 100 * index / (points.length - 1), point.dilution,
    point.bariumTotalMicromolarReference, point.sulfateTotalMicromolarReference, point.aqueousBariumMicromolar,
    point.aqueousSulfateMicromolar, point.solidMicromolarReference, point.solidChangeMicromolarReference,
    point.qBefore, point.qAfter, point.chargeResidualMolL, point.bariumResidualMolReferenceL, point.sulfateResidualMolReferenceL,
  ])
  const csv = [header, ...rows].map((line) => line.map(encode).join(',')).join('\r\n')
  downloadBlob(new Blob(['\uFEFF', csv], { type: 'text/csv; charset=utf-8' }), 'microchem-barium-sulfate-' + mode + '.csv')
}

function resultLabel(point: BariumPoint) {
  if (point.solidChangeMicromolarReference > 0) return '析出 BaSO₄ 固体'
  if (point.solidChangeMicromolarReference < 0) {
    return point.solidMicromolarReference > 0 ? '部分 BaSO₄ 再溶解' : 'BaSO₄ 固体全部再溶解'
  }
  return point.solidMicromolarReference > 0 ? '维持已有固体' : '未析出固体'
}

function EquilibriumReadout({ point }: { point: BariumPoint }) {
  const result = [
    ['当前硫酸根总分析量', point.sulfateTotalMicromolarReference, referenceUnit],
    ['水相 Ba²⁺ 平衡浓度', point.aqueousBariumMicromolar, 'µmol/L'],
    ['水相 SO₄²⁻ 平衡浓度', point.aqueousSulfateMicromolar, 'µmol/L'],
    ['平衡 BaSO₄ 固体量', point.solidMicromolarReference, referenceUnit],
    ['固体量变化', point.solidChangeMicromolarReference, referenceUnit],
    ['重新平衡前 Qsp/Ksp', point.qBefore / bariumKsp, ''],
    ['平衡后 Qsp/Ksp', point.qAfter / bariumKsp, ''],
  ] as const
  return (
    <section className="barium-results" aria-label="当前平衡读数">
      <h3>{resultLabel(point)}</h3>
      <dl className="chemistry-chart-point">
        {result.map(([label, value, unit]) => <div key={label}>
          <dt>{label}</dt><dd>{formatPlotValue(value)}{unit && ' ' + unit}</dd>
        </div>)}
      </dl>
    </section>
  )
}

export default function BariumSulfateWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('bariumSulfate',checkpoint)
  const [inputs, setInputs] = useState<BariumInputs>(saved ? {barium:saved.barium,sulfate:saved.sulfate} : defaultBariumInputs)
  const [mode, setMode] = useState<BariumMode>(saved ? saved.mode : 'mixing')
  const [view, setView] = useState<View>(saved ? saved.view : 'material')
  const [timeline] = useState(() => { const player=new SimulationTimeline(9000); player.seek(checkpoint?.progress??0); return player })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const [revealed, setRevealed] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const points = useMemo(() => {
    const calculate = createBariumScan(inputs, mode)
    return Array.from({ length: samples }, (_, index) => calculate(index / (samples - 1)))
  }, [inputs, mode])
  const chart = useMemo(() => buildChart(points, mode, view, inputs), [points, mode, view, inputs])
  const sampleIndex = Math.round(snapshot.progress * (samples - 1))
  const point = points[sampleIndex]!

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let lastIndex = -1
    let lastUpdate = -Infinity
    let prior = timeline.snapshot
    function draw() {
      if (!element) return
      lastIndex = Math.round(timeline.snapshot.progress * (samples - 1))
      drawChemistryChart(element, chart, lastIndex)
    }
    const unsubscribe = timeline.subscribe((current) => {
      if (Math.round(current.progress * (samples - 1)) !== lastIndex) draw()
      const now = performance.now()
      if (!current.playing || current.playing !== prior.playing || current.speed !== prior.speed || now - lastUpdate >= 50) {
        setSnapshot(current)
        lastUpdate = now
      }
      prior = current
    })
    if (typeof ResizeObserver === 'undefined') return unsubscribe
    const observer = new ResizeObserver(draw)
    observer.observe(element)
    return () => { observer.disconnect(); unsubscribe() }
  }, [chart, timeline])
  useEffect(() => () => timeline.pause(), [timeline])

  function seek(progress: number) {
    timeline.pause()
    timeline.seek(progress)
  }

  function configure(key: keyof BariumInputs, value: number) {
    timeline.pause()
    setInputs((previous) => ({ ...previous, [key]: value }))
    setRevealed(false)
  }

  useExperimentTimeline(timeline)
  return (
    <section className="chemistry-chart barium-workbench" aria-label="硫酸钡沉淀与再溶解">
      {onSave&&<button type="button" onClick={()=>onSave({...inputs,mode,view},timeline.snapshot.progress)}>保存实验到课件</button>}
      <header className="chemistry-chart-header">
        <div><h2>硫酸钡沉淀与再溶解</h2><p>BaSO₄(s) ⇌ Ba²⁺(aq) + SO₄²⁻(aq)</p></div>
        <div className="chemistry-chart-choices" role="group" aria-label="扫描方式">
          {(Object.keys(modes) as BariumMode[]).map((key) => <button key={key} type="button" aria-pressed={mode === key}
            onClick={() => {
              if (key !== mode) {
                timeline.reset()
                setMode(key)
                setRevealed(false)
              }
            }}>{modes[key]}</button>)}
        </div>
      </header>
      <div className="chemistry-chart-layout">
        <aside className="chemistry-chart-controls" aria-label="投料设置">
          <label>
            <span>钡总分析量 · {inputs.barium} µmol/L</span>
            <input type="range" min={0} max={maxBariumInput} step={1} value={inputs.barium}
              aria-label="钡总分析量" aria-valuetext={inputs.barium + ' µmol/L'}
              onChange={(event) => configure('barium', event.target.valueAsNumber)} />
          </label>
          <label>
            <span>硫酸根扫描上限 · {inputs.sulfate} µmol/L</span>
            <input type="range" min={0} max={maxBariumInput} step={1} value={inputs.sulfate}
              aria-label="硫酸根扫描上限" aria-valuetext={inputs.sulfate + ' µmol/L'}
              onChange={(event) => configure('sulfate', event.target.valueAsNumber)} />
          </label>
          <p className="chemistry-chart-boundary">按起始体积折合。稀释扫描使用两项设定的总分析量作为起始物料。</p>
          <button type="button" onClick={() => {
            timeline.reset()
            setInputs(defaultBariumInputs)
            setRevealed(false)
          }}>恢复默认投料</button>
          <p className="chemistry-chart-boundary">25 °C · Ksp ≈ {bariumKsp.toExponential(3)}</p>
        </aside>

        <article className="chemistry-chart-main">
          <div className="chemistry-chart-toolbar">
            <div className="chemistry-chart-choices" role="group" aria-label="图像种类">
              {(Object.keys(views) as View[]).map((key) => <button key={key} type="button" aria-pressed={view === key}
                onClick={() => setView(key)}>{views[key].label}</button>)}
            </div>
            <button type="button" onClick={() => downloadData(points, mode)}>导出计算数据 CSV</button>
          </div>
          <div className="chemistry-chart-legend" aria-label="曲线图例">
            {views[view].series.map((label, index) => <span key={label}>
              <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" />{label}
            </span>)}
          </div>
          <canvas className="chemistry-chart-canvas" ref={canvas} role="img"
            aria-label={modes[mode] + '的' + views[view].label + '计算图，可拖动下方进度选点。'}
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect()
              if (bounds.width < 80 || bounds.height < 100) return
              const index = chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height)
              seek(index / (samples - 1))
            }} />
          <label className="chemistry-chart-position">
            <span>{mode === 'mixing' ? '投料扫描位置 · ' + formatPlotValue(sampleIndex * 100 / (samples - 1)) + '%'
              : '当前体积 · 起始的 ' + formatPlotValue(point.dilution) + ' 倍'}</span>
            <input type="range" aria-label="扫描位置"
              aria-valuetext={mode === 'mixing' ? formatPlotValue(sampleIndex * 100 / (samples - 1)) + '%'
                : formatPlotValue(point.dilution) + ' 倍'}
              min={0} max={samples - 1} value={sampleIndex}
              onChange={(event) => seek(event.target.valueAsNumber / (samples - 1))} />
          </label>
          <div className="chemistry-chart-choices" role="group" aria-label="读图进度">
            <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>
              {snapshot.playing ? '暂停扫描' : '播放扫描'}
            </button>
            <button type="button" onClick={() => seek(0)}>起点</button>
            <button type="button" onClick={() => seek(1)}>终点</button>
          </div>
          <p className="chemistry-chart-boundary">{modeAssumptions[mode]}播放进度表示读图位置。</p>
        </article>
      </div>
      <EquilibriumReadout point={point} />
      <article className="barium-teaching">
        <h3>先预测是否会有固体</h3>
        <p>先读重新平衡前的 Qsp/Ksp，再对照平衡后固体量。切到稀释扫描，找出仍有固体及固体全部消失的范围。</p>
        <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
          {revealed ? '隐藏判断依据' : '揭示判断依据'}
        </button>
        {revealed && <ul>
          <li>Qsp 大于 Ksp 时，模型会析出固体。平衡后若仍有固体，Qsp 等于 Ksp。</li>
          <li>Qsp 小于 Ksp 且已有固体时，部分或全部固体可溶解。若固体用完，溶液仍可低于饱和。</li>
        </ul>}
      </article>
      <details className="chemistry-chart-diagnostics">
        <summary>溶度积来源与守恒核对</summary>
        <p>Qsp 是当前自由离子活度的乘积，按相同口径与平衡常数 Ksp 比较。Ksp 固定取 log₁₀ Ksp = {bariumLogKsp.toFixed(3)}。</p>
        <p>{bariumAssumptions}Na⁺、Cl⁻ 仅用于补足电荷账目。未模拟成核、浑浊强度、沉降或达到平衡的时间。</p>
        <p>电荷残差 {formatPlotValue(point.chargeResidualMolL)} mol/L。以起始体积核算，钡与硫酸根的物料残差分别为
          {' '}{formatPlotValue(point.bariumResidualMolReferenceL)} 和 {formatPlotValue(point.sulfateResidualMolReferenceL)} mol/L。</p>
        <ul>
          <li><a href={bariumSource.url} target="_blank" rel="noreferrer">{bariumSource.title}</a> · {bariumSource.locator}</li>
          <li><a href={bariumSource.conventionUrl} target="_blank" rel="noreferrer">PHASES · 25 °C 下 log_k 的定义</a></li>
        </ul>
      </details>
    </section>
  )
}
