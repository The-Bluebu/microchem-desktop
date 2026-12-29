import { useExperimentTimeline } from '../experimentRuntime'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { downloadBlob } from '../../../export/exportUtils'
import { SimulationTimeline } from '../../simulation/timeline'
import { chartSize, drawHydrolysis, labNotation, modelPh } from './hydrolysisDrawing'
import {
  acetateKb, ammoniumKa, hydrolysisBoundary, hydrolysisCsv, hydrolysisPoint, references, salts,
  type SaltState,
} from './hydrolysisModel'
import './hydrolysis.css'

const concentrationSteps = [2, 3, 4, 5, 6, 7, 8]
const superscripts = '⁰¹²³⁴⁵⁶⁷⁸⁹'

function readoutValue(value: number) {
  return labNotation(value) + ' mol/L'
}

function SaltReadout({ salt, state }: { salt: typeof salts[number]; state: SaltState }) {
  return <article className="rx-hydrolysis-salt" data-salt={salt.id}>
    <header>
      <h3 style={{ color: salt.color }}>{salt.name} · {salt.formula}</h3>
      <strong data-kind={salt.id}>pH {modelPh(state.pH)} · {salt.acidBase}</strong>
    </header>
    <p className="rx-hydrolysis-equation">{salt.equation}</p>
    <p>{salt.distinction}</p>
    <dl>
      {state.ions.map(({ name, formula, concentration }) => <div key={formula}>
        <dt>{formula} · {name}</dt><dd>{readoutValue(concentration)}</dd>
      </div>)}
      <div><dt>水解比例</dt><dd>{state.converted ? (100 * state.converted.fraction).toFixed(4) + '%' : '不适用'}</dd></div>
      <div><dt>物料残差</dt><dd>{readoutValue(state.massResidual)}</dd></div>
      <div><dt>电荷残差</dt><dd>{readoutValue(state.chargeResidual)}</dd></div>
    </dl>
  </article>
}

