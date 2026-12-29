import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import { SimulationTimeline } from '../../simulation/timeline'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  crystallizationSources, gramsPer100Water, initialCrystallization, interpolationNodes, kclMeasurements, outlierNote,
  type crystallizationAt,
} from './crystallization'
import { comparePaths, comparisonSteps, crystallizationAssumptions, crystallizationFields, measurementCsv, paths, solubilityChart } from './crystalCharts'
import { CrystallizationEvidenceCheck, CrystallizationPrediction, CrystallizationPredictionReview } from './CrystallizationLesson'
import {
  crystallizationCheckpointSchema, crystallizationModelId, initialCrystallizationLesson, type CrystallizationLesson,
} from './crystallizationCheckpoint'
import '../../charts/chemistry-chart.css'
import './crystallization.css'

const g = (value: number) => value.toFixed(2) + ' g'

function PathResult({ result, title, total }: {
  result: ReturnType<typeof crystallizationAt>['cooling']
  title: string
  total: number
}) {
  return <section className="crystallization-path" aria-label={title}>
    <div className="chemistry-chart-toolbar">
      <h3>{title}</h3>
      <span>{result.temperatureC.toFixed(1)} °C · {result.solubility.basis === 'measured' ? '溶解度取实测节点' : '溶解度取区间插值'}</span>
    </div>
    <dl className="chemistry-chart-point">
      <div><dt>剩余水</dt><dd>{g(result.waterG)}</dd></div>
      <div><dt>水相 KCl</dt><dd>{g(result.dissolvedG)}</dd></div>
      <div><dt>固态 KCl</dt><dd>{g(result.solidG)}</dd></div>
      <div><dt>相对起点新析晶</dt><dd>{g(result.gainedSolidG)}</dd></div>
    </dl>
    {total > 0 && <>
      <div className="crystallization-bar" aria-hidden="true">
        <div style={{ width: 100 * result.dissolvedG / total + '%' }} />
      </div>
      <p>质量条示意 · 深色为水相 KCl，余段为固态。</p>
    </>}
    <details className="chemistry-chart-diagnostics">
      <summary>临界容量与质量核算</summary>
      <p>当前饱和容量 {g(result.capacity)}。液相中 KCl 为 {result.liquidMassPercent.toFixed(2)}%。</p>
      <p>水账：剩余 {g(result.waterG)} + 移去 {g(result.removedWaterG)}，对起点水量的残差 {result.waterResidualG.toExponential(2)} g。
        KCl 账：水相 {g(result.dissolvedG)} + 固态 {g(result.solidG)}，对共同投料的残差 {result.soluteResidualG.toExponential(2)} g。</p>
    </details>
  </section>
}

