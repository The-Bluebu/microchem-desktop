import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { equationText } from '../../ui/equationText'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { drawPathway } from './organicPathwayDrawing'
import { atomLedger, atomTally, mappingCsv, pathways, trackedAtoms, type PathwayId, type TrackedAtom } from './organicPathwayModel'
import './organic-pathways.css'

const steps = 1000
const lessonBoundary = '两侧是独立支路，中间画面用来核对相同原子在两个端点的位置。虚线和移动轨迹为对照示意，不表示基元过程、过渡态或时间。'
const trackedNames: Record<TrackedAtom, string> = { C2: '原来的溴取代碳', C3: '相邻碳', Br: '溴原子', O: '外来含氧物种的氧', H31: 'C3 上被标记的氢' }
const chargeLabel = (charge: number) => charge === -1 ? '−1' : String(charge)
const adjacencyLabel = (values: ReturnType<typeof atomLedger>['before']) => values.length
  ? values.map(({ neighbor, order }) => `${neighbor}（${order}）`).join('、') : '无相邻原子'

function PathPanel({ id, selected, progress, canvas }: {
  id: PathwayId; selected: TrackedAtom; progress: number; canvas: RefObject<HTMLCanvasElement | null>
}) {
  const path = pathways[id]
  const first = atomTally(path.start.atoms)
  const last = atomTally(path.end.atoms)
  const ledger = atomLedger(path, selected)
  const pointName = progress === 0 ? `反应物 · ${path.before}` : progress === 1 ? `生成物 · ${path.after}` : '端点之间的对应示意'
  return <article className="organic-pathway-panel" aria-label={path.title}>
    <div className="organic-pathway-heading">
      <h3>{path.title}</h3>
      <p>{equationText(path.record)}</p>
    </div>
    <figure className="organic-pathway-figure">
      <canvas ref={canvas} width={432} height={228} role="img" aria-label={`${path.title}稳定原子标记的净键变化图`} />
      <figcaption>{pointName}</figcaption>
    </figure>
    <table className="organic-pathway-table" aria-label={`${path.title}净键变化`}>
      <thead><tr><th scope="col">原子对</th><th scope="col">初态键级</th><th scope="col">末态键级</th></tr></thead>
      <tbody>{path.changes.map(({ a, b, from, to }) => <tr key={`${a}/${b}`} data-tracked={a === selected || b === selected}>
        <th scope="row">{a}—{b}</th><td>{from}</td><td>{to}</td>
      </tr>)}</tbody>
    </table>
    <dl className="organic-pathway-readout" aria-label={`${path.title}所选原子的邻接`}>
      <div><dt>{selected} 初态邻接</dt><dd>{adjacencyLabel(ledger.before)}</dd></div>
      <div><dt>{selected} 末态邻接</dt><dd>{adjacencyLabel(ledger.after)}</dd></div>
      <div><dt>{selected} 端点形式电荷</dt><dd>{chargeLabel(ledger.chargeBefore)} → {chargeLabel(ledger.chargeAfter)}</dd></div>
    </dl>
    <details className="chemistry-chart-diagnostics">
      <summary>原子总量、电荷与立体构型</summary>
      <p>{Object.entries(first.elements).map(([element, count]) => `${element} ${count} → ${last.elements[element as keyof typeof last.elements]}`).join(' · ')}。总电荷 {chargeLabel(first.charge)} → {chargeLabel(last.charge)}。</p>
      <p>{path.stereo}</p>
      {path.record.limitations?.map((description) => <p key={description}>{description}</p>)}
      {path.record.sources?.map((item) => <p key={item.id}>{item.locator}。 <a href={item.url} rel="noreferrer" target="_blank">{item.title}</a></p>)}
    </details>
  </article>
}

