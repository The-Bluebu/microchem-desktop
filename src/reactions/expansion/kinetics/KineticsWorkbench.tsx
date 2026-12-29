import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import {
  kineticAssumptions, kineticsBounds, kineticsSources, solveFirstOrder, teachingComparison,
  type FirstOrderModel, type KineticsCondition,
} from './kineticsModel'
import './kinetics-workbench.css'

const sampleCount = 601
const horizonOptions = [15, 30, 60, 120] as const
const volume = kineticAssumptions.volumeL
const conditionLabels = ['条件一', '条件二'] as const
const chartChoices = {
  concentration: { title: '反应物浓度', unit: 'mol/L' },
  rate: { title: '瞬时反应速率', unit: 'mol/(L·s)' },
} as const

type PlotVariable = keyof typeof chartChoices
type PlotData = Parameters<typeof drawChemistryChart>[1]
type Conditions = [KineticsCondition, KineticsCondition]
type Models = [FirstOrderModel, FirstOrderModel]

function labeledBounds(maximum: number) {
  if (!maximum) return 1
  const decade = 10 ** (Math.floor(Math.log10(maximum)) - 1)
  const step = 5 * decade
  return Math.round((1 + Math.floor(maximum / step)) * step / decade) * decade
}

function makePlot(variable: PlotVariable, models: Models, horizon: number): PlotData {
  const { title, unit } = chartChoices[variable]
  return {
    preset: {
      title,
      version: 'ideal-first-order-v1',
      x: { label: '模型时间', unit: 's' },
      y: { label: title, unit },
      series: conditionLabels.map((label) => ({ label, unit })),
      diagnostics: [],
      parameters: [],
      assumptions: '恒容、恒温、均匀的不可逆一级模型。',
    },
    yRange: [0, variable === 'concentration' ? kineticsBounds.concentrationMolL.max
      : labeledBounds(Math.max(...models.map((model) => model.at(0).rateMolLSecond)))],
    points: Array.from({ length: sampleCount }, (_, index) => {
      const time = horizon * index / (sampleCount - 1)
      const values = models.map((model) => {
        const state = model.at(time)
        return variable === 'concentration' ? state.reactantMolL : state.rateMolLSecond
      })
      return { x: time, values, diagnostics: [] }
    }),
  }
}

function exportKinetics(conditions: Conditions, models: Models, horizon: number) {
  const headers = [
    '模型时间（s）',
    ...conditionLabels.flatMap((label) => [
      label + '温度（K）', label + '初始浓度（mol/L）', label + '速率常数（s⁻¹）',
      label + '反应物（mol/L）', label + '生成物（mol/L）', label + '速率（mol/(L·s)）',
      label + '反应进度（mol）', label + '物料残差（mol）',
    ]),
  ]
  const rows = Array.from({ length: sampleCount }, (_, index) => {
    const time = horizon * index / (sampleCount - 1)
    return [
      time,
      ...models.flatMap((model, conditionIndex) => {
        const condition = conditions[conditionIndex]!
        const point = model.at(time)
        return [
          condition.temperatureK, condition.concentrationMolL, model.rateConstantPerSecond,
          point.reactantMolL, point.productMolL, point.rateMolLSecond, point.extentMol, point.massBalanceResidualMol,
        ]
      }),
    ]
  })
  const csv = [headers, ...rows].map((cells) => cells.join(',')).join('\r\n')
  downloadBlob(new Blob(['\uFEFF', csv], { type: 'text/csv; charset=utf-8' }), 'microchem-kinetics-model.csv')
}

function ConditionControls({ label, condition, onChange }: {
  label: string
  condition: KineticsCondition
  onChange: (condition: KineticsCondition) => void
}) {
  return (
    <fieldset className="kinetics-condition">
      <legend>{label}</legend>
      <label>
        <span>恒温设定 · {condition.temperatureK} K</span>
        <input type="range" {...kineticsBounds.temperatureK} value={condition.temperatureK}
          aria-label={label + '温度'} aria-valuetext={condition.temperatureK + ' K'}
          onChange={(event) => onChange({ ...condition, temperatureK: Number(event.target.value) })} />
      </label>
      <label>
        <span>反应物初始浓度 · {formatPlotValue(condition.concentrationMolL)} mol/L</span>
        <input type="range" {...kineticsBounds.concentrationMolL} value={condition.concentrationMolL}
          aria-label={label + '初始浓度'} aria-valuetext={condition.concentrationMolL + ' mol/L'}
          onChange={(event) => onChange({ ...condition, concentrationMolL: Number(event.target.value) })} />
      </label>
    </fieldset>
  )
}

