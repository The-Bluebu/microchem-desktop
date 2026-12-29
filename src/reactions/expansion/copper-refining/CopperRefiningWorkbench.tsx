import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { copperCanvasSize, paintCopperRefining } from './copperRefiningDrawing'
import {
  copperControls, copperInputKeys, copperLimitLabels, copperRefiningBoundary, copperRefiningCsv,
  copperRefiningEquations, copperRefiningLimit, copperRefiningSources, defaultCopperInputs,
  makeCopperRefiningModel, type CopperRefiningInputs, type CopperRefiningPoint,
} from './copperRefiningModel'
import './copper-refining.css'

function MaterialReadout({ point }: { point: CopperRefiningPoint }) {
  const materials = [
    ['阳极铜溶出', point.dissolvedCopperMmol], ['阳极铜剩余', point.remainingAnodeCopperMmol],
    ['水相 Cu²⁺', point.copperSolutionMmol], ['阴极铜净增', point.copperCathodeMmol],
    ['水相 Fe²⁺', point.dissolvedIronMmol], ['阳极铁剩余', point.remainingAnodeIronMmol],
    ['阳极泥中银', point.silverSludgeMmol], ['阳极银剩余', point.remainingAnodeSilverMmol],
  ] as const
  const electrons = [
    ['阳极 Cu 失电子', point.copperElectronsMmol], ['阳极 Fe 失电子', point.ironElectronsMmol],
    ['阳极失电子合计', point.electronsAnodeMmol], ['阴极得电子', point.electronsCathodeMmol],
  ] as const
  return <>
    <dl className="chemistry-chart-point" aria-label="当前金属物料">
      {materials.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatPlotValue(value)} mmol</dd></div>)}
    </dl>
    <article className="copper-refining-card" aria-label="两极电子账目">
      <h3>两极电子账目</h3>
      <dl className="chemistry-chart-point">
        {electrons.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatPlotValue(value)} mmol e⁻</dd></div>)}
      </dl>
      <p className="chemistry-chart-boundary">有铁参与氧化时，阴极沉积的铜可多于阳极溶出的铜，差额来自原有水相 Cu²⁺。</p>
    </article>
  </>
}

