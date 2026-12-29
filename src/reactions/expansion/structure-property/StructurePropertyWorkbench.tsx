import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  defaultStructurePropertySettings, exportPolarityEvidence, moleculeIds, polarityCorrectAnswer, polarityMolecules,
  projectVector, structurePropertyCheckpointSchema, vectorBoundary, vectorConceptSource, vectorConstruction, type StructurePropertySettings,
} from './structurePropertyModel'
import { drawPolarityDiagram } from './polarityDiagram'
import './structure-property.css'

const format = (value: number) => Math.abs(value) < 1e-10 ? '0' : formatPlotValue(value)
const predictions = [
  ['cancels', '完整结构中的矢量相消'],
  ['polar', '完整结构中的矢量有剩余'],
] as const

export default function StructurePropertyWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState<StructurePropertySettings>(() => {
    if (!checkpoint) return defaultStructurePropertySettings
    if (checkpoint.modelId !== 'structureProperty' || checkpoint.modelRevision !== 1) {
      throw new RangeError('课件中的偶极模型版本不兼容。')
    }
    return structurePropertyCheckpointSchema.parse(checkpoint.parameters)
  })
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(6200)
    if (checkpoint) clock.seek(checkpoint.progress)
    return clock
  })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const moleculePanel = useRef<HTMLCanvasElement>(null)
  const sumPanel = useRef<HTMLCanvasElement>(null)
  const { molecule, prediction, revealed, yaw } = settings
  const shape = polarityMolecules[molecule]
  const construction = vectorConstruction(molecule, snapshot.progress)
  const projection = projectVector(construction.total, yaw)
  const complete = polarityCorrectAnswer(molecule)

  useEffect(() => {
    const panels = [moleculePanel.current, sumPanel.current] as const
    const draw = (position: number) => panels.forEach((canvas, index) => {
      if (canvas) drawPolarityDiagram(canvas, molecule, yaw, position, index === 1)
    })
    let last = -Infinity
    const unsubscribe = timeline.subscribe((state) => {
      draw(state.progress)
      const now = performance.now()
      if (!state.playing || now - last >= 55) {
        last = now
        setSnapshot(state)
      }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    panels.forEach((canvas) => { if (canvas) observer?.observe(canvas) })
    return () => { unsubscribe(); observer?.disconnect() }
  }, [timeline, molecule, yaw])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(position: number) {
    timeline.pause()
    timeline.seek(position)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart structure-property" aria-label="结构、性质与证据工作台">
    <header className="chemistry-chart-header">
      <div><h2>结构、性质与证据</h2><p>先判断完整分子的键偶极是否相消，再用独立气相数据检验结论。</p></div>
      <div className="chemistry-chart-choices polarity-controls">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(settings, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([exportPolarityEvidence(molecule, timeline.snapshot.progress)],
          { type: 'text/csv;charset=utf-8' }), 'microchem-polarity-evidence.csv')}>导出偶极与证据 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls polarity-controls" aria-label="偶极模型与预测">
        <div className="chemistry-chart-choices" role="group" aria-label="选择分子">
          {moleculeIds.map((id) => <button type="button" key={id} aria-pressed={molecule === id} onClick={() => {
            setSettings({ ...settings, molecule: id, prediction: 'unset', revealed: false })
            seek(0)
          }}>{polarityMolecules[id].title}</button>)}
        </div>
        <p>{shape.geometry}</p>
        <div className="polarity-predictions" role="group" aria-label="预测完整分子">
          {predictions.map(([id, title]) => <button type="button" key={id} aria-pressed={prediction === id}
            onClick={() => setSettings({ ...settings, prediction: id, revealed: false })}>{title}</button>)}
        </div>
        <label className="chemistry-chart-position">
          观察方位 {format(yaw)}°
          <input type="range" min={0} max={180} step={1} value={yaw} aria-label="观察方位"
            onChange={(event) => setSettings({ ...settings, yaw: event.currentTarget.valueAsNumber })} />
        </label>
        <button type="button" onClick={() => setSettings({ ...settings, yaw: 0 })}>恢复正视</button>
      </aside>

      <article className="chemistry-chart-main">
        <div className="polarity-diagrams">
          <figure>
            <figcaption>分子几何与已纳入的键箭头</figcaption>
            <canvas ref={moleculePanel} role="img" aria-label="分子几何与键偶极箭头" />
          </figure>
          <figure>
            <figcaption>首尾相接的矢量和</figcaption>
            <canvas ref={sumPanel} role="img" aria-label="首尾相接法与合成箭头" />
          </figure>
        </div>
        <label className="chemistry-chart-position">
          矢量构造进度
          <input type="range" min={0} max={100} step={1} aria-label="矢量构造进度"
            value={Math.round(snapshot.progress * 100)} onChange={(event) => seek(event.currentTarget.valueAsNumber / 100)} />
          <output>{Math.round(snapshot.progress * 100)}%</output>
        </label>
        <div className="chemistry-chart-choices polarity-controls">
          <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>
            {snapshot.playing ? '暂停矢量构造' : '播放矢量构造'}
          </button>
          <button type="button" onClick={() => seek(1)}>完成矢量构造</button>
          <button type="button" aria-expanded={revealed} disabled={prediction === 'unset' || snapshot.progress < 1}
            onClick={() => setSettings({ ...settings, revealed: !revealed })}>
            {revealed ? '收起气相证据' : '核对气相证据'}
          </button>
        </div>
        <dl className="chemistry-chart-point" aria-label="矢量计算读数">
          <div><dt>三维合成量（相对量）</dt><dd>{format(construction.magnitude)}</dd></div>
          <div><dt>屏幕投影（相对量）</dt><dd>({projection.map(format).join('，')})</dd></div>
        </dl>
        {construction.magnitude > 0 && Math.hypot(...projection) < 1e-10 &&
          <p>当前方位沿合成矢量观察，屏幕投影重合。旋转视角可重新看到合成箭头。</p>}
        {revealed && <section aria-label="独立气相证据" className="polarity-evidence">
          <p role="status">{prediction === complete ? '你的预测与模型一致。' : '核对你的预测和完整分子中的矢量和。'}</p>
          <p>{shape.conclusion}</p>
          <p>{shape.evidence.kind} · 永久偶极矩 {shape.evidence.dipole} D。{shape.evidence.note}</p>
          <a href={shape.evidence.url} target="_blank" rel="noreferrer">NIST CCCBDB 气相条目</a>
        </section>}
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>构造规则、数值边界与出处</summary>
      <p>{vectorBoundary}</p>
      <p>{vectorConceptSource.locator}。 <a href={vectorConceptSource.url} target="_blank" rel="noreferrer">{vectorConceptSource.title}</a></p>
      <table className="polarity-components" aria-label="当前纳入的键矢量">
        <thead><tr><th scope="col">键</th><th scope="col">比例</th><th scope="col">三维分量（相对量）</th></tr></thead>
        <tbody>{construction.segments.map(({ label, contribution, vector }) => <tr key={label}>
          <th scope="row">{label}</th><td>{format(contribution * 100)}%</td><td>({vector.map(format).join('，')})</td>
        </tr>)}</tbody>
      </table>
    </details>
  </section>
}
