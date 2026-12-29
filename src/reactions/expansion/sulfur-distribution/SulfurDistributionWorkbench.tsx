import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartPointAt, chartColours, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  defaultScanIndex, defaultSulfurDistributionSettings, sulfurComparisonSource, sulfurDistributionCheckpointSchema,
  sulfurDistributionId, sulfurDistributionSource, sulfurDistributionTitle, sulfurGasRatio, sulfurPartitionAt,
  sulfurPartitionBoundary, sulfurPartitionChart, sulfurPartitionPH, sulfurPartitionPHAt, sulfurPartitionSourceNote,
} from './sulfurDistributionModel'
import './sulfur-distribution.css'

const predictions = [
  { id: 'gas', label: '气相超过总量的一半' },
  { id: 'water', label: '水相至少占总量的一半' },
] as const
const names = ['SO₂(g)', 'SO₂⁰(aq)', 'HSO₃⁻(aq)', 'SO₃²⁻(aq)']
const percent = (value: number) => formatPlotValue(100 * value) + '%'

function restore(checkpoint: CheckpointProps['checkpoint']) {
  if (!checkpoint) return defaultSulfurDistributionSettings
  if (checkpoint.modelId !== sulfurDistributionId || checkpoint.modelRevision !== 1) {
    throw new RangeError('当前版本无法恢复此气液分配课件。')
  }
  return sulfurDistributionCheckpointSchema.parse(checkpoint.parameters)
}

function PartitionBar({ shares }: { shares: readonly number[] }) {
  return <div className="sulfur-partition-bar" aria-hidden="true">
    {shares.map((share, index) => <span key={index} data-species={index} style={{ flexBasis: percentWidth(share) }} />)}
  </div>
}

const percentWidth = (value: number) => 100 * value + '%'

