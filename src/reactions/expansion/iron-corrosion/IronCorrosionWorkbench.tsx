import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  corrosionBoundary, corrosionChart, corrosionControls, corrosionCsv, corrosionEquations, corrosionInventoryKeys,
  corrosionLimit, corrosionPanels, corrosionPoint, corrosionSources, corrosionStrategies, defaultCorrosionSettings,
  type CorrosionSettings,
} from './ironCorrosionModel'

const format = formatPlotValue

export default function IronCorrosionWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => {
    const restored = readCheckpoint('ironCorrosion', checkpoint)
    if (!restored) return { settings: defaultCorrosionSettings, showAnswer: false }
    const { showAnswer, ...settings } = restored
    return { settings, showAnswer }
  })
  const [settings, setSettings] = useState(initial.settings)
  const [showAnswer, setShowAnswer] = useState(initial.showAnswer)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(9000)
    clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const surface = useRef<HTMLCanvasElement>(null)
  const chart = useMemo(() => corrosionChart(settings), [settings])
  const { exposed, protected: comparison, ironPreserved, zincDepletionProgress } = corrosionPoint(settings, progress)

  useEffect(() => {
    const canvas = surface.current
    if (!canvas) return
    const draw = (position: number) => {
      const index = chart.points.findIndex(({ x }) => x >= 100 * position)
      drawChemistryChart(canvas, chart, index)
    }
    let last = -Infinity
    const unsubscribe = timeline.subscribe(({ progress: position, playing: active }) => {
      draw(position)
      const now = performance.now()
      if (!active || now - last >= 60) { setProgress(position); setPlaying(active); last = now }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    observer?.observe(canvas)
    return () => { observer?.disconnect(); unsubscribe() }
  }, [chart, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(value: number) {
    timeline.pause()
    timeline.seek(value)
  }

  function configure(change: Partial<CorrosionSettings>) {
    timeline.pause()
    setSettings((previous) => ({ ...previous, ...change }))
    setShowAnswer(false)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="铁腐蚀与保护工作台">
    <header className="chemistry-chart-header">
      <div><h2>铁腐蚀与保护</h2><p>保持两组的铁和氧库存相同，比较露铁、牺牲锌和隔离屏障。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ ...settings, showAnswer }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([corrosionCsv(settings)], { type: 'text/csv;charset=utf-8' }),
          'microchem-iron-corrosion.csv')}>导出腐蚀计量 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="腐蚀模型参数">
        <div className="chemistry-chart-choices" role="group" aria-label="保护策略">
          {corrosionStrategies.map((id) => <button type="button" key={id} aria-pressed={settings.protection === id}
            onClick={() => configure({ protection: id, protectionEnabled: true })}>{corrosionPanels[id]}</button>)}
          <button type="button" aria-pressed={settings.protectionEnabled}
            onClick={() => configure({ protectionEnabled: !settings.protectionEnabled })}>
            {settings.protection === 'zinc' ? '锌铁相连' : '屏障完整'}
          </button>
        </div>
        {corrosionInventoryKeys.map((key) => {
          const { label, min, max, step, unit } = corrosionControls[key]
          return <label key={key}>{label}
            <input type="range" aria-label={label} min={min} max={max} step={step} value={settings[key]}
              disabled={key === 'zincMmol' && settings.protection === 'barrier'}
              onChange={(event) => configure({ [key]: event.currentTarget.valueAsNumber })} />
            <output>{format(settings[key])} {unit}</output>
          </label>
        })}
        <p>{corrosionBoundary}</p>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-legend" aria-label="腐蚀计量曲线">
          {chart.preset.series.map(({ label }, index) => <span key={label}>
            <i style={{ color: chartColours[index] }} aria-hidden="true" data-line={index} />{label}
          </span>)}
        </div>
        <canvas ref={surface} className="chemistry-chart-canvas" role="img" aria-label="露铁与不同保护组的氧化金属对照"
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            const index = chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height)
            seek(chart.points[index]!.x / 100)
          }} />
        <label className="chemistry-chart-position">氧库存计量位置 · {format(100 * progress)}%
          <input type="range" aria-label="氧库存计量位置" min={0} max={1000} step={1} value={Math.round(progress * 1000)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停' : '播放计量'}</button>
          <button type="button" disabled={zincDepletionProgress === null}
            onClick={() => zincDepletionProgress !== null && seek(zincDepletionProgress)}>牺牲锌用尽点</button>
          <button type="button" onClick={() => seek(1)}>计量终态</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="腐蚀计量读数">
          <div><dt>露铁组氧化 Fe</dt><dd>{format(exposed.ironUsed)} mmol</dd></div>
          <div><dt>保护对照组氧化 Fe</dt><dd>{format(comparison.ironUsed)} mmol</dd></div>
          <div><dt>保护对照组氧化 Zn</dt><dd>{format(comparison.zincUsed)} mmol</dd></div>
          <div><dt>少氧化的铁</dt><dd>{format(ironPreserved)} mmol</dd></div>
          <div><dt>保护对照组余 O₂</dt><dd>{format(comparison.oxygenLeft)} mmol</dd></div>
          <div><dt>保护对照组金属失电子</dt><dd>{format(comparison.electronsReleased)} mmol</dd></div>
          <div><dt>保护对照组氧得电子</dt><dd>{format(comparison.electronsReceived)} mmol</dd></div>
        </dl>
      </article>
    </div>
    <div className="chemistry-chart-choices">
      <p>预测当前策略在计量终态能保全多少铁。再断开保护，比较两组终态。</p>
      <button type="button" aria-expanded={showAnswer} onClick={() => setShowAnswer(!showAnswer)}>
        {showAnswer ? '收起计量解释' : '核对保护作用'}
      </button>
    </div>
    {showAnswer && <p role="status" aria-label="保护作用核对">
      当前设置终态少氧化 {format(corrosionPoint(settings, 1).ironPreserved)} mmol 铁。
      牺牲锌提供电子。完整屏障在模型中隔离水相和氧。</p>}
    <details className="chemistry-chart-diagnostics"><summary>半反应、守恒与出处</summary>
      <p>{corrosionEquations.ironAnode} · {corrosionEquations.zincAnode}</p>
      <p>{corrosionEquations.cathode}</p>
      <p>保护组余差，顺序为 Fe、Zn、O、H、电荷、电子。{Object.values(comparison.residuals).map(format).join('、')}。</p>
      <p>{corrosionLimit}</p>
      {Object.values(corrosionSources).map(({ id, url, title, locator }) => <p key={id}>
        {locator}。 <a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
    </details>
  </section>
}
