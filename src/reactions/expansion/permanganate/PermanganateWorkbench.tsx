import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { equationText } from '../../ui/equationText'
import {
  acidLimitedInputs, createPermanganateModel, defaultPermanganateInputs, inputKeys, permanganateBoundary,
  permanganateHalves, permanganateInputs, permanganateLimitations, permanganateModelId, permanganateReaction,
  permanganateSources, type PermanganateInputs, type PermanganatePoint,
} from './permanganateModel'
import './permanganate.css'

const sampleCount = 451
const netEquation = equationText(permanganateReaction)
const plots = {
  reactants: {
    title: '反应物库存',
    series: [['permanganate', 'MnO₄⁻'], ['ferrous', 'Fe²⁺'], ['proton', 'H⁺']],
  },
  products: {
    title: '目标通道产物',
    series: [['manganese-ii-ion', 'Mn²⁺'], ['ferric', 'Fe³⁺'], ['water', '净生成 H₂O']],
  },
} as const

type PlotKind = keyof typeof plots
type Plot = Parameters<typeof drawChemistryChart>[1]
type Model = ReturnType<typeof createPermanganateModel>

function buildPlot(model: Model, kind: PlotKind): Plot {
  const { title, series } = plots[kind]
  const points = Array.from({ length: sampleCount }, (_, index) => {
    const progress = index / (sampleCount - 1)
    const sample = model.at(progress)
    return { x: 100 * progress, values: series.map(([id]) => sample.amounts[id]!), diagnostics: [] }
  })
  const upper = Math.max(1, ...points[0]!.values, ...points.at(-1)!.values)
  return {
    preset: {
      title, version: permanganateModelId, x: { label: '理想计量进度', unit: '%' },
      y: { label: '物质的量', unit: 'mmol' }, series: series.map(([, label]) => ({ label })),
      diagnostics: [], parameters: [], assumptions: permanganateBoundary,
    },
    points,
    yRange: [0, Math.ceil(upper)],
  }
}

function exportData(model: Model, inputs: PermanganateInputs) {
  const allSeries = [...plots.reactants.series, ...plots.products.series]
  const header = [
    '模型', '净式', '参考来源', '来源定位', '模型边界', '模型限制', '读图进度（%）', '初始 MnO₄⁻（mmol）',
    '初始 Fe²⁺（mmol）', '初始 H⁺（mmol）', '理论上限（mmol）', '反应进度（mmol）',
    ...allSeries.map(([, label]) => label + '（mmol）'),
    '铁侧失电子（mmol e⁻）', '锰侧得电子（mmol e⁻）', '电子余差（mmol e⁻）',
    '电荷余差（mmol 单位电荷）', 'Mn 余差（mmol 原子）', 'Fe 余差（mmol 原子）', 'H 余差（mmol 原子）', 'O 余差（mmol 原子）',
  ]
  const metadata = [
    permanganateModelId, netEquation, permanganateSources.map(({ url }) => url).join(' | '),
    permanganateSources.map(({ locator }) => locator).join(' | '), permanganateBoundary, permanganateLimitations,
  ]
  const rows = Array.from({ length: 101 }, (_, index) => {
    const point = model.at(index / 100)
    return [
      ...metadata, index, inputs.permanganate, inputs.ferrous, inputs.proton, model.extentMaxMmol, point.extentMmol,
      ...allSeries.map(([id]) => point.amounts[id]!), point.electronsDonatedMmol, point.electronsReceivedMmol,
      point.electronResidualMmol, point.chargeResidualMmol,
      point.atomResiduals.Mn!, point.atomResiduals.Fe!, point.atomResiduals.H!, point.atomResiduals.O!,
    ]
  })
  const text = [header, ...rows].map((line) => line.map((cell) =>
    typeof cell === 'number' ? String(cell) : '"' + cell.replaceAll('"', '""') + '"').join(',')).join('\r\n')
  downloadBlob(new Blob(['\uFEFF', text], { type: 'text/csv; charset=utf-8' }), 'microchem-permanganate-iron-ii.csv')
}

