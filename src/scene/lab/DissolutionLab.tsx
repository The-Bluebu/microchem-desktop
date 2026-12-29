import { useEffect, useState } from 'react'
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import { describeDissolution, modelDissolution, PAIR_OPTIONS, type DissolutionState, type IonSymbol, type PairCount } from './dissolution'
import './dissolution.css'

function MacroView({ state }: { state: DissolutionState }) {
  const solid = state.crystal / state.pairCount
  return (
    <svg viewBox="0 0 260 270" role="img" aria-label={'烧杯示意，杯底剩余晶格份数 ' + state.crystal}>
      <path className="dissolution-vessel-fill" d="M65 83H195L183 225Q182 237 170 237H90Q78 237 77 225Z" />
      <path className="dissolution-vessel-water" d="M70 130Q101 122 132 130T190 130L182 221Q181 233 171 233H89Q79 233 78 221Z" />
      <path className="dissolution-vessel-stroke" d="M57 83L76 226Q77 239 91 239H170Q183 239 184 226L203 83" />
      <path className="dissolution-vessel-stroke" d="M60 83Q130 102 200 83M173 150H193M174 176H190M176 200H187" />
      {solid > 0 && (
        <g transform={'translate(133 224) scale(' + (0.35 + 0.65 * solid) + ' ' + solid + ')'}>
          <path className="dissolution-solid" d="M-43 0L-28-14-17-9-6-21 10-17 22-32 38-15 49 0Z" />
          <path className="dissolution-solid-facets" d="M-28-14L-25 0M-6-21L0 0M22-32L32 0M10-17L3-9 13 0" />
        </g>
      )}
    </svg>
  )
}

function WaterOrientation({ symbol }: { symbol: IonSymbol }) {
  // This inset glyph depicts one representative water orientation. It encodes no hydration number.
  const angle = symbol === 'Na⁺' ? 0 : 180
  return (
    <g className="dissolution-water-orientation" transform={'translate(0 23) rotate(' + angle + ')'} aria-hidden="true">
      <path d="M-5 3L0-2 5 3" />
      <circle className="dissolution-water-oxygen" cx="0" cy="-2" r="2.8" />
      <circle cx="-5" cy="3" r="2.1" />
      <circle cx="5" cy="3" r="2.1" />
    </g>
  )
}

function MicroView({ state, labels }: { state: DissolutionState; labels: boolean }) {
  return (
    <svg viewBox="0 0 468 275" role="img" aria-label={'粒子示意，水中分别有 ' + state.hydrated + ' 个钠离子和氯离子'}>
      <rect className="dissolution-micro-water" x="10" y="12" width="448" height="252" rx="12" />
      {state.ions.map((ion) => (
        <g key={ion.id} transform={'translate(' + ion.x + ' ' + ion.y + ')'} className={ion.symbol === 'Na⁺' ? 'dissolution-na' : 'dissolution-cl'}>
          {ion.inSolution && <circle className="dissolution-hydration-halo" r="17.5" />}
          <circle className="dissolution-ion" r="12.5" />
          {labels && <text className="dissolution-ion-text" textAnchor="middle" y="4">{ion.symbol}</text>}
        </g>
      ))}
      {state.ions.filter((ion) => ion.inSolution).map((ion) => (
        <g key={ion.id} transform={'translate(' + ion.x + ' ' + ion.y + ')'}><WaterOrientation symbol={ion.symbol} /></g>
      ))}
    </svg>
  )
}

