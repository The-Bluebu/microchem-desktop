import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import { SimulationTimeline } from '../../simulation/timeline'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  boundaryStatusText, curveModelSource, defaultIndicatorErrorSettings, endpointCriteria, endpointPredictionResult,
  endpointPredictions, equivalentVolume, indicatorAssumptions, indicatorBounds, indicatorControls, indicatorCurve,
  indicatorErrorCheckpointSchema, indicatorErrorId, indicatorResultsCsv, indicators, indicatorSource,
  indicatorTitrationPoint, type IndicatorErrorSettings,
} from './indicatorModel'
import '../../charts/chemistry-chart.css'
import './indicator.css'

const signed = (value: number) => (value > 0 ? '+' : '') + formatPlotValue(value)
const volumeLabel = (value: number) => formatPlotValue(value) + ' mL'
const neutralStep = .05
const volumeStep = .001
const playbackMs = 12_000

type ModelChange = Partial<Pick<IndicatorErrorSettings, 'kind' | 'acidVolume' | 'acid' | 'base' | 'pKa' | 'indicator' | 'criterion'>>

function restoreSettings(checkpoint: CheckpointProps['checkpoint']) {
  if (!checkpoint) return defaultIndicatorErrorSettings
  if (checkpoint.modelId !== indicatorErrorId || checkpoint.modelRevision !== 1) {
    throw new RangeError('当前版本无法恢复这个滴定指示剂专题存档。')
  }
  const restored = indicatorErrorCheckpointSchema.parse(checkpoint.parameters)
  const ratio = checkpoint.progress * 2
  return { ...restored, zoom: restored.zoom && ratio >= 1 - neutralStep && ratio <= 1 + neutralStep }
}

