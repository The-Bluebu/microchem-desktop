import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../export/exportUtils'
import { SimulationTimeline } from '../simulation/timeline'
import {
  catalysisDefaults, catalysisSample, catalysisSource, enthalpySources, formationData, hessSample, hessScales,
  makeCatalysisModel, makeHessModel, type CatalysisPath, type HessRoute, type HessScale,
} from './thermalModel'
import { drawThermalPlot, type ThermalPlotModel } from './thermalPlot'
import './thermal-workbench.css'

const directColor = '#845f25'
const stagedColor = '#137364'
const heatFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3, signDisplay: 'exceptZero' })
const heat = (value: number) => heatFormat.format(value).replace('-', '−')

function saveCsv(rows: ReadonlyArray<ReadonlyArray<number | string>>, name: string) {
  const csv = rows.map((line) => line.join(',')).join('\r\n')
  downloadBlob(new Blob(['\uFEFF', csv], { type: 'text/csv; charset=utf-8' }), 'microchem-' + name + '.csv')
}

function Sources({ entries }: { entries: readonly { title: string; locator: string; url: string }[] }) {
  return (
    <details className="thermal-sources">
      <summary>来源与定位</summary>
      <ul>
        {entries.map(({ title, locator, url }) => <li key={url}>
          <a href={url} target="_blank" rel="noreferrer">{title}</a> · {locator}
        </li>)}
      </ul>
      <p>数据与教学依据已定位，待教师审核。</p>
    </details>
  )
}

function ThermalPlot({ model, description, timeline }: {
  model: ThermalPlotModel
  description: string
  timeline: SimulationTimeline
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const draw = () => drawThermalPlot(element, model, timeline.snapshot.progress)
    let lastReadout = -Infinity
    let wasPlaying = timeline.snapshot.playing
    const unsubscribe = timeline.subscribe((sample) => {
      draw()
      const now = performance.now()
      if (!sample.playing || sample.playing !== wasPlaying || now - lastReadout >= 50) {
        setSnapshot(sample)
        lastReadout = now
      }
      wasPlaying = sample.playing
    })
    if (typeof ResizeObserver === 'undefined') return unsubscribe
    const observer = new ResizeObserver(draw)
    observer.observe(element)
    return () => {
      observer.disconnect()
      unsubscribe()
    }
  }, [model, timeline])
  useEffect(() => () => timeline.pause(), [timeline])
  return (
    <>
      <div className="thermal-legend" aria-hidden="true">
        {model.routes.map(({ title }) => <span key={title}>{title}</span>)}
      </div>
      <canvas ref={canvas} role="img" aria-label={description} />
      <div className="thermal-playback">
        <div className="thermal-choices" aria-label="图示播放">
          <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>
            {snapshot.playing ? '暂停' : '播放'}
          </button>
          <button type="button" onClick={() => timeline.reset()}>重置进度</button>
          <label>速度
            <select value={snapshot.speed} onChange={(event) => timeline.setSpeed(Number(event.target.value))}>
              <option value={.5}>0.5 倍</option>
              <option value={1}>1 倍</option>
              <option value={2}>2 倍</option>
            </select>
          </label>
        </div>
        <label className="thermal-control">图示进度 · {Math.round(snapshot.progress * 100)}%
          <input type="range" min={0} max={100} value={Math.round(snapshot.progress * 100)}
            aria-valuetext={Math.round(snapshot.progress * 100) + '%'}
            onChange={(event) => timeline.seek(Number(event.target.value) / 100)} />
        </label>
      </div>
    </>
  )
}

