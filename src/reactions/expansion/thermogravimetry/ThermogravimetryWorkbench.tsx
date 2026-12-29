import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import {
  atomicWeights, createThermogravimetryModel, formulae, molarMasses, pureCalciteLossFraction, thermogravimetryBounds,
  thermogravimetryDefaults, thermogravimetrySources, type ThermogravimetryCondition,
} from './thermogravimetryModel'
import './thermogravimetry.css'

type Model = ReturnType<typeof createThermogravimetryModel>
type PlotData = Parameters<typeof drawChemistryChart>[1]
type Sample = ReturnType<Model['at']>

const sampleCount = 501
const channels = ['留样固体', '已逸出 CO₂', '固体与气体合计'] as const
const source = thermogravimetrySources.observation
const percent = (fraction: number) => (fraction * 100).toFixed(2) + '%'

const chartMetadata: PlotData['preset'] = {
  title: '方解石分解的理想失重',
  version: 'calcite-mass-balance-v1',
  x: { label: '理想分解进度', unit: '%' },
  y: { label: '质量', unit: 'mg' },
  series: channels.map((label) => ({ label, unit: 'mg' })),
  diagnostics: [],
  parameters: [],
  assumptions: '理想计量模型，假设 CO₂ 逸出，惰性残留物质量恒定。',
}

function makePlot(model: Model): PlotData {
  return {
    preset: chartMetadata,
    yRange: [0, Math.ceil(model.sampleMassMg / 5) * 5],
    points: Array.from({ length: sampleCount }, (_, index) => {
      const progress = index / (sampleCount - 1)
      const { solidMassMg, gasMassMg, accountedMassMg } = model.at(progress)
      return { x: progress * 100, values: [solidMassMg, gasMassMg, accountedMassMg], diagnostics: [] }
    }),
  }
}

function exportMassBalance(model: Model, inertPercent: number) {
  const header = [
    '数据类型', '理想分解进度（%）', '初始样品（mg）', '惰性杂质质量分数（%）',
    '剩余CaCO₃（mg）', '新生成CaO（mg）', '惰性残留物（mg）', '留样固体（mg）',
    '已逸出CO₂（mg）', '固体与气体合计（mg）', '相对失重（%）', '物料残差（mg）',
  ]
  const rows = Array.from({ length: 101 }, (_, index) => {
    const point = model.at(index / 100)
    return ['理想计量', index, model.sampleMassMg, inertPercent, point.remainingCalciteMassMg, point.limeMassMg,
      point.inertMassMg, point.solidMassMg, point.gasMassMg, point.accountedMassMg, point.lostFraction * 100,
      point.massBalanceResidualMg]
  })
  const csv = [header, ...rows].map((row) => row.join(',')).join('\r\n')
  downloadBlob(new Blob(['\uFEFF', csv], { type: 'text/csv; charset=utf-8' }), 'microchem-thermogravimetry-model.csv')
}

const massColumns = [
  ['剩余 CaCO₃', 'remainingCalciteMassMg'],
  ['生成 CaO', 'limeMassMg'],
  ['惰性残留物', 'inertMassMg'],
  ['留样固体', 'solidMassMg'],
  ['已逸出 CO₂', 'gasMassMg'],
  ['固体与气体合计', 'accountedMassMg'],
] as const

function SampleTable({ start, current, end }: { start: Sample; current: Sample; end: Sample }) {
  const samples = [start, current, end]
  return (
    <div className="tg-mass-scroll">
      <table className="tg-mass-table" aria-label="初态、当前与终态质量">
        <thead><tr>
          <th scope="col">物料</th><th scope="col">初态</th><th scope="col">当前</th><th scope="col">理想终态</th>
        </tr></thead>
        <tbody>{massColumns.map(([label, key]) => (
          <tr key={key}>
            <th scope="row">{label}</th>
            {samples.map((sample, index) => <td key={index}>{formatPlotValue(sample[key])} mg</td>)}
          </tr>
        ))}<tr>
          <th scope="row">相对失重</th>
          {samples.map((sample, index) => <td key={index}>{percent(sample.lostFraction)}</td>)}
        </tr></tbody>
      </table>
    </div>
  )
}