export function DissolutionLab({ onRecord, classroomReadOnly = false }: { onRecord: (observation: string) => boolean | void; classroomReadOnly?: boolean }) {
  const [progress, setProgress] = useState(0)
  const [pairCount, setPairCount] = useState<PairCount>(6)
  const [playRequested, setPlayRequested] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [labels, setLabels] = useState(true)
  const [observation, setObservation] = useState('')
  const [recordFailed, setRecordFailed] = useState(false)
  const playing = playRequested && progress < 100
  const state = modelDissolution(progress, pairCount)

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setProgress((value) => Math.min(100, value + 1)), 110 / speed)
    return () => window.clearInterval(timer)
  }, [playing, speed])

  function seek(position: number) {
    setPlayRequested(false)
    setProgress(Math.min(100, Math.max(0, position)))
  }

  function togglePlayback() {
    if (progress === 100) setProgress(0)
    setPlayRequested(!playing)
  }

  const macroText = state.crystal === 0 ? '杯底晶体已消失，水中有水合离子。'
    : state.hydrated === 0 ? '杯底有晶体，水中还未显示水合离子。'
      : '杯底仍有晶体，水中已有水合离子。'

  return (
    <section className="dissolution-lab" aria-label="氯化钠溶于水">
      <header className="dissolution-heading">
        <div>
          <h2>氯化钠溶于水</h2>
          <p>追踪同一过程在烧杯、粒子和化学符号中的变化。</p>
        </div>
        <span className="dissolution-review">教学示意 · 待教师审核</span>
      </header>
      <div className="dissolution-controls">
        <div className="dissolution-transport" role="group" aria-label="播放控制">
          <button type="button" onClick={() => seek(progress - 10)} disabled={progress === 0}><SkipBack aria-hidden="true" />后退</button>
          <button type="button" className="dissolution-play" onClick={togglePlayback}>
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}{playing ? '暂停' : '播放'}
          </button>
          <button type="button" onClick={() => seek(progress + 10)} disabled={progress === 100}><SkipForward aria-hidden="true" />单步</button>
          <button type="button" onClick={() => seek(0)}><RotateCcw aria-hidden="true" />重置</button>
        </div>
        <label className="dissolution-scrubber">
          <span>示意进度 <output aria-hidden="true">{progress}%</output></span>
          <input type="range" min={0} max={100} step={1} value={progress} aria-label="示意进度" aria-valuetext={progress + '%'}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="dissolution-options">
          <label>粒子份数<select value={pairCount} onChange={(event) => {
            const chosen = PAIR_OPTIONS.find((option) => option === Number(event.currentTarget.value))
            if (chosen !== undefined) setPairCount(chosen)
          }}>{PAIR_OPTIONS.map((option) => <option key={option} value={option}>{option} 份</option>)}</select></label>
          <label>播放速度<select value={speed} onChange={(event) => setSpeed(Number(event.currentTarget.value))}>
            <option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
          </select></label>
        </div>
      </div>
      <div className="dissolution-views">
        <article className="dissolution-view">
          <h3>宏观 · 烧杯</h3>
          <MacroView state={state} />
          <p>{macroText}</p>
        </article>
        <article className="dissolution-view">
          <div className="dissolution-card-heading">
            <h3>微观 · 离子</h3>
            <label className="dissolution-label-switch"><input type="checkbox" checked={labels} onChange={(event) => setLabels(event.currentTarget.checked)} />标签</label>
          </div>
          <MicroView state={state} labels={labels} />
          <p className="dissolution-legend"><span className="dissolution-na">Na⁺</span><span className="dissolution-cl">Cl⁻</span><span className="dissolution-halo-key">水合</span></p>
        </article>
        <article className="dissolution-view dissolution-symbols">
          <h3>符号 · 溶解</h3>
          <div className="dissolution-equation" aria-label="固态氯化钠溶于水，成为水合钠离子和水合氯离子">
            <span>NaCl<sub>(s)</sub></span>
            <span aria-hidden="true">→</span>
            <span>Na<sup>+</sup><sub>(aq)</sub> + Cl<sup>−</sup><sub>(aq)</sub></span>
          </div>
          <table>
            <caption className="dissolution-sr-only">示意离子数量</caption>
            <thead><tr><th scope="col">位置</th><th scope="col">Na⁺</th><th scope="col">Cl⁻</th></tr></thead>
            <tbody>
              <tr><th scope="row">晶格</th><td>{state.crystal}</td><td>{state.crystal}</td></tr>
              <tr><th scope="row">水中</th><td>{state.hydrated}</td><td>{state.hydrated}</td></tr>
              <tr><th scope="row">总计</th><td>{state.pairCount}</td><td>{state.pairCount}</td></tr>
            </tbody>
          </table>
        </article>
      </div>
      <details className="dissolution-boundary">
        <summary>模型如何表示溶解</summary>
        <p>图中的晶格是二维离子排列示意。水分子的氧端趋向 Na⁺，氢端趋向 Cl⁻。每个水合离子旁的小图仅示意可能取向，图中离子半径、距离和水分子数量均未按真实比例绘制。</p>
        <p>为演示守恒，界面每次将同数的 Na⁺ 和 Cl⁻ 从晶格转入水中。进度、份数和播放速度只控制这段示意，不表示真实时间、浓度、溶解速率或溶解度。符号中的 s 表示固态，aq 表示水溶液中的粒子。</p>
      </details>
      {classroomReadOnly ? <p role="status">课堂展示为只读状态；退出展示后可添加观察记录。</p> : <form className="dissolution-observation" onSubmit={(event) => {
        event.preventDefault()
        if (!observation.trim()) return
        if (onRecord(observation + '\n\n' + describeDissolution(state)) === false) {
          setRecordFailed(true)
          return
        }
        setRecordFailed(false)
        setObservation('')
      }}>
        <label>观察记录<textarea rows={2} value={observation} maxLength={4096}
          onChange={(event) => { setObservation(event.currentTarget.value); setRecordFailed(false) }} /></label>
        <button type="submit" disabled={!observation.trim()}>添加到探究笔记</button>
        {recordFailed && <p role="alert">保存失败，观察文字已保留。</p>}
      </form>}
    </section>
  )
}
