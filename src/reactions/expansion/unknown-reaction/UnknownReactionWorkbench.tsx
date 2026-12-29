import { useExperimentTimeline } from '../experimentRuntime'
import {type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { termKey } from '../../core'
import { SimulationTimeline } from '../../simulation/timeline'
import { equationText } from '../../ui/equationText'
import {
  exampleReadingCase, readCase, readingBoundary, readingChart, readingEquation, readingPlan, sourceCase, type ReadingCase,
} from './unknownReactionModel'

const format = formatPlotValue
const readerMime = 'application/json'

function saveText(text: string, mime: string, filename: string) {
  downloadBlob(new Blob([text], { type: mime }), filename)
}

export default function UnknownReactionWorkbench({checkpoint,onSave}:CheckpointProps={}) {
  const [setup, setSetup] = useState(()=>checkpoint?.reading?readCase(checkpoint.reading).setup:exampleReadingCase)
  const [equation, setEquation] = useState(setup.equation)
  const [title, setTitle] = useState(setup.title)
  const [prompt, setPrompt] = useState(setup.prompt)
  const [failure, setFailure] = useState('')
  const [timeline] = useState(() => {const clock=new SimulationTimeline(10_000);clock.seek(setup.progress);return clock})
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const surface = useRef<HTMLCanvasElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const plan = useMemo(() => readingPlan(setup), [setup])
  const chart = useMemo(() => readingChart(setup), [setup])
  const point = plan.pointAt(snapshot.progress)
  const selected = termKey(plan.terms[setup.observable]!)
  const observation = setup.measured
  const observedPrediction = observation ? plan.pointAt(observation.progress).amounts[selected]! : undefined
  const activeSource = setup.equation === sourceCase.equation

  useEffect(() => {
    const canvas = surface.current
    const draw = (progress: number) => {
      const index = chart.points.findIndex(({ x }) => x >= progress * 100)
      if (canvas) drawChemistryChart(canvas, chart, index)
    }
    const unsubscribe = timeline.subscribe((value) => { draw(value.progress); setSnapshot(value) })
    const resize = canvas && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw(timeline.snapshot.progress)) : undefined
    if (canvas) resize?.observe(canvas)
    return () => { unsubscribe(); resize?.disconnect() }
  }, [chart, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(position: number) {
    timeline.pause()
    timeline.seek(position)
  }

  function configure(patch: Partial<ReadingCase>) {
    timeline.pause()
    setSetup((current) => ({ ...current, ...patch }))
  }

  function replaceCase(next: ReadingCase) {
    setSetup(next)
    setEquation(next.equation)
    setTitle(next.title)
    setPrompt(next.prompt)
    seek(next.progress)
    setFailure('')
  }

  function applyEquation() {
    try {
      const { terms, record } = readingEquation(equation.trim(), title.trim())
      const sameEquation = setup.equation === equation.trim()
      const next = readCase({ ...setup, title: title.trim() || '用户反应读图', prompt: prompt.trim(),
        equation: equation.trim(), stock: sameEquation ? setup.stock : terms.map(() => 0),
        fedReactant: sameEquation ? setup.fedReactant : 0,
        observable: sameEquation ? setup.observable : record.reactants.length,
        measured: sameEquation ? setup.measured : null,
        progress: sameEquation ? timeline.snapshot.progress : 0 })
      replaceCase(next.setup)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '题设无法载入。')
    }
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="陌生反应读图工作台">
    {onSave&&<button type="button" onClick={()=>{
      if(title!==setup.title||prompt!==setup.prompt||equation!==setup.equation){setFailure('请先应用题设再保存');return}
      try{
        const progress=timeline.snapshot.progress
        onSave({},progress,undefined,readCase({...setup,progress}).setup)
      }catch{setFailure('无法保存读图题设，请检查库存和方程式')}
    }}>保存实验到课件</button>}
    <header className="chemistry-chart-header">
      <div><h2>陌生反应读图</h2><p>输入题设和净式，用守恒与计量核对曲线。</p></div>
      <div className="chemistry-chart-choices">
        <button type="button" onClick={() => replaceCase(exampleReadingCase)}>载入江苏示例</button>
        <button type="button" onClick={() => input.current?.click()}>打开读图题设</button>
        <button type="button" onClick={() => saveText(JSON.stringify({ ...setup, progress: timeline.snapshot.progress }, null, 2),
          readerMime, 'microchem-reading-case.json')}>保存已核验题设</button>
        <button type="button" onClick={() => saveText(chartCsv(chart), 'text/csv;charset=utf-8', 'microchem-reaction-reading.csv')}>导出读图 CSV</button>
      </div>
      <input ref={input} hidden type="file" accept=".json,application/json" onChange={async (event) => {
        const control = event.currentTarget
        const file = control.files?.[0]
        control.value = ''
        if (!file) return
        try {
          if (file.size > 32 * 1024) throw new Error('题设文件超过 32 KiB。')
          replaceCase(readCase(JSON.parse(await file.text())).setup)
        } catch (error) {
          setFailure(error instanceof Error ? error.message : '题设无法载入。')
        }
      }} />
    </header>
    <div className="chemistry-chart-controls">
      <label>题目名称 <input value={title} maxLength={120} onChange={(event) => setTitle(event.currentTarget.value)} /></label>
      <label>题设或读图问题 <textarea value={prompt} maxLength={3000} rows={3} onChange={(event) => setPrompt(event.currentTarget.value)} /></label>
      <label>待核验净式 <textarea value={equation} maxLength={500} rows={2} onChange={(event) => setEquation(event.currentTarget.value)} /></label>
      <button type="button" onClick={applyEquation}>检查守恒并载入题设</button>
      {failure && <p className="chemistry-chart-warning" role="alert">{failure}</p>}
    </div>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="题设库存与观察设置">
        <h3>{setup.title}</h3>
        {setup.prompt && <p>{setup.prompt}</p>}
        <p>已核验净式 · {equationText(plan.record)}</p>
        {activeSource && <p>{sourceCase.locator}。 <a href={sourceCase.url} target="_blank" rel="noreferrer">试卷第 8 题</a></p>}
        {plan.terms.map((term, index) => <label key={termKey(term)}>
          {term.formula}{term.phase ? '(' + term.phase + ')' : ''} 库存（mmol）
          <input type="number" min={0} max={500} step="any" value={setup.stock[index]}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber
              if (Number.isFinite(value)) configure({ stock: setup.stock.map((number, position) => index === position
                ? Math.min(500, Math.max(0, value)) : number) })
            }} />
        </label>)}
        <label>逐步加入哪种反应物
          <select value={setup.fedReactant} onChange={(event) => configure({ fedReactant: Number(event.currentTarget.value) })}>
            {plan.record.reactants.map((term, index) => <option value={index} key={termKey(term)}>{term.formula}</option>)}
          </select>
        </label>
        <label>图上观察哪一项
          <select value={setup.observable} onChange={(event) => configure({ observable: Number(event.currentTarget.value), measured: null })}>
            {plan.terms.map((term, index) => <option value={index} key={termKey(term)}>{term.formula}{term.phase ? '(' + term.phase + ')' : ''}</option>)}
          </select>
        </label>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="计量路径图例">
          {chart.preset.series.map(({ label }, index) => <span key={label}>
            <i aria-hidden="true" data-line={index} style={{ color: chartColours[index] }} />{label}
          </span>)}
        </div>
        <canvas ref={surface} className="chemistry-chart-canvas" role="img" aria-label="同一库存下两条理论计量路径"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            const index = chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height)
            seek(chart.points[index]!.x / 100)
          }} />
        <label className="chemistry-chart-position">取样位置 · {format(100 * snapshot.progress)}%
          <input type="range" aria-label="读图取样进度" min={0} max={1000} step={1} value={Math.round(1000 * snapshot.progress)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" aria-pressed={setup.strategy === 'batch'} onClick={() => configure({ strategy: 'batch' })}>读批式路径</button>
          <button type="button" aria-pressed={setup.strategy === 'feed'} onClick={() => configure({ strategy: 'feed' })}>读逐步投料</button>
          <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>{snapshot.playing ? '暂停' : '播放取样'}</button>
          <button type="button" onClick={() => seek(1)}>理论终态</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="读图定量核对">
          <div><dt>观察物种当前量</dt><dd>{format(point.amounts[selected]!)} mmol</dd></div>
          <div><dt>当前反应进度</dt><dd>{format(point.extent)} mmol</dd></div>
          <div><dt>全部库存的反应进度上限</dt><dd>{format(plan.full.maxExtent)} mmol</dd></div>
          <div><dt>当前路径未投料库存</dt><dd>{format(point.unfed)} mmol</dd></div>
          <div><dt>当前限量</dt><dd>{plan.terms.filter((term) => point.limitingSpecies.includes(termKey(term))).map(({ formula }) => formula).join('、')}</dd></div>
        </dl>
        <div className="chemistry-chart-choices" aria-label="用户观测">
          <button type="button" onClick={() => configure({ measured: { amount: 0, progress: timeline.snapshot.progress, note: '' } })}>
            在当前位置添加用户观测
          </button>
          {observation && <button type="button" onClick={() => configure({ measured: null })}>清除用户观测</button>}
        </div>
        {observation && <label>用户观测量（mmol，来源待用户说明）
          <input type="number" min={0} max={500} step="any" value={observation.amount} onChange={(event) => {
            const value = event.currentTarget.valueAsNumber
            if (Number.isFinite(value)) configure({ measured: { ...observation, amount: Math.max(0, Math.min(500, value)) } })
          }} />
        </label>}
        {observation && <label>用户观测出处或说明
          <input maxLength={300} value={observation.note}
            onChange={(event) => configure({ measured: { ...observation, note: event.currentTarget.value } })} />
        </label>}
        {observation && observedPrediction !== undefined && <p aria-label="用户观测与计算对照">
          在 {format(100 * observation.progress)}% 处，所选模型计算 {format(observedPrediction)} mmol，
          用户录入 {format(observation.amount)} mmol，差额 {format(observation.amount - observedPrediction)} mmol。
        </p>}
      </article>
    </div>
    <p className="chemistry-chart-boundary">{readingBoundary}</p>
  </section>
}
