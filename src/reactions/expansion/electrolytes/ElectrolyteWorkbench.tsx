import { useExperimentTimeline } from '../experimentRuntime'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { downloadBlob } from '../../../export/exportUtils'
import { SimulationTimeline } from '../../simulation/timeline'
import {
  compareElectrolytes, defaultParameters, dilutionCsv, dilutionCurve, electrolyteSources, maxDecades,
  modelBoundary, modelConductivity, teachingSteps, type DilutionPoint,
} from './electrolyteModel'
import { electrolyteCanvas, paintElectrolytes, type ElectrolyteMode, type ElectrolytePlot } from './electrolyteDrawing'
import './electrolytes.css'

const initialConcentrations = [.1, .01, .001, .0001] as const
const plotChoices: ReadonlyArray<{ id: ElectrolytePlot; label: string }> = [
  { id: 'fraction', label: '电离比例' }, { id: 'anion', label: '阴离子浓度' }, { id: 'pH', label: 'pH' },
]
const modeLabels: Record<ElectrolyteMode, string> = { comparison: '强弱电解质对比', dilution: '弱酸稀释' }

function concentration(value: number) {
  return value.toExponential(3)
}

function SolutionReadout({ point, strong }: { point: DilutionPoint; strong?: boolean }) {
  const group = strong ? point.strong : point.weak
  const rows = [
    ['H₃O⁺', concentration(group.hydrogen)],
    ['OH⁻', concentration(group.hydroxide)],
    ...(strong ? [['Cl⁻', concentration(point.strong.chloride)]] : [
      ['CH₃COO⁻', concentration(point.weak.acetate)],
      ['CH₃COOH 未电离', concentration(point.weak.acid)],
    ]),
    ['带电物种浓度和', concentration(group.chargedSpecies)],
  ] as const
  return <section className="electrolyte-readout" data-sample={strong ? 'hcl' : 'acetic'}>
    <h3>{strong ? 'A · 盐酸' : 'B · 乙酸'}</h3>
    <dl className="electrolyte-indicators">
      <div><dt>pH</dt><dd>{group.pH.toFixed(3)}</dd></div>
      <div><dt>电离比例</dt><dd>{(group.fraction * 100).toFixed(2)}%</dd></div>
    </dl>
    <table className="electrolyte-species" aria-label={strong ? '盐酸物种绝对浓度' : '乙酸物种绝对浓度'}>
      <thead><tr><th scope="col">平衡物种</th><th scope="col">浓度（mol/L）</th></tr></thead>
      <tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody>
    </table>
  </section>
}