export default function ThermogravimetryWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('thermogravimetry',checkpoint)
  const [condition, setCondition] = useState<ThermogravimetryCondition>(saved ? saved : thermogravimetryDefaults)
  const [timeline] = useState(() => { const player=new SimulationTimeline(9000); player.seek(checkpoint?.progress??0); return player })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const [showInference, setShowInference] = useState(false)
  const plot = useRef<HTMLCanvasElement>(null)
  const model = useMemo(() => createThermogravimetryModel(condition), [condition])
  const chart = useMemo(() => makePlot(model), [model])
  const index = Math.round(snapshot.progress * (sampleCount - 1))
  const progress = index / (sampleCount - 1)
  const initial = model.at(0)
  const current = model.at(progress)
  const final = model.at(1)

  useEffect(() => {
    const element = plot.current
    if (!element) return
    let lastIndex = -1
    let lastState = timeline.snapshot
    let lastUpdate = -Infinity
    function draw() {
      if (!element) return
      lastIndex = Math.round(timeline.snapshot.progress * (sampleCount - 1))
      drawChemistryChart(element, chart, lastIndex)
    }
    const unsubscribe = timeline.subscribe((state) => {
      if (Math.round(state.progress * (sampleCount - 1)) !== lastIndex) draw()
      const now = performance.now()
      if (!state.playing || state.playing !== lastState.playing || state.speed !== lastState.speed || now - lastUpdate >= 50) {
        setSnapshot(state)
        lastUpdate = now
      }
      lastState = state
    })
    if (typeof ResizeObserver === 'undefined') return unsubscribe
    const observer = new ResizeObserver(draw)
    observer.observe(element)
    return () => { observer.disconnect(); unsubscribe() }
  }, [chart, timeline])
  useEffect(() => () => timeline.pause(), [timeline])

  function seek(nextProgress: number) {
    timeline.pause()
    timeline.seek(nextProgress)
  }

  function configure(field: keyof ThermogravimetryCondition, value: number) {
    timeline.pause()
    setShowInference(false)
    setCondition((previous) => ({ ...previous, [field]: value }))
  }

  useExperimentTimeline(timeline)
  return (
    <section className="chemistry-chart tg-workbench" aria-label="热重曲线与物料守恒">
      {onSave&&<button type="button" onClick={()=>onSave({...condition},timeline.snapshot.progress)}>保存实验到课件</button>}
      <header className="chemistry-chart-header">
        <div>
          <h2>热重曲线与物料守恒</h2>
          <p>CaCO₃(s) → CaO(s) + CO₂(g)</p>
        </div>
        <button type="button" onClick={() => exportMassBalance(model, condition.inertPercent)}>导出热重计算 CSV</button>
      </header>
      <div className="chemistry-chart-layout">
        <aside className="chemistry-chart-controls" aria-label="样品条件">
          <label>
            <span>初始样品质量 · {condition.sampleMassMg} mg</span>
            <input type="range" {...thermogravimetryBounds.sampleMassMg} value={condition.sampleMassMg}
              aria-label="初始样品质量" aria-valuetext={condition.sampleMassMg + ' mg'}
              onChange={(event) => configure('sampleMassMg', Number(event.target.value))} />
          </label>
          <label>
            <span>惰性杂质质量分数 · {condition.inertPercent}%</span>
            <input type="range" {...thermogravimetryBounds.inertPercent} value={condition.inertPercent}
              aria-label="惰性杂质质量分数" aria-valuetext={condition.inertPercent + '%'}
              onChange={(event) => configure('inertPercent', Number(event.target.value))} />
          </label>
          <p className="chemistry-chart-boundary">起始 CaCO₃ 为 {formatPlotValue(model.initialCalciteMassMg)} mg。
            惰性组分在模型中留在固体里，质量不变。</p>
          <button type="button" onClick={() => {
            setCondition(thermogravimetryDefaults)
            setShowInference(false)
            timeline.reset()
          }}>恢复样品</button>
        </aside>
        <article className="chemistry-chart-main">
          <div className="chemistry-chart-legend" aria-label="曲线图例">
            {channels.map((label, index) => <span key={label}>
              <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" />{label}
            </span>)}
          </div>
          <canvas ref={plot} className="chemistry-chart-canvas" role="img"
            aria-label="留样固体、已逸出二氧化碳和总质量随理想分解进度变化的计算图。"
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect()
              if (bounds.width < 80 || bounds.height < 100) return
              seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height) / (sampleCount - 1))
            }} />
          <label className="chemistry-chart-position">
            <span>理想分解进度 · {formatPlotValue(progress * 100)}%</span>
            <input type="range" aria-label="理想分解进度" aria-valuetext={formatPlotValue(progress * 100) + '%'}
              min={0} max={sampleCount - 1} value={index}
              onChange={(event) => seek(Number(event.target.value) / (sampleCount - 1))} />
          </label>
          <div className="chemistry-chart-choices" aria-label="进度导航">
            <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>
              {snapshot.playing ? '暂停' : '播放'}
            </button>
            <button type="button" onClick={() => seek(0)}>初态</button>
            <button type="button" onClick={() => seek(.5)}>中点</button>
            <button type="button" onClick={() => seek(1)}>理想终态</button>
            <label>播放倍率
              <select value={snapshot.speed} onChange={(event) => timeline.setSpeed(Number(event.target.value))}>
                <option value={.5}>0.5 倍</option>
                <option value={1}>1 倍</option>
                <option value={2}>2 倍</option>
              </select>
            </label>
          </div>
          <p className="chemistry-chart-boundary">横轴表示已转化的起始 CaCO₃ 比例。进度和播放倍率仅用于读图，与实验温度及时间没有对应关系。</p>
          {model.initialCalciteMmol === 0 &&
            <p className="chemistry-chart-boundary">样品只有惰性物质，移动读图游标时各质量保持不变。</p>}
        </article>
      </div>

      <SampleTable start={initial} current={current} end={final} />
      <p className="chemistry-chart-boundary">当前已分解 {formatPlotValue(current.extentMmol)} mmol CaCO₃。
        物料残差 {formatPlotValue(current.massBalanceResidualMg)} mg，计算口径为固体和已逸出气体之和减起始质量。</p>

      <div className="tg-teaching">
        <article>
          <h3>用终态失重推断组分</h3>
          <p>先预测增加惰性杂质后相对失重怎样改变，再读终态。理想模型假定碳酸钙完全分解，且失重全部来自 CO₂。</p>
          <button type="button" aria-expanded={showInference} onClick={() => setShowInference(!showInference)}>
            {showInference ? '隐藏计算' : '揭示计算'}
          </button>
          {showInference && <p>样品的 CaCO₃ 质量分数 = 终态相对失重 ÷ 纯 CaCO₃ 的理想失重 ≈
            {' '}{percent(final.lostFraction)} ÷ {percent(pureCalciteLossFraction)} ≈ {percent(final.lostFraction / pureCalciteLossFraction)}。比值采用未舍入的计算值。</p>}
        </article>
        <article>
          <h3>实验读数参照</h3>
          <p>Kemp 等报告方解石标准样品热重失重约 {source.observedLossPercent}%。这里单列论文所报的端点。图中的曲线是按计量守恒计算的。</p>
          <a href={source.url} target="_blank" rel="noreferrer">{source.title} · {source.locator}</a>
        </article>
      </div>

      <details className="chemistry-chart-diagnostics">
        <summary>原子量、摩尔质量与模型边界</summary>
        <p>缩略标准原子量 Ca {atomicWeights.Ca}、C {atomicWeights.C}、O {atomicWeights.O}。对化学式中各原子的原子量按个数求和，
          得到 {formulae.calcite} {molarMasses.calcite.toFixed(3)} g/mol、{formulae.lime} {molarMasses.lime.toFixed(3)} g/mol、
          {formulae.gas} {molarMasses.gas.toFixed(3)} g/mol。</p>
        <p>在理想模型中，已逸出气体全部计入物料守恒，固体组分没有其他质量来源或损失。真实样品可能含多种组分，
          热重曲线会受气氛、粒度、仪器条件和其他反应影响。该模型不拟合实测曲线，也不推断真实分解温度。</p>
        <a href={thermogravimetrySources.weights.url} target="_blank" rel="noreferrer">
          {thermogravimetrySources.weights.title} · {thermogravimetrySources.weights.locator}
        </a>
      </details>
    </section>
  )
}