function ModelSample({ label, model, seconds }: { label: string; model: FirstOrderModel; seconds: number }) {
  const state = model.at(seconds)
  const values = [
    ['反应物 [A]', state.reactantMolL, 'mol/L'],
    ['生成物 [B]', state.productMolL, 'mol/L'],
    ['瞬时速率 r', state.rateMolLSecond, 'mol/(L·s)'],
    ['反应进度 ξ', state.extentMol, 'mol'],
    ['反应进度上限', model.initialExtentLimitMol, 'mol'],
    ['物料残差', state.massBalanceResidualMol, 'mol'],
    ['速率常数 k', model.rateConstantPerSecond, 's⁻¹'],
    ['模型半衰期', model.halfLifeSeconds, 's'],
  ] as const
  return (
    <section className="kinetics-sample" aria-label={label + '当前计算值'}>
      <h3>{label}</h3>
      {state.convertedFraction === undefined
        ? <p className="chemistry-chart-boundary">初始反应物为零，转化率未定义。</p>
        : <label className="kinetics-progress">
          <span>已转化的反应物 · {formatPlotValue(state.convertedFraction * 100)}%</span>
          <progress value={state.convertedFraction} max={1} aria-label={label + '转化率'} />
        </label>}
      <dl className="chemistry-chart-point">
        {values.map(([name, value, unit]) => <div key={name}>
          <dt>{name}</dt><dd>{formatPlotValue(value)} {unit}</dd>
        </div>)}
      </dl>
    </section>
  )
}

