import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import {
  createIronHydroxideModel, defaultIronInputs, excessWaterMmol, ironBounds, ironHydroxideEquation, ironHydroxideHalfEquations,
  ironHydroxideSources, ironModelBoundary, ironModelId, ironModelLimitations, type IronHydroxidePoint, type IronInputs,
} from './ironHydroxideModel'
import './iron-hydroxide.css'

const samples = 451
const series = ['理想 Fe(OH)₂(s)', '理想 Fe(OH)₃(s)', '可用 O₂(aq)'] as const
const source = ironHydroxideSources.textbook
type Plot = Parameters<typeof drawChemistryChart>[1]
type Model = ReturnType<typeof createIronHydroxideModel>

const preset: Plot['preset'] = {
  title: '铁固体的理想氧化计量',
  version: ironModelId,
  x: { label: '理想计量进度', unit: '%' },
  y: { label: '物质的量', unit: 'mmol' },
  series: series.map((label) => ({ label })),
  diagnostics: [],
  parameters: [],
  assumptions: ironModelBoundary,
}

function buildPlot(model: Model, inputs: IronInputs): Plot {
  return {
    preset,
    yRange: [0, Math.max(1, Math.ceil(Math.max(inputs.ferrousMmol, inputs.oxygenMmol)))],
    points: Array.from({ length: samples }, (_, index) => {
      const progress = index / (samples - 1)
      const point = model.at(progress)
      return { x: 100 * progress, values: [point.ferrousMmol, point.ferricMmol, point.oxygenMmol], diagnostics: [] }
    }),
  }
}

function exportData(model: Model, inputs: IronInputs) {
  const header = [
    '模型', '净式', '参考来源', '参考定位', '计算边界', '模型限制', '理想进度（%）', '初始铁(Ⅱ)固体（mmol）',
    '初始可用氧（mmol）', '初始水（mmol）', 'Fe(OH)₂（mmol）', 'Fe(OH)₃（mmol）', 'O₂ 剩余（mmol）',
    'O₂ 消耗（mmol）', 'H₂O 剩余（mmol）', 'Fe 失电子（mmol e⁻）', 'O₂ 得电子（mmol e⁻）',
    '铁余差（mmol 原子）', '氢余差（mmol 原子）', '氧余差（mmol 原子）',
  ]
  const metadata = [ironModelId, ironHydroxideEquation, source.url, source.locator, ironModelBoundary, ironModelLimitations]
  const rows = Array.from({ length: 101 }, (_, index) => {
    const point = model.at(index / 100)
    return [
      ...metadata, index, inputs.ferrousMmol, inputs.oxygenMmol, excessWaterMmol,
      point.ferrousMmol, point.ferricMmol, point.oxygenMmol, point.oxygenConsumedMmol, point.waterMmol,
      point.electronsLostMmol, point.electronsGainedMmol, point.atomResiduals.Fe!, point.atomResiduals.H!, point.atomResiduals.O!,
    ]
  })
  const csv = [header, ...rows].map((row) => row.map((cell) =>
    typeof cell === 'number' ? String(cell) : '"' + cell.replaceAll('"', '""') + '"',
  ).join(',')).join('\r\n')
  downloadBlob(new Blob(['\uFEFF', csv], { type: 'text/csv; charset=utf-8' }), 'microchem-iron-hydroxide-oxidation.csv')
}

