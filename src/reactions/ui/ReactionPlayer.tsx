import { useStageFullscreen } from '../useStageFullscreen'
import { amines, amineCsv, isAmine, hasAmine } from '../simulation/amineSweep'
import { displacementCsv, displacementInventory, displacementPair } from '../simulation/displacement'
import { HydrationLedger } from './HydrationLedger'
import { isHydrationFrame } from '../simulation/naclHydrationSweep'
import { story } from '../simulation/story'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { ArrowLeft, Download, Maximize, Pause, Play, RotateCcw, SkipForward, ZoomIn, ZoomOut } from 'lucide-react'
import { downloadBlob } from '../../export/exportUtils'
import type { SceneReactionClip } from '../../scene/core'
import { startSceneRecording, webmAvailable } from '../../scene/ui/video'
import type { ReactionRecord, Term } from '../core'
import { equationText, termText } from './equationText'
import { reactionReviewText } from './reviewText'
import { AlkalineCellCarrierLedger } from './AlkalineCellCarrierLedger'
import { FluoritePhaseLedger } from './FluoritePhaseLedger'
import { FerrousHydroxideLedger } from './FerrousHydroxideLedger'
import { EthanolOxidationLedger } from './EthanolOxidationLedger'
import { AceticAcidDilutionLedger } from './AceticAcidDilutionLedger'
import { isAceticAcidDilutionState } from '../simulation/aceticAcidDilution'
import { PhosphateTitrationLedger } from './PhosphateTitrationLedger'
import { isPhosphateTitrationState } from '../simulation/phosphateTitration'
import { EsterAdditionLedger } from './EsterAdditionLedger'
import { isEsterAdditionState } from '../simulation/esterAddition'
import { AmmoniaBufferDosingLedger } from './AmmoniaBufferDosingLedger'
import { isAmmoniaBufferDosingState } from '../simulation/ammoniaBufferDosing'
import { WeakAcidTitrationLedger } from './WeakAcidTitrationLedger'
import { isWeakAcidTitrationState } from '../simulation/weakAcidTitration'
import { LimewaterCarbonSweepLedger } from './LimewaterCarbonSweepLedger'
import { isLimewaterCarbonSweepState } from '../simulation/limewaterCarbonSweep'
import { AluminumAmphotericSweepLedger } from './AluminumAmphotericSweepLedger'
import { isAluminumAmphotericSweepState } from '../simulation/aluminumAmphotericSweep'
import { PermanganateIronLedger } from './PermanganateIronLedger'
import { LeadIodidePhaseLedger } from './LeadIodidePhaseLedger'
import { ManganeseSulfidePhaseLedger } from './ManganeseSulfidePhaseLedger'
import { MagnesiumHydroxideAmmoniumLedger } from './MagnesiumHydroxideAmmoniumLedger'
import { SilverAmmoniaLedger } from './SilverAmmoniaLedger'
import { BariumSulfatePhaseLedger } from './BariumSulfatePhaseLedger'
import { CalciteMassLedger } from './CalciteMassLedger'
import { SilverExchangeLedger } from './SilverExchangeLedger'
import type { Flagship } from '../data/flagships'
import { isAlkalineZincManganeseState } from '../simulation/cell-transport-carrier/alkalineZincManganeseModel'
import { isFluoriteState } from '../simulation/fluorite/fluoriteModel'
import { isLeadIodideState } from '../simulation/lead-iodide/leadIodideModel'
import { isManganeseSulfideState } from '../simulation/manganese-sulfide/manganeseSulfideModel'
import { isMagnesiumHydroxideAmmoniumState } from '../simulation/magnesium-hydroxide-ammonium/magnesiumHydroxideAmmoniumModel'
import { isSilverAmmoniaState } from '../simulation/silver-ammonia/silverAmmoniaModel'
import { isBariumSulfatePhaseState } from '../simulation/barium-sulfate-phase/bariumSulfatePhaseModel'
import { drawSimulation, type DrawOptions, type Pickable } from '../simulation/drawing'
import { createSimulationSampler, defaults, type SimulationState, type SimulationParameters } from '../simulation/model'
import { SimulationTimeline, type TimelineSnapshot } from '../simulation/timeline'
import type { ReactionPlaybackRuntime } from '../agent/runtime'
import type { ReactionControlAction } from '../agent/runtime'