export default function KineticsWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('kinetics',checkpoint)
  const [timeline] = useState(() => { const player=new SimulationTimeline(10_000); player.seek(checkpoint?.progress??0); return player })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const [conditions, setConditions] = useState<Conditions>(saved ? [{temperatureK:saved.t1,concentrationMolL:saved.c1},{temperatureK:saved.t2,concentrationMolL:saved.c2}] : [teachingComparison.reference, teachingComparison.temperature])
  const [horizon, setHorizon] = useState<number>(saved ? saved.horizon : 60)
  const [variable, setVariable] = useState<PlotVariable>(saved ? saved.variable : 'concentration')
  const [revealed, setRevealed] = useState(false)
  const plot = useRef<HTMLCanvasElement>(null)
  const models = useMemo<Models>(() => [solveFirstOrder(conditions[0]), solveFirstOrder(conditions[1])], [conditions])
  const chart = useMemo(() => makePlot(variable, models, horizon), [variable, models, horizon])
  const sampleIndex = Math.round(snapshot.progress * (sampleCount - 1))
  const seconds = chart.points[sampleIndex]!.x

  useEffect(() => {
    const element = plot.current
    if (!element) return
    let lastIndex = -1
    let lastSnapshot = timeline.snapshot
    let lastUpdate = -Infinity
    function render() {
      if (!element) return
      lastIndex = Math.round(timeline.snapshot.progress * (sampleCount - 1))
      drawChemistryChart(element, chart, lastIndex)
    }
    const unsubscribe = timeline.subscribe((current) => {
      if (Math.round(current.progress * (sampleCount - 1)) !== lastIndex) render()
      const now = performance.now()
      if (!current.playing || current.playing !== lastSnapshot.playing || current.speed !== lastSnapshot.speed || now - lastUpdate >= 50) {
        setSnapshot(current)
        lastUpdate = now
      }
      lastSnapshot = current
    })
    if (typeof ResizeObserver === 'undefined') return unsubscribe
    const observer = new ResizeObserver(render)
    observer.observe(element)
    return () => { observer.disconnect(); unsubscribe() }
  }, [chart, timeline])
  useEffect(() => () => timeline.pause(), [timeline])

  function choosePreset(kind: 'temperature' | 'concentration') {
    setConditions([teachingComparison.reference, teachingComparison[kind]])
    timeline.reset()
    setRevealed(false)
  }

  useExperimentTimeline(timeline)
  return (
    <section className="chemistry-chart kinetics-workbench" aria-label="温度与浓度动力学工作台">
      {onSave&&<button type="button" onClick={()=>onSave({t1:conditions[0].temperatureK,c1:conditions[0].concentrationMolL,t2:conditions[1].temperatureK,c2:conditions[1].concentrationMolL,horizon,variable},timeline.snapshot.progress)}>保存实验到课件</button>}
      <header className="chemistry-chart-header">
        <h2>温度与浓度改变速率</h2>
        <div className="chemistry-chart-choices" aria-label="预设对照">
          <button type="button" onClick={() => choosePreset('temperature')}>只升温对照</button>
          <button type="button" onClick={() => choosePreset('concentration')}>只增浓度对照</button>
        </div>
      </header>
      <div className="chemistry-chart-layout">
        <aside className="chemistry-chart-controls" aria-label="反应条件">
          {conditionLabels.map((label, index) => <ConditionControls key={label} label={label} condition={conditions[index]!}
            onChange={(condition) => {
              timeline.pause()
              setRevealed(false)
              setConditions((previous) => index === 0 ? [condition, previous[1]] : [previous[0], condition])
            }} />)}
          <label>模型时间范围
            <select value={horizon} onChange={(event) => { timeline.reset(); setHorizon(Number(event.target.value)) }}>
              {horizonOptions.map((value) => <option key={value} value={value}>{value} 秒</option>)}
            </select>
          </label>
          <p className="chemistry-chart-boundary">每条曲线各自在所选温度下恒温，体积固定 {volume} L。两条件可分别调节。</p>
        </aside>
        <article className="chemistry-chart-main">
          <div className="chemistry-chart-toolbar">
            <div className="chemistry-chart-choices" aria-label="曲线类型">
              <button type="button" aria-pressed={variable === 'concentration'} onClick={() => setVariable('concentration')}>反应物浓度</button>
              <button type="button" aria-pressed={variable === 'rate'} onClick={() => setVariable('rate')}>瞬时反应速率</button>
            </div>
            <button type="button" onClick={() => exportKinetics(conditions, models, horizon)}>导出计算数据 CSV</button>
          </div>
          <div className="chemistry-chart-legend" aria-label="曲线图例">
            {conditionLabels.map((label, index) => <span key={label}>
              <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" />
              {label} · {conditions[index]!.temperatureK} K · {formatPlotValue(conditions[index]!.concentrationMolL)} mol/L
            </span>)}
          </div>
          <canvas ref={plot} className="chemistry-chart-canvas" role="img"
            aria-label={'模型时间与' + chartChoices[variable].title + '的关系，实线和虚线分别对应条件一和条件二。'}
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect()
              if (bounds.width < 80 || bounds.height < 100) return
              const next = chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height)
              timeline.pause()
              timeline.seek(next / (sampleCount - 1))
            }} />
          <label className="chemistry-chart-position">
            <span>当前模型时间 · {formatPlotValue(seconds)} s</span>
            <input type="range" aria-label="模型时间" aria-valuetext={formatPlotValue(seconds) + ' 秒'}
              min={0} max={sampleCount - 1} value={sampleIndex}
              onChange={(event) => { timeline.pause(); timeline.seek(Number(event.target.value) / (sampleCount - 1)) }} />
          </label>
          <div className="chemistry-chart-choices" aria-label="动画播放">
            <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>
              {snapshot.playing ? '暂停' : '播放'}
            </button>
            <button type="button" onClick={() => timeline.reset()}>回到起点</button>
            <label>播放倍率
              <select value={snapshot.speed} onChange={(event) => timeline.setSpeed(Number(event.target.value))}>
                <option value={.5}>0.5 倍</option>
                <option value={1}>1 倍</option>
                <option value={2}>2 倍</option>
              </select>
            </label>
          </div>
          <p className="chemistry-chart-boundary">播放倍率只改变读图速度。在同一模型时间，计算结果保持一致。</p>
        </article>
      </div>
      <div className="kinetics-samples">
        {conditionLabels.map((label, index) => <ModelSample key={label} label={label} model={models[index]!} seconds={seconds} />)}
      </div>
      <article className="kinetics-explanation">
        <h3>一级反应 A → B</h3>
        <p>方括号表示物质浓度。初始浓度 [A]₀ 和速率常数 k 决定反应物剩余量
          [A] = [A]₀e<sup>−kt</sup>，瞬时速率 r = k[A]。每消耗 1 mol A，生成 1 mol B。</p>
        <p>先选择一个预设，预测改变的是 k、初始速率还是半衰期。再换成另一预设，在同一模型时间比较两条曲线。</p>
        <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
          {revealed ? '隐藏对照结论' : '揭示对照结论'}
        </button>
        {revealed && <ul>
          <li>只升温时，正活化能假设使 k 增大，半衰期缩短。在同一非零初始浓度下，初始速率升高。</li>
          <li>只增大初始浓度时，初始速率增大，k 与半衰期保持不变。</li>
          <li>升温的条件更快消耗反应物，后期瞬时速率可能低于较冷的条件。初始比较和同一后期时刻的比较应区分。</li>
        </ul>}
      </article>
      <details className="chemistry-chart-diagnostics">
        <summary>模型来源与适用条件</summary>
        <p>温度关系采用阿伦尼乌斯方程，以 300 K、0.05 s⁻¹ 为参考，活化能取 50 kJ/mol，均为课堂设定。R 为气体常数
          8.314 J/(mol·K)。假设恒容、均匀混合、各条件在全程恒温、反应不可逆，无传质限制或副反应。</p>
        <p>所得为理想计算曲线。A、B 代表守恒组成相同的两个抽象状态。模型所用反应级数和能垒无指定真实物质或微观机理。
          速率常数 k 描述反应有多快。热力学平衡常数 K 描述平衡组成，本模型没有可逆反应平衡。</p>
        <ul>
          {kineticsSources.map(({ title, url, locator }) =>
            <li key={url}><a href={url} target="_blank" rel="noreferrer">{title}</a> · {locator}</li>)}
        </ul>
      </details>
    </section>
  )
}