function HessWorkbench() {
  const [scale, setScale] = useState<HessScale>(1)
  const [reversed, setReversed] = useState(false)
  const [route, setRoute] = useState<HessRoute>('staged')
  const [revealed, setRevealed] = useState(false)
  const [timeline] = useState(() => new SimulationTimeline(8000))
  const calculation = useMemo(() => makeHessModel(scale, reversed), [scale, reversed])
  const graph = useMemo<ThermalPlotModel>(() => {
    const edge = Math.ceil(Math.abs(calculation.direct.delta) / 80) * 80
    return {
      routes: [
        { title: '直接热化学路径', color: directColor, dash: [6, 5], sample: (progress) => hessSample(calculation, 'direct', progress) },
        { title: '经 CO 的路径', color: stagedColor, dash: [], sample: (progress) => hessSample(calculation, 'staged', progress) },
      ],
      active: route === 'direct' ? 0 : 1,
      landmarks: calculation.states,
      axisLabels: ['起始态', '分步中间态', '终态'],
      energyLabel: '示意路径上的相对焓（按式计 kJ）',
      maximum: reversed ? edge + 40 : 40,
      minimum: reversed ? -40 : -edge - 40,
    }
  }, [calculation, reversed, route])
  function changeCalculation() {
    timeline.reset()
    setRevealed(false)
  }
  return (
    <>
      <div className="thermal-layout">
        <aside className="thermal-card thermal-settings" aria-label="盖斯定律模型参数">
          <h3>路径与化学计量</h3>
          <label className="thermal-control">整式系数倍数
            <select value={scale} onChange={(event) => {
              const selected = hessScales.find((value) => value === Number(event.target.value))
              if (selected) { setScale(selected); changeCalculation() }
            }}>
              {hessScales.map((value) => <option key={value} value={value}>{value} 倍</option>)}
            </select>
          </label>
          <label className="thermal-check">
            <input type="checkbox" checked={reversed} onChange={(event) => {
              setReversed(event.target.checked)
              changeCalculation()
            }} /> 反向书写
          </label>
          <div className="thermal-choices" aria-label="播放路径">
            <button type="button" aria-pressed={route === 'direct'} onClick={() => { setRoute('direct'); timeline.reset() }}>直接</button>
            <button type="button" aria-pressed={route === 'staged'} onClick={() => { setRoute('staged'); timeline.reset() }}>经 CO 分步</button>
          </div>
          <div className="thermal-choices" aria-label="定位反应状态">
            <button type="button" disabled={route !== 'staged'} onClick={() => { timeline.pause(); timeline.seek(.5) }}>查看中间态</button>
            <button type="button" onClick={() => { timeline.pause(); timeline.seek(1) }}>查看终态</button>
          </div>
          <button type="button" onClick={() => saveCsv([
            ['状态', '相对焓（按式计 kJ）', '温度（K）', '标准压力（bar）'],
            ...calculation.states.map(({ label, energy }) => ['"' + label + '"', energy.toFixed(3), 298.15, 1]),
          ], 'hess-states')}>导出计算状态焓 CSV</button>
        </aside>
        <div className="thermal-visual">
          <ThermalPlot model={graph} description="直接路径与经 CO 分步的盖斯定律示意图。两路径共有起始态和终态。"
            timeline={timeline} />
          <dl className="thermal-states">
            {calculation.states.map(({ label, coordinate }) => <div key={coordinate}>
              <dt>{graph.axisLabels[coordinate * 2]}</dt>
              <dd>{label}</dd>
            </div>)}
          </dl>
          <p className="thermal-note">298.15 K、标准压力 1 bar。能量层级由标准生成焓计算。层级之间的连线用来标识热化学路径，没有动力学、活化能或实际机理含义。</p>
        </div>
      </div>
      <div className="thermal-layout thermal-details">
        <article className="thermal-card">
          <h3>从分步方程式求总反应焓</h3>
          <ol>
            {calculation.steps.map((step) => <li key={step.text}><span>{step.text}</span></li>)}
          </ol>
          <p>{calculation.direct.text}</p>
          <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
            {revealed ? '隐藏焓变答案' : '揭示焓变答案'}
          </button>
          {revealed && <p className="thermal-result">
            ΔH° = ({heat(calculation.steps[0].delta)}) + ({heat(calculation.steps[1].delta)}) = {heat(calculation.direct.delta)} kJ（按所写方程式）
          </p>}
        </article>
        <article className="thermal-card">
          <h3>课堂操作</h3>
          <ol>
            <li>比较两条路径始末组成，找出分步式中相互抵消的 CO。</li>
            <li>先预测整式倍数或方向改变后的焓变，再揭示反应焓。</li>
            <li>用数据复算 ΔH°，说明为什么分步与直接路径总值相同。</li>
          </ol>
        </article>
      </div>
      <details className="thermal-sources">
        <summary>标准生成焓与不确定度</summary>
        <p>ΔfH° 是标准生成焓，f 表示生成，° 表示标准态。这里是在指定温度下，由标准态单质生成 1 mol 物质的焓变。</p>
        <table className="thermal-table">
          <thead><tr><th scope="col">物质与物态</th><th scope="col">ΔfH°（kJ/mol）</th></tr></thead>
          <tbody>{formationData.map(({ id, formula, enthalpy, uncertainty }) => <tr key={id}>
            <th scope="row">{formula}</th>
            <td>{heat(enthalpy)}{uncertainty === null ? '（标准态单质约定）' : ' ± ' + uncertainty}</td>
          </tr>)}</tbody>
        </table>
        <p>输入的两个 CODATA 不确定度各自列出，分步差值仅给中心值，未估算输入量的相关性。</p>
      </details>
      <Sources entries={enthalpySources} />
    </>
  )
}