export default function CrystallizationWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [prior] = useState(() => {
    if (!checkpoint) return undefined
    if (checkpoint.modelId !== crystallizationModelId || checkpoint.modelRevision !== 1) {
      throw new RangeError('当前版本无法恢复此结晶课件修订。')
    }
    return crystallizationCheckpointSchema.parse(checkpoint.parameters)
  })
  const [inputs, setInputs] = useState(() => prior ? {
    startC: prior.startC, endCoolingC: prior.endCoolingC, initialWaterG: prior.initialWaterG,
    soluteG: prior.soluteG, endWaterPercent: prior.endWaterPercent,
  } : { ...initialCrystallization })
  const [mode, setMode] = useState<'comparison' | 'measurements'>(prior?.mode ?? 'comparison')
  const [lesson, setLesson] = useState<CrystallizationLesson>(() => prior ? {
    lessonStage: prior.lessonStage, prediction: prior.prediction, reason: prior.reason,
    interpolationAnswer: prior.interpolationAnswer, evidenceChoice: prior.evidenceChoice, evidenceChecked: prior.evidenceChecked,
  } : initialCrystallizationLesson)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(10_000)
    if (prior?.lessonStage !== 'predict') clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [{ step, playing }, setClock] = useState(() => ({ step: Math.round(timeline.snapshot.progress * comparisonSteps), playing: false }))
  const [measurementIndex, setMeasurementIndex] = useState(prior?.measurementIndex ?? 0)
  const heading = useId()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawn = useRef(0)
  const { samples, comparison } = useMemo(() => comparePaths(inputs), [inputs])
  const viewedChart = mode === 'comparison' ? comparison : solubilityChart
  const activeIndex = mode === 'comparison' ? step : measurementIndex
  const sample = samples[step]!
  const measurement = interpolationNodes[measurementIndex]!
  const awaitingPrediction = lesson.lessonStage === 'predict'
  const revealed = lesson.lessonStage === 'revealed'

  useEffect(() => {
    let previous = -1
    let previousPlaying = false
    const unsubscribe = timeline.subscribe(({ progress, playing }) => {
      const step = Math.round(progress * comparisonSteps)
      if (step === previous && playing === previousPlaying) return
      previous = step
      previousPlaying = playing
      setClock({ step, playing })
    })
    return () => { unsubscribe(); timeline.pause() }
  }, [timeline])

  useEffect(() => {
    if (awaitingPrediction) return
    drawn.current = activeIndex
    if (canvas.current) drawChemistryChart(canvas.current, viewedChart, activeIndex)
  }, [activeIndex, awaitingPrediction, viewedChart])

  useEffect(() => {
    const element = canvas.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => drawChemistryChart(element, viewedChart, drawn.current))
    observer.observe(element)
    return () => observer.disconnect()
  }, [awaitingPrediction, viewedChart])

  function chooseStep(index: number) {
    timeline.pause()
    timeline.seek(index / comparisonSteps)
  }

  function changeLesson(change: Partial<CrystallizationLesson>) {
    setLesson((previous) => ({ ...previous, ...change }))
  }

  function startPrediction() {
    timeline.reset()
    setMode('comparison')
    setLesson({ ...initialCrystallizationLesson, lessonStage: 'predict' })
  }

  function resetRevealedLesson() {
    if (revealed) startPrediction()
  }

  function save() {
    timeline.pause()
    const { lessonStage, prediction, reason, interpolationAnswer, evidenceChoice, evidenceChecked } = lesson
    onSave?.(crystallizationCheckpointSchema.parse({
      ...inputs, mode, measurementIndex, lessonStage, evidenceChecked,
      ...(prediction === undefined ? {} : { prediction }), ...(reason === undefined ? {} : { reason }),
      ...(interpolationAnswer === undefined ? {} : { interpolationAnswer }), ...(evidenceChoice === undefined ? {} : { evidenceChoice }),
    }), timeline.snapshot.progress)
  }

  useExperimentTimeline(timeline, mode === 'comparison' && lesson.lessonStage !== 'predict')
  return <section className="chemistry-chart crystallization-workbench" aria-labelledby={heading}>
    <header className="chemistry-chart-header">
      <div><h2 id={heading}>氯化钾结晶与溶解度</h2><p>固定 KCl 总投料，比较降低温度与减少溶剂的效果。</p></div>
      <div className="chemistry-chart-choices">
        {lesson.lessonStage === 'explore' && <button type="button" onClick={startPrediction}>开始课堂预判</button>}
        {revealed && <button type="button" onClick={startPrediction}>重新预判</button>}
        {awaitingPrediction && <button type="button" onClick={() => setLesson(initialCrystallizationLesson)}>退出课堂预判</button>}
        {onSave && <button type="button" onClick={save}>保存实验到课件</button>}
        {!awaitingPrediction && <button type="button" onClick={() => {
          const data = mode === 'comparison' ? chartCsv(comparison) : measurementCsv()
          downloadBlob(new Blob([data], { type: 'text/csv; charset=utf-8' }), 'microchem-kcl-' + mode + '.csv')
        }}>{mode === 'comparison' ? '导出对比计算 CSV' : '导出实测表 CSV'}</button>}
      </div>
    </header>

    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="结晶模型参数">
        <h3>共同投料与终点</h3>
        {crystallizationFields.map(({ id, label, unit, min, max, step }) => <label key={id}>
          {label}（{unit}）
          <input type="range" aria-label={label} min={min} max={max} step={step} value={inputs[id]}
            aria-valuetext={inputs[id] + ' ' + unit}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber
              timeline.pause()
              setInputs((previous) => ({ ...previous, [id]: value }))
              resetRevealedLesson()
            }} />
          <span>{inputs[id]} {unit}</span>
        </label>)}
        <button type="button" onClick={() => {
          setInputs({ ...initialCrystallization }); timeline.reset(); resetRevealedLesson()
        }}>恢复参数</button>
        {!awaitingPrediction && <p className="chemistry-chart-boundary">起始已有固体 {g(sample.startingSolidG)}。新析晶量以共同起点为基准。</p>}
      </aside>

      <article className="chemistry-chart-main">
        {awaitingPrediction ? <CrystallizationPrediction lesson={lesson} onChange={changeLesson} /> : <>
        <div className="chemistry-chart-choices" role="group" aria-label="结晶图表">
          <button type="button" aria-pressed={mode === 'comparison'} onClick={() => setMode('comparison')}>冷却／蒸发对比</button>
          <button type="button" aria-pressed={mode === 'measurements'} onClick={() => { timeline.pause(); setMode('measurements') }}>溶解度实测表与插值</button>
        </div>
        <div className="chemistry-chart-legend" aria-label="图例">
          {viewedChart.preset.series.map(({ label }, index) => <span key={label}>
            <i style={{ color: chartColours[index] }} data-line={index} aria-hidden="true" />{label}
          </span>)}
        </div>
        <canvas ref={canvas} className="chemistry-chart-canvas crystallization-canvas" role="img"
          aria-label={mode === 'comparison' ? '两条路径的新析晶量随教学进度变化' : '氯化钾饱和质量分数随温度的插值图'}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            const index = chartPointAt(viewedChart, event.clientX - rect.left, rect.width, rect.height)
            if (mode === 'comparison') chooseStep(index)
            else setMeasurementIndex(index)
          }} />
        {mode === 'comparison' ? <>
          <label className="chemistry-chart-position">
            <span>教学路径进度 {(sample.progress * 100).toFixed(1)}%</span>
            <input type="range" min={0} max={comparisonSteps} step={1} value={step} aria-label="结晶路径进度"
              aria-valuetext={(sample.progress * 100).toFixed(1) + '%'}
              onChange={(event) => chooseStep(event.currentTarget.valueAsNumber)} />
          </label>
          <div className="chemistry-chart-choices" role="group" aria-label="结晶扫描控件">
            <button type="button" onClick={() => chooseStep(0)}>起点</button>
            <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停对比' : '播放对比'}</button>
            <button type="button" disabled={step >= comparisonSteps} onClick={() => chooseStep(step + 1)}>单步</button>
            <button type="button" onClick={() => chooseStep(comparisonSteps)}>终点</button>
          </div>
          <div className="crystallization-paths">
            {paths.map(({ id, title }) => <PathResult key={id} result={sample[id]} title={title} total={inputs.soluteG} />)}
          </div>
          {revealed && <CrystallizationPredictionReview lesson={lesson} endpoint={step === comparisonSteps ? sample : undefined} />}
        </> : <>
          <label className="chemistry-chart-position">
            <span>采用的节点 {measurement.temperatureC.toFixed(2)} °C · 溶液质量分数 {measurement.massPercent.toFixed(2)}%</span>
            <input type="range" min={0} max={interpolationNodes.length - 1} step={1} value={measurementIndex} aria-label="实测节点"
              aria-valuetext={measurement.temperatureC.toFixed(2) + ' °C'}
              onChange={(event) => setMeasurementIndex(event.currentTarget.valueAsNumber)} />
          </label>
          <table className="crystallization-measurements">
            <caption>USGS 原表 KCl 实验列</caption>
            <thead><tr><th scope="col">温度（°C）</th><th scope="col">KCl（g/100 g 饱和溶液）</th>
              <th scope="col">换算（g/100 g 水）</th><th scope="col">插值采用</th></tr></thead>
            <tbody>
              {kclMeasurements.map(({ temperatureC, massPercent, used }) => <tr key={temperatureC} data-used={used}>
                <th scope="row">{temperatureC.toFixed(2)}</th><td>{massPercent.toFixed(2)}</td>
                <td>{gramsPer100Water(massPercent).toFixed(2)}</td><td>{used ? '采用' : '异常原值保留'}</td>
              </tr>)}
            </tbody>
          </table>
          <p className="chemistry-chart-warning">{outlierNote}</p>
        </>}
        {revealed && <CrystallizationEvidenceCheck lesson={lesson} onChange={changeLesson} />}
        </>}
        <details className="chemistry-chart-diagnostics">
          <summary>课堂活动提示</summary>
          <ol>
            <li>在共同起点设置投料，先独立预测固定水量冷却与恒温蒸发的终点新析晶量大小，说明依据。</li>
            <li>播放或单步到终点，用剩余水、平衡溶解度和饱和容量解释观察，再核对水与 KCl 质量账。</li>
            <li>只改变一个终点参数重新预判，比较结论是否改变。查阅原表，再区分实测、拟合和插值。</li>
          </ol>
        </details>
        <details className="chemistry-chart-diagnostics">
          <summary>模型假设和原表出处</summary>
          <p>{crystallizationAssumptions}</p>
          <p>饱和容量等于水质量乘 w/(1−w)，w 为饱和溶液中 KCl 的质量分数。固态质量等于投料减去水相质量。
            扫描进度只标记路径位置。对比假定蒸发只移走水，忽略夹带、结晶水和过滤损失。</p>
          <ul className="crystallization-sources">
            {crystallizationSources.map(({ title, locator, url }) => <li key={url}>{locator} · <a href={url} target="_blank" rel="noopener noreferrer">{title}</a></li>)}
          </ul>
        </details>
      </article>
    </div>
  </section>
}
