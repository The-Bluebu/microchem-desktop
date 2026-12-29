import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play, StepForward } from 'lucide-react'
import { downloadBlob } from '../../../export/exportUtils'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { canvasSize, displayAmount, paintAmmonia } from './ammoniaDrawing'
import {
  ammoniaBufferCsv, ammoniaGasCsv, ammoniaReferences, ammoniumPka, aqueousBoundary, bufferEquation, bufferPoint, doseAt,
  fractions, gasBoundary, gasEquation, henryHcp, partitionPoint, samplePositions, targetAt, totalOptions, volumeRatios,
} from './ammoniaModel'
import './ammonia.css'

type Mode = 'buffer' | 'gas'
const names: Record<Mode, string> = { buffer: '水相缓冲对照', gas: '封闭气液分配' }
const mmol = (value: number) => displayAmount(value) + ' mmol'
const detailPH = (value: number) => value.toFixed(4)
const labResid = (value: number) => value === 0 ? '0' : value.toExponential(3)

export default function AmmoniaBufferWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => readCheckpoint('ammoniaBuffer', checkpoint))
  const [mode, setMode] = useState<Mode>(initial?.mode ?? 'buffer')
  const [totalMmol, setTotal] = useState<number>(initial?.totalMmol ?? 5)
  const [initialAmmoniumFraction, setFraction] = useState<number>(initial?.initialAmmoniumFraction ?? .5)
  const [gasToLiquidVolume, setVolumeRatio] = useState<number>(initial?.gasToLiquidVolume ?? 100)
  const [playing, setPlaying] = useState(false)
  const [message, setMessage] = useState('')
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(12_000)
    clock.seek(checkpoint?.progress ?? .5)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const canvas = useRef<HTMLCanvasElement>(null)
  const bufferOptions = useMemo(() => ({ totalMmol, initialAmmoniumFraction }), [totalMmol, initialAmmoniumFraction])
  const gasOptions = useMemo(() => ({ totalMmol, gasToLiquidVolume }), [totalMmol, gasToLiquidVolume])
  const bufferSeries = useMemo(() => samplePositions.map((position) => bufferPoint(bufferOptions, doseAt(position))), [bufferOptions])
  const gasSeries = useMemo(() => samplePositions.map((position) => partitionPoint(gasOptions, targetAt(position))), [gasOptions])
  const sample = useMemo(() => mode === 'buffer'
    ? { variant: 'buffer' as const, model: bufferPoint(bufferOptions, doseAt(progress)) }
    : { variant: 'gas' as const, model: partitionPoint(gasOptions, targetAt(progress)),
      reference: partitionPoint({ ...gasOptions, gasToLiquidVolume: 0 }, targetAt(progress)) },
  [mode, bufferOptions, gasOptions, progress])

  useEffect(() => {
    let last = -Infinity
    const stop = timeline.subscribe(({ progress: cursor, playing: active }) => {
      if (canvas.current) {
        if (mode === 'buffer') paintAmmonia(canvas.current, {
          variant: mode, sample: bufferPoint(bufferOptions, doseAt(cursor)), points: bufferSeries,
        }, cursor, totalMmol)
        else paintAmmonia(canvas.current, { variant: mode, sample: partitionPoint(gasOptions, targetAt(cursor)), points: gasSeries }, cursor, totalMmol)
      }
      const now = performance.now()
      if (!active || now - last >= 80) {
        last = now
        setProgress(cursor)
        setPlaying(active)
      }
    })
    return () => { stop() }
  }, [bufferOptions, bufferSeries, gasOptions, gasSeries, mode, timeline, totalMmol])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(value: number) {
    timeline.pause()
    timeline.seek(value)
  }

  function selectMode(next: Mode) {
    if (mode !== next) {
      seek(.5)
      setMode(next)
    }
  }

  function exportFrame() {
    const image = canvas.current
    if (!image) return
    const cursor = timeline.snapshot.progress
    if (mode === 'buffer') paintAmmonia(image, {
      variant: mode, sample: bufferPoint(bufferOptions, doseAt(cursor)), points: bufferSeries,
    }, cursor, totalMmol)
    else paintAmmonia(image, { variant: mode, sample: partitionPoint(gasOptions, targetAt(cursor)), points: gasSeries }, cursor, totalMmol)
    setMessage('')
    image.toBlob((blob) => {
      if (blob) downloadBlob(blob, 'microchem-ammonia-' + mode + '.png')
      else setMessage('当前画面无法编码。')
    }, 'image/png')
  }

  useExperimentTimeline(timeline)
  return <section className="rx-ammonia" aria-label="氨与铵根平衡工作台">
    <header className="rx-ammonia-head">
      <div><h2>氨与铵根平衡</h2><p>比较固定总氨下的共轭缓冲与封闭气液分配。</p></div>
      {onSave && <button type="button" onClick={() => {
        timeline.pause()
        onSave({ mode, totalMmol, initialAmmoniumFraction, gasToLiquidVolume }, timeline.snapshot.progress)
      }}>保存实验到课件</button>}
      <div className="rx-actions" role="group" aria-label="选择氨平衡模型">
        <button type="button" aria-pressed={mode === 'buffer'} onClick={() => selectMode('buffer')}>{names.buffer}</button>
        <button type="button" aria-pressed={mode === 'gas'} onClick={() => selectMode('gas')}>{names.gas}</button>
      </div>
    </header>

    <section className="rx-ammonia-card rx-ammonia-settings" aria-label="氨平衡参数">
      <div className="rx-actions">
        <label>总氨（mmol）
          <select aria-label="总氨" value={totalMmol} onChange={(event) => {
            timeline.pause(); setTotal(Number(event.currentTarget.value))
          }}>{totalOptions.map((amount) => <option key={amount} value={amount}>{amount}</option>)}</select>
        </label>
        {mode === 'buffer' ? <label>初始铵根形式份额
          <select aria-label="初始铵根形式份额" value={initialAmmoniumFraction} onChange={(event) => {
            timeline.pause(); setFraction(Number(event.currentTarget.value))
          }}>{fractions.map((fraction) => <option key={fraction} value={fraction}>{fraction * 100}%</option>)}</select>
        </label> : <label>气相／水相体积比
          <select aria-label="气相／水相体积比" value={gasToLiquidVolume} onChange={(event) => {
            timeline.pause(); setVolumeRatio(Number(event.currentTarget.value))
          }}>{volumeRatios.map((ratio) => <option key={ratio} value={ratio}>{ratio} : 1</option>)}</select>
        </label>}
      </div>
      <p>25 °C · 水相按 1 L 计量基准。{mode === 'buffer' ? '水相总氨固定，与接受相同模型当量的纯水对照。' : '水相与气相的总氨固定，与无气相的同 pH 模型对照。'}</p>
      <div className="rx-actions" role="group" aria-label="定位氨平衡样点">
        {mode === 'buffer' ? <>
          <button type="button" onClick={() => seek(0)}>碱扰动端</button>
          <button type="button" onClick={() => seek(.5)}>无扰动</button>
          <button type="button" onClick={() => seek(1)}>酸扰动端</button>
        </> : [7, 8, 9, 10, 11].map((pH, index) => <button type="button" key={pH} onClick={() => seek(index / 4)}>pH {pH}</button>)}
      </div>
    </section>

    <section className="rx-ammonia-card rx-ammonia-stage" aria-label="氨平衡实时图">
      <canvas ref={canvas} role="img" width={canvasSize.width} height={canvasSize.height}
        aria-label={mode === 'buffer' ? '水相氨形态与两种溶液的 pH 变化' : '水相和气相中的氨与铵根比例'} />
      <div className="rx-actions rx-ammonia-playbar">
        <button type="button" className="rx-primary" onClick={() => { if (timeline.snapshot.playing) timeline.pause(); else timeline.play() }}>
          {playing ? <><Pause size={16} aria-hidden="true" /> 暂停扫描</> : <><Play size={16} aria-hidden="true" /> 播放扫描</>}
        </button>
        <button type="button" onClick={() => seek(timeline.snapshot.progress + .01)}><StepForward size={16} aria-hidden="true" /> 步进 1%</button>
        <label>{mode === 'buffer' ? '模型净酸当量' : '设定 pH'}
          <input type="range" min={0} max={1000} step={1} aria-label="氨平衡扫描"
            aria-valuetext={mode === 'buffer' ? displayAmount(doseAt(progress)) + ' 当量' : 'pH ' + displayAmount(targetAt(progress))}
            value={Math.round(progress * 1000)} onChange={(event) => seek(Number(event.currentTarget.value) / 1000)} />
          <output>{mode === 'buffer' ? displayAmount(doseAt(progress)) + ' 当量' : 'pH ' + displayAmount(targetAt(progress))}</output>
        </label>
      </div>
    </section>

    <div className="rx-ammonia-panels">
      <section className="rx-ammonia-card" aria-label="总氨与形态分布">
        <h3>形态分布与守恒</h3>
        <dl>
          <div><dt>液相 NH₃(aq)</dt><dd>{mmol(sample.model.ammoniaMmol)}</dd></div>
          <div><dt>液相 NH₄⁺(aq)</dt><dd>{mmol(sample.model.ammoniumMmol)}</dd></div>
          {sample.variant === 'gas' && <div><dt>气相 NH₃(g)</dt><dd>{mmol(sample.model.gasMmol)}</dd></div>}
          <div><dt>总氨投料</dt><dd>{mmol(totalMmol)}</dd></div>
          <div><dt>总氨残差</dt><dd>{labResid(sample.model.massResidualMmol)} mmol</dd></div>
          <div><dt>水相电荷残差</dt><dd>{labResid(sample.model.chargeResidualMmol)} mmol 电荷</dd></div>
        </dl>
      </section>
      {sample.variant === 'buffer'
        ? <section className="rx-ammonia-card" aria-label="同剂量缓冲与纯水对照">
          <h3>缓冲液与纯水</h3>
          <dl>
            <div><dt>缓冲初始 pH</dt><dd>{detailPH(sample.model.initialPH)}</dd></div>
            <div><dt>当前缓冲 pH</dt><dd>{detailPH(sample.model.bufferPH)}</dd></div>
            <div><dt>纯水对照当前 pH</dt><dd>{detailPH(sample.model.waterPH)}</dd></div>
            <div><dt>缓冲 pH 变化</dt><dd>{detailPH(sample.model.bufferDeltaPH)}</dd></div>
            <div><dt>纯水 pH 变化</dt><dd>{detailPH(sample.model.waterDeltaPH)}</dd></div>
          </dl>
          <p>各自的 pH 变化以各自未扰动时的平衡为起点。初始份额是加入模型的组成，水相实际平衡会再分配。</p>
        </section>
        : <section className="rx-ammonia-card" aria-label="有气相与无气相对照">
          <h3>同 pH 下的无气相对照</h3>
          <dl>
            <div><dt>预设 pH</dt><dd>{detailPH(sample.model.imposedPH)}</dd></div>
            <div><dt>水相核算 pH</dt><dd>{detailPH(sample.model.solvedPH)}</dd></div>
            <div><dt>无气相的 NH₃(aq)</dt><dd>{mmol(sample.reference.ammoniaMmol)}</dd></div>
            <div><dt>无气相的 NH₄⁺(aq)</dt><dd>{mmol(sample.reference.ammoniumMmol)}</dd></div>
            <div><dt>总氨在气相的比例</dt><dd>{displayAmount(sample.model.gasMmol / totalMmol * 100)}%</dd></div>
          </dl>
          <p>NH₃(aq) 是溶解氨，NH₃(g) 是气相氨。两项分别计量。铵根保留在水相账目内。</p>
        </section>}
    </div>

    <div className="rx-ammonia-panels rx-ammonia-footer">
      <section className="rx-ammonia-card">
        <h3>课堂探究</h3>
        <ol>{(mode === 'buffer' ? [
          '在少量酸扰动下比较两杯相对自身起点的 pH 变化。用铵根与溶解氨的比例解释差异。',
          '改变总氨量、保持初始比例，观察两种总量下同一绝对扰动的变化。横轴的当量需乘总氨量才得到毫摩尔数。',
          '将扫点移向两端，一种共轭形态减少时再判断缓冲作用。',
        ] : [
          '先预测 pH 上升时，封闭体系中的 NH₃(g) 会增加还是减少。',
          '在同一 pH 选择不同气液体积比。比较相同总氨下三种形态所占份额。',
          '将气相体积比设为 0，核对水相参考以及总氨守恒。',
        ]).map((step) => <li key={step}>{step}</li>)}</ol>
        <details><summary>核对预测</summary><p>{mode === 'buffer'
          ? '少量酸使更多 NH₃ 转为 NH₄⁺，少量碱使更多 NH₄⁺ 转为 NH₃。活跃共轭形态共同缓冲，极端样点会消耗一侧储备。'
          : '同温下 pH 上升提高水相未解离 NH₃ 的比例。封闭模型按这个水相形态分配气相氨，不能把 NH₄⁺ 一起按 Henry 常数分到气相。'}</p></details>
      </section>
      <section className="rx-ammonia-card">
        <h3>符号、假设与来源</h3>
        <p className="rx-ammonia-formula">{bufferEquation}</p>
        {mode === 'gas' && <p className="rx-ammonia-formula">{gasEquation}</p>}
        <p>25 °C 取 NH₄⁺ 的 pKₐ = {ammoniumPka.toFixed(4)}，由 Kₐ = K_w/K_b 求得。</p>
        <p>{mode === 'buffer' ? aqueousBoundary : gasBoundary}</p>
        {mode === 'gas' && <p>Hscp = {henryHcp} mol/(m³·Pa)。将液相浓度换成 mol/m³，再用 c = Hscp·p 换算气相分压。气相物质的量按 pV/(RT) 核算。</p>}
        <ul>{ammoniaReferences.filter(({ id }) => id !== 'henry' || mode === 'gas').map(({ id, title, locator, url }) =>
          <li key={id}><a href={url} rel="noreferrer" target="_blank">{title}</a> · {locator}</li>)}</ul>
        <div className="rx-actions">
          <button type="button" onClick={exportFrame}><Download size={16} aria-hidden="true" /> 导出当前画面 PNG</button>
          <button type="button" onClick={() => downloadBlob(new Blob([
            mode === 'buffer' ? ammoniaBufferCsv(bufferOptions) : ammoniaGasCsv(gasOptions),
          ], { type: 'text/csv;charset=utf-8' }), 'microchem-ammonia-' + mode + '.csv')}>
            <Download size={16} aria-hidden="true" /> 导出氨平衡 CSV
          </button>
        </div>
        {message && <p role="alert">{message}</p>}
      </section>
    </div>
  </section>
}