function Readout({ point }: { point: PermanganatePoint }) {
  const values = [
    ...plots.reactants.series.map(([id, label]) => ['剩余 ' + label, point.amounts[id]!] as const),
    ...plots.products.series.map(([id, label]) => ['目标通道 ' + label, point.amounts[id]!] as const),
    ['反应进度 ξ', point.extentMmol],
  ] as const
  return (
    <>
      <dl className="chemistry-chart-point" aria-label="目标通道定量读数">
        {values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatPlotValue(value)} mmol</dd></div>)}
      </dl>
      <section className="permanganate-card" aria-label="电子和电荷账目">
        <h3>电子和电荷账目</h3>
        <p>铁(Ⅱ) → 铁(Ⅲ) 每个铁计失 1 个电子。锰从 +7 变为 +2，每个锰计得 5 个电子。</p>
        <dl className="chemistry-chart-point">
          <div><dt>铁侧累计失电子</dt><dd>{formatPlotValue(point.electronsDonatedMmol)} mmol e⁻</dd></div>
          <div><dt>锰侧累计得电子</dt><dd>{formatPlotValue(point.electronsReceivedMmol)} mmol e⁻</dd></div>
          <div><dt>式中电荷余差</dt><dd>{formatPlotValue(point.chargeResidualMmol)} mmol 单位电荷</dd></div>
        </dl>
        <p className="chemistry-chart-boundary">电荷账目只追踪净式中物种，旁观离子同时省略。它不表示整杯溶液的净电荷。</p>
      </section>
    </>
  )
}

