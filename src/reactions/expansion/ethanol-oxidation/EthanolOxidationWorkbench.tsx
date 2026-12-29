import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv, type ComputedChart } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  carbonStructures, defaultOxidation, describeCarbon, oxidationBoundary, oxidationControls, oxidationKeys,
  oxidationSources, oxidationSpecies, oxidationStages, planOxidation, trackedCarbons,
  type OxidationInputs, type OxidationPrediction, type OxidationRoute, type StructureId, type TrackedCarbon,
} from './ethanolOxidationModel'
import './ethanol-oxidation.css'

const pointCount = 120
const plotted = ['ethanol', 'ethanal', 'acid'] as const
const routeLabels = { aldehyde: '停在乙醛', acid: '继续氧化为乙酸' } as const
const productLabels = { aldehyde: '乙醛较多', acid: '乙酸较多', neither: '两者相等' } as const
const signed = (amount: number) => amount < 0 ? '−' + Math.abs(amount) : amount > 0 ? '+' + amount : '0'
const format = formatPlotValue
const amount = (quantity: number) => format(quantity) + ' 份'

function compareChart(input: OxidationInputs, route: OxidationRoute, plan: ReturnType<typeof planOxidation>) {
  return {
    preset: {
      title: '乙醇分步氧化的物料账目', version: 'ideal-ethanol-two-oxidations-v1',
      x: { label: '模型进度', unit: '%' }, y: { label: '虚拟物质的量', unit: '份' },
      series: plotted.map((id) => ({ label: oxidationSpecies[id].label, unit: '份' })),
      diagnostics: [
        { label: '剩余 O₂ 当量', unit: '份' }, { label: '生成水', unit: '份' },
        { label: '碳累计失电子', unit: '份' }, { label: '氧当量累计得电子', unit: '份' },
        { label: 'C 守恒余差' }, { label: 'H 守恒余差' }, { label: 'O 守恒余差' },
      ],
      parameters: oxidationKeys.map((id) => ({ id, initial: defaultOxidation[id], ...oxidationControls[id] })),
      assumptions: [routeLabels[route], oxidationBoundary, ...oxidationSources.map(({ url }) => url)].join(' / '),
      source: oxidationSources[0],
    },
    points: Array.from({ length: pointCount + 1 }, (_, index) => {
      const point = plan.at(index / pointCount)
      return { x: 100 * index / pointCount, values: plotted.map((id) => point.amounts[id]),
        diagnostics: [point.amounts.oxygen, point.amounts.water, point.lostElectrons, point.gainedElectrons,
          point.residual.C, point.residual.H, point.residual.O] }
    }),
    parameters: input, yRange: [0, Math.max(1, input.ethanol)],
    marker: route === 'acid' ? { x: 50, label: '开始第二段' } : undefined,
  } satisfies Pick<ComputedChart, 'parameters' | 'points' | 'preset' | 'marker' | 'yRange'>
}