export default function HydrolysisWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [restored] = useState(() => readCheckpoint('hydrolysis', checkpoint))
  const [prediction, setPrediction] = useState(restored?.prediction ?? 'unset')
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(12_000)
    clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [cursor, setCursor] = useState(checkpoint?.progress ?? 0)
  const [playing, setPlaying] = useState(false)
  const [message, setMessage] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const point = useMemo(() => hydrolysisPoint(cursor), [cursor])

  useEffect(() => {
    let previous = -Infinity
    const unsubscribe = timeline.subscribe(({ progress, playing: active }) => {
      if (canvas.current) drawHydrolysis(canvas.current, hydrolysisPoint(progress))
      const now = performance.now()
      if (!active || now - previous > 80) {
        previous = now
        setCursor(progress)
        setPlaying(active)
      }
    })
    return () => { unsubscribe() }
  }, [timeline])

  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(progress: number) {
    timeline.pause()
    timeline.seek(progress)
  }

  function exportImage() {
    const image = canvas.current
    if (!image) return
    setMessage('')
    drawHydrolysis(image, hydrolysisPoint(timeline.snapshot.progress))
    image.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'microchem-salt-hydrolysis.png')
      else setMessage('当前画面无法编码。')
    }, 'image/png')
  }

  useExperimentTimeline(timeline)
  return <section className="rx-hydrolysis" aria-label="盐水解对比实验">
    <header className="rx-hydrolysis-head">
      <h2>盐水解</h2>
      <p>25 °C · 在同一分析浓度下对照氯化钠、乙酸钠和氯化铵的理想水溶液。</p>
    </header>

    <section className="rx-hydrolysis-stage" aria-label="盐水解浓度和 pH 曲线">
      <div className="rx-actions" role="group" aria-label="定位常用浓度">
        {concentrationSteps.map((power, index) => <button type="button" key={power}
          aria-pressed={Math.abs(index / 6 - cursor) < 1e-8} onClick={() => seek(index / 6)}
          aria-label={'定位 10 的负 ' + power + ' 次方 mol/L'}>10⁻{superscripts[power]}</button>)}
        <span>mol/L</span>
      </div>
      <canvas ref={canvas} width={chartSize.width} height={chartSize.height} role="img"
        aria-label="三组盐水解 pH 曲线，实线是氯化钠，长虚线是乙酸钠，短虚线是氯化铵" />
      <div className="rx-actions rx-hydrolysis-playbar">
        <button className="rx-primary" type="button" onClick={() => { if (timeline.snapshot.playing) timeline.pause(); else timeline.play() }}>
          {playing ? <><Pause size={16} aria-hidden="true" /> 暂停稀释</> : <><Play size={16} aria-hidden="true" /> 播放稀释</>}
        </button>
        <button type="button" onClick={() => seek(timeline.snapshot.progress + .01)}><StepForward size={16} aria-hidden="true" /> 步进 1%</button>
        <button type="button" onClick={() => timeline.reset()}><RotateCcw size={16} aria-hidden="true" /> 重置浓度</button>
        <label>对数稀释进度
          <input type="range" aria-label="盐浓度稀释进度" aria-valuetext={readoutValue(point.concentration)} min={0} max={1000} step={1}
            value={Math.round(cursor * 1000)} onChange={(event) => seek(Number(event.currentTarget.value) / 1000)} />
          <output>{readoutValue(point.concentration)}</output>
        </label>
      </div>
    </section>

    <div className="rx-hydrolysis-salts" aria-label="三种盐的物种、pH 和守恒">
      {salts.map((salt, index) => <SaltReadout key={salt.id} salt={salt} state={point.states[index]!} />)}
    </div>

    <div className="rx-hydrolysis-notes">
      <section>
        <h3>课堂探究</h3>
        <ol>
          <li>先用盐的组成预测酸碱性，再在 10⁻² mol/L 检查三个杯子的读数和净式。</li>
          <li>把三杯同时稀释至 10⁻⁸ mol/L。对比乙酸钠与氯化铵的水解比例、产物绝对浓度和 pH。</li>
          <li>依据钠离子和氯离子的去向解释 NaCl 的读数。用残差查看酸族物料和电荷守恒。</li>
        </ol>
        <label>稀释后两个非中性盐的 pH 与 7 的差距
          <select value={prediction} onChange={event => {
            const next = event.currentTarget.value
            if (next === 'unset' || next === 'closer' || next === 'farther' || next === 'same') setPrediction(next)
          }}>
            <option value="unset">尚未预测</option><option value="closer">缩小</option>
            <option value="farther">增大</option><option value="same">不变</option>
          </select>
        </label>
        <details><summary>核对预测</summary>
          {prediction !== 'unset' && <p>{prediction === 'closer' ? '预测与平衡计算一致。' : '请对照起点和终点，分别比较两杯的 |pH − 7|。'}</p>}<p>盐水越稀，乙酸钠和氯化铵的 pH 越接近 7。水解比例可上升，同时水解产物浓度下降。极稀时水的自电离参与 pH 决定。</p></details>
        <p>分析浓度是投入盐的物质的量除以溶液体积。水解比例是转成中性产物的酸族或碱族份额。</p>
      </section>

      <section>
        <h3>模型与来源</h3>
        <p>{hydrolysisBoundary}</p>
        <p>按 K<sub>a</sub>·K<sub>b</sub> = K<sub>w</sub> 推得 NH₄⁺ 的 K<sub>a</sub> 和 CH₃COO⁻ 的 K<sub>b</sub> 分别为 {labNotation(ammoniumKa)}、{labNotation(acetateKb)}。</p>
        <ul>{references.map(({ title, url, locator }) => <li key={url}><a href={url} target="_blank" rel="noreferrer">{title}</a> · {locator}</li>)}</ul>
        <div className="rx-actions">
          {onSave && <button type="button" onClick={() => {
            timeline.pause()
            onSave({ prediction }, timeline.snapshot.progress)
          }}>保存实验到课件</button>}
          <button type="button" onClick={exportImage}><Download size={16} aria-hidden="true" /> 导出当前画面 PNG</button>
          <button type="button" onClick={() => downloadBlob(new Blob([hydrolysisCsv()], { type: 'text/csv;charset=utf-8' }),
            'microchem-salt-hydrolysis.csv')}><Download size={16} aria-hidden="true" /> 导出盐水解 CSV</button>
        </div>
        {message && <p role="alert">{message}</p>}
      </section>
    </div>
  </section>
}
