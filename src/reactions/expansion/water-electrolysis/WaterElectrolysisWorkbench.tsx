import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { downloadBlob } from '../../../export/exportUtils'
import { SimulationTimeline } from '../../simulation/timeline'
import { canvasSize, measurement, paintWaterElectrolysis } from './waterElectrolysisDrawing'
import {
  conceptBoundary, electrolysisPoint, faradayConstant, halfReactions, modelMaximumElectronMmol,
  waterElectrolysisCsv, waterElectrolysisSources,
} from './waterElectrolysisModel'
import './water-electrolysis.css'

const picks = [0, 1, 2, 4] as const
const millimoles = (value: number) => measurement(value) + ' mmol'

export default function WaterElectrolysisWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  readCheckpoint('waterElectrolysis',checkpoint)
  const [timeline] = useState(() => { const player=new SimulationTimeline(12_000); player.seek(checkpoint?.progress??0); return player })
  const [progress, setProgress] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [status, setStatus] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const point = useMemo(() => electrolysisPoint(progress * modelMaximumElectronMmol), [progress])
  const labels = [
    ['转移电子 e⁻', millimoles(point.electronMmol)],
    ['氢气 H₂', millimoles(point.hydrogenMmol)],
    ['氧气 O₂', millimoles(point.oxygenMmol)],
    ['净消耗水 H₂O', millimoles(point.consumedWaterMmol)],
    ['反应进度 ξ', millimoles(point.extentMmol)],
  ] as const
  const phase = point.ratio === undefined ? '尚无产物' : measurement(point.ratio) + ' : 1'

  useEffect(() => {
    let last = -Infinity
    const unsubscribe = timeline.subscribe(({ progress: cursor, playing: active }) => {
      if (canvas.current) paintWaterElectrolysis(canvas.current, electrolysisPoint(cursor * modelMaximumElectronMmol), cursor)
      const now = performance.now()
      if (!active || now - last >= 80) {
        last = now
        setProgress(cursor)
        setPlaying(active)
      }
    })
    return () => { unsubscribe() }
  }, [timeline])

  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(cursor: number) {
    timeline.pause()
    timeline.seek(cursor)
  }

  function exportPng() {
    const image = canvas.current
    if (!image) return
    const cursor = timeline.snapshot.progress
    paintWaterElectrolysis(image, electrolysisPoint(cursor * modelMaximumElectronMmol), cursor)
    setStatus('')
    image.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'microchem-water-electrolysis.png')
      else setStatus('无法编码当前画面。')
    }, 'image/png')
  }

  useExperimentTimeline(timeline)
  return <section className="rx-water-charge" aria-label="电解水概念工作台">
      {onSave&&<button type="button" onClick={()=>onSave({},timeline.snapshot.progress)}>保存实验到课件</button>}
    <header className="rx-water-charge-head">
      <h2>电解水</h2>
      <p>拨动模型电荷，比较阳极和阴极的电子账目，逐项核对氢气、氧气与水的净计量。</p>
    </header>

    <section className="rx-water-charge-stage" aria-label="电子方向与物质的量">
      <div className="rx-actions" role="group" aria-label="选择电子转移量">
        {picks.map((amount) => <button type="button" key={amount} aria-label={'电子转移 ' + amount + ' mmol'}
          aria-pressed={Math.abs(point.electronMmol - amount) < 1e-8} onClick={() => seek(amount / modelMaximumElectronMmol)}>
          {amount} mmol e⁻
        </button>)}
      </div>
      <canvas ref={canvas} width={canvasSize.width} height={canvasSize.height} role="img"
        aria-label="从阳极到外电路以及从外电路到阴极的电子方向，以及三种物质的量条形图" />
      <div className="rx-actions rx-water-charge-playbar">
        <button className="rx-primary" type="button" onClick={() => { if (timeline.snapshot.playing) timeline.pause(); else timeline.play() }}>
          {playing ? <><Pause size={16} aria-hidden="true" /> 暂停计量</> : <><Play size={16} aria-hidden="true" /> 播放计量</>}
        </button>
        <button type="button" onClick={() => seek(timeline.snapshot.progress + .01)}><StepForward size={16} aria-hidden="true" /> 步进 1%</button>
        <button type="button" onClick={() => timeline.reset()}><RotateCcw size={16} aria-hidden="true" /> 清零电荷</button>
        <label>模型电荷
          <input type="range" aria-label="模型电荷" aria-valuetext={measurement(point.modelCharge) + ' C'}
            min={0} max={1000} step={1} value={Math.round(progress * 1000)}
            onChange={(event) => seek(Number(event.currentTarget.value) / 1000)} />
          <output>{measurement(point.modelCharge)} C</output>
        </label>
      </div>
    </section>

    <div className="rx-water-charge-grid">
      <section className="rx-water-charge-card" aria-label="电解水方程式">
        <h3>两极半反应</h3>
        <div className="rx-water-charge-equation"><span>阳极氧化</span><b>{halfReactions.anode}</b></div>
        <div className="rx-water-charge-equation"><span>阴极还原</span><b>{halfReactions.cathode}</b></div>
        <div className="rx-water-charge-equation"><span>总反应</span><b>{halfReactions.net}</b></div>
        <p>这里用 H₃O⁺ 表示水合氢离子。相加时，两侧各 4 e⁻、4 H₃O⁺ 和重合的水抵消。</p>
      </section>

      <section className="rx-water-charge-card" aria-label="电解水物质的量">
        <h3>理论计量</h3>
        <dl>
          {labels.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          <div><dt>H₂ : O₂ 摩尔比</dt><dd data-quantity="ratio">{phase}</dd></div>
        </dl>
      </section>

      <section className="rx-water-charge-card" aria-label="电解水守恒核对">
        <h3>守恒核对</h3>
        <dl>
          <div><dt>阳极失 e⁻</dt><dd>{millimoles(point.releasedElectronMmol)}</dd></div>
          <div><dt>阴极得 e⁻</dt><dd>{millimoles(point.receivedElectronMmol)}</dd></div>
          <div><dt>电子残差</dt><dd>{millimoles(point.electronResidualMmol)}</dd></div>
          <div><dt>氢原子残差</dt><dd>{millimoles(point.hydrogenResidualMmol)}</dd></div>
          <div><dt>氧原子残差</dt><dd>{millimoles(point.oxygenResidualMmol)}</dd></div>
        </dl>
      </section>
    </div>

    <div className="rx-water-charge-notes">
      <section className="rx-water-charge-card">
        <h3>课堂探究</h3>
        <ol>
          <li>先把两条半反应的电子系数配到相同，预测每 4 mol 电子对应多少 H₂ 和 O₂。</li>
          <li>在 1、2、4 mmol 电子三个模型点核对两边的守恒，观察物质的量如何变化。</li>
          <li>拉到零点，判断为什么此时无法用两种产物的量计算比例。</li>
        </ol>
        <details><summary>核对预测</summary><p>每 4 mol 电子对应 2 mol H₂ 和 1 mol O₂。电荷翻倍时，这两个理想产物量也翻倍；非零产物的摩尔比始终为 2 : 1。</p></details>
      </section>
      <section className="rx-water-charge-card">
        <h3>模型与来源</h3>
        <p>Q 是电荷量，单位 C（库仑）。Q = n(e⁻)F，其中 F 是每摩尔电子对应的电荷，约 {measurement(faradayConstant)} C/mol。</p>
        <p>ξ（希腊字母 xi）表示反应进度。按总反应式推进一单位，转移 4 单位电子。</p>
        <p>{conceptBoundary}</p>
        <ul>{waterElectrolysisSources.map(({ title, url, locator }) => <li key={url}><a href={url} target="_blank" rel="noreferrer">{title}</a> · {locator}</li>)}</ul>
        <div className="rx-actions">
          <button type="button" onClick={exportPng}><Download size={16} aria-hidden="true" /> 导出当前画面 PNG</button>
          <button type="button" onClick={() => downloadBlob(new Blob([waterElectrolysisCsv()], { type: 'text/csv;charset=utf-8' }),
            'microchem-water-electrolysis.csv')}><Download size={16} aria-hidden="true" /> 导出电解水 CSV</button>
        </div>
        {status && <p role="alert">{status}</p>}
      </section>
    </div>
  </section>
}