export default function EthanolOxidationWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => readCheckpoint('ethanolOxidation', checkpoint))
  const [input, setInput] = useState<OxidationInputs>(() => initial
    ? { ethanol: initial.ethanol, oxygen: initial.oxygen }
    : defaultOxidation)
  const [route, setRoute] = useState<OxidationRoute>(initial?.route ?? 'acid')
  const [selectedCarbon, selectCarbon] = useState<TrackedCarbon>(initial?.selectedCarbon ?? 'C2')
  const [prediction, setPrediction] = useState<OxidationPrediction>(initial?.prediction ?? 'none')
  const [revealed, setRevealed] = useState(initial?.revealed ?? false)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(12_000)
    clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const surface = useRef<HTMLCanvasElement>(null)
  const paths = useMemo(() => ({ aldehyde: planOxidation(input, 'aldehyde'), acid: planOxidation(input, 'acid') }), [input])
  const plan = paths[route]
  const chart = useMemo(() => compareChart(input, route, plan), [input, plan, route])
  const point = plan.at(progress)
  const aldehydeEnd = paths.aldehyde.at(1).amounts
  const acidEnd = paths.acid.at(1).amounts
  const end = route === 'aldehyde' ? aldehydeEnd : acidEnd
  const difference = end.ethanal - end.acid
  const result = Math.abs(difference) < 1e-9 ? 'neither' : difference > 0 ? 'aldehyde' : 'acid'

  useEffect(() => {
    const canvas = surface.current
    if (!canvas) return
    const draw = (value: number) => drawChemistryChart(canvas, chart, Math.round(value * pointCount))
    let lastUpdate = -Infinity
    const unsubscribe = timeline.subscribe(({ progress: value, playing: active }) => {
      draw(value)
      const now = performance.now()
      if (!active || now - lastUpdate >= 72) {
        lastUpdate = now
        setProgress(value)
        setPlaying(active)
      }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    observer?.observe(canvas)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [chart, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(value: number) {
    timeline.pause()
    timeline.seek(value)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="乙醇分步氧化工作台">
    <header className="chemistry-chart-header">
      <div><h2>乙醇分步氧化</h2><p>跟踪同一碳骨架，比较停在乙醛和继续生成乙酸的两种理想账目。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ ...input, route, selectedCarbon, prediction, revealed }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-ethanol-oxidation.csv')}>导出氧化物料 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="乙醇氧化条件">
        <div className="chemistry-chart-choices" role="group" aria-label="选择理想路线">
          {(Object.keys(routeLabels) as OxidationRoute[]).map((id) => <button type="button" key={id}
            aria-pressed={id === route} onClick={() => { timeline.reset(); setRoute(id); setRevealed(false) }}>{routeLabels[id]}</button>)}
        </div>
        {oxidationKeys.map((id) => {
          const { label, min, max, step } = oxidationControls[id]
          return <label key={id}>{label}<input type="range" aria-label={label} min={min} max={max} step={step} value={input[id]}
            onChange={(event) => {
              timeline.pause()
              setInput({ ...input, [id]: event.currentTarget.valueAsNumber })
              setRevealed(false)
            }} /><output>{amount(input[id])}</output></label>
        })}
        <p>{oxidationBoundary}</p>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="乙醇氧化曲线图例">
          {plotted.map((id, index) => <span key={id}>
            <i aria-hidden="true" data-line={index} style={{ color: chartColours[index] }} />{oxidationSpecies[id].label}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas" ref={surface} role="img" aria-label="乙醇、乙醛和乙酸的计量曲线"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height) / pointCount)
          }} />
        <label className="chemistry-chart-position"><span>模型进度 · {format(progress * 100)}%</span>
          <input type="range" aria-label="乙醇氧化模型进度" min={0} max={1000} step={1} value={Math.round(progress * 1000)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>初态</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停' : '播放'}</button>
          <button type="button" onClick={() => seek(plan.firstEnd)}>乙醛阶段终点</button>
          <button type="button" onClick={() => seek(1)}>所选路线终点</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="氧化物料与电子账目">
          {plotted.map((id) => <div key={id}><dt>{oxidationSpecies[id].label}</dt><dd>{amount(point.amounts[id])}</dd></div>)}
          <div><dt>剩余 O₂ 当量</dt><dd>{amount(point.amounts.oxygen)}</dd></div>
          <div><dt>生成水</dt><dd>{amount(point.amounts.water)}</dd></div>
          <div><dt>碳累计失电子</dt><dd>{amount(point.lostElectrons)}</dd></div>
          <div><dt>氧当量累计得电子</dt><dd>{amount(point.gainedElectrons)}</dd></div>
        </dl>
      </article>
    </div>
    <div className="ethanol-oxidation-comparison">
      <table aria-label="同初始投料的两条路线终点">
        <thead><tr><th scope="col">物料</th><th scope="col">停在乙醛</th><th scope="col">继续氧化</th></tr></thead>
        <tbody>{(['ethanal', 'acid', 'oxygen'] as const).map((key) => <tr key={key}><th scope="row">{oxidationSpecies[key].label}</th>
          <td>{amount(aldehydeEnd[key])}</td><td>{amount(acidEnd[key])}</td></tr>)}</tbody>
      </table>
      <div>
        <div className="chemistry-chart-choices" role="group" aria-label="追踪碳原子">
          {trackedCarbons.map((id) => <button type="button" key={id} aria-pressed={id === selectedCarbon}
            onClick={() => selectCarbon(id)}>{id}</button>)}
        </div>
        <table aria-label="同一碳原子的三个端点">
          <thead><tr><th scope="col">同一碳骨架</th><th scope="col">C—H 键数</th><th scope="col">C—O 键级之和</th><th scope="col">氧化数</th></tr></thead>
          <tbody>{(Object.keys(carbonStructures) as StructureId[]).map((id) => {
            const state = describeCarbon(id, selectedCarbon)
            return <tr key={id}><th scope="row">{carbonStructures[id].name}<small>{carbonStructures[id].description}</small></th>
              <td>{state.hydrogenBonds}</td><td>{state.oxygenBondOrder}</td><td>{signed(state.oxidation)}</td></tr>
          })}</tbody>
        </table>
      </div>
    </div>
    <div className="chemistry-chart-choices ethanol-oxidation-lesson">
      <label>预测所选路线的终点
        <select value={prediction} onChange={(event) => {
          setPrediction(event.currentTarget.value as OxidationPrediction)
          setRevealed(false)
        }}>
          <option value="none">选择乙醛和乙酸的多少</option>
          <option value="aldehyde">乙醛较多</option><option value="acid">乙酸较多</option><option value="neither">两者相等</option>
        </select>
      </label>
      <button type="button" disabled={prediction === 'none'} aria-expanded={revealed}
        onClick={() => setRevealed(!revealed)}>{revealed ? '收起计量解释' : '核对预测'}</button>
      {revealed && <p role="status" aria-label="预测核对结果">{prediction === result ? '预测与模型一致。' : '重新核对两步消耗的氧当量。'} 当前终点{productLabels[result]}。</p>}
    </div>
    <details className="chemistry-chart-diagnostics"><summary>净式、守恒与来源</summary>
      {oxidationStages.map(({ formula, structure }) => <p key={formula}>{structure} · {formula}</p>)}
      <p>模型中每转化 1 份有机物，若推进其中一步，转移 2 份形式电子。C、H、O 守恒余差依次为 {Object.values(point.residual).map(format).join('、')} 份。</p>
      {oxidationSources.map(({ locator, url, title }) => <p key={url}>{locator}。 <a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
    </details>
  </section>
}