function CatalysisWorkbench() {
  const [delta, setDelta] = useState<number>(catalysisDefaults.delta)
  const [addedBarrier, setAddedBarrier] = useState<number>(catalysisDefaults.addedBarrier)
  const [path, setPath] = useState<CatalysisPath>('catalyzed')
  const [revealed, setRevealed] = useState(false)
  const [timeline] = useState(() => new SimulationTimeline(8000))
  const calculation = useMemo(() => makeCatalysisModel(delta, addedBarrier), [delta, addedBarrier])
  const graph = useMemo<ThermalPlotModel>(() => ({
    routes: [
      { title: '无催化路径', color: directColor, dash: [6, 5], sample: (progress) => catalysisSample(calculation, 'uncatalyzed', progress) },
      { title: '有催化路径', color: stagedColor, dash: [], sample: (progress) => catalysisSample(calculation, 'catalyzed', progress) },
    ],
    active: path === 'uncatalyzed' ? 0 : 1,
    landmarks: [catalysisSample(calculation, path, 0), catalysisSample(calculation, path, 1)],
    axisLabels: ['反应物', '峰位', '生成物'],
    energyLabel: '相对能量（示意 kJ/mol）',
    maximum: 180, minimum: -100,
  }), [calculation, path])
  function reset() {
    setDelta(catalysisDefaults.delta)
    setAddedBarrier(catalysisDefaults.addedBarrier)
    setPath('catalyzed')
    setRevealed(false)
    timeline.reset()
  }
  function exportCurves() {
    saveCsv([
      ['示意反应坐标（无量纲）', '无催化示意能量（kJ/mol）', '有催化示意能量（kJ/mol）'],
      ...Array.from({ length: 101 }, (_, index) => {
        const coordinate = index / 100
        return [coordinate, catalysisSample(calculation, 'uncatalyzed', coordinate).energy.toFixed(3),
          catalysisSample(calculation, 'catalyzed', coordinate).energy.toFixed(3)]
      }),
    ], 'catalysis-illustration')
  }
  return (
    <>
      <div className="thermal-layout">
        <aside className="thermal-card thermal-settings" aria-label="催化模型参数">
          <h3>单峰教学模型</h3>
          <label className="thermal-control">两终态的能量差 · {heat(delta)} kJ/mol
            <input type="range" min={-80} max={80} value={delta}
              onChange={(event) => { setDelta(Number(event.target.value)); setRevealed(false) }} />
          </label>
          <label className="thermal-control">催化峰高于较高终态 · {addedBarrier} kJ/mol
            <input type="range" min={15} max={75} value={addedBarrier}
              onChange={(event) => { setAddedBarrier(Number(event.target.value)); setRevealed(false) }} />
          </label>
          <div className="thermal-choices" aria-label="观察哪条路径">
            <button type="button" aria-pressed={path === 'uncatalyzed'} onClick={() => setPath('uncatalyzed')}>观察无催化路径</button>
            <button type="button" aria-pressed={path === 'catalyzed'} onClick={() => setPath('catalyzed')}>观察有催化路径</button>
          </div>
          <div className="thermal-choices">
            <button type="button" onClick={() => { timeline.pause(); timeline.seek(.5) }}>查看峰位</button>
            <button type="button" onClick={reset}>恢复参数</button>
          </div>
          <button type="button" onClick={exportCurves}>导出示意曲线 CSV</button>
        </aside>
        <div className="thermal-visual">
          <ThermalPlot model={graph} description="同一反应的两条单峰教学示意曲线。同样的反应物和生成物相对能量，有催化路径峰值较低。"
            timeline={timeline} />
          <p className="thermal-note">曲线和峰值由滑块设定，不对应具体物质、温度或实验速率。横轴是无量纲的反应坐标，进度控制用于读图。</p>
        </div>
      </div>
      <div className="thermal-layout thermal-details">
        <article className="thermal-card">
          <h3>示意反应物 ⇌ 示意生成物</h3>
          <p>两条路径共用端点。固定温度下，催化剂不改变这个反应的平衡常数。</p>
          <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
            {revealed ? '隐藏活化能读数' : '揭示活化能读数'}
          </button>
          {revealed && <table className="thermal-table">
            <thead><tr><th scope="col">路径</th><th scope="col">正向（kJ/mol）</th><th scope="col">逆向（kJ/mol）</th></tr></thead>
            <tbody>{(['uncatalyzed', 'catalyzed'] as const).map((id) => <tr key={id}>
              <th scope="row">{id === 'uncatalyzed' ? '无催化' : '有催化'}</th>
              <td>{calculation.barriers[id].forward}</td>
              <td>{calculation.barriers[id].reverse}</td>
            </tr>)}</tbody>
          </table>}
        </article>
        <article className="thermal-card">
          <h3>课堂操作</h3>
          <ol>
            <li>先改变催化峰位，观察曲线两端，预测正逆向活化能变化。</li>
            <li>把两终态能量差调成正或负，比较有无催化的能量图。</li>
            <li>揭示读数，用峰值减去对应端点解释正、逆向活化能。</li>
          </ol>
        </article>
      </div>
      <Sources entries={[catalysisSource]} />
    </>
  )
}

export default function ThermalWorkbench() {
  const [mode, setMode] = useState<'hess' | 'catalysis'>('hess')
  return (
    <section className="thermal-workbench" aria-label="热化学工作台">
      <header className="thermal-heading">
        <h2>热化学</h2>
        <div className="thermal-choices" aria-label="热化学模型">
          <button type="button" aria-pressed={mode === 'hess'} onClick={() => setMode('hess')}>盖斯定律路径</button>
          <button type="button" aria-pressed={mode === 'catalysis'} onClick={() => setMode('catalysis')}>催化与活化能</button>
        </div>
      </header>
      {mode === 'hess' ? <HessWorkbench /> : <CatalysisWorkbench />}
    </section>
  )
}