export default function IndicatorErrorWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState(() => restoreSettings(checkpoint))
  const [timeline] = useState(() => {
    const player = new SimulationTimeline(playbackMs)
    player.seek(checkpoint?.progress ?? .5)
    return player
  })
  const [snapshot, setSnapshot] = useState(() => timeline.snapshot)
  const [filter, setFilter] = useState('')
  const { kind, acidVolume, acid, base, pKa, indicator: selector, criterion, stage, prediction, zoom } = settings
  const setup = useMemo(() => ({ kind, acidVolume, acid, base, pKa }), [kind, acidVolume, acid, base, pKa])
  const ratio = 2 * snapshot.progress
  const id = useId()
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const unsubscribe = timeline.subscribe(setSnapshot)
    return () => { unsubscribe(); timeline.dispose() }
  }, [timeline])

  const indicator = indicators.find(({ id }) => id === selector)!
  const [phLow, phHigh] = indicator.range
  const equivalence = equivalentVolume(setup)
  const maximum = 2 * equivalence
  const volume = ratio * equivalence
  const baseChart = useMemo(() => indicatorCurve(setup), [setup])
  const bounds = useMemo(() => indicatorBounds(setup, indicator), [setup, indicator])
  const picked = indicatorTitrationPoint(setup, volume)
  const pH = picked.values[0]!
  const start = zoom ? (1 - neutralStep) * equivalence : 0
  const end = zoom ? (1 + neutralStep) * equivalence : maximum
  const chart = useMemo(() => {
    const thresholdVolumes = bounds.flatMap((bound) => bound.status === 'crossed' ? [bound.volume] : [])
    const alreadyCalculated = new Map(baseChart.points.map((point) => [point.x, point.values[0]!]))
    alreadyCalculated.set(volume, pH)
    for (const x of [start, end, ...thresholdVolumes]) {
      if (x >= start && x <= end && !alreadyCalculated.has(x)) {
        alreadyCalculated.set(x, indicatorTitrationPoint(setup, x).values[0]!)
      }
    }
    return {
      ...baseChart,
      preset: { ...baseChart.preset, series: [{ label: '滴定 pH' }, { label: '变色区间下界' }, { label: '变色区间上界' }] },
      points: [...alreadyCalculated.entries()].filter(([x]) => x >= start && x <= end)
        .sort(([x], [y]) => x - y).map(([x, value]) => ({ x, values: [value, phLow, phHigh], diagnostics: [] })),
    }
  }, [baseChart, bounds, end, pH, phHigh, phLow, setup, start, volume])
  const pointIndex = Math.max(0, chart.points.findIndex(({ x }) => x === volume))

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const draw = () => drawChemistryChart(element, chart, pointIndex)
    draw()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(draw)
    observer.observe(element)
    return () => observer.disconnect()
  }, [chart, pointIndex])

  function seekVolume(value: number) {
    timeline.pause()
    if (zoom && (value < start || value > end)) setSettings((previous) => ({ ...previous, zoom: false }))
    timeline.seek(value / maximum)
  }

  function zoomToEquivalence(enabled: boolean) {
    timeline.pause()
    setSettings((previous) => ({ ...previous, zoom: enabled }))
    if (enabled && Math.abs(ratio - 1) > neutralStep) timeline.seek(.5)
  }

  function changeModel(patch: ModelChange) {
    timeline.pause()
    setSettings((previous) => ({
      ...previous, ...patch, stage: previous.stage === 'idle' ? 'idle' : 'guessing', prediction: 'none',
    }))
  }

  function togglePlayback() {
    if (snapshot.playing) {
      timeline.pause()
      return
    }
    setSettings((previous) => ({ ...previous, zoom: false }))
    timeline.play()
  }

  function reset() {
    setSettings(defaultIndicatorErrorSettings)
    setFilter('')
    timeline.pause()
    timeline.seek(.5)
  }

  const criterionBoundary = bounds.find(({ id }) => id === criterion)!
  const predictedResult = endpointPredictionResult(criterionBoundary)
  const resultLabel = endpointPredictions.find(({ id }) => id === predictedResult)!.label
  const criterionLabel = endpointCriteria.find(({ id }) => id === criterion)!.label

  const query = filter.normalize('NFKC').trim().toLocaleLowerCase()
  const options = indicators.filter(({ nameZh, nameEn }) => (nameZh + ' ' + nameEn).toLocaleLowerCase().includes(query))
  const amount = Math.max(0, Math.min(1, (pH - phLow) / (phHigh - phLow)))
  const displayColor = {
    '--indicator-acid': indicator.acid.color, '--indicator-base': indicator.base.color,
    '--indicator-base-weight': (100 * amount) + '%',
  } as CSSProperties
  const colorText = pH < phLow ? '酸侧色 · ' + indicator.acid.label
    : pH > phHigh ? '碱侧色 · ' + indicator.base.label : '在参考变色区间内'

  useExperimentTimeline(timeline, !zoom)
  return <section className="chemistry-chart indicator-workbench" aria-labelledby={id}>
    <header className="chemistry-chart-header">
      <div><h2 id={id}>滴定指示剂与终点误差</h2><p>比较参考变色区间、计量点和可能的终点偏差。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(settings, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([indicatorResultsCsv(setup)], {
          type: 'text/csv; charset=utf-8',
        }), 'microchem-indicator-endpoints.csv')}>导出指示剂偏差 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="滴定与指示剂选项">
        <h3>理想滴定体系</h3>
        <div className="chemistry-chart-choices" role="group" aria-label="酸模型">
          <button type="button" aria-pressed={setup.kind === 'titration'}
            onClick={() => changeModel({ kind: 'titration' })}>强酸与强碱</button>
          <button type="button" aria-pressed={setup.kind === 'weak-titration'}
            onClick={() => changeModel({ kind: 'weak-titration' })}>一元弱酸与强碱</button>
        </div>
        {indicatorControls.filter(({ key }) => key !== 'pKa' || setup.kind === 'weak-titration').map(({ key, label, unit, min, max, step }) =>
          <label key={key}>{label}{unit && '（' + unit + '）'}
            <input type="range" aria-label={label} min={min} max={max} step={step} value={setup[key]}
              aria-valuetext={[setup[key], unit].filter(Boolean).join(' ')}
              onChange={(event) => changeModel({ [key]: event.currentTarget.valueAsNumber })} />
            <span>{setup[key]} {unit}</span>
          </label>)}
        <label>查找指示剂 <input type="search" value={filter} placeholder="中文名或英文名"
          onChange={(event) => setFilter(event.target.value)} /></label>
        <div className="chemistry-chart-choices" role="group" aria-label="指示剂查找结果">
          {options.map((choice) => <button type="button" key={choice.id} aria-pressed={selector === choice.id}
            onClick={() => changeModel({ indicator: choice.id })}>{choice.nameZh}</button>)}
          {options.length === 0 && <p role="status">未找到匹配的指示剂。</p>}
        </div>
        <button type="button" onClick={reset}>恢复默认</button>
      </aside>

      <article className="chemistry-chart-main">
        <div className="chemistry-chart-toolbar">
          <div className="chemistry-chart-choices" role="group" aria-label="体积视图">
            <button type="button" aria-pressed={!zoom} onClick={() => zoomToEquivalence(false)}>全程</button>
            <button type="button" aria-pressed={zoom} onClick={() => zoomToEquivalence(true)}>计量点附近</button>
          </div>
          <button type="button" onClick={() => downloadBlob(new Blob([chartCsv(baseChart)], {
            type: 'text/csv; charset=utf-8',
          }), 'microchem-indicator-titration.csv')}>导出滴定曲线 CSV</button>
        </div>
        <div className="chemistry-chart-legend" aria-label="滴定曲线图例">
          {chart.preset.series.map(({ label }, index) => <span key={label}>
            <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" />{label}
          </span>)}
        </div>
        <canvas className="chemistry-chart-canvas indicator-canvas" ref={canvas} role="img"
          aria-label="滴定 pH 曲线及指示剂变色上下界"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            const index = chartPointAt(chart, event.clientX - box.left, box.width, box.height)
            seekVolume(chart.points[index]!.x)
          }} />
        <label className="chemistry-chart-position">
          <span>加入碱液的模型体积 {volumeLabel(volume)}</span>
          <input type="range" aria-label="模型滴定体积" aria-valuetext={volumeLabel(volume)}
            min={start / equivalence} max={end / equivalence} step={.0001} value={ratio}
            onChange={(event) => seekVolume(event.currentTarget.valueAsNumber * equivalence)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="滴定播放控制">
          <button type="button" onClick={togglePlayback}>{snapshot.playing ? '暂停滴定过程' : '播放滴定过程'}</button>
          <button type="button" onClick={() => seekVolume(0)}>回到滴定起点</button>
          <button type="button" aria-label="回退一步" disabled={ratio <= 0}
            onClick={() => seekVolume(Math.max(0, ratio - volumeStep) * equivalence)}>回退一步</button>
          <button type="button" aria-label="前进一步" disabled={ratio >= 2}
            onClick={() => seekVolume(Math.min(2, ratio + volumeStep) * equivalence)}>前进一步</button>
        </div>
        <p className="chemistry-chart-boundary">每一步是计量体积的 0.1%。播放按模型体积推进，每一刻代表混合后的独立平衡。</p>
        <dl className="chemistry-chart-point indicator-readouts">
          <div><dt>当前 pH</dt><dd>{pH.toFixed(3)}</dd></div>
          <div><dt>计量体积</dt><dd>{volumeLabel(equivalence)}</dd></div>
          <div><dt>当前体积偏差</dt><dd>{signed(volume - equivalence)} mL</dd></div>
          <div>
            <dt>{indicator.nameZh}颜色示意</dt>
            <dd className="indicator-colour-readout">
              <span className="indicator-colour" style={displayColor} aria-hidden="true" />
              {colorText}
            </dd>
          </div>
        </dl>
        <section className="indicator-prediction" aria-label="滴定终点教学脚本">
          <h3>比较指示剂终点判据</h3>
          <p>选定酸模型和指示剂，预测达到参考变色区间的指定位置时，体积会比计量体积早、晚或刚好相同。换一个区间位置或指示剂再比较。</p>
          <label>模型终点判据 <select value={criterion} onChange={(event) => {
            const choice = endpointCriteria.find(({ id }) => id === event.currentTarget.value)
            if (choice) changeModel({ criterion: choice.id })
          }}>{endpointCriteria.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select></label>
          {stage !== 'guessing' && <div className="chemistry-chart-choices">
            <button type="button" onClick={() => {
              timeline.pause()
              setSettings((previous) => ({ ...previous, stage: 'guessing', prediction: 'none' }))
            }}>{stage === 'idle' ? '开始终点预测' : '重新预测'}</button>
          </div>}
          {stage === 'guessing' && <>
            <div className="chemistry-chart-choices" role="group" aria-label="终点体积预测">
              {endpointPredictions.map(({ id, label }) => <button key={id} type="button" aria-pressed={prediction === id}
                onClick={() => setSettings((previous) => ({ ...previous, prediction: id }))}>{label}</button>)}
            </div>
            <div className="chemistry-chart-choices">
              <button type="button" disabled={prediction === 'none'} onClick={() => {
                timeline.pause()
                setSettings((previous) => ({ ...previous, stage: 'revealed' }))
              }}>验证预测</button>
              <button type="button" onClick={() => setSettings((previous) => ({ ...previous, stage: 'idle', prediction: 'none' }))}>结束预测</button>
            </div>
          </>}
          {stage === 'revealed' && <div role="status" aria-label="终点预测核对">
            <p>{prediction === predictedResult ? '预测与计算相符。' : '预测与计算有差别。'} {indicator.nameZh}的{criterionLabel}：{resultLabel}。</p>
            {criterionBoundary.status === 'crossed'
              ? <p>模型终点 {volumeLabel(criterionBoundary.volume)}，计量体积 {volumeLabel(equivalence)}，ΔV {signed(criterionBoundary.delta)} mL。真实终点需经观测判定。</p>
              : <p>{boundaryStatusText(criterionBoundary.status)}。没有可用于求 ΔV 的交点。</p>}
          </div>}
        </section>
        {stage !== 'guessing' && <table className="indicator-bounds">
          <caption>{indicator.nameZh}参考区间 pH {phLow.toFixed(1)}–{phHigh.toFixed(1)}</caption>
          <thead><tr><th scope="col">区间位置</th><th scope="col">pH</th><th scope="col">体积</th>
            <th scope="col">ΔV</th><th scope="col">相对偏差</th></tr></thead>
          <tbody>
            {bounds.map((bound) => <tr key={bound.label}>
              <th scope="row">{bound.label}</th><td>{bound.pH.toFixed(2)}</td>
              {bound.status === 'crossed' ? <>
                <td>{bound.volume <= maximum ? <button type="button" onClick={() => seekVolume(bound.volume)}
                  aria-label={'查看' + bound.label}>{volumeLabel(bound.volume)}</button> : <>
                  {volumeLabel(bound.volume)} <small>图外</small></>}</td>
                <td>{signed(bound.delta)} mL</td><td>{signed(bound.relativePercent)}%</td>
              </> : <td colSpan={3}>{boundaryStatusText(bound.status)}</td>}
            </tr>)}
          </tbody>
        </table>}
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seekVolume(equivalence)}>回到计量点</button>
        </div>
        <details className="chemistry-chart-diagnostics">
          <summary>区间、偏差定义与数据出处</summary>
          <p>{indicatorAssumptions} 区间中点用于比较。颜色只在两端示意色之间过渡，未计算高碱度的其他变色。真实终点会受判色、浓度、照明和样品影响。</p>
          <p>计量点按一元酸与强碱的 1∶1 投料求得。ΔV 为区间对应体积减计量体积，负值表示偏早，正值表示偏晚。
            相对偏差按 ΔV 除以计量体积计算。实际指示剂耗量、校准误差和滴定管读取误差未计入。</p>
          <ul className="indicator-sources">
            <li>{indicatorSource.locator} · <a href={indicatorSource.url} target="_blank" rel="noopener noreferrer">{indicatorSource.title}</a></li>
            <li>强酸和乙酸的对照曲线、图 14.18 · <a href={curveModelSource} target="_blank" rel="noopener noreferrer">OpenStax Chemistry 2e §14.7</a></li>
          </ul>
        </details>
      </article>
    </div>
  </section>
}