export default function OrganicPathwaysWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => readCheckpoint('organicPathways', checkpoint))
  const [selectedAtom, selectAtom] = useState<TrackedAtom>(initial?.selectedAtom ?? 'C2')
  const [prediction, setPrediction] = useState(initial?.prediction ?? 'none')
  const [revealed, setRevealed] = useState(initial?.revealed ?? false)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(8500)
    clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [progress, setProgress] = useState(timeline.snapshot.progress)
  const [playing, setPlaying] = useState(false)
  const substitution = useRef<HTMLCanvasElement>(null)
  const elimination = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvases = { substitution: substitution.current, elimination: elimination.current }
    const draw = (value: number) => {
      if (canvases.substitution) drawPathway(canvases.substitution, 'substitution', selectedAtom, value)
      if (canvases.elimination) drawPathway(canvases.elimination, 'elimination', selectedAtom, value)
    }
    let previous = -Infinity
    const unsubscribe = timeline.subscribe(({ progress: value, playing: active }) => {
      draw(value)
      const timestamp = performance.now()
      if (!active || timestamp - previous >= 65) {
        previous = timestamp
        setProgress(value)
        setPlaying(active)
      }
    })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => draw(timeline.snapshot.progress))
    if (canvases.substitution) observer?.observe(canvases.substitution)
    if (canvases.elimination) observer?.observe(canvases.elimination)
    return () => { unsubscribe(); observer?.disconnect() }
  }, [selectedAtom, timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  function seek(value: number) {
    timeline.pause()
    timeline.seek(value)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart organic-pathways-workbench" aria-label="卤代烃取代与消去工作台">
    <header className="chemistry-chart-header">
      <div><h2>卤代烃取代与消去</h2><p>两条支路从同一个碳骨架出发。选择原子，核对它在两侧的邻接关系。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ selectedAtom, prediction, revealed }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([mappingCsv()], { type: 'text/csv;charset=utf-8' }),
          'microchem-organic-pathway-atom-mapping.csv')}>导出原子映射 CSV</button>
      </div>
    </header>

    <div className="organic-pathway-controls">
      <div className="chemistry-chart-choices" role="group" aria-label="选择要追踪的原子">
        {trackedAtoms.map((id) => <button type="button" key={id} aria-pressed={id === selectedAtom} onClick={() => selectAtom(id)}>{id}</button>)}
        <span>{trackedNames[selectedAtom]}</span>
      </div>
      <label className="chemistry-chart-position">
        <span>对照进度 · {Math.round(progress * 100)}%</span>
        <input type="range" aria-label="两条支路对照进度" aria-valuetext={Math.round(progress * 100) + '%'} min={0} max={steps} step={1}
          value={Math.round(progress * steps)} onChange={(event) => seek(event.currentTarget.valueAsNumber / steps)} />
      </label>
      <div className="chemistry-chart-choices" role="group" aria-label="对照播放">
        <button type="button" onClick={() => seek(0)}>初态</button>
        <button type="button" onClick={() => playing ? timeline.pause() : timeline.play()}>{playing ? '暂停对照' : '播放对照'}</button>
        <button type="button" onClick={() => seek(timeline.snapshot.progress + .025)} disabled={progress >= 1}>单步</button>
        <button type="button" onClick={() => seek(1)}>末态</button>
      </div>
    </div>
    <p className="chemistry-chart-boundary">{lessonBoundary} 图中省略未参与变化的部分氢原子，所有原子均纳入守恒和导出。键级 0 表示端点无此键。</p>
    <div className="organic-pathway-comparison">
      <PathPanel id="substitution" selected={selectedAtom} progress={progress} canvas={substitution} />
      <PathPanel id="elimination" selected={selectedAtom} progress={progress} canvas={elimination} />
    </div>
    <div className="organic-pathway-controls">
      <h3>先预测，再核对</h3>
      <div className="chemistry-chart-choices">
        <label>哪条支路在原碳骨架形成新的 C—O 键
          <select value={prediction} onChange={(event) => {
            setPrediction(event.currentTarget.value as typeof prediction)
            setRevealed(false)
          }}>
            <option value="none">尚未选择</option><option value="substitution">取代</option><option value="elimination">消去</option>
          </select>
        </label>
        <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>{revealed ? '收起解释' : '显示解释'}</button>
      </div>
      {revealed && <p role="status">取代支路在原骨架形成 C2—O。消去支路保留原骨架上的碳，并将 C2—C3 单键改为双键。H31 改与乙氧基物种的氧连接。</p>}
    </div>
  </section>
}
