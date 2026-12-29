import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  defaultFlowSettings, flowBoundary, flowControlKeys, flowControls, flowElements, flowPositions, flowSources,
  flowStreamLabels, flowStreams, industrialFlowCheckpointSchema, industrialFlowCsv, prepareIndustrialFlow,
  type FlowElement, type FlowSettings,
} from './industrialMaterialFlowModel'
import './industrial-material-flow.css'

const format = formatPlotValue
const labels: Record<FlowElement, string> = { Na: '钠 Na', Cl: '氯 Cl', Si: '硅 Si', H: '氢 H', O: '氧 O' }

function percentage(value: number | null) {
  return value === null ? '—' : format(value) + '%'
}

export default function IndustrialMaterialFlowWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState(() => {
    if (!checkpoint) return defaultFlowSettings
    if (checkpoint.modelId !== 'industrialMaterialFlow' || checkpoint.modelRevision !== 1) {
      throw new Error('无法恢复岩盐提纯课件。')
    }
    return industrialFlowCheckpointSchema.parse(checkpoint.parameters)
  })
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(12_500)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const model = useMemo(() => prepareIndustrialFlow(settings), [settings])
  const state = model.sample(progress)
  const comparison = useMemo(() => ([
    { label: '经过除杂', point: prepareIndustrialFlow({ ...settings, bypass: false }).sample(1) },
    { label: '绕过除杂', point: prepareIndustrialFlow({ ...settings, bypass: true }).sample(1) },
  ]), [settings])
  const { element } = settings

  useEffect(() => {
    const unsubscribe = timeline.subscribe(({ progress: position, playing: active }) => {
      setProgress(position)
      setPlaying(active)
    })
    return () => { unsubscribe(); timeline.dispose() }
  }, [timeline])

  function seek(position: number) {
    timeline.pause()
    timeline.seek(position)
  }

  function update(change: Partial<FlowSettings>) {
    timeline.pause()
    setSettings((previous) => ({ ...previous, ...change }))
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="岩盐提纯与元素流向工作台">
    <header className="chemistry-chart-header">
      <div><h2>岩盐提纯与元素流向</h2><p>追踪除杂前后的硅、氯和钠。在同一批进料下比较固体纯度和盐回收率。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ ...settings }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([industrialFlowCsv(settings)], { type: 'text/csv;charset=utf-8' }),
          'microchem-industrial-material-flow.csv')}>导出工艺物流 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="岩盐提纯模型参数">
        <div className="chemistry-chart-choices" role="group" aria-label="选择流程">
          <button type="button" aria-pressed={!settings.bypass} onClick={() => update({ bypass: false })}>经过除杂</button>
          <button type="button" aria-pressed={settings.bypass} onClick={() => update({ bypass: true })}>绕过除杂</button>
        </div>
        {flowControlKeys.map((key) => {
          const { label, unit, ...range } = flowControls[key]
          return <label key={key}>{label}
            <input type="range" aria-label={label} {...range} value={settings[key]}
              disabled={settings.bypass && (key === 'brinePercent' || key === 'capturePercent')}
              onChange={(event) => update({ [key]: event.currentTarget.valueAsNumber })} />
            <output>{format(settings[key])} {unit}</output>
          </label>
        })}
        <label>追踪元素
          <select aria-label="追踪元素" value={element} onChange={(event) => update({ element: event.currentTarget.value as FlowElement })}>
            {flowElements.map((item) => <option key={item} value={item}>{labels[item]}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => { timeline.reset(); setSettings(defaultFlowSettings) }}>恢复模型参数</button>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-choices" aria-label="选择工艺段">
          {['进料点', '配液后', '转槽后', '工艺终点'].map((label, index) =>
            <button key={label} type="button" onClick={() => seek(flowPositions[index]!)}>{label}</button>)}
          <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停流程' : '播放流程'}</button>
        </div>
        <label className="chemistry-chart-position">{state.stage} · {format(100 * progress)}%
          <input type="range" aria-label="工艺计量进度" min={0} max={1000} step={1} value={Math.round(1000 * progress)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="material-flow-bars" aria-label="所选元素在各处的分布">
          {flowStreams.map((stream) => {
            const amount = state.elementByStream[stream][element]
            const fraction = state.incoming[element] > 0 ? amount / state.incoming[element] : 0
            return <div className="material-flow-bar" key={stream}>
              <strong>{flowStreamLabels[stream]}</strong>
              <span className="material-flow-meter" aria-hidden="true"><span style={{ width: 100 * fraction + '%' }} /></span>
              <span>{format(amount)} mmol {element} 原子</span>
            </div>
          })}
        </div>
        <div className="material-flow-table">
          <table aria-label="工艺物料账目">
            <thead><tr><th scope="col">物料位置</th><th scope="col">NaCl (g)</th><th scope="col">SiO₂ (g)</th><th scope="col">水 (g)</th></tr></thead>
            <tbody>{flowStreams.map((stream) => {
              const materials = state.streams[stream]
              return <tr key={stream}><th scope="row">{flowStreamLabels[stream]}</th>
                <td>{format(materials.saltG)}</td><td>{format(materials.sandG)}</td><td>{format(materials.waterG)}</td>
              </tr>
            })}</tbody>
          </table>
        </div>
        <p>原浆已溶 NaCl {format(state.dissolverSalt)} g，新结晶 NaCl {format(state.crystalsG)} g。</p>
        <div className="material-flow-table">
          <table aria-label="相同进料的两种路线终点">
            <thead><tr><th scope="col">路线终点</th><th scope="col">干固体 NaCl 分数</th><th scope="col">NaCl 回收率</th></tr></thead>
            <tbody>{comparison.map(({ label, point }) => <tr key={label}>
              <th scope="row">{label}</th><td>{percentage(point.purityPercent)}</td><td>{percentage(point.recoveryPercent)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p>纯度按同时收集槽中全部固形物计算。回收率按固形物 NaCl 与进料 NaCl 之比计算。</p>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics"><summary>守恒、模型边界与出处</summary>
      <p>元素余差（mmol 原子）：{flowElements.map((entry) => entry + ' ' +
        format(Math.abs(state.residual[entry]) < 1e-9 ? 0 : state.residual[entry])).join('，')}。</p>
      <p>分离残渣含其截留的卤水。未转移进结晶槽的溶解盐仍计入残渣。槽中新结晶的 NaCl 与携入的干固体分开计算。</p>
      <p>{flowBoundary}</p>
      {flowSources.map(({ title, url, locator }) => <p key={url}>{locator}。 <a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
    </details>
  </section>
}