const defaultLayers = { macro: true, micro: true, equation: true, quantity: true }
type LayerName = keyof typeof defaultLayers
const layerLabels: Record<LayerName, string> = { macro: '宏观', micro: '微观', equation: '符号', quantity: '定量' }
const numeric = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4 })
const number = (value: number) => numeric.format(value)

function Equation({ reaction, selected, select }: { reaction: ReactionRecord; selected?: string; select: (id: string) => void }) {
  const items = (terms: readonly Term[]) => terms.map((term, index) => (
    <span key={term.speciesId + term.phase + index}>
      {index > 0 && <span aria-hidden="true"> + </span>}
      <button aria-pressed={selected === term.speciesId} onClick={() => select(term.speciesId)}>{termText(term)}</button>
    </span>
  ))
  return (
    <div className="rx-equation" aria-label="可选物种的化学方程式">
      {items(reaction.reactants)}<span className="rx-arrow">{reaction.reversible ? '⇌' : '→'}</span>{items(reaction.products)}
    </div>
  )
}

function Quantity({ reaction, state, params, curve, selected, showEquilibrium, micromoles, children }: {
  reaction: ReactionRecord
  state: SimulationState
  params: SimulationParameters
  curve: string
  selected?: string
  showEquilibrium: boolean
  micromoles: boolean
  children?: ReactNode
}) {
  const unit = micromoles ? 'µmol' : 'mol'
  const scale = micromoles ? 1e6 : 1
  return (
    <section className="rx-panel rx-quantity" aria-label="定量变化">
      <h2>反应进度 <output aria-label="反应进度值">{number(state.extent * scale)} {unit}</output></h2>
      <div className="rx-chart">
        <svg viewBox="0 0 145 49" role="img" aria-label="反应进度随示意时间改变的曲线">
          <path d="M 3,3 V 44 H 143" fill="none" stroke="#acc5c6" />
          <polyline points={curve} fill="none" stroke="#117e76" strokeWidth="1.7" />
          <line x1={5 + state.time * 135} x2={5 + state.time * 135} y1="5" y2="44" stroke="#ad7520" strokeDasharray="2 2" />
        </svg>
        <p>横轴为播放进度，纵轴为本场景反应进度。终值 {number(state.endpoint * scale)} {unit}。</p>
      </div>
      {reaction.reactants.concat(reaction.products).map((term) => (
        <div className="rx-amount" key={term.speciesId + ':' + term.phase} data-selected={term.speciesId === selected}>
          <span>{term.displayFormula || term.formula}</span>
          <meter min="0" max={Math.max(4, (state.amounts[term.speciesId] || 0) * scale)} value={(state.amounts[term.speciesId] || 0) * scale} />
          <output aria-label={term.formula + ' 物质的量'}>{number((state.amounts[term.speciesId] || 0) * scale)} {unit}</output>
        </div>
      ))}
      {state.limitingSpecies.length > 0 && <p>限制组分 {state.limitingSpecies.map((key) =>
        reaction.reactants.find((term) => term.speciesId === key)?.displayFormula || reaction.reactants.find((term) => term.speciesId === key)?.formula || key).join('、')}</p>}
      {state.electronMol !== undefined && <p>电子计量 {number(state.electronMol)} mol e⁻</p>}
      {reaction.id === 'rx-iron-comproportionation' && <div role="group" aria-label="二价铁来源">
        <p>按半反应拆分 Fe²⁺ 的生成量</p>
        <dl>
          <div><dt>金属铁氧化</dt><dd>{number((state.initial['iron-metal'] ?? 0) - (state.amounts['iron-metal'] ?? 0))} mol</dd></div>
          <div><dt>三价铁还原</dt><dd>{number((state.initial.ferric ?? 0) - (state.amounts.ferric ?? 0))} mol</dd></div>
        </dl>
        <p>同一批电子由铁原子供出、由 Fe³⁺ 接受，只计一次。</p>
      </div>}
      {showEquilibrium && <p>反应商 Q = {state.reactionQuotient === undefined ? '不可定义' : number(state.reactionQuotient)}
        {' · '}K = {number(params.equilibriumK)}{state.calculatedAtEquilibrium ? ' · 达到计算平衡' : ''}</p>}
      {reaction.id === 'rx-ammonia-gas-equilibrium' && (state.initial.nitrogen ?? 0) > 0 && <p>
        氮气转化率 <output aria-label="氮气转化率">{number(100 * state.extent / state.initial.nitrogen!)}%</output>
        {' · '}计算平衡转化率 {number(100 * state.endpoint / state.initial.nitrogen!)}%
      </p>}
      {children}
    </section>
  )
}

