import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import '../../charts/chemistry-chart.css'
import type { CheckpointProps } from '../experimentCheckpoint'
import { SimulationTimeline } from '../../simulation/timeline'
import {
  conversionCheckpointSchema, conversionCsv, conversionData, conversionDatasetIds, conversionPoint, conversionSeries,
  conversionSource, defaultConversion, type ConversionDatasetId, type ConversionQuantity, type ConversionSettings,
} from './conversionModel'
import { conversionColors, drawConversionCanvas, minuteAtCanvasPosition } from './conversionCanvas'
import './actual-conversion.css'

const quantities: Readonly<Record<ConversionQuantity, string>> = { conversion: '折算转化率', rotation: '仪表读数' }
const format = (number: number, digits = 2) => number.toFixed(digits)

export default function ActualConversionWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState<ConversionSettings>(() => checkpoint
    ? conversionCheckpointSchema.parse(checkpoint.parameters) : defaultConversion)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(9000)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const canvas = useRef<HTMLCanvasElement>(null)
  const dataset = conversionData[settings.dataset]
  const series = useMemo(() => conversionSeries(settings.dataset, settings.quantity), [settings.dataset, settings.quantity])
  const minutes = Math.round(snapshot.progress * series.limit * 100) / 100
  const point = conversionPoint(settings.dataset, minutes)
  const nextObservation = dataset.observations.find(([time]) => time > minutes + .000001)
  const previousObservation = [...dataset.observations].reverse().find(([time]) => time < minutes - .000001)

  useEffect(() => {
    const surface = canvas.current
    if (!surface) return
    let last = -Infinity
    const draw = () => {
      const minute = Math.round(timeline.snapshot.progress * series.limit * 100) / 100
      drawConversionCanvas(surface, series, minute, settings.quantity)
    }
    const unsubscribe = timeline.subscribe((state) => {
      draw()
      const now = performance.now()
      if (!state.playing || now - last >= 60) {
        setSnapshot(state)
        last = now
      }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(draw)
    observer?.observe(surface)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [timeline, series, settings.quantity])
  useEffect(() => () => timeline.dispose(), [timeline])

  function changeDataset(id: ConversionDatasetId) {
    timeline.pause()
    timeline.seek(0)
    setSettings((previous) => ({ ...previous, dataset: id, reveal: false }))
  }
  function seek(minute: number) {
    timeline.pause()
    timeline.seek(minute / series.limit)
  }

  useExperimentTimeline(timeline)
  return <section aria-label="平衡转化率与实际转化率工作台" className="chemistry-chart actual-conversion">
    <header className="chemistry-chart-header">
      <div><h2>平衡转化率与实际转化率</h2><p>用葡萄糖水溶液的旋光读数追踪 α 型与 β 型互变。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(settings, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([conversionCsv(settings.dataset)], { type: 'text/csv;charset=utf-8' }),
          'microchem-glucose-conversion.csv')}>导出实测与拟合 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside aria-label="实测数据组" className="chemistry-chart-controls">
        <label>起始晶型与实验温度
          <select value={settings.dataset} onChange={(event) => changeDataset(event.currentTarget.value as ConversionDatasetId)}>
            {conversionDatasetIds.map((id) => <option key={id} value={id}>
              {conversionData[id].start} 型起始 · {conversionData[id].temperatureC} °C
            </option>)}
          </select>
        </label>
        <p>水溶液 3.9 g/100 mL，仪器管长 4 dm，读数单位为糖度计度数（°S）。每个散点是原文表中多次读数的平均。</p>
        <div className="chemistry-chart-choices" role="group" aria-label="纵轴量">
          {Object.entries(quantities).map(([quantity, label]) => <button key={quantity} type="button"
            aria-pressed={settings.quantity === quantity} onClick={() => setSettings((old) => ({ ...old, quantity: quantity as ConversionQuantity }))}>{label}</button>)}
        </div>
        <p>点为表 10 记录，实线是原文给出的拟合，虚线标出表中 ∞ 行。折算转化率采用同一温度下两种起始晶型的拟合初值作为参考。</p>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend conversion-legend" aria-label="实测曲线图例">
          <span><i data-kind="point" style={{ color: conversionColors.observed }} />实测散点</span>
          <span><i style={{ color: conversionColors.fitted }} />原文拟合</span>
          <span><i data-line="1" style={{ color: conversionColors.equilibrium }} />平衡参考</span>
        </div>
        <canvas className="chemistry-chart-canvas" ref={canvas} role="img"
          aria-label="葡萄糖变旋光实测散点、拟合曲线和平衡参考线"
          onClick={(event) => {
            const surface = event.currentTarget
            const bounds = surface.getBoundingClientRect()
            seek(minuteAtCanvasPosition(event.clientX - bounds.left, bounds.width, bounds.height, series.limit))
          }} />
        <label className="chemistry-chart-position">观察时间（min）
          <input type="range" aria-label="观察时间" aria-valuetext={format(minutes) + ' min'} min={0} max={series.limit}
            step={0.01} value={minutes} onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
          <output>{format(minutes)} min</output>
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>
            {snapshot.playing ? '暂停时间推进' : '播放时间推进'}
          </button>
          <button type="button" disabled={!previousObservation} onClick={() => previousObservation && seek(previousObservation[0])}>上一实测点</button>
          <button type="button" disabled={!nextObservation} onClick={() => nextObservation && seek(nextObservation[0])}>下一实测点</button>
          <button type="button" onClick={() => seek(dataset.observations.at(-1)![0])}>最后实测点</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="当前时刻的观测与平衡对照">
          <div><dt>实测仪表读数</dt><dd>{point.observedInstrument === null ? '该时刻未记录' : format(point.observedInstrument) + ' °S'}</dd></div>
          <div><dt>实测读数折算转化率</dt><dd>{point.observedConversion === null ? '该时刻未记录' : format(point.observedConversion) + '%'}</dd></div>
          <div><dt>拟合曲线折算转化率</dt><dd>{format(point.modeledConversion) + '%'}</dd></div>
          <div><dt>平衡读数折算转化率</dt><dd>{format(point.equilibriumConversion) + '%'}</dd></div>
        </dl>
        <div className="chemistry-chart-choices">
          <p>当你到达最后一个实测点，离平衡还差多少个百分点？</p>
          <button type="button" aria-expanded={settings.reveal}
            onClick={() => setSettings((old) => ({ ...old, reveal: !old.reveal }))}>
            {settings.reveal ? '收起核对' : '核对实测与平衡'}
          </button>
        </div>
        {settings.reveal && <p role="status" aria-label="练习核对">
          {point.observedConversion === null
            ? '先选择一个实测点，再用平衡折算转化率减去该点的折算转化率。图中的平衡线有独立的实测读数。'
            : '当前实测折算转化率低于平衡 ' + format(point.equilibriumConversion - point.observedConversion) + ' 个百分点。温度不同的数据组各有独立的记录与平衡读数。'}
        </p>}
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>计算假设、实测表与原文</summary>
      <p>用表中换算系数把 °S 转为比旋光度。按两晶型线性加和，转化率为（起始晶型比旋光度 − 当时比旋光度）÷（起始晶型比旋光度 − 另一晶型比旋光度）× 100%。忽略微量中间形态，故转化率是折算量。拟合曲线以该组数据为依据，兼用表中平衡读数。</p>
      <p>拟合式为 R(t) = R(∞) + A × 10^(−kt)，当前 R(∞) 为 {format(dataset.equilibriumInstrument)} °S，
        A 为 {format(dataset.amplitude)} °S，十进指数系数为 {dataset.base10Rate} min⁻¹。0 min 初值来自拟合。∞ 表示独立平衡行，时间轴没有假定这个读数在某个有限时刻取得。</p>
      <p>{conversionSource.locator}。 <a href={conversionSource.url} target="_blank" rel="noreferrer">{conversionSource.title}</a></p>
      <div className="conversion-table-scroll">
        <table aria-label="原文实测点">
          <thead><tr><th scope="col">时间（min）</th><th scope="col">读数（°S）</th><th scope="col">折算转化率（%）</th></tr></thead>
          <tbody>
            {dataset.observations.map(([time, reading]) => <tr key={time} data-current={time === minutes}>
              <th scope="row"><button type="button" onClick={() => seek(time)} aria-label={'跳到 ' + time + ' min 实测点'}>{time}</button></th>
              <td>{format(reading)}</td><td>{format(conversionPoint(settings.dataset, time).observedConversion!)}</td>
            </tr>)}
            <tr><th scope="row">∞</th><td>{format(point.equilibriumInstrument)}</td><td>{format(point.equilibriumConversion)}</td></tr>
          </tbody>
        </table>
      </div>
    </details>
  </section>
}