export default function SulfurDistributionWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState(() => restore(checkpoint))
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(8000)
    clock.seek(checkpoint?.progress ?? defaultScanIndex / sulfurPartitionPH.steps)
    return clock
  })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const chart = useMemo(() => sulfurPartitionChart(settings.gasRatio), [settings.gasRatio])
  const index = Math.round(snapshot.progress * sulfurPartitionPH.steps)
  const pH = sulfurPartitionPHAt(index)
  const current = sulfurPartitionAt(pH, settings.gasRatio)
  const answerPH = sulfurPartitionPHAt(settings.answerIndex)
  const answer = sulfurPartitionAt(answerPH, settings.answerRatio)
  const shares = [current.gas, current.neutral, current.hydrogenSulfite, current.sulfite]
  const plot = useRef<HTMLCanvasElement>(null)
  const lastIndex = useRef(index)

  useEffect(() => timeline.subscribe((next) => {
    setSnapshot((previous) => previous.playing === next.playing && Math.round(previous.progress * sulfurPartitionPH.steps)
      === Math.round(next.progress * sulfurPartitionPH.steps) ? previous : next)
  }), [timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  useEffect(() => {
    lastIndex.current = index
    if (plot.current) drawChemistryChart(plot.current, chart, index)
  }, [chart, index, settings.revealed])
  useEffect(() => {
    const canvas = plot.current
    if (!canvas || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => drawChemistryChart(canvas, chart, lastIndex.current))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [chart, settings.revealed])

  function seek(next: number) {
    timeline.pause()
    timeline.seek(next / sulfurPartitionPH.steps)
  }

  function reveal() {
    const answerIndex = Math.round(timeline.snapshot.progress * sulfurPartitionPH.steps)
    timeline.pause()
    setSettings((previous) => ({ ...previous, revealed: true, answerIndex, answerRatio: previous.gasRatio }))
  }

  useExperimentTimeline(timeline, settings.revealed)
  return <section className="chemistry-chart" aria-label={sulfurDistributionTitle + '工作台'}>
    <header className="chemistry-chart-header">
      <div><h2>{sulfurDistributionTitle}</h2><p>追踪同一份总硫在气相和水相中的归属。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(settings, Math.round(timeline.snapshot.progress * sulfurPartitionPH.steps) / sulfurPartitionPH.steps)
        }}>保存实验到课件</button>}
        <button type="button" disabled={!settings.revealed} onClick={() => downloadBlob(
          new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }), 'microchem-sulfur-gas-water.csv',
        )}>导出气液分配 CSV</button>
      </div>
    </header>

    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="封闭模型几何">
        <label>{sulfurGasRatio.label}
          <input type="range" min={sulfurGasRatio.min} max={sulfurGasRatio.max} step={sulfurGasRatio.step}
            aria-label={sulfurGasRatio.label} aria-valuetext={settings.gasRatio + ' 比 1'} value={settings.gasRatio}
            onChange={(event) => setSettings((previous) => ({ ...previous, gasRatio: event.currentTarget.valueAsNumber }))} />
          <output>{settings.gasRatio}∶1</output>
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => setSettings((previous) => ({ ...previous, gasRatio: 0 }))}>无气相极限</button>
          <button type="button" onClick={() => setSettings((previous) => ({ ...previous, gasRatio: sulfurGasRatio.initial }))}>恢复默认体积比</button>
        </div>
        <p className="chemistry-chart-boundary">水相 pH 由外部理想条件指定。模型检查总硫守恒，背景离子和维持 pH 所需电荷不单独求解。</p>
      </aside>

      <article className="chemistry-chart-main">
        <label className="chemistry-chart-position">指定 pH · {formatPlotValue(pH)}
          <input type="range" min={0} max={sulfurPartitionPH.steps} step={1} value={index}
            aria-label="气液分配 pH 样点" aria-valuetext={'pH ' + formatPlotValue(pH)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="pH 样点与扫描">
          <button type="button" onClick={() => seek(0)}>低 pH 样点</button>
          <button type="button" onClick={() => seek(sulfurPartitionPH.steps)}>高 pH 样点</button>
          <button type="button" disabled={!settings.revealed} onClick={() => {
            if (timeline.snapshot.playing) timeline.pause()
            else timeline.play()
          }}>{snapshot.playing ? '暂停扫描' : '扫描 pH'}</button>
        </div>

        {!settings.revealed ? <>
          <h3>预测当前样点的总硫分配</h3>
          <div className="chemistry-chart-choices" role="group" aria-label="选择主要含硫相">
            {predictions.map(({ id, label }) => <button key={id} type="button" aria-pressed={settings.prediction === id}
              onClick={() => setSettings((previous) => ({ ...previous, prediction: id }))}>{label}</button>)}
          </div>
          <button type="button" className="chemistry-chart-marker" disabled={settings.prediction === 'none'}
            onClick={reveal}>计算并核对预测</button>
        </> : <>
          <p role="status" aria-label="气液分配预测核对">预测样点 pH {formatPlotValue(answerPH)}、体积比 {settings.answerRatio}∶1。
            {answer.dominantPhase === 'gas' ? '气相超过总量的一半' : '水相至少占总量的一半'}，
            气相为 {percent(answer.gas)}。{settings.prediction === answer.dominantPhase ? '预测相符。' : '请比较水相的三种形态。'}</p>
          <button type="button" className="chemistry-chart-marker" onClick={() => {
            timeline.pause()
            setSettings((previous) => ({ ...previous, prediction: 'none', revealed: false }))
          }}>重新预测</button>
          <div className="chemistry-chart-legend" aria-label="相对比例曲线图例">
            {chart.preset.series.map(({ label }, line) => <span key={label}>
              <i aria-hidden="true" data-line={line} style={{ color: chartColours[line] }} />{label}
            </span>)}
          </div>
          <canvas className="chemistry-chart-canvas" role="img" aria-label="气相与水相总硫占比对照曲线" ref={plot}
            onPointerDown={(event) => {
              const area = event.currentTarget.getBoundingClientRect()
              seek(chartPointAt(chart, event.clientX - area.left, area.width, area.height))
            }} />
          <div className="sulfur-partition-lanes">
            <div><h3>考虑水相解离</h3><PartitionBar shares={shares} /></div>
            <div><h3>忽略水相解离的对照</h3>
              <PartitionBar shares={[current.gasWithoutDissociation, 1 - current.gasWithoutDissociation]} />
            </div>
          </div>
          <dl className="chemistry-chart-point" aria-label="四种含硫形态的占比">
            {shares.map((share, item) => <div key={names[item]} className="sulfur-partition-reading" data-species={item}>
              <dt>{names[item]}</dt><dd>{percent(share)}</dd>
            </div>)}
          </dl>
          <dl className="chemistry-chart-point" aria-label="封闭模型相平衡对照">
            <div><dt>考虑解离的水相总占比</dt><dd>{percent(current.aqueous)}</dd></div>
            <div><dt>忽略解离的气相占比</dt><dd>{percent(current.gasWithoutDissociation)}</dd></div>
            <div><dt>总硫余差</dt><dd>{current.massResidual.toExponential(2)}</dd></div>
          </dl>
        </>}
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>参考常数与平衡边界</summary>
      <p>{sulfurPartitionBoundary}</p>
      <p>{sulfurPartitionSourceNote}</p>
      <p>中性 SO₂⁰ 的溶解遵从 Henry 关系。两步酸解离分别用 Kₐ₁ = 0.0139、Kₐ₂ = 6.72×10⁻⁸ 的质量摩尔浓度数值。</p>
      <p><a href={sulfurDistributionSource.url}>{sulfurDistributionSource.title}</a> · {sulfurDistributionSource.locator}</p>
      <p><a href={sulfurComparisonSource.url}>{sulfurComparisonSource.title}</a> · {sulfurComparisonSource.locator}</p>
    </details>
  </section>
}
