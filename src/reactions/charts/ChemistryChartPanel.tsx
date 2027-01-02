import {sample} from './spectra'
import {startOrg} from './organic'
import {initialOrb} from './orbital'
import {base} from './rates'
import {presets} from './linked'
import {example} from './solution'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from './chartCanvas'
import { chartColumnLabel, chartCsv, chartPresets, computeChart, defaultChartParameters, type ChartKind } from './chartData'
import './chemistry-chart.css'

const modelKinds = ['titration', 'weak-titration', 'speciation', 'common-ion'] as const

function initialFields(kind: ChartKind) {
  return Object.fromEntries(Object.entries(defaultChartParameters(kind)).map(([id, value]) => [id, String(value)]))
}

import {seed} from './quantum'
import {PlotPanel} from './PlotPanel'
export function ChemistryChartPanel() {
 const [advanced,set]=useState<'quantum'|'spectrum'|'organic'|'orbital'|'rates'|'linked'|'solution'|'plot'|null>(null)
 return <><button className="plot-launch" onClick={()=>set(advanced?null:'plot')}>{advanced?'返回预设图像':'科学绘图 · 磷酸、函数与表格'}</button>{!advanced&&<button className="plot-launch" onClick={()=>set('solution')}>溶液与多重平衡</button>}{!advanced&&<button className="plot-launch" onClick={()=>set('linked')}>多视图滴定联动</button>}{!advanced&&<button className="plot-launch" onClick={()=>set('rates')}>动力学与热力学</button>}{!advanced&&<button className="plot-launch" onClick={()=>set('orbital')}>电子结构与轨道</button>}{!advanced&&<button className="plot-launch" onClick={()=>set('organic')}>有机结构推断</button>}{!advanced&&<button className="plot-launch" onClick={()=>set('spectrum')}>光谱与实验数据</button>} { !advanced&&<button className="plot-launch" onClick={()=>set('quantum')}>量子化学与静电势</button>}{advanced?<PlotPanel initial={advanced==='quantum'?{model:'quantum',quantum:seed}:advanced==='spectrum'?{model:'spectrum',spectrum:sample}:advanced==='organic'?{model:'organic',org:startOrg}:advanced==='orbital'?{model:'orbital',orb:initialOrb}:advanced==='rates'?{model:'rates',kinetics:base}:advanced==='linked'?{model:'solution',mix:presets['磷酸滴定'],link:{revision:1,ml:0}}:advanced==='solution'?{model:'solution',mix:example}:undefined}/>:<PresetChart/>}</>
}
function PresetChart() {
  const [kind, setKind] = useState<ChartKind>('titration')
  const [fieldsByModel, setFieldsByModel] = useState(() => ({
    titration: initialFields('titration'),
    'weak-titration': initialFields('weak-titration'),
    speciation: initialFields('speciation'),
    'common-ion': initialFields('common-ion'),
  }))
  const [sampleFraction, setSampleFraction] = useState(.5)
  const plot = useRef<HTMLCanvasElement>(null)
  const labelId = useId()
  const preset = chartPresets[kind]
  const fields = fieldsByModel[kind]

  const computed = useMemo(() => {
    const values = Object.fromEntries(preset.parameters.map(({ id }) => {
      const raw = fields[id]?.trim()
      return [id, raw ? Number(raw) : NaN]
    }))
    try {
      return { chart: computeChart(kind, values) }
    } catch (error) {
      return { message: error instanceof Error ? error.message : '图像计算失败。' }
    }
  }, [fields, kind, preset])

  const chart = computed.chart
  const pointIndex = chart ? Math.round(sampleFraction * (chart.points.length - 1)) : 0
  const point = chart?.points[pointIndex]

  useEffect(() => {
    const element = plot.current
    if (!element || !chart) return
    function draw() {
      if (element && chart) drawChemistryChart(element, chart, pointIndex)
    }
    draw()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(draw)
    observer.observe(element)
    return () => observer.disconnect()
  }, [chart, pointIndex])

  function chooseSample(index: number) {
    if (chart) setSampleFraction(index / (chart.points.length - 1))
  }

  return (
    <section className="chemistry-chart" aria-labelledby={labelId}>
      <header className="chemistry-chart-header">
        <h2 id={labelId}>化学图像</h2>
        <div className="chemistry-chart-choices" aria-label="图像模型">
          {modelKinds.map((model) => (
            <button key={model} type="button" aria-pressed={model === kind}
              onClick={() => { setKind(model); setSampleFraction(.5) }}>
              {chartPresets[model].title}
            </button>
          ))}
        </div>
      </header>

      <div className="chemistry-chart-layout">
        <aside className="chemistry-chart-controls" aria-label="模型参数">
          <h3>模型参数</h3>
          {preset.parameters.map((parameter) => (
            <label key={parameter.id}>
              <span>{parameter.label}{parameter.unit ? '（' + parameter.unit + '）' : ''}</span>
              <input type="number" inputMode="decimal" min={parameter.min} max={parameter.max}
                step={parameter.step} value={fields[parameter.id] ?? ''}
                onChange={(event) => {
                  const value = event.target.value
                  setFieldsByModel((previous) => ({
                    ...previous,
                    [kind]: { ...previous[kind], [parameter.id]: value },
                  }))
                }} />
            </label>
          ))}
          <button type="button" onClick={() => {
            setFieldsByModel((previous) => ({ ...previous, [kind]: initialFields(kind) }))
            setSampleFraction(.5)
          }}>恢复参数</button>
        </aside>

        <article className="chemistry-chart-main">
          <div className="chemistry-chart-toolbar">
            <h3>{preset.title}</h3>
            <button type="button" disabled={!chart} onClick={() => {
              if (!chart) return
              downloadBlob(new Blob([chartCsv(chart)], { type: 'text/csv; charset=utf-8' }), 'microchem-' + chart.kind + '.csv')
            }}>导出计算数据 CSV</button>
          </div>
          {computed.message && <p className="chemistry-chart-warning" role="status">{computed.message}</p>}
          {chart && point && (
            <>
              <div className="chemistry-chart-legend" aria-label="数据系列">
                {preset.series.map((column, index) => (
                  <span key={column.label}>
                    <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" />
                    {chartColumnLabel(column)}
                  </span>
                ))}
              </div>
              <canvas ref={plot} className="chemistry-chart-canvas" role="img"
                aria-label={preset.title + '计算曲线，可使用下方样点控制或在画布上选点。'}
                onClick={(event) => {
                  const size = event.currentTarget.getBoundingClientRect()
                  chooseSample(chartPointAt(chart, event.clientX - size.left, size.width, size.height))
                }} />
              <label className="chemistry-chart-position">
                <span>{chartColumnLabel(preset.x)} · {formatPlotValue(point.x)}</span>
                <input type="range" aria-label="图上样点" aria-valuetext={chartColumnLabel(preset.x) + ' ' + formatPlotValue(point.x)}
                  min={0} max={chart.points.length - 1} step={1} value={pointIndex}
                  onChange={(event) => chooseSample(Number(event.target.value))} />
              </label>
              {chart.marker && (
                <button type="button" className="chemistry-chart-marker"
                  onClick={() => chooseSample(chart.points.findIndex((sample) => sample.x === chart.marker?.x))}>
                  查看计量点（{formatPlotValue(chart.marker.x)} mL）
                </button>
              )}
              <dl className="chemistry-chart-point" aria-label="当前样点">
                {preset.series.map((column, index) => (
                  <div key={column.label}>
                    <dt>{column.label}</dt>
                    <dd>{formatPlotValue(point.values[index]!)}{column.unit ? ' ' + column.unit : ''}</dd>
                  </div>
                ))}
              </dl>
              <details className="chemistry-chart-diagnostics">
                <summary>计算明细与守恒残差</summary>
                <dl className="chemistry-chart-point">
                  {preset.diagnostics.map((column, index) => (
                    <div key={column.label}>
                      <dt>{column.label}</dt>
                      <dd>{formatPlotValue(point.diagnostics[index]!)}{column.unit ? ' ' + column.unit : ''}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </>
          )}
          <p className="chemistry-chart-boundary">{preset.assumptions}</p>
          {preset.source && <p className="chemistry-chart-boundary">
            <a href={preset.source.url} target="_blank" rel="noreferrer">{preset.source.title}</a> · {preset.source.locator}
          </p>}
        </article>
      </div>
    </section>
  )
}
