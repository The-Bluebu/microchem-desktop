import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { downloadBlob } from '../../../export/exportUtils'
import { SimulationTimeline } from '../../simulation/timeline'
import { canvasSize, measure, paintAmphoteric } from './amphotericDrawing'
import {
  amphotericBoundary, amphotericCsv, amphotericPoint, amphotericReference, amphotericSeries,
  defaultAmphoteric, equations, waypoints, type AmphotericParameters, type AmphotericRegion,
} from './amphotericModel'
import './amphoteric.css'

const regionLabels: Record<AmphotericRegion, string> = {
  balanced: '固相基准（净当量为零）', 'acid-limited': '酸当量限量，保留固相', 'base-limited': '碱当量限量，保留固相',
  'acid-equivalent': '酸侧恰好转入水相', 'base-equivalent': '碱侧恰好转入水相',
  'acid-excess': '固相用尽，酸当量过量', 'base-excess': '固相用尽，碱当量过量',
}
const residual = (value: number) => value === 0 ? '0' : value.toExponential(3)
const mmol = (value: number) => measure(value) + ' mmol'

export default function AluminumAmphotericWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('amphoteric',checkpoint)
  const [parameters, setParameters] = useState<AmphotericParameters>(saved ? saved : defaultAmphoteric)
  const [progress, setProgress] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const [timeline] = useState(() => { const player=new SimulationTimeline(14_000); player.seek(checkpoint?.progress??0); return player })
  const canvas = useRef<HTMLCanvasElement>(null)
  const point = useMemo(() => amphotericPoint(parameters, progress), [parameters, progress])
  const series = useMemo(() => amphotericSeries(parameters), [parameters])
  const events = useMemo(() => waypoints(parameters), [parameters])
  const stage = point.reversing ? '反向加料' : '初段加料'

  useEffect(() => {
    let last = -Infinity
    const unsubscribe = timeline.subscribe(({ progress: cursor, playing: active }) => {
      if (canvas.current) paintAmphoteric(canvas.current, amphotericPoint(parameters, cursor), series)
      const time = performance.now()
      if (!active || time - last >= 80) {
        last = time
        setProgress(cursor)
        setPlaying(active)
      }
    })
    return () => { unsubscribe() }
  }, [series, parameters, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(cursor: number) {
    timeline.pause()
    timeline.seek(cursor)
  }

  function apply(next: AmphotericParameters) {
    timeline.reset()
    setParameters(next)
    setError('')
  }

  function exportFrame() {
    const image = canvas.current
    if (!image) return
    paintAmphoteric(image, amphotericPoint(parameters, timeline.snapshot.progress), series)
    setError('')
    image.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'microchem-aluminum-amphoteric.png')
      else setError('当前画面无法编码。')
    }, 'image/png')
  }

  useExperimentTimeline(timeline)
  return <section className="rx-amphoteric" aria-label="氢氧化铝两性工作台">
      {onSave&&<button type="button" onClick={()=>onSave({...parameters},timeline.snapshot.progress)}>保存实验到课件</button>}
    <header className="rx-amphoteric-head">
      <h2>氢氧化铝两性</h2>
      <p>同一份初始 Al(OH)₃，连续加酸、加碱或反向加料。查看水相铝如何回到固相，再转入另一端水相。</p>
    </header>

    <section className="rx-amphoteric-card" aria-label="氢氧化铝虚拟加料设置">
      <div className="rx-actions" role="group" aria-label="选择初段路径">
        <button type="button" aria-pressed={parameters.first === 'acid'}
          onClick={() => apply({ ...parameters, first: 'acid', firstEquivalents: 4, oppositeEquivalents: 6 })}>先酸后碱</button>
        <button type="button" aria-pressed={parameters.first === 'base'}
          onClick={() => apply({ ...parameters, first: 'base', firstEquivalents: 2, oppositeEquivalents: 6 })}>先碱后酸</button>
      </div>
      <div className="rx-actions rx-amphoteric-options">
        <label>总铝（mmol）
          <select aria-label="总铝" value={parameters.aluminumMmol} onChange={(event) => apply({
            ...parameters, aluminumMmol: Number(event.currentTarget.value),
          })}>{[.5, 1, 2, 4, 8].map((m) => <option value={m} key={m}>{m}</option>)}</select></label>
        <label>初段当量
          <input aria-label="初段当量" type="range" min={.25} max={6} step={.25} value={parameters.firstEquivalents}
            onChange={(event) => apply({ ...parameters, firstEquivalents: Number(event.currentTarget.value) })} />
          <output>{measure(parameters.firstEquivalents)}</output></label>
        <label>反向当量
          <input aria-label="反向当量" type="range" min={0} max={10} step={.25} value={parameters.oppositeEquivalents}
            onChange={(event) => apply({ ...parameters, oppositeEquivalents: Number(event.currentTarget.value) })} />
          <output>{measure(parameters.oppositeEquivalents)}</output></label>
      </div>
      <p>当量以每 1 mol 总铝对应的模型酸或碱量计。反向当量调为 0 时，只演示首次加料。</p>
      <div className="rx-actions" role="group" aria-label="定位计量样点">
        {events.map(({ label, progress: cursor }) => <button type="button" key={label}
          onClick={() => seek(cursor)}>{label}</button>)}
      </div>
    </section>

    <section className="rx-amphoteric-card rx-amphoteric-stage" aria-label="固相变化与铝形态曲线">
      <canvas ref={canvas} width={canvasSize.width} height={canvasSize.height} role="img"
        aria-label="氢氧化铝固相以及酸侧、碱侧铝形态份额的连续图" />
      <div className="rx-actions rx-amphoteric-playbar">
        <button type="button" className="rx-primary" onClick={() => { if (timeline.snapshot.playing) timeline.pause(); else timeline.play() }}>
          {playing ? <><Pause size={16} aria-hidden="true" /> 暂停加料</> : <><Play size={16} aria-hidden="true" /> 播放加料</>}
        </button>
        <button type="button" onClick={() => seek(timeline.snapshot.progress + .01)}><StepForward size={16} aria-hidden="true" /> 步进 1%</button>
        <button type="button" onClick={() => timeline.reset()}><RotateCcw size={16} aria-hidden="true" /> 回到起点</button>
        <label>加料进度
          <input type="range" aria-label="氢氧化铝加料进度" aria-valuetext={Math.round(progress * 100) + '%'}
            min={0} max={1000} step={1} value={Math.round(progress * 1000)}
            onChange={(event) => seek(Number(event.currentTarget.value) / 1000)} />
          <output>{Math.round(progress * 100)}%</output>
        </label>
      </div>
    </section>

    <div className="rx-amphoteric-panels">
      <section className="rx-amphoteric-card" aria-label="铝形态与限量">
        <h3>铝形态与限量</h3>
        <p data-amphoteric-region={point.region}><b>{regionLabels[point.region]}</b> · {stage}</p>
        <dl>
          <div><dt>固态 Al(OH)₃ 中的铝</dt><dd>{mmol(point.solidAluminum)}</dd></div>
          <div><dt>酸侧 Al³⁺</dt><dd>{mmol(point.acidAluminum)}</dd></div>
          <div><dt>碱侧 [Al(OH)₄]⁻</dt><dd>{mmol(point.alkalineAluminum)}</dd></div>
          <div><dt>模型过量 H₃O⁺</dt><dd>{mmol(point.acidRetained)}</dd></div>
          <div><dt>模型过量 OH⁻</dt><dd>{mmol(point.baseRetained)}</dd></div>
        </dl>
      </section>
      <section className="rx-amphoteric-card" aria-label="酸碱旁观离子与守恒">
        <h3>酸碱账目与守恒</h3>
        <dl>
          <div><dt>累计酸量</dt><dd>{mmol(point.acidMmol)}</dd></div>
          <div><dt>累计碱量</dt><dd>{mmol(point.baseMmol)}</dd></div>
          <div><dt>净酸当量</dt><dd>{measure(point.equivalents)} equiv/Al</dd></div>
          <div><dt>酸侧一价旁观阴离子</dt><dd>{mmol(point.acidAnion)}</dd></div>
          <div><dt>碱侧一价旁观阳离子</dt><dd>{mmol(point.baseCation)}</dd></div>
          <div><dt>铝物料残差</dt><dd>{residual(point.aluminumResidual)} mmol</dd></div>
          <div><dt>电荷残差</dt><dd>{residual(point.chargeResidual)} mmol 电荷</dd></div>
        </dl>
      </section>
      <section className="rx-amphoteric-card" aria-label="氢氧化铝净式与碱性书写">
        <h3>酸碱两侧净式</h3>
        <p className="rx-amphoteric-formula">{equations.acid}</p>
        <p className="rx-amphoteric-formula">{equations.base}</p>
        <p>Al³⁺ 是水相铝离子的常用简式。碱侧量化采用四羟基合铝酸根。</p>
        <details><summary>比较两种碱侧写法</summary>
          <p className="rx-amphoteric-formula">{equations.formal}</p>
          <p>式中 AlO₂⁻ 与 2 H₂O 是组成及电荷等价的形式写法。图中的水相物种采用 [Al(OH)₄]⁻。</p>
        </details>
        <details><summary>反向出现固相的示意净式</summary>
          <p className="rx-amphoteric-formula">{equations.restoreFromAcid}</p>
          <p className="rx-amphoteric-formula">{equations.restoreFromBase}</p>
          <p className="rx-amphoteric-formula">{equations.neutralise}</p>
        </details>
      </section>
    </div>

    <div className="rx-amphoteric-panels rx-amphoteric-footer">
      <section className="rx-amphoteric-card">
        <h3>课堂探究</h3>
        <ol>
          <li>从相同固相出发各走一次，记录酸、碱侧刚好让固相消失时的当量差异。</li>
          <li>在初段加入足量酸后反向加碱，先观察过量酸减少，再观察固相回升。用另一条路线对比。</li>
          <li>比较两条路径越过固相基准后重新出现的水相物种，用两条净式解释。</li>
        </ol>
        <details><summary>核对预测</summary><p>每 1 mol Al(OH)₃，酸侧需要 3 mol H₃O⁺，碱侧需要 1 mol OH⁻。回到等净当量时模型有最大的固相量，继续向另一侧加料则开始再次溶解。</p></details>
      </section>
      <section className="rx-amphoteric-card">
        <h3>模型条件与来源</h3>
        <p>{amphotericBoundary}</p>
        <p>酸碱旁观离子各按一价记账。教材的平衡式支持趋势，模型的当量段用于课堂比较，边界与形式方程式的教学用法待教师复核。</p>
        <p><a href={amphotericReference.url} rel="noreferrer" target="_blank">{amphotericReference.title}</a> · {amphotericReference.locator}</p>
        <div className="rx-actions">
          <button type="button" onClick={exportFrame}><Download size={16} aria-hidden="true" /> 导出当前画面 PNG</button>
          <button type="button" onClick={() => downloadBlob(new Blob([amphotericCsv(parameters)], { type: 'text/csv;charset=utf-8' }),
            'microchem-aluminum-amphoteric.csv')}><Download size={16} aria-hidden="true" /> 导出铝形态 CSV</button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  </section>
}
