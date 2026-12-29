import { useExperimentTimeline } from '../experimentRuntime'
import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { downloadBlob } from '../../../export/exportUtils'
import { SimulationTimeline } from '../../simulation/timeline'
import { canvasSize, numberLabel, paintNaclHydration } from './naclHydrationDrawing'
import {
  defaultHydration, defaultIonId, dissolutionEquation, hydrateState, naclBoundary, naclHydrationCsv,
  naclReferences, projectedPosition, saturationGPer100GWater, type HydrationParameters, type Layers,
} from './naclHydrationModel'
import './nacl-hydration.css'

const defaults = { ample: defaultHydration, limited: { saltG: 14, waterG: 20, layers: 2 } as const }

function residual(value: number) {
  return value === 0 ? '0' : value.toExponential(3)
}

export default function NaclHydrationWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('naclHydration',checkpoint)
  const [parameters, setParameters] = useState<HydrationParameters>(saved ? {saltG:saved.saltG,waterG:saved.waterG,layers:saved.layers} : defaultHydration)
  const [cursor, setCursor] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [focused, setFocused] = useState(defaultIonId)
  const [showWaters, setShowWaters] = useState(saved ? saved.showWaters : true)
  const [error, setError] = useState('')
  const [timeline] = useState(() => { const player=new SimulationTimeline(14_000); player.seek(checkpoint?.progress??0); return player })
  const canvas = useRef<HTMLCanvasElement>(null)
  const state = useMemo(() => hydrateState(parameters, cursor), [parameters, cursor])
  const picked = state.ions.find((ion) => ion.id === focused)
  const endStatus = state.saltG === 0 ? '当前无盐投料。' : state.saturatedAtEnd ? '终点达到所设水相容量。' : '终点可将投料完全溶解。'
  const outcomes = [
    ['初始盐量', numberLabel(parameters.saltG) + ' g'],
    ['剩余固态 NaCl', numberLabel(state.solidG) + ' g'],
    ['已溶 NaCl（折算）', numberLabel(state.dissolvedG) + ' g'],
    ['水相 Na⁺', numberLabel(state.sodiumMmol) + ' mmol'],
    ['水相 Cl⁻', numberLabel(state.chlorideMmol) + ' mmol'],
    ['质量摩尔浓度', numberLabel(state.molality) + ' mol/kg 水'],
  ] as const

  useEffect(() => {
    let last = -Infinity
    const unsubscribe = timeline.subscribe(({ progress, playing: active }) => {
      if (canvas.current) paintNaclHydration(canvas.current, hydrateState(parameters, progress), focused, showWaters)
      const now = performance.now()
      if (!active || now - last >= 80) {
        last = now
        setCursor(progress)
        setPlaying(active)
      }
    })
    return () => { unsubscribe() }
  }, [focused, parameters, showWaters, timeline])

  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(progress: number) {
    timeline.pause()
    timeline.seek(progress)
  }

  function apply(next: HydrationParameters, keepPosition = false) {
    if (!keepPosition) timeline.reset()
    setParameters(next)
    if (Number(focused.split('-')[1]) >= next.layers) setFocused(defaultIonId)
    setError('')
  }

  function exportFrame() {
    const image = canvas.current
    if (!image) return
    paintNaclHydration(image, hydrateState(parameters, timeline.snapshot.progress), focused, showWaters)
    setError('')
    image.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'microchem-nacl-hydration.png')
      else setError('当前画面未能编码为 PNG。')
    }, 'image/png')
  }

  useExperimentTimeline(timeline)
  return <section className="rx-nacl-hydration" aria-label="氯化钠溶解与水合工作台">
      {onSave&&<button type="button" onClick={()=>onSave({...parameters,showWaters},timeline.snapshot.progress)}>保存实验到课件</button>}
    <header className="rx-nacl-head">
      <h2>氯化钠溶解与水合</h2>
      <p>追踪岩盐中的 Na⁺、Cl⁻ 离开晶格，在水相中观察水分子取向与计量守恒。</p>
    </header>
    <section className="rx-nacl-card rx-nacl-options" aria-label="溶解模型参数">
      <div className="rx-actions" role="group" aria-label="选择盐水对照">
        <button type="button" onClick={() => apply(defaults.ample)}>可全溶</button>
        <button type="button" onClick={() => apply(defaults.limited)}>水少有剩余</button>
      </div>
      <div className="rx-actions">
        <label>盐量（g）
          <input type="range" aria-label="盐量" min={0} max={30} step={.5} value={parameters.saltG}
            onChange={(event) => apply({ ...parameters, saltG: Number(event.currentTarget.value) })} />
          <output>{numberLabel(parameters.saltG)} g</output></label>
        <label>水量（g）
          <input type="range" aria-label="水量" min={10} max={100} step={1} value={parameters.waterG}
            onChange={(event) => apply({ ...parameters, waterG: Number(event.currentTarget.value) })} />
          <output>{numberLabel(parameters.waterG)} g</output></label>
        <label>显示晶格层数
          <select value={parameters.layers} aria-label="显示晶格层数"
            onChange={(event) => apply({ ...parameters, layers: Number(event.currentTarget.value) as Layers }, true)}>
            {[1, 2, 3].map((layers) => <option value={layers} key={layers}>{layers} 层</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={showWaters} onChange={(event) => setShowWaters(event.currentTarget.checked)} /> 显示随离子水合示意</label>
      </div>
    </section>

    <section className="rx-nacl-card rx-nacl-stage" aria-label="晶格、宏观水相与水合画面">
      <canvas ref={canvas} width={canvasSize.width} height={canvasSize.height} role="img"
        aria-label="氯化钠晶格投影、离子连续进入水相、氧端朝钠离子和氢端朝氯离子"
        onClick={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect()
          const x = (event.clientX - bounds.left) * canvasSize.width / bounds.width
          const y = (event.clientY - bounds.top) * canvasSize.height / bounds.height
          const onCanvas = hydrateState(parameters, timeline.snapshot.progress)
          const hit = onCanvas.ions.find((ion) => {
            const p = projectedPosition(ion)
            return Math.hypot(x - p.x, y - p.y) < 11
          })
          if (hit) setFocused(hit.id)
        }} />
      <div className="rx-actions rx-nacl-playbar">
        <button type="button" className="rx-primary" onClick={() => { if (timeline.snapshot.playing) timeline.pause(); else timeline.play() }}>
          {playing ? <><Pause size={16} aria-hidden="true" /> 暂停溶解</> : <><Play size={16} aria-hidden="true" /> 播放溶解</>}
        </button>
        <button type="button" onClick={() => seek(timeline.snapshot.progress + .01)}><StepForward size={16} aria-hidden="true" /> 步进 1%</button>
        <button type="button" onClick={() => timeline.reset()}><RotateCcw size={16} aria-hidden="true" /> 回到晶格</button>
        <label>示意进度
          <input type="range" aria-label="氯化钠溶解进度" aria-valuetext={Math.round(cursor * 100) + '%'}
            min={0} max={1000} step={1} value={Math.round(cursor * 1000)}
            onChange={(event) => seek(Number(event.currentTarget.value) / 1000)} />
          <output>{Math.round(cursor * 100)}%</output>
        </label>
      </div>
    </section>

    <div className="rx-nacl-data">
      <section className="rx-nacl-card" aria-label="离子追踪与水合">
        <h3>离子追踪</h3>
        <label>图示离子
          <select aria-label="图示离子" disabled={!state.ions.length} value={picked?.id ?? ''}
            onChange={(event) => setFocused(event.currentTarget.value)}>
            {!state.ions.length && <option value="">无溶质</option>}
            {state.ions.map((ion) => <option key={ion.id} value={ion.id}>{ion.species} · {ion.id}</option>)}
          </select>
        </label>
        {picked && <div data-focused-ion={picked.id}>
          <p><b>{picked.species}</b> · {picked.displaced === 0 ? '晶格位点' : picked.displaced === 1 ? '水相' : '在示意路径上'}</p>
          <p>水分子的 {picked.species === 'Na⁺' ? '氧端 O δ− 朝向 Na⁺' : '氢端 H δ+ 朝向 Cl⁻'}。</p>
        </div>}
        <p>δ 表示部分电荷。每个离子都可沿同一示意路径回溯，水合图标只显示方向。</p>
        <a href="#/catalog/cod-9003308">打开资料库中的 NaCl 三维结构</a>
      </section>
      <section className="rx-nacl-card" aria-label="溶解质量与物质的量">
        <h3>定量溶解</h3>
        <p>{endStatus}</p>
        <dl>{outcomes.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      </section>
      <section className="rx-nacl-card">
        <h3>符号与守恒</h3>
        <p className="rx-nacl-equation">{dissolutionEquation}</p>
        <p>岩盐晶格中的离子由水合而分散。Na⁺ 与 Cl⁻ 按 1 : 1 进入水相，水作为溶剂。式中 aq 表示处于水溶液。</p>
        <dl>
          <div><dt>当前水量的溶解容量</dt><dd>{numberLabel(state.capacityG)} g</dd></div>
          <div><dt>盐质量残差</dt><dd>{residual(state.saltResidualG)} g</dd></div>
          <div><dt>NaCl 计量残差</dt><dd>{residual(state.gramFormulaResidualMmol)} mmol</dd></div>
          <div><dt>水相电荷残差</dt><dd>{residual(state.liquidChargeMmol)} mmol 电荷</dd></div>
        </dl>
      </section>
    </div>

    <div className="rx-nacl-notes">
      <section className="rx-nacl-card">
        <h3>课堂探究</h3>
        <ol>
          <li>选择一个 Na⁺，拖动进度观察相同编号从晶格移到水相。换一个 Cl⁻，比较水分子朝向。</li>
          <li>把两组预设都播放到终点，比较剩余固盐，再解释为什么水较少的模型会保留晶格。</li>
          <li>保持同一进度，改变晶格显示层数。检查每种离子的总摩尔数和水相电荷是否改变。</li>
        </ol>
        <details><summary>核对预测</summary><p>水相 Na⁺ 与 Cl⁻ 的物质的量相等。图标数量随所显示层数变化，质量、物质的量和净电荷取决于输入与同一进度。</p></details>
      </section>
      <section className="rx-nacl-card">
        <h3>模型、来源与导出</h3>
        <p>{naclBoundary}</p>
        <p>容量以 {saturationGPer100GWater} g NaCl / 100 g 水作基准。离子质量摩尔浓度以 1 kg 溶剂水为分母。</p>
        <ul>{naclReferences.map(({ title, url, locator }) =>
          <li key={url}><a href={url} target="_blank" rel="noreferrer">{title}</a> · {locator}</li>)}</ul>
        <div className="rx-actions">
          <button type="button" onClick={exportFrame}><Download size={16} aria-hidden="true" /> 导出当前画面 PNG</button>
          <button type="button" onClick={() => downloadBlob(new Blob([naclHydrationCsv(parameters)], { type: 'text/csv;charset=utf-8' }),
            'microchem-nacl-hydration.csv')}><Download size={16} aria-hidden="true" /> 导出氯化钠溶解 CSV</button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  </section>
}