interface Props {
  flagship: Flagship
  autoPlay?: boolean
  clip?: SceneReactionClip
  onSaveClip: (clip: SceneReactionClip) => void
  onExit?: () => void
  secondary?: boolean
  readOnly?: boolean
  runtime?: ReactionPlaybackRuntime
  runtimeScopeId?: string
}

export function ReactionPlayer({ autoPlay, flagship, clip, onSaveClip, onExit, secondary, readOnly = false, runtime, runtimeScopeId }: Props) {
  const stageFull = useStageFullscreen()
  const runtimeClipId = clip?.id ?? `initial:${flagship.reaction.id}`
  // The runtime can issue a seek before the first animation frame. A
  // queued autoplay must never supersede that more recent explicit command.
  const controlled = useRef(false)
  const runtimeInitial = runtime && runtimeScopeId ? runtime.status(runtimeScopeId, flagship.reaction.id, runtimeClipId) : undefined
  const shouldAutoPlay = Boolean(autoPlay && (!runtimeInitial || runtimeInitial.playing))
  const [timeline] = useState(() => {
    const instance = new SimulationTimeline()
    if (runtimeInitial) { instance.seek(runtimeInitial.progress); instance.setSpeed(runtimeInitial.speed) }
    else if (clip) { instance.seek(clip.progress); instance.setSpeed(clip.speed) }
    return instance
  })
  const [viewTitle, setTitle] = useState(clip?.title || flagship.reaction.titleZh)
  const [snapshot, setSnapshot] = useState<Readonly<TimelineSnapshot>>(timeline.snapshot)
  const [params, setParams] = useState<SimulationParameters>(clip?.parameters || flagship.defaultParameters || defaults)
  const [layers, setLayers] = useState(clip?.layers || defaultLayers)
  const [options, setOptions] = useState<DrawOptions>({
    ...defaultLayers, labels: true, contrast: false,
    reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches, panX: 0, panY: 0, zoom: 1,
  })
  const [revealed, setRevealed] = useState(false)
  const [laser, setLaser] = useState(false)
  const [status, setStatus] = useState('')
  const [failure, setFailure] = useState('')
  const [recording, setRecording] = useState(false)
  const [supported] = useState(webmAvailable)
  const canvas = useRef<HTMLCanvasElement>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  const section = useRef<HTMLElement>(null)
  const activeHits = useRef<Pickable[]>([])
  useEffect(() => {
    if (!runtime || !runtimeScopeId) return
    return runtime.register(runtimeScopeId, flagship.reaction.id, runtimeClipId, {
      snapshot: () => timeline.snapshot,
      control: (action: ReactionControlAction, value?: number) => {
        if (action !== 'set_speed') controlled.current = true
        if (action === 'play' || action === 'resume') timeline.play()
        else if (action === 'pause') timeline.pause()
        else if (action === 'replay') { timeline.reset(); timeline.play() }
        else if (action === 'step') { timeline.pause(); timeline.seek(Math.min(1, timeline.snapshot.progress + .05)) }
        else if (action === 'seek') {
          if (value === undefined || !Number.isFinite(value) || value < 0 || value > 1) throw new RangeError('播放位置须在 0–1 之间。')
          timeline.pause(); timeline.seek(value)
        } else if (action === 'set_speed') {
          if (value === undefined) throw new RangeError('调整播放速度时必须提供倍速。')
          timeline.setSpeed(value)
        }
        return timeline.snapshot
      },
    })
  }, [flagship.reaction.id, runtime, runtimeScopeId, runtimeClipId, timeline])
  useEffect(()=>{
    if (!shouldAutoPlay) return
    const frame=requestAnimationFrame(()=>{ if (!controlled.current) timeline.play() })
    return ()=>cancelAnimationFrame(frame)
  },[shouldAutoPlay,timeline])
  const video = useRef<ReturnType<typeof startSceneRecording> | null>(null)
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null)
  const sampler = useMemo(() => createSimulationSampler(flagship, params), [flagship, params])
  const aceticDilution = flagship.kind === 'acetic-acid-dilution'
  const titration = flagship.kind === 'phosphate-titration' || flagship.kind === 'weak-acid-titration'
  const esterAddition = flagship.kind === 'ester-addition'
  const pair = displacementPair(flagship.kind)
  const dosing = flagship.kind === 'ammonia-buffer-dosing' || flagship.kind === 'limewater-carbon-sweep' || flagship.kind === 'aluminum-amphoteric-sweep'
  const specializedQuantity = isAmine(flagship.kind) || flagship.kind === 'nacl-hydration' || aceticDilution || titration || esterAddition || dosing
  const curve = useMemo(() => specializedQuantity ? '' : Array.from({ length: 31 }, (_, index) => {
    const sample = sampler(index / 30)
    return (5 + index * 4.5) + ',' + (44 - (sample.endpoint ? sample.extent / sample.endpoint : 0) * 38)
  }).join(' '), [sampler, specializedQuantity])
  const state = sampler(snapshot.progress)
  const guide = flagship.kind === 'net-model' ? story(flagship) : null
  const [showGuide,setShowGuide] = useState(true)
  const stopAt = useRef<number | null>(null)
  useEffect(() => {
    const end = stopAt.current
    if (end === null) return
    if (!snapshot.playing || snapshot.progress >= end) {
      stopAt.current = null
      if (snapshot.progress >= end && end < 1) { timeline.pause(); timeline.seek(end) }
    }
  }, [timeline, snapshot.progress, snapshot.playing])
  const transfer = pair && displacementInventory(pair, state)
  const sliderPosition = Math.round(snapshot.progress * 1000)
  const progressText = sliderPosition / 10 + '%'
  const reaction = flagship.reaction
  const silverExchange = flagship.kind === 'silver-exchange'
  const micromoles = flagship.quantityUnit === 'µmol'
  const amountLabels = flagship.amountLabels ?? reaction.reactants.slice(0, 2)
    .map(({ formula, displayFormula }) => (displayFormula ?? formula) + ' 初始量（' + (micromoles ? 'µmol' : 'mol') + '）')
  const showEquilibrium = reaction.modelKind === 'equilibrium' && !silverExchange && !micromoles && !specializedQuantity

  const render = useCallback((progress: number) => {
    const element = canvas.current
    if (!element) return
    activeHits.current = drawSimulation(element, flagship, sampler(progress), { ...options, macro: layers.macro, micro: layers.micro })
  }, [flagship, layers.macro, layers.micro, options, sampler])

  useEffect(() => {
    let last = -Infinity
    let prior: Readonly<TimelineSnapshot> | undefined
    let sampleCount = 0
    let lastFrame = 0
    return timeline.subscribe((current) => {
      const now = performance.now()
      if (current.progress !== prior?.progress || current.playing !== prior?.playing) {
        const begin = performance.now()
        render(current.progress)
        const duration = performance.now() - begin
        if (current.playing) {
          if (lastFrame) {
            sampleCount += 1
            if (canvas.current?.dataset.metrics === 'on') canvas.current.dispatchEvent(
              new CustomEvent('reactionframe', { detail: { interval: now - lastFrame, drawMs: duration } }),
            )
          }
          lastFrame = now
        } else {
          lastFrame = 0
        }
      }
      const immediate = !current.playing || current.playing !== prior?.playing || current.speed !== prior?.speed
      if (immediate || now - last >= 45) {
        setSnapshot(current)
        last = now
      }
      if (immediate && canvas.current) canvas.current.dataset.frameSamples = String(sampleCount)
      prior = current
    })
  }, [render, timeline])

  useEffect(() => {
    const container = wrapper.current
    if (!container) return
    const resize = () => {
      if (!canvas.current) return
      const ratio = Math.min(2, devicePixelRatio || 1)
      const width = Math.max(1, Math.round(container.clientWidth * ratio))
      const height = Math.max(1, Math.round(container.clientHeight * ratio))
      if (canvas.current.width !== width) canvas.current.width = width
      if (canvas.current.height !== height) canvas.current.height = height
      render(timeline.snapshot.progress)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    resize()
    return () => observer.disconnect()
  }, [render, timeline])

  useEffect(() => () => {
    timeline.dispose()
    video.current?.stop(false)
  }, [timeline])

  function saveClip() {
    setStatus('')
    setFailure('')
    try {
      onSaveClip({
        id: clip?.id || crypto.randomUUID(),
        title: viewTitle.trim() || reaction.titleZh,
        reactionId: reaction.id,
        reactionRevision: reaction.revision,
        origin: clip?.origin || (flagship.kind === 'net-model' ? 'user' : 'library'),
        equation: flagship.kind === 'net-model' ? equationText(reaction) : undefined,
        parameters: params,
        progress: timeline.snapshot.progress,
        speed: timeline.snapshot.speed,
        layers,
      })
      setStatus('已记录当前参数和画面。')
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '无法保存反应场景。')
    }
  }

  function setSelection(speciesId: string) {
    setOptions((previous) => ({ ...previous, selected: previous.selected === speciesId ? undefined : speciesId }))
  }

  function pick(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current) return
    if (!drag.current.moved) {
      const element = event.currentTarget
      const pointer = element.getBoundingClientRect()
      const x = (event.clientX - pointer.left) / pointer.width * element.width
      const y = (event.clientY - pointer.top) / pointer.height * element.height
      const hit = [...activeHits.current].reverse().find((item) => Math.hypot(item.x - x, item.y - y) <= item.radius)
      if (hit) setSelection(hit.speciesId)
    }
    drag.current = null
  }

  function exportImage() {
    const source = canvas.current
    if (!source) return
    const output = document.createElement('canvas')
    output.width = 1920
    output.height = 1080
    const ctx = output.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#f1f7f7'
    ctx.fillRect(0, 0, 1920, 1080)
    const ratio = Math.min(1920 / source.width, 868 / source.height)
    ctx.drawImage(source, (1920 - source.width * ratio) / 2, 10, source.width * ratio, source.height * ratio)
    ctx.fillStyle = '#173e45'
    ctx.font = '32px Microsoft YaHei UI, sans-serif'
    ctx.fillText(viewTitle + '   ' + equationText(reaction), 36, 922, 1840)
    ctx.font = '22px Microsoft YaHei UI, sans-serif'
    ctx.fillText('示意进度 ' + Math.round(timeline.snapshot.progress * 100) + '%  ·  ' + (reaction.sources?.[0]?.title || '用户草稿，待复核'), 36, 971, 1840)
    ctx.fillText(reaction.limitations?.[0] || '按原子和电荷守恒的净计量模型。', 36, 1017, 1840)
    output.toBlob((blob) => { if (blob) downloadBlob(blob, reaction.id + '.png') }, 'image/png')
  }

  function toggleRecording() {
    if (video.current) { video.current.stop(); return }
    try {
      video.current = startSceneRecording([{
        frame: () => canvas.current,
        caption: viewTitle + ' · ' + equationText(reaction),
        source: (reaction.sources?.[0]?.title || '用户草稿') + ' · ' + (reaction.limitations?.[0] || '教学示意'),
      }], (blob, error) => {
        video.current = null
        setRecording(false)
        if (blob) downloadBlob(blob, reaction.id + '.webm')
        if (error) setFailure(error)
      })
      setRecording(true)
    } catch (error) { setFailure(error instanceof Error ? error.message : '录制无法启动。') }
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await section.current?.requestFullscreen()
    } catch { setFailure('当前窗口无法进入全屏。') }
  }

  return (
    <section ref={section} className="rx-player" data-reaction={reaction.id} data-secondary={secondary}>
      <header className="rx-stage-head">
        <div>
          {onExit && <button className="rx-back" onClick={onExit}><ArrowLeft size={16} /> 返回课件</button>}
          <div className="rx-kicker">{flagship.template}</div>
          <h1>{reaction.titleZh}</h1>
        </div>
        <div className="rx-actions">
          <button ref={stageFull.control} aria-pressed={stageFull.active} onClick={fullscreen}><Maximize size={16} /> {stageFull.active?'退出全屏':'课堂全屏'}</button>
          <button onClick={exportImage}><Download size={16} /> PNG</button>
          <button disabled={!supported} title={supported ? '录制正在显示的画布' : '当前设备没有 WebM VP9 编码器'} onClick={toggleRecording}>{recording ? '停止录制' : 'WebM'}</button>
        </div>
      </header>
      <div className="rx-layer-toolbar">
        {(Object.keys(defaultLayers) as LayerName[]).map((key) => (
          <label key={key}><input type="checkbox" checked={layers[key]} onChange={(event) => setLayers({ ...layers, [key]: event.target.checked })} />{layerLabels[key]}</label>
        ))}
        <span className="rx-spacer" />
        <button aria-label="缩小画布" onClick={() => setOptions({ ...options, zoom: Math.max(.6, options.zoom - .2) })}><ZoomOut size={16} /></button>
        <button aria-label="放大画布" onClick={() => setOptions({ ...options, zoom: Math.min(3, options.zoom + .2) })}><ZoomIn size={16} /></button>
        <button onClick={() => setOptions({ ...options, zoom: 1, panX: 0, panY: 0 })}>复位视图</button>
        <button aria-pressed={laser} onClick={() => setLaser(!laser)}>指示光点</button>
      </div>
      <div className="rx-stage-grid">
        <div ref={wrapper} className="rx-canvas-wrap" data-laser={laser}>
          <canvas ref={canvas} role="img" aria-label={reaction.titleZh + ' 实时模拟画布'} onPointerDown={(event) => {
            if (laser) return
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { x: event.clientX, y: event.clientY, panX: options.panX, panY: options.panY, moved: false }
          }} onPointerMove={(event) => {
            if (laser) {
              const rect = event.currentTarget.getBoundingClientRect()
              wrapper.current?.style.setProperty('--laser-x', event.clientX - rect.left + 'px')
              wrapper.current?.style.setProperty('--laser-y', event.clientY - rect.top + 'px')
            }
            if (!drag.current || laser) return
            const dx = event.clientX - drag.current.x
            const dy = event.clientY - drag.current.y
            if (Math.abs(dx) + Math.abs(dy) < 4 && !drag.current.moved) return
            drag.current.moved = true
            const bounds = event.currentTarget.getBoundingClientRect()
            setOptions({ ...options, panX: Math.max(-.7, Math.min(.7, drag.current.panX + dx / bounds.width)),
              panY: Math.max(-.7, Math.min(.7, drag.current.panY + dy / bounds.height)) })
          }} onPointerUp={pick} onPointerCancel={() => { drag.current = null }} />
        </div>
        {layers.quantity && (isAceticAcidDilutionState(state)
          ? <AceticAcidDilutionLedger state={state} sampler={sampler} />
          : isPhosphateTitrationState(state) ? <PhosphateTitrationLedger state={state} sampler={sampler} />
          : isEsterAdditionState(state) ? <EsterAdditionLedger state={state} sampler={sampler} />
          : isAmmoniaBufferDosingState(state) ? <AmmoniaBufferDosingLedger state={state} sampler={sampler} />
          : isWeakAcidTitrationState(state) ? <WeakAcidTitrationLedger state={state} sampler={sampler} />
          : isLimewaterCarbonSweepState(state) ? <LimewaterCarbonSweepLedger state={state} sampler={sampler} />
          : hasAmine(state) ? <section className="rx-panel rx-quantity" aria-label="胺族平衡读数">
            <h2>25 °C · 逐点平衡</h2>
            <p>B 表示游离胺，BH⁺ 表示共轭酸。体积和电荷均按当前点计算。</p>
            <dl>
              <div><dt>{amines[state.amine.kind].label}</dt><dd>{state.amine.dose.toFixed(3)}</dd></div>
              <div><dt>pH</dt><dd>{state.amine.pH.toFixed(4)}</dd></div>
              <div><dt>游离胺 B</dt><dd>{(state.amine.free * 1e6).toFixed(5)} µmol</dd></div>
              <div><dt>共轭酸 BH⁺</dt><dd>{(state.amine.bound * 1e6).toFixed(5)} µmol</dd></div>
              <div><dt>质子化比例</dt><dd>{state.amine.fraction === null ? '无胺' : (100 * state.amine.fraction).toFixed(4) + '%'}</dd></div>
              {state.amine.kind === 'dimethylamine-salt' && <div><dt>扣盐后净生成</dt><dd>{(state.amine.net * 1e6).toFixed(5)} µmol</dd></div>}
              <div><dt>OH⁻ 浓度</dt><dd>{state.amine.oh.toExponential(4)} mol/L</dd></div>
              <div><dt>电荷残差</dt><dd>{state.amine.charge.toExponential(2)} mol/L</dd></div>
            </dl>
            <button type="button" onClick={() => downloadBlob(new Blob([amineCsv(sampler)],
              { type: 'text/csv;charset=utf-8' }), reaction.id + '.csv')}>导出胺族 CSV</button>
          </section>
          : isHydrationFrame(state) ? <HydrationLedger state={state} />
          : isAluminumAmphotericSweepState(state) ? <AluminumAmphotericSweepLedger state={state} />
          : <Quantity reaction={reaction} state={state} params={params} curve={curve} selected={options.selected}
          showEquilibrium={showEquilibrium} micromoles={micromoles}>
          {pair && transfer && <section aria-label="置换守恒账">
            <h3>溶液中的反应阳离子</h3>
            <dl>
              <div><dt>阳离子总量</dt><dd>{number(transfer.cations)} mol</dd></div>
              <div><dt>正电荷量</dt><dd>{number(transfer.positive)} mol e</dd></div>
              <div><dt>供出／接受电子</dt><dd>{number(transfer.donated)}／{number(transfer.accepted)} mol</dd></div>
            </dl>
            <p>只计净式中的阳离子，旁观阴离子未画出。正电荷量按元电荷计。</p>
            <button type="button" onClick={() => downloadBlob(new Blob([displacementCsv(pair, sampler)],
              { type: 'text/csv;charset=utf-8' }), reaction.id + '.csv')}>导出置换 CSV</button>
          </section>}
          {flagship.kind === 'calcite-mass' && <CalciteMassLedger state={state} />}
          {silverExchange && <SilverExchangeLedger state={state} />}
          {isBariumSulfatePhaseState(state) && <BariumSulfatePhaseLedger state={state} />}
          {isFluoriteState(state) && <FluoritePhaseLedger state={state} />}
          {flagship.kind === 'ferrous-hydroxide-oxidation' && <FerrousHydroxideLedger state={state} sampler={sampler} />}
          {flagship.kind === 'ethanol-to-ethanal' && <EthanolOxidationLedger state={state} sampler={sampler} />}
          {flagship.kind === 'acidic-permanganate-iron' && <PermanganateIronLedger state={state} sampler={sampler} />}
          {isLeadIodideState(state) && <LeadIodidePhaseLedger state={state} sampler={sampler} />}
          {isManganeseSulfideState(state) && <ManganeseSulfidePhaseLedger state={state} />}
          {isMagnesiumHydroxideAmmoniumState(state) && <MagnesiumHydroxideAmmoniumLedger state={state} />}
          {isSilverAmmoniaState(state) && <SilverAmmoniaLedger state={state} />}
          {isAlkalineZincManganeseState(state) && <AlkalineCellCarrierLedger state={state} />}
        </Quantity>)}
      </div>
      {layers.equation && <section className="rx-panel"><Equation reaction={reaction} selected={options.selected} select={setSelection} />
        {flagship.kind === 'galvanic' && <p>负极 Zn → Zn²⁺ + 2e⁻ 正极 Cu²⁺ + 2e⁻ → Cu</p>}
        {flagship.kind === 'iron-redox' && <p>氧化 Fe → Fe²⁺ + 2e⁻ 还原 2Fe³⁺ + 2e⁻ → 2Fe²⁺</p>}
        {options.selected && <output aria-label="已选物种">{reaction.reactants.concat(reaction.products).find((term) => term.speciesId === options.selected)?.formula}</output>}
      </section>}
      <div className="rx-timeline">
        <button className="rx-primary" onClick={() => timeline.snapshot.playing ? timeline.pause() : timeline.play()}>
          {snapshot.playing ? <Pause size={17} /> : <Play size={17} />}{snapshot.playing ? '暂停' : '播放'}
        </button>
        <button onClick={() => { timeline.pause(); timeline.seek(timeline.snapshot.progress + .05) }}><SkipForward size={16} /> 单步</button>
        <button onClick={() => timeline.reset()}><RotateCcw size={16} /> 重置</button>
        <label className="rx-slider">{isAmine(flagship.kind) ? '平衡扫描轴' : flagship.kind === 'nacl-hydration' ? '溶解播放轴' : aceticDilution ? '稀释播放轴' : titration ? '滴定播放轴' : esterAddition || dosing ? '加料播放轴' : flagship.kind === 'calcite-mass' || silverExchange || micromoles ? '计量播放轴' : '时间轴'} <input type="range"
          min={0} max={1000} step={1} value={sliderPosition}
          aria-valuetext={progressText} onChange={(event) => { timeline.pause(); timeline.seek(event.target.valueAsNumber / 1000) }} /></label>
        <output aria-label="当前时间轴进度">{progressText}</output>
        <select aria-label="播放倍速" value={snapshot.speed} onChange={(event) => timeline.setSpeed(Number(event.target.value))}>
          {[.25, .5, 1, 1.5, 2, 4].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
        </select>
        {guide && <button aria-pressed={showGuide} onClick={()=>setShowGuide(!showGuide)}>分段</button>}
        {guide && showGuide && <div className="rx-story">
          {guide.stages.map(([at,title],i)=><button key={at}
            aria-pressed={snapshot.progress>=at && snapshot.progress<(guide.stages[i+1]?.[0]??2)}
            onClick={()=>{stopAt.current=null;timeline.pause();timeline.seek(at)}}>{title}</button>)}
          <button onClick={()=>{
            const next=guide.stages.findIndex(([at])=>at>snapshot.progress+.001)
            const end=next<1?guide.stages.length-1:next
            timeline.seek(guide.stages[end-1]![0])
            stopAt.current=guide.stages[end]![0]
            timeline.play()
          }}>重播本段</button>
          <details><summary>科学依据</summary>{guide.limits} 颜色参考 OpenStax Chemistry 2e §4.2、§19.2，RSC Education 离子检验。构型来源 {guide.sources.join('、')||'未匹配，仅展示化学式'}。</details>
        </div>}
      </div>
        <div className="rx-detail-grid">
          <section className="rx-panel">
            <h2>模型参数</h2>
            <div className="rx-parameters">
              {flagship.kind === 'net-model' && reaction.reactants.length > 2 &&
              <p>其余反应物随首项按计量比联动：{reaction.reactants.slice(2).map(t =>
                (t.displayFormula ?? t.formula) + ' ' + number(state.initial[t.speciesId] ?? 0) + ' mol').join('、')}</p>}
            {amountLabels.map((label, index) => {
                if (!label) return null
                const field = index === 0 ? 'first' : 'second'
                const limit = flagship.amountMax?.[index] ?? 4
                return <label key={field}>{label}<input type="number" min="0" max={limit} step=".1" value={params[field]}
                  onChange={(event) => { const value = event.target.valueAsNumber; if (value >= 0 && value <= limit) setParams({ ...params, [field]: value }) }} /></label>
              })}
              {aceticDilution && <label>终体积倍数<input type="number" min="1" max="5" step=".1" value={params.volume}
                onChange={(event) => { const value = event.target.valueAsNumber; if (value >= 1 && value <= 5) setParams({ ...params, volume: value }) }} /></label>}
              {showEquilibrium && <><label>平衡常数 K<input type="number" min=".01" max="100" step=".01" value={params.equilibriumK}
                onChange={(event) => { const value = event.target.valueAsNumber; if (value >= .01 && value <= 100) setParams({ ...params, equilibriumK: value }) }} /></label>
                <label>体积（L）<input type="number" min=".2" max="5" step=".1" value={params.volume}
                  onChange={(event) => { const value = event.target.valueAsNumber; if (value >= .2 && value <= 5) setParams({ ...params, volume: value }) }} /></label></>}
              {(['labels', 'contrast', 'reduced'] as const).map((key, index) => <label key={key}>
                <input type="checkbox" checked={options[key]} onChange={(event) => setOptions({ ...options, [key]: event.target.checked })} />
                {['粒子符号', '颜色辅助标记', '减少动态效果'][index]}
              </label>)}
            </div>
            <label className="rx-title-edit">课件名称 <input value={viewTitle} maxLength={160} onChange={(event) => setTitle(event.target.value)} /></label>
            {!readOnly && <button onClick={saveClip} className="rx-primary">保存场景到当前工程</button>}
          </section>
          <section className="rx-panel">
            <h2>观察与证据</h2>
            <p>{flagship.teaching}</p>
            <button aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>{revealed ? '隐藏提示' : '揭示提示'}</button>
            {revealed && <p>{flagship.misconception}</p>}
            {reaction.conditions?.map((value) => <p key={value}>{value}</p>)}
            {reaction.limitations?.map((value) => <p key={value}>{value}</p>)}
            <p>{reactionReviewText(reaction.reviewState)}</p>
            {reaction.sources?.map((source) => <p key={source.id}>
              {source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a> : source.title}
              {source.locator && ' · ' + source.locator}
            </p>)}
          </section>
        </div>
      {(status || failure) && <p role={failure ? 'alert' : 'status'}>{failure || status}</p>}
    </section>
  )
}
