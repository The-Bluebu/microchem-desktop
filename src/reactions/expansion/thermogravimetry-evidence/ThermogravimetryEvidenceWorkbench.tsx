import { useEffect, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  calciteDigitizationBoundary, calciteEvidenceCheckpoint, calciteEvidenceCsv, calciteEvidencePoints, calciteEvidenceSource,
} from './calciteEvidence'

const source = calciteEvidenceSource
const lastIndex = calciteEvidencePoints.length - 1
const peakIndex = calciteEvidencePoints.findIndex(({ temperatureC }) => temperatureC === source.carbonDioxidePeakC)
const chart: Parameters<typeof drawChemistryChart>[1] = {
  preset: {
    title: '方解石留样质量相对温度',
    version: 'kemp-2022-calcite-figure-2a-v1',
    x: { label: '升温程序温度', unit: '°C' },
    y: { label: '留样质量占初始质量', unit: '%' },
    series: [{ label: '论文实测轨迹的图读近似', unit: '%' }],
    diagnostics: [],
    parameters: [],
    assumptions: calciteDigitizationBoundary,
    source,
  },
  points: calciteEvidencePoints.map(({ temperatureC, retainedPercent }) => ({
    x: temperatureC,
    values: [retainedPercent],
    diagnostics: [],
  })),
  yRange: [50, 100],
  marker: { x: source.carbonDioxidePeakC, label: 'CO₂ 峰' },
}

export default function ThermogravimetryEvidenceWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [index, setIndex] = useState(() => {
    if (!checkpoint) return 0
    if (checkpoint.modelId !== 'thermogravimetryEvidence' || checkpoint.modelRevision !== 1) {
      throw new RangeError('当前版本无法恢复方解石实测热重课件。')
    }
    calciteEvidenceCheckpoint.parse(checkpoint.parameters)
    return Math.round(checkpoint.progress * lastIndex)
  })
  const plot = useRef<HTMLCanvasElement>(null)
  const { temperatureC, retainedPercent, programTimeMinutes } = calciteEvidencePoints[index]!

  useEffect(() => {
    const surface = plot.current
    if (!surface) return
    const draw = () => drawChemistryChart(surface, chart, index)
    draw()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(draw)
    observer.observe(surface)
    return () => observer.disconnect()
  }, [index])

  return <section aria-label="方解石热重实测读图工作台" className="chemistry-chart">
    <header className="chemistry-chart-header">
      <div>
        <h2>方解石热重实测读图</h2>
        <p>沿论文的热重轨迹读取留样质量，区分气体信号峰与全程失重。</p>
      </div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => onSave({ sample: 'kemp-calcite-2022' }, index / lastIndex)}>
          保存实验到课件
        </button>}
        <button type="button" onClick={() => {
          downloadBlob(new Blob([calciteEvidenceCsv()], { type: 'text/csv;charset=utf-8' }), 'microchem-calcite-thermogravimetry-evidence.csv')
        }}>导出热重图读 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="原论文实验条件">
        <div className="chemistry-chart-main">
          <h3>原论文实验条件</h3>
          <p>{source.sample}。{source.atmosphere}。</p>
          <p>{source.program}。</p>
          <p>第 5.1 节报告全程失重 {source.reportedLossPercent}%。图 2a 的 CO₂ 释放信号峰位于约 {source.carbonDioxidePeakC} °C。</p>
        </div>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="热重图例">
          <span><i style={{ color: chartColours[0] }} aria-hidden="true" />论文实测轨迹的图读近似</span>
          <span><i data-line="1" style={{ color: '#9b755b' }} aria-hidden="true" />原文标注的 CO₂ 释放峰温</span>
        </div>
        <canvas ref={plot} className="chemistry-chart-canvas" role="img" aria-label="论文方解石热重轨迹数字化图"
          onClick={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            setIndex(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height))
          }} />
        <label className="chemistry-chart-position">
          当前图读温度 · {temperatureC} °C
          <input type="range" min={0} max={lastIndex} value={index} aria-label="热重图读取样点"
            aria-valuetext={temperatureC + ' °C'} onChange={(event) => setIndex(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices" aria-label="热重读图定位">
          <button type="button" onClick={() => setIndex(0)}>30 °C 恒温段</button>
          <button type="button" onClick={() => setIndex(peakIndex)}>定位 CO₂ 峰温</button>
          <button type="button" onClick={() => setIndex(lastIndex)}>查看图示终点</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="当前热重图读值">
          <div><dt>升温程序温度</dt><dd>{temperatureC} °C</dd></div>
          <div><dt>图读留样质量</dt><dd>{retainedPercent.toFixed(1)}%</dd></div>
          <div><dt>图读相对失重</dt><dd>{(100 - retainedPercent).toFixed(1)}%</dd></div>
          <div><dt>按程序换算的时刻</dt><dd>{programTimeMinutes.toFixed(2)} min</dd></div>
        </dl>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>图读方法、适用范围与出处</summary>
      <p>{calciteDigitizationBoundary} 30 °C 点位于恒温段中部。CO₂ 峰给出本实验的信号特征，换用样品或升温程序时峰温会变化。</p>
      <p>图 2a 数字化改绘，© 2022 British Geological Survey（UKRI）。{' '}
        <a href={source.figureUrl} target="_blank" rel="noreferrer">{source.title} · 图 2a</a>
        {' · '}<a href={source.licenseUrl} target="_blank" rel="noreferrer">{source.license}</a>
      </p>
    </details>
  </section>
}