function IronReadout({ point, hasIron }: { point: IronHydroxidePoint; hasIron: boolean }) {
  const facts = [
    ['剩余 Fe(OH)₂', point.ferrousMmol],
    ['生成理想 Fe(OH)₃', point.ferricMmol],
    ['可用 O₂ 剩余', point.oxygenMmol],
    ['消耗 O₂', point.oxygenConsumedMmol],
    ['消耗 H₂O', point.waterConsumedMmol],
    ['反应进度 ξ', point.extentMmol],
  ] as const
  return (
    <>
      <section className="iron-visual" aria-label="固体组分与颜色示意">
        <h3>固体组分示意</h3>
        {hasIron ? <>
          <div className="iron-colour-scale" role="img"
            aria-label={'理想铁(Ⅲ)占起始铁的 ' + formatPlotValue(point.ferricFraction * 100) + '%'}>
            <span style={{ width: (1 - point.ferricFraction) * 100 + '%' }} />
            <span style={{ width: point.ferricFraction * 100 + '%' }} />
          </div>
          <p><span className="iron-swatch iron-ferrous" />铁(Ⅱ)计量项 {formatPlotValue((1 - point.ferricFraction) * 100)}%
            {'　'}<span className="iron-swatch iron-ferric" />理想铁(Ⅲ)计量项 {formatPlotValue(point.ferricFraction * 100)}%</p>
        </> : <p>没有铁的起始投料，无法计算铁(Ⅲ)比例。</p>}
        <p className="chemistry-chart-boundary">灰绿与红褐用于区分两类计量项。实际样品可有浅色、灰绿或褐色外观，色相不能鉴定固相。</p>
      </section>
      <dl className="chemistry-chart-point" aria-label="当前物料与进度">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatPlotValue(value)} mmol</dd></div>)}
      </dl>
      <section className="iron-electrons" aria-label="铁氧化与氧还原的电子账目">
        <h3>电子计量</h3>
        <p>Fe 从 +2 到 +3，每转化一个 Fe 转移一个电子。每消耗一个 O₂，氧一侧共计得到四个电子。半式中的电子仅用于配平账目。</p>
        <dl className="chemistry-chart-point">
          <div><dt>铁(Ⅱ)累计失电子</dt><dd>{formatPlotValue(point.electronsLostMmol)} mmol e⁻</dd></div>
          <div><dt>氧累计得电子</dt><dd>{formatPlotValue(point.electronsGainedMmol)} mmol e⁻</dd></div>
        </dl>
      </section>
    </>
  )
}