export default function CopperRefiningWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => readCheckpoint('copperRefining', checkpoint))
  const [inputs, setInputs] = useState<CopperRefiningInputs>(() => initial ? {
    copperAnode: initial.copperAnode, ironAnode: initial.ironAnode, silverAnode: initial.silverAnode,
    copperSolution: initial.copperSolution, electronBudget: initial.electronBudget,
  } : defaultCopperInputs)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(9000)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [state, setState] = useState(timeline.snapshot)
  const [showAnswer, setShowAnswer] = useState(initial?.showAnswer ?? false)
  const [status, setStatus] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const model = useMemo(() => makeCopperRefiningModel(inputs), [inputs])
  const point = model.at(state.progress)

  useEffect(() => {
    let priorPlaying = timeline.snapshot.playing
    let lastReadout = -Infinity
    return timeline.subscribe((sample) => {
      const element = canvas.current
      if (element) paintCopperRefining(element, model.at(sample.progress))
      const now = performance.now()
      if (!sample.playing || priorPlaying !== sample.playing || now - lastReadout >= 50) {
        setState(sample)
        lastReadout = now
      }
      priorPlaying = sample.playing
    })
  }, [model, timeline])
  useEffect(() => () => timeline.pause(), [timeline])

  function seek(progress: number) {
    timeline.pause()
    timeline.seek(progress)
  }

  function configure(key: keyof CopperRefiningInputs, value: number) {
    timeline.pause()
    setShowAnswer(false)
    setInputs((previous) => ({ ...previous, [key]: value }))
  }

  function setPreset(next: CopperRefiningInputs) {
    timeline.reset()
    setInputs(next)
    setShowAnswer(false)
  }

  function exportPng() {
    const element = canvas.current
    if (!element) return
    paintCopperRefining(element, model.at(timeline.snapshot.progress))
    setStatus('')
    element.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'microchem-copper-refining.png')
      else setStatus('无法导出当前示意图。')
    }, 'image/png')
  }

  function exportCsv() {
    const csv = copperRefiningCsv(model, inputs)
    downloadBlob(new Blob([csv], { type: 'text/csv; charset=utf-8' }), 'microchem-copper-refining.csv')
  }

  useExperimentTimeline(timeline)
  return (
    <section className="chemistry-chart copper-refining" aria-label="铜电解精炼">
      <header className="chemistry-chart-header">
        <h2>铜电解精炼</h2>
        <div className="chemistry-chart-choices" role="group" aria-label="图像与数据导出">
          {onSave && <button type="button" onClick={() => {
            timeline.pause()
            onSave({ ...inputs, showAnswer }, timeline.snapshot.progress)
          }}>保存实验到课件</button>}
          <button type="button" onClick={exportPng}>导出当前示意 PNG</button>
          <button type="button" onClick={exportCsv}>导出物料账目 CSV</button>
        </div>
      </header>
      <div className="chemistry-chart-layout">
        <aside className="chemistry-chart-controls" aria-label="虚拟模型库存与电子量">
          {copperInputKeys.map((key) => {
            const { label, unit, ...bounds } = copperControls[key]
            const value = inputs[key]
            return <label key={key}>
              <span>{label} · {formatPlotValue(value)} {unit}</span>
              <input type="range" {...bounds} value={value} aria-label={label} aria-valuetext={value + ' ' + unit}
                onChange={(event) => configure(key, event.currentTarget.valueAsNumber)} />
            </label>
          })}
          <button type="button" onClick={() => setPreset({ ...defaultCopperInputs, copperSolution: .5, ironAnode: 2 })}
          >查看水相铜受限示例</button>
          <button type="button" onClick={() => setPreset(defaultCopperInputs)}>恢复默认模型</button>
        </aside>

        <article className="chemistry-chart-main">
          <canvas ref={canvas} width={copperCanvasSize.width} height={copperCanvasSize.height}
            className="copper-refining-canvas" role="img"
            aria-label="铜电解精炼示意，显示两极电子方向、阳极铜、水相铜和铁、阴极净沉积及阳极泥中银" />
          <label className="chemistry-chart-position">
            <span>模型电子通过量 · {formatPlotValue(point.totalElectronMmol)} mmol e⁻</span>
            <input type="range" min={0} max={1000} value={Math.round(state.progress * 1000)}
              aria-label="理想计量进度" aria-valuetext={formatPlotValue(point.totalElectronMmol) + ' mmol e⁻'}
              onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
          </label>
          <div className="chemistry-chart-choices" role="group" aria-label="读图进度">
            <button type="button" onClick={() => state.playing ? timeline.pause() : timeline.play()}>{state.playing ? '暂停' : '播放'}</button>
            <button type="button" onClick={() => seek(0)}>初态</button>
            <button type="button" onClick={() => seek(.5)}>中点</button>
            <button type="button" onClick={() => seek(1)}>计量终态</button>
          </div>
          <p className="chemistry-chart-boundary">上限 {formatPlotValue(model.maximumElectronMmol)} mmol e⁻。
            {model.limiting.map((kind) => copperLimitLabels[kind]).join('，')}。播放不对应实际通电时间。</p>
          {status && <p role="alert">{status}</p>}
        </article>
      </div>

      <MaterialReadout point={point} />
      <article className="copper-refining-card">
        <h3>先判断杂质去向</h3>
        <p>比较有铁与无铁时水相 Cu²⁺ 的变化。只改变银的初始量，再看哪些读数改变。</p>
        <button type="button" aria-expanded={showAnswer} onClick={() => setShowAnswer(!showAnswer)}>
          {showAnswer ? '隐藏判断依据' : '揭示判断依据'}
        </button>
        {showAnswer && <p>铁按 Fe²⁺ 留在水相，每氧化 1 mmol Fe 有 2 mmol e⁻ 进入账目。
          银按金属银计入阳极泥，不进入电子收支或阴极铜净增计量。</p>}
      </article>

      <details className="chemistry-chart-diagnostics">
        <summary>半反应、守恒与来源</summary>
        <ol>
          <li>阳极铜氧化 · {copperRefiningEquations.copperAnode}</li>
          <li>阳极铁氧化 · {copperRefiningEquations.ironAnode}</li>
          <li>阴极铜还原 · {copperRefiningEquations.copperCathode}</li>
        </ol>
        <p>Cu、Fe、Ag 物料余差依次为 {formatPlotValue(point.copperResidualMmol)}、
          {formatPlotValue(point.ironResidualMmol)}、{formatPlotValue(point.silverResidualMmol)} mmol。
          电子余差 {formatPlotValue(point.electronResidualMmol)} mmol e⁻。</p>
        <p>跟踪水相金属离子的电荷变化余差 {formatPlotValue(point.solutionTrackedChargeResidual)} mmol 单位电荷。
          该项只核对金属离子的电荷变化。</p>
        <p>{copperRefiningBoundary}{copperRefiningLimit}</p>
        <ul>{copperRefiningSources.map(({ id, title, url, locator }) => <li key={id}>
          <a href={url} target="_blank" rel="noreferrer">{title}</a> · {locator}
        </li>)}</ul>
      </details>
    </section>
  )
}