export default function PermanganateWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('permanganate',checkpoint)
  const [inputs, setInputs] = useState<PermanganateInputs>(saved ? {permanganate:saved.permanganate,ferrous:saved.ferrous,proton:saved.proton} : defaultPermanganateInputs)
  const [kind, setKind] = useState<PlotKind>(saved ? saved.kind : 'reactants')
  const [timeline] = useState(() => { const player=new SimulationTimeline(9000); player.seek(checkpoint?.progress??0); return player })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const [revealed, setRevealed] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const model = useMemo(() => createPermanganateModel(inputs), [inputs])
  const chart = useMemo(() => buildPlot(model, kind), [model, kind])
  const selected = Math.round(snapshot.progress * (sampleCount - 1))
  const progress = selected / (sampleCount - 1)
  const point = model.at(progress)

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let lastIndex = -1
    let lastUpdate = -Infinity
    let prior = timeline.snapshot
    function draw() {
      if (!element) return
      lastIndex = Math.round(timeline.snapshot.progress * (sampleCount - 1))
      drawChemistryChart(element, chart, lastIndex)
    }
    const unsubscribe = timeline.subscribe((sample) => {
      if (Math.round(sample.progress * (sampleCount - 1)) !== lastIndex) draw()
      const now = performance.now()
      if (!sample.playing || sample.playing !== prior.playing || now - lastUpdate >= 50) {
        setSnapshot(sample)
        lastUpdate = now
      }
      prior = sample
    })
    if (typeof ResizeObserver === 'undefined') return unsubscribe
    const observer = new ResizeObserver(draw)
    observer.observe(element)
    return () => { observer.disconnect(); unsubscribe() }
  }, [chart, timeline])
  useEffect(() => () => timeline.pause(), [timeline])

  function seek(next: number) {
    timeline.pause()
    timeline.seek(next)
  }

  function chooseInputs(next: PermanganateInputs) {
    timeline.reset()
    setInputs(next)
    setRevealed(false)
  }

  useExperimentTimeline(timeline)
  return (
    <section className="chemistry-chart permanganate-workbench" aria-label="酸性高锰酸根与亚铁离子计量">
      {onSave&&<button type="button" onClick={()=>onSave({...inputs,kind},timeline.snapshot.progress)}>保存实验到课件</button>}
      <header className="chemistry-chart-header">
        <div><h2>酸性高锰酸根与亚铁离子计量</h2><p>{netEquation}</p></div>
        <button type="button" onClick={() => exportData(model, inputs)}>导出计算数据 CSV</button>
      </header>
      <div className="chemistry-chart-layout">
        <aside className="chemistry-chart-controls" aria-label="三个虚拟库存">
          {inputKeys.map((key) => {
            const { label, ...bounds } = permanganateInputs[key]
            const value = inputs[key]
            return <label key={key}>
              <span>{label}初始量 · {formatPlotValue(value)} mmol</span>
              <input type="range" {...bounds} value={value} aria-label={label + '初始量'} aria-valuetext={value + ' mmol'}
                onChange={(event) => {
                  timeline.pause()
                  setRevealed(false)
                  const amount = event.currentTarget.valueAsNumber
                  setInputs((previous) => ({ ...previous, [key]: amount }))
                }} />
            </label>
          })}
          <button type="button" onClick={() => chooseInputs(acidLimitedInputs)}>查看酸量受限示例</button>
          <button type="button" onClick={() => chooseInputs(defaultPermanganateInputs)}>恢复默认投料</button>
        </aside>

        <article className="chemistry-chart-main">
          {model.acidLimited && <p className="permanganate-boundary">
            酸当量在目标净式的理论终点耗尽。下方数值只表示 Mn²⁺ 通道的计量上限与账目。
            实际酸度变化和竞争反应可能改变锰产物。
          </p>}
          {model.extentMaxMmol === 0 && <p className="chemistry-chart-boundary">当前库存下目标通道的计量上限为零。</p>}
          <div className="chemistry-chart-choices" role="group" aria-label="曲线类型">
            {(Object.keys(plots) as PlotKind[]).map((key) => <button key={key} type="button" aria-pressed={kind === key}
              onClick={() => setKind(key)}>{plots[key].title}</button>)}
          </div>
          <div className="chemistry-chart-legend" aria-label="曲线图例">
            {plots[kind].series.map(([id, label], index) => <span key={id}>
              <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" />{label}
            </span>)}
          </div>
          <canvas ref={canvas} className="chemistry-chart-canvas" role="img" aria-label={plots[kind].title + '随理想计量进度变化'}
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect()
              if (bounds.width < 80 || bounds.height < 100) return
              seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height) / (sampleCount - 1))
            }} />
          <label className="chemistry-chart-position">
            <span>理想计量进度 · {formatPlotValue(progress * 100)}%</span>
            <input type="range" min={0} max={sampleCount - 1} value={selected} aria-label="理想计量进度"
              aria-valuetext={formatPlotValue(progress * 100) + '%'}
              onChange={(event) => seek(event.currentTarget.valueAsNumber / (sampleCount - 1))} />
          </label>
          <div className="chemistry-chart-choices" role="group" aria-label="读图进度">
            <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>{snapshot.playing ? '暂停' : '播放'}</button>
            <button type="button" onClick={() => seek(0)}>初态</button>
            <button type="button" onClick={() => seek(.5)}>中点</button>
            <button type="button" onClick={() => seek(1)}>目标计量终点</button>
          </div>
          <p className="chemistry-chart-boundary">横轴表示到达此组投料所允许计量上限的比例。播放不对应实际反应时间。</p>
        </article>
      </div>
      <Readout point={point} />
      <article className="permanganate-card">
        <h3>先预测哪个库存限制目标通道</h3>
        <p>分别用三项初始量除以净式中的系数 1、5、8。预测最小项，调整一个库存后再与上次读数比较。</p>
        <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
          {revealed ? '隐藏计量结论' : '揭示计量结论'}
        </button>
        {revealed && <p>目标通道计量上限 {formatPlotValue(model.extentMaxMmol)} mmol。
          限制项 {model.limiting.map((id) => permanganateInputs[id].label).join('、')}。</p>}
      </article>
      <details className="chemistry-chart-diagnostics">
        <summary>配平、守恒与来源</summary>
        <ol>{permanganateHalves.map((half) => <li key={half}>{half}</li>)}</ol>
        <p>将铁的半式乘以 5，再与锰的半式相加消去电子。电子余差 {formatPlotValue(point.electronResidualMmol)} mmol e⁻。</p>
        <p>原子余差（mmol 原子）{Object.entries(point.atomResiduals)
          .map(([element, residual]) => element + ' ' + formatPlotValue(residual)).join('，')}。</p>
        <p>{permanganateBoundary}{permanganateLimitations}</p>
        <ul>{permanganateSources.map(({ id, title, locator, url }) => <li key={id}>
          <a href={url} target="_blank" rel="noreferrer">{title}</a> · {locator}
        </li>)}</ul>
      </details>
    </section>
  )
}