export default function IronHydroxideWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('ironHydroxide',checkpoint)
  const [inputs, setInputs] = useState<IronInputs>(saved ? saved : defaultIronInputs)
  const [timeline] = useState(() => { const player=new SimulationTimeline(9000); player.seek(checkpoint?.progress??0); return player })
  const [state, setState] = useState(timeline.snapshot)
  const [shown, setShown] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const model = useMemo(() => createIronHydroxideModel(inputs), [inputs])
  const chart = useMemo(() => buildPlot(model, inputs), [model, inputs])
  const index = Math.round(state.progress * (samples - 1))
  const progress = index / (samples - 1)
  const point = model.at(progress)

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let lastIndex = -1
    let lastTime = -Infinity
    let prior = timeline.snapshot
    function draw() {
      if (!element) return
      lastIndex = Math.round(timeline.snapshot.progress * (samples - 1))
      drawChemistryChart(element, chart, lastIndex)
    }
    const unsubscribe = timeline.subscribe((current) => {
      if (Math.round(current.progress * (samples - 1)) !== lastIndex) draw()
      const now = performance.now()
      if (!current.playing || current.playing !== prior.playing || now - lastTime >= 50) {
        setState(current)
        lastTime = now
      }
      prior = current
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

  function change(key: keyof IronInputs, value: number) {
    timeline.pause()
    setShown(false)
    setInputs((previous) => ({ ...previous, [key]: value }))
  }

  const limitingLabels = model.limitingSpecies.map((key) => key === 'oxygen' ? 'O₂' : 'Fe(OH)₂')
  useExperimentTimeline(timeline)
  return (
    <section className="chemistry-chart iron-hydroxide" aria-label="氢氧化亚铁氧化">
      {onSave&&<button type="button" onClick={()=>onSave({...inputs},timeline.snapshot.progress)}>保存实验到课件</button>}
      <header className="chemistry-chart-header">
        <div><h2>氢氧化亚铁氧化</h2><p>{ironHydroxideEquation}</p></div>
        <button type="button" onClick={() => exportData(model, inputs)}>导出计算数据 CSV</button>
      </header>
      <div className="chemistry-chart-layout">
        <aside className="chemistry-chart-controls" aria-label="虚拟投料">
          <label>
            <span>模型 Fe(OH)₂ 起始量 · {formatPlotValue(inputs.ferrousMmol)} mmol</span>
            <input type="range" {...ironBounds.ferrousMmol} value={inputs.ferrousMmol}
              aria-label="氢氧化亚铁起始量" aria-valuetext={inputs.ferrousMmol + ' mmol'}
              onChange={(event) => change('ferrousMmol', event.target.valueAsNumber)} />
          </label>
          <label>
            <span>模型可用 O₂ · {formatPlotValue(inputs.oxygenMmol)} mmol</span>
            <input type="range" {...ironBounds.oxygenMmol} value={inputs.oxygenMmol}
              aria-label="可用氧起始量" aria-valuetext={inputs.oxygenMmol + ' mmol'}
              onChange={(event) => change('oxygenMmol', event.target.valueAsNumber)} />
          </label>
          <p className="chemistry-chart-boundary">水在模型内固定为过量。可用氧是计量假设。</p>
          <button type="button" onClick={() => { timeline.reset(); setShown(false); setInputs(defaultIronInputs) }}>恢复默认投料</button>
        </aside>

        <article className="chemistry-chart-main">
          <div className="chemistry-chart-legend" aria-label="曲线图例">
            {series.map((label, line) => <span key={label}>
              <i style={{ color: chartColours[line] }} data-line={line} aria-hidden="true" />{label}
            </span>)}
          </div>
          <canvas ref={canvas} className="chemistry-chart-canvas" role="img" aria-label="铁的两种计量形态与可用氧随理想进度变化"
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect()
              if (bounds.width < 80 || bounds.height < 100) return
              seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height) / (samples - 1))
            }} />
          <label className="chemistry-chart-position">
            <span>理想计量进度 · {formatPlotValue(progress * 100)}%</span>
            <input type="range" aria-label="理想计量进度" aria-valuetext={formatPlotValue(progress * 100) + '%'}
              min={0} max={samples - 1} value={index} onChange={(event) => seek(event.target.valueAsNumber / (samples - 1))} />
          </label>
          <div className="chemistry-chart-choices" role="group" aria-label="读图进度">
            <button type="button" onClick={() => state.playing ? timeline.pause() : timeline.play()}>{state.playing ? '暂停' : '播放'}</button>
            <button type="button" onClick={() => seek(0)}>初态</button>
            <button type="button" onClick={() => seek(.5)}>中点</button>
            <button type="button" onClick={() => seek(1)}>理想终态</button>
          </div>
          <p className="chemistry-chart-boundary">横轴为当前所选投料的计量进度，播放不对应实际反应时间。</p>
          {model.extentMaxMmol === 0 &&
            <p className="chemistry-chart-boundary">缺少反应物，理想进度上限为零。</p>}
        </article>
      </div>

      <IronReadout point={point} hasIron={inputs.ferrousMmol > 0} />

      <article className="iron-teaching">
        <h3>先预测限制项</h3>
        <p>只改变可用氧，预测谁先达到计量下限。再读理想终态，对照两方累计电子数及铁原子总量。</p>
        <button type="button" aria-expanded={shown} onClick={() => setShown(!shown)}>
          {shown ? '隐藏计量结论' : '揭示计量结论'}
        </button>
        {shown && <p>计量上限 {formatPlotValue(model.extentMaxMmol)} mmol。限制项 {limitingLabels.join('、')}。</p>}
      </article>

      <details className="chemistry-chart-diagnostics">
        <summary>配平、原子守恒与来源</summary>
        <ol>
          {ironHydroxideHalfEquations.map((equation) => <li key={equation}>{equation}</li>)}
        </ol>
        <p>形式半式中第一式乘以 4 后与第二式相加，抵消 OH⁻ 及电子。按完整净式复核，整体电荷为零。</p>
        <p>原子账目余差按 mmol 原子记。{Object.entries(point.atomResiduals).map(([element, residual]) =>
          element + ' ' + formatPlotValue(residual)).join('，')}。</p>
        <p>{ironModelBoundary}{ironModelLimitations}</p>
        <ul>{Object.values(ironHydroxideSources).map(({ id, title, url, locator }) => <li key={id}>
          <a href={url} target="_blank" rel="noreferrer">{title}</a> · {locator}
        </li>)}</ul>
      </details>
    </section>
  )
}