export default function ElectrolyteWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [restored] = useState(() => readCheckpoint('electrolytes', checkpoint))
  const [mode, setMode] = useState<ElectrolyteMode>(restored?.mode ?? 'comparison')
  const [parameters, setParameters] = useState(restored ? { initial: restored.initial, decades: restored.decades } : defaultParameters)
  const [plot, setPlot] = useState<ElectrolytePlot>(restored?.plot ?? 'fraction')
  const [cursor, setCursor] = useState(checkpoint?.progress ?? 0)
  const [playing, setPlaying] = useState(false)
  const [exportError, setExportError] = useState('')
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(12_000)
    clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const canvas = useRef<HTMLCanvasElement>(null)
  const curve = useMemo(() => dilutionCurve(parameters), [parameters])
  const point = useMemo(() => compareElectrolytes(parameters, cursor), [parameters, cursor])

  useEffect(() => {
    let previousTime = -Infinity
    const stop = timeline.subscribe(({ progress, playing: isPlaying }) => {
      const image = canvas.current
      if (image) paintElectrolytes(image, curve, compareElectrolytes(parameters, progress), mode, plot)
      const time = performance.now()
      if (!isPlaying || time - previousTime >= 85) {
        previousTime = time
        setCursor(progress)
        setPlaying(isPlaying)
      }
    })
    return () => { stop() }
  }, [curve, mode, parameters, plot, timeline])

  useEffect(() => () => timeline.dispose(), [timeline])

  function changeMode(next: ElectrolyteMode) {
    timeline.reset()
    setMode(next)
    setPlot('fraction')
  }

  function exportPng() {
    setExportError('')
    const image = canvas.current
    if (!image) return
    const exact = compareElectrolytes(parameters, timeline.snapshot.progress)
    paintElectrolytes(image, curve, exact, mode, plot)
    image.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'microchem-electrolyte-' + mode + '.png')
      else setExportError('当前画面未能编码为 PNG。')
    }, 'image/png')
  }

  useExperimentTimeline(timeline)
  return <section className="electrolyte-workbench" aria-label="电解质对比与稀释实验">
    <header className="electrolyte-head">
      <div><h2>{modeLabels[mode]}</h2>
        <p>25 °C · 理想水溶液 · {mode === 'comparison' ? '盐酸和乙酸采用相同分析浓度' : '同一乙酸样本的逐点平衡'}</p></div>
      <div className="electrolyte-buttons" aria-label="对比或稀释模式">
        {(Object.keys(modeLabels) as ElectrolyteMode[]).map((key) =>
          <button key={key} type="button" aria-pressed={mode === key} onClick={() => changeMode(key)}>{modeLabels[key]}</button>)}
      </div>
    </header>

    <div className="electrolyte-controls">
      <label>起始分析浓度（mol/L）
        <select value={parameters.initial} onChange={({ currentTarget }) => {
          timeline.reset()
          setParameters({ ...parameters, initial: Number(currentTarget.value) })
        }}>{initialConcentrations.map((value) => <option key={value} value={value}>{value}</option>)}</select>
      </label>
      <label>目标稀释倍数
        <select value={parameters.decades} onChange={({ currentTarget }) => {
          timeline.reset()
          setParameters({ ...parameters, decades: Number(currentTarget.value) })
        }}>{Array.from({ length: maxDecades }, (_, index) => <option key={index} value={index + 1}>{(10 ** (index + 1)).toLocaleString('zh-CN')} 倍</option>)}</select>
      </label>
      <div className="electrolyte-sample" aria-label="当前实验快照">
        <span>当前分析浓度 <b>{concentration(point.analytical)} mol/L</b></span>
        <span>当前稀释 <b>{point.dilution.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 倍</b></span>
      </div>
    </div>

    <div className="electrolyte-stage">
      <div className="electrolyte-buttons" aria-label="图像测量">
        {plotChoices.map(({ id, label }) => <button type="button" key={id} aria-pressed={plot === id} onClick={() => setPlot(id)}>{label}</button>)}
      </div>
      <canvas ref={canvas} width={electrolyteCanvas.width} height={electrolyteCanvas.height}
        role="img" aria-label="归一化酸族粒子动画及平衡曲线，准确浓度见下方物种表" />
      <div className="electrolyte-playbar">
        <button type="button" className="rx-primary" onClick={() => { if (timeline.snapshot.playing) timeline.pause(); else timeline.play() }}>
          {playing ? <><Pause size={16} aria-hidden="true" /> 暂停稀释</> : <><Play size={16} aria-hidden="true" /> 播放稀释</>}
        </button>
        <button type="button" onClick={() => { timeline.pause(); timeline.seek(timeline.snapshot.progress + .01) }}><StepForward size={16} aria-hidden="true" /> 步进 1%</button>
        <button type="button" onClick={() => timeline.reset()}><RotateCcw size={16} aria-hidden="true" /> 重置稀释</button>
        <label>稀释进度
          <input aria-label="稀释进度" aria-valuetext={Math.round(cursor * 100) + '%'} type="range" min={0} max={1000} step={1}
            value={Math.round(cursor * 1000)} onChange={({ currentTarget }) => { timeline.pause(); timeline.seek(Number(currentTarget.value) / 1000) }} />
          <output>{Math.round(cursor * 100)}%</output>
        </label>
      </div>
    </div>

    <div className="electrolyte-equations">
      {mode === 'comparison' && <p><b>A</b> HCl(aq) + H₂O(l) → H₃O⁺(aq) + Cl⁻(aq) <span>完全电离近似</span></p>}
      <p><b>B</b> CH₃COOH(aq) + H₂O(l) ⇌ H₃O⁺(aq) + CH₃COO⁻(aq) <span>Kₐ = 1.8 × 10⁻⁵</span></p>
      <p>水的自电离计入数值。电离比例 α 用酸族组成计算，浓度表中的 H₃O⁺ 包含水平衡贡献。</p>
    </div>
    <div className="electrolyte-readouts">
      {mode === 'comparison' && <SolutionReadout point={point} strong />}
      <SolutionReadout point={point} />
    </div>

    <footer className="electrolyte-footer">
      <div>
        <h3>教学脚本</h3>
        <ol>{teachingSteps[mode].map((step) => <li key={step}>{step}</li>)}</ol>
        {mode === 'dilution' && <details><summary>核对预测</summary><p>稀释过程中乙酸根所占的比例升高，其绝对浓度降低。pH 向中性靠近，极稀区水的自电离不可省略。</p></details>}
      </div>
      <div>
        <h3>模型边界与来源</h3>
        <p>{modelBoundary}</p><p>{modelConductivity}</p>
        <ul>{electrolyteSources.map(({ title, url, locator }) =>
          <li key={url}><a href={url} rel="noreferrer" target="_blank">{title}</a> · {locator}</li>)}</ul>
        <div className="electrolyte-buttons">
          {onSave && <button type="button" onClick={() => {
            timeline.pause()
            onSave({ ...parameters, mode, plot }, timeline.snapshot.progress)
          }}>保存实验到课件</button>}
          <button type="button" onClick={exportPng}><Download size={16} aria-hidden="true" /> 导出当前画面 PNG</button>
          <button type="button" onClick={() => downloadBlob(
            new Blob([dilutionCsv(curve)], { type: 'text/csv;charset=utf-8' }), 'microchem-electrolyte-dilution.csv',
          )}><Download size={16} aria-hidden="true" /> 导出两杯数据 CSV</button>
        </div>
        {exportError && <p role="alert">{exportError}</p>}
      </div>
    </footer>
  </section>
}
