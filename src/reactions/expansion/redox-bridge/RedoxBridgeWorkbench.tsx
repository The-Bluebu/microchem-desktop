import { useExperimentTimeline } from '../experimentRuntime'
import { bridgeStage } from '../experimentPositions'
import { useEffect, useMemo, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { termText } from '../../ui/equationText'
import type { CheckpointProps } from '../experimentCheckpoint'
import { FreeHalfReactionPractice } from './FreeHalfReactionPractice'
import {
  bridgeEquation, initialRedoxBridge, planRedoxBridge, redoxBridgeBoundary, redoxBridgeCases,
  redoxBridgeCheckpointSchema, redoxBridgeCsv, redoxBridgeExamples, redoxBridgeModelId, redoxFactorLimit,
  type RedoxBridgeInput,
} from './redoxBridgeModel'
import './redox-bridge.css'

const steps = [
  { title: '比较氧化数', progress: 0 },
  { title: '看倍乘半式', progress: .45 },
  { title: '核对电子相消', progress: 1 },
] as const

const factors = [
  { key: 'oxidationFactor', label: '氧化半反应倍数' },
  { key: 'reductionFactor', label: '还原半反应倍数' },
] as const

function signed(number: number) {
  if (number < 0) return '−' + Math.abs(number)
  return number > 0 ? '+' + number : '0'
}

type TrackedHalf = ReturnType<typeof planRedoxBridge>['oxidation']

function BridgeLine({ mode, half }: { mode: 'oxidation' | 'reduction'; half: TrackedHalf }) {
  const title = mode === 'oxidation' ? '氧化线' : '还原线'
  return <article className="redox-bridge-line" data-mode={mode} aria-label={title}>
    <h3>{title} · {half.element}</h3>
    <div className="redox-bridge-line-flow">
      <div><span>{termText(half.from)}</span><strong>{signed(half.initial)}</strong></div>
      <span className="redox-bridge-arrow" aria-hidden="true">⟶</span>
      <div><span>{termText(half.to)}</span><strong>{signed(half.final)}</strong></div>
    </div>
    <p>每个 {half.element} 的形式氧化数变化 {signed(half.final - half.initial)}。
      每份半反应有 {half.atomCount} 个 {half.element}，计{mode === 'oxidation' ? '失' : '得'} {half.electrons} e⁻。</p>
  </article>
}

export default function RedoxBridgeWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [input, setInput] = useState<RedoxBridgeInput>(() => {
    if (!checkpoint) return initialRedoxBridge
    if (checkpoint.modelId !== redoxBridgeModelId || checkpoint.modelRevision !== 1) {
      throw new RangeError('当前版本无法恢复此双线桥课件修订。')
    }
    return redoxBridgeCheckpointSchema.parse(checkpoint.parameters)
  })
  const [track] = useState(() => {
    const timeline = new SimulationTimeline(7800)
    timeline.seek(checkpoint?.halfReactions ? 0 : checkpoint?.progress ?? 0)
    return timeline
  })
  const [snapshot, setSnapshot] = useState(track.snapshot)
  const [freeMode, setFreeMode] = useState(() => Boolean(checkpoint?.halfReactions))
  const plan = useMemo(() => planRedoxBridge(input), [input])
  const stage = bridgeStage(snapshot.progress)
  const progress = Math.round(snapshot.progress * 1000)
  const { lesson } = plan

  useEffect(() => {
    const unsubscribe = track.subscribe(setSnapshot)
    return () => { unsubscribe(); track.dispose() }
  }, [track])

  function seek(position: number) {
    track.pause()
    track.seek(position)
  }

  useExperimentTimeline(track, !freeMode)
  return <section className="chemistry-chart redox-bridge" aria-label="氧化还原双线桥工作台">
    <header className="chemistry-chart-header">
      <h2>氧化还原双线桥</h2>
      <div className="chemistry-chart-choices" role="group" aria-label="双线桥工作模式">
        <button type="button" aria-pressed={!freeMode} onClick={() => setFreeMode(false)}>例题演示</button>
        <button type="button" aria-pressed={freeMode} onClick={() => { track.pause(); setFreeMode(true) }}>自由输入</button>
      </div>
      {!freeMode && <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          track.pause()
          onSave(input, track.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob(['\uFEFF', redoxBridgeCsv(input)],
          { type: 'text/csv;charset=utf-8' }), 'microchem-redox-bridge.csv')}>导出半反应与电子账 CSV</button>
      </div>}
    </header>
    <div hidden={!freeMode}>
      <FreeHalfReactionPractice example={{ first: bridgeEquation(plan.oxidation.reaction), second: bridgeEquation(plan.reduction.reaction) }}
        saved={checkpoint?.halfReactions} checked={checkpoint?.progress === 1}
        onSave={onSave && ((draft, checked) => onSave(input, checked, draft))} />
    </div>
    <div className="chemistry-chart-layout" hidden={freeMode}>
      <aside className="chemistry-chart-controls redox-bridge-controls" aria-label="双线桥案例和配平参数">
        <label>选择双线桥案例
          <select aria-label="选择双线桥案例" value={input.example} onChange={(event) => {
            const example = redoxBridgeCheckpointSchema.shape.example.parse(event.currentTarget.value)
            track.reset()
            setInput({ ...initialRedoxBridge, example })
          }}>
            {redoxBridgeCases.map((example) => <option key={example} value={example}>{redoxBridgeExamples[example].title}</option>)}
          </select>
        </label>
        {factors.map(({ key, label }) => <label key={key}>{label}
          <input aria-label={label} type="range" min={1} max={redoxFactorLimit} step={1} value={input[key]}
            onChange={(event) => {
              track.pause()
              const value = event.currentTarget.valueAsNumber
              setInput((prior) => ({ ...prior, [key]: value }))
            }} />
          <output>×{input[key]}</output>
        </label>)}
        <button type="button" onClick={() => {
          seek(1)
          setInput({ ...input, ...plan.minimalFactors })
        }}>应用最简倍数</button>
        <button type="button" onClick={() => {
          track.reset()
          setInput({ ...initialRedoxBridge, example: input.example })
        }}>恢复单份半式</button>
      </aside>
      <article className="chemistry-chart-main">
        <div className="chemistry-chart-choices" role="group" aria-label="双线桥演示步骤">
          {steps.map(({ title, progress: position }, index) => <button key={title} type="button" aria-pressed={stage === index}
            onClick={() => seek(position)}>{title}</button>)}
          <button type="button" onClick={() => snapshot.playing ? track.pause() : track.play()}>
            {snapshot.playing ? '暂停演示' : '播放演示'}
          </button>
        </div>
        <label className="chemistry-chart-position">演示进度 {Math.round(progress / 10)}%
          <input aria-label="双线桥演示进度" type="range" min={0} max={1000} step={1} value={progress}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>

        <section className="redox-bridge-card" aria-label="同一元素的前后氧化数" data-current={stage === 0}>
          <div className="redox-bridge-lines">
            <BridgeLine mode="oxidation" half={plan.oxidation} />
            <BridgeLine mode="reduction" half={plan.reduction} />
          </div>
          {input.example === 'acid-permanganate' && <p className="chemistry-chart-boundary">
            MnO₄⁻ 中 O 的指定形式氧化数为 −2。四个 O 与一个 Mn 的形式氧化数之和为 −1，推出 Mn 为 +7。
          </p>}
        </section>

        <section className="redox-bridge-card" aria-label="倍乘半反应" data-current={stage === 1}>
          <h3>倍乘后的半反应</h3>
          <dl className="redox-bridge-equations">
            <div><dt>氧化</dt><dd>{bridgeEquation(plan.scaledOxidation)}</dd></div>
            <div><dt>还原</dt><dd>{bridgeEquation(plan.scaledReduction)}</dd></div>
          </dl>
        </section>

        <section className="redox-bridge-card" aria-label="电子相消与净离子式" data-current={stage === 2}>
          <h3>形式电子账</h3>
          <p>还原剂侧 {plan.oxidation.from.formula} ⟶ 氧化剂侧 {plan.reduction.from.formula}</p>
          <dl className="chemistry-chart-point" aria-label="双线桥电子数">
            <div><dt>氧化侧失电子数</dt><dd>{plan.donated} e⁻</dd></div>
            <div><dt>还原侧得电子数</dt><dd>{plan.accepted} e⁻</dd></div>
            <div><dt>失电子数 − 得电子数</dt><dd>{signed(plan.residual)} e⁻</dd></div>
          </dl>
          {plan.net ? <>
            <p role="status" aria-label="配平核对">电子完全相消。原子和电荷守恒。</p>
            <dl className="redox-bridge-equations">
              <div><dt>当前净离子式</dt><dd>{bridgeEquation(plan.net)}</dd></div>
              <div><dt>最简净离子式</dt><dd>{plan.smallestNet && bridgeEquation(plan.smallestNet)}</dd></div>
            </dl>
          </> : <p className="chemistry-chart-warning" role="status" aria-label="配平核对">
            电子无法完全相消。{plan.residual > 0 ? '氧化侧失电子较多。' : '还原侧得电子较多。'}请调整两条半式的倍数。
          </p>}
        </section>
      </article>
    </div>
    <details className="chemistry-chart-diagnostics" hidden={freeMode}><summary>适用条件、模型边界与出处</summary>
      {lesson.record.conditions?.map((condition) => <p key={condition}>{condition}</p>)}
      <p>{redoxBridgeBoundary}</p>
      {lesson.record.limitations?.map((limit) => <p key={limit}>{limit}</p>)}
      <ul>{lesson.sources.map(({ id, title, url, locator }) => <li key={id}>
        {locator && locator + '。'}{url ? <a href={url} target="_blank" rel="noreferrer">{title}</a> : title}
      </li>)}</ul>
    </details>
  </section>
}
