import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import type { EvidenceRef } from '../../core'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  completedUnits, condensationCases, condensationOptions, condensationState, defaultPolymerInput, polymerCsv, polymerLimits,
  vinylEvidence, vinylMonomers, vinylOptions, vinylState, type PolymerInput,
} from './polymerModel'
import './polymer-model.css'

const steps = 1000
type Prediction = 'none' | 'equal' | 'minus-one' | 'twice-minus-one'

function Ledger({ label, entries }: { label: string; entries: ReadonlyArray<readonly [string, number | string]> }) {
  return <dl className="chemistry-chart-point" aria-label={label}>
    {entries.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
  </dl>
}

function ChainStrip({ name, items, position }: { name: string; items: string[]; position: number }) {
  return <div className="polymer-chain" role="img" aria-label={name}>
    {items.map((item, index) => {
      const joined = position >= index + 1 - 1e-9
      const arrival = Math.min(1, Math.max(0, position - index))
      return <div key={index} className="polymer-unit" data-joined={joined}
        style={{ opacity: arrival, transform: 'translateY(' + (1 - arrival) * 12 + 'px)' }} aria-hidden="true">
        <span className="polymer-unit-number">{index + 1}</span>
        <span>{item}</span>
      </div>
    })}
  </div>
}

function Sources({ entries }: { entries: EvidenceRef[] }) {
  return entries.map(({ id, locator, url, title }) => <p key={id}>{locator}。 <a href={url} target="_blank" rel="noreferrer">{title}</a></p>)
}

export default function PolymerWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => {
    const restored = readCheckpoint('polymerModel', checkpoint)
    if (!restored) return { input: defaultPolymerInput, prediction: 'none' as const, revealed: false }
    const { prediction, revealed, ...input } = restored
    return { input, prediction, revealed }
  })
  const [input, setInput] = useState(initial.input)
  const [prediction, setPrediction] = useState<Prediction>(initial.prediction)
  const [revealed, setRevealed] = useState(initial.revealed)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(9500)
    clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  useEffect(() => {
    const unsubscribe = timeline.subscribe(setSnapshot)
    return () => { unsubscribe() }
  }, [timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  const { vinyl: monomer, condensate, vinylCount, condensationCount } = input
  const vinyl = vinylMonomers[monomer]
  const condensation = condensationCases[condensate]
  const completeChain = useMemo(() => condensationState(condensate, condensationCount, 1), [condensate, condensationCount])
  const stepsLeft = completedUnits(snapshot.progress, vinylCount)
  const stepsRight = completedUnits(snapshot.progress, completeChain.stepLimit)
  const left = useMemo(() => vinylState(monomer, vinylCount, stepsLeft / vinylCount), [monomer, vinylCount, stepsLeft])
  const right = useMemo(() => condensationState(condensate, condensationCount, stepsRight / completeChain.stepLimit),
    [condensate, condensationCount, stepsRight, completeChain.stepLimit])
  const pairedUnits = input.condensate === 'pet' ? '二元醇与二元酸各自的起始份数' : '甘氨酸起始份数'
  const fullFormula = 'H–' + right.chain.map(({ group }) => group).join('–') + (right.rightEnd === '–OH' ? '–H' : '–OH')
  const stage = Math.round(snapshot.progress * steps)
  const stepCount = Math.max(input.vinylCount, right.stepLimit)
  const endingWater = completeChain.water
  const expected = input.condensate === 'pet' ? 'twice-minus-one' : 'minus-one'

  function seek(position: number) {
    timeline.pause()
    timeline.seek(position)
  }

  function changeInput(value: Partial<PolymerInput>) {
    timeline.pause()
    setInput((current) => ({ ...current, ...value }))
    setRevealed(false)
  }

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart" aria-label="加聚与缩聚工作台">
    <header className="chemistry-chart-header">
      <div><h2>加聚与缩聚</h2><p>沿两条链追踪单体、新连接和水，比较重复单元与有限链的区别。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ ...input, prediction, revealed }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([polymerCsv(input)], { type: 'text/csv;charset=utf-8' }),
          'microchem-polymer-accounting.csv')}>导出成链计量 CSV</button>
      </div>
    </header>
    <div className="polymer-controls">
      <label>加聚单体
        <select value={input.vinyl} onChange={(event) => changeInput({ vinyl: event.currentTarget.value as PolymerInput['vinyl'] })}>
          {vinylOptions.map((value) => <option key={value} value={value}>{vinylMonomers[value].name}</option>)}
        </select>
      </label>
      <label>烯类单体起始份数
        <input type="range" aria-label="烯类单体起始份数" {...slider(polymerLimits.vinyl)} value={input.vinylCount}
          onChange={(event) => changeInput({ vinylCount: event.currentTarget.valueAsNumber })} />
        <output>{input.vinylCount}</output>
      </label>
      <label>缩聚示例
        <select value={input.condensate} onChange={(event) => changeInput({ condensate: event.currentTarget.value as PolymerInput['condensate'] })}>
          {condensationOptions.map((value) => <option key={value} value={value}>{condensationCases[value].label}</option>)}
        </select>
      </label>
      <label>{pairedUnits}
        <input type="range" aria-label={pairedUnits} {...slider(polymerLimits.condensation)} value={input.condensationCount}
          onChange={(event) => changeInput({ condensationCount: event.currentTarget.valueAsNumber })} />
        <output>{input.condensationCount}</output>
      </label>
    </div>
    <label className="chemistry-chart-position">
      <span>两链组装进度 · {Math.round(stage / 10)}%</span>
      <input type="range" aria-label="两链组装进度" aria-valuetext={Math.round(stage / 10) + '%'}
        min={0} max={steps} step={1} value={stage} onChange={(event) => seek(event.currentTarget.valueAsNumber / steps)} />
    </label>
    <div className="chemistry-chart-choices" role="group" aria-label="结构播放">
      <button type="button" onClick={() => seek(0)}>初态</button>
      <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>{snapshot.playing ? '暂停组装' : '播放组装'}</button>
      <button type="button" disabled={snapshot.progress >= 1} onClick={() => seek(snapshot.progress + 1 / stepCount)}>推进一格</button>
      <button type="button" onClick={() => seek(1)}>成链终态</button>
    </div>
    <p className="chemistry-chart-boundary">画面按选定结构逐段组装，两侧共用比例尺。进度表达教学顺序，物料只在完成一格后更新。实际速率、分子量分布、成环和立构均在模型范围之外。</p>
    <div className="polymer-comparison">
      <article className="polymer-panel" aria-label="加聚结构与物料">
        <h3>加聚 · {vinyl.product}</h3>
        <p>n {vinyl.structure} → [{vinyl.repeat}]ₙ</p>
        <ChainStrip name={left.units + ' 个烯类单元已并入主链'} position={snapshot.progress * input.vinylCount}
          items={Array.from({ length: input.vinylCount }, () => vinyl.repeat)} />
        <Ledger label="加聚计量" entries={[
          ['已并入单体', left.units], ['游离单体', left.unjoined], ['已转化 C═C', left.doubleBondsConsumed],
          ['单元间新 C—C', left.links], ['模型副产水', 0], ['重复片段总式', left.formula],
        ]} />
        <details className="chemistry-chart-diagnostics">
          <summary>加聚端基与原子余差</summary>
          <p>表中总式是重复片段的合计。片段两端各留一个开放价键，真实端基取决于引发与终止过程。</p>
          <p>若给开放片段两端各补一个 H，形式总式为 {left.hypotheticalHydrogenCapped}。这两个 H 属于独立的端基假设，片段物料表不计它们。</p>
          <p>原子余差 {residualText(left.atomResidual)}。</p>
          <Sources entries={vinylEvidence(input.vinyl)} />
        </details>
      </article>
      <article className="polymer-panel" aria-label="缩聚结构与物料">
        <h3>缩聚 · {condensation.label}</h3>
        <p>起始单体 {condensation.equation}。重复单元 [{condensation.repeat}]。</p>
        <ChainStrip name={right.chain.length + ' 个缩聚单体片段已并入有限链'} position={1 + snapshot.progress * right.stepLimit} items={completeChain.chain.map(({ group }) => group)} />
        <Ledger label="缩聚计量" entries={[
          ['已并入单体', right.chain.length], [condensation.link + '数', right.links], ['生成水分子', right.water],
          ['两端官能团', right.leftEnd + ' / ' + right.rightEnd], ['有限链总式', right.formula],
          ...right.stock.map(({ name, unjoined }) => ['游离' + name, unjoined] as const),
        ]} />
        <details className="chemistry-chart-diagnostics">
          <summary>缩聚端基、净结构与原子余差</summary>
          <p className="polymer-formula">{fullFormula}</p>
          <p>每形成一个{condensation.link}，净式扣除 1 个 H₂O。左端与右端保留的基团均计入有限链总式。</p>
          <p>缩聚侧初态以一个游离分子作为第一段。交替接成长链是示意路径，教材所述逐步聚合还可连接已有的低聚链。</p>
          <p>原子余差 {residualText(right.atomResidual)}。</p>
          <Sources entries={[condensation.source]} />
        </details>
      </article>
    </div>
    <aside className="chemistry-chart-controls" aria-label="聚合教学任务">
      <h3>预测有限链成链后的水量</h3>
      <p>设缩聚侧的起始份数为 n。先预测，再播放至终态，对照水量和两端基团。</p>
      <div className="chemistry-chart-choices">
        <label>预测生成水分子数
          <select value={prediction} onChange={(event) => {
            setPrediction(event.currentTarget.value as Prediction)
            setRevealed(false)
          }}>
            <option value="none">请先选择</option><option value="equal">n</option><option value="minus-one">n − 1</option>
            <option value="twice-minus-one">2n − 1</option>
          </select>
        </label>
        <button type="button" aria-expanded={revealed} disabled={prediction === 'none'} onClick={() => setRevealed(!revealed)}>
          {revealed ? '收起端基核对' : '核对水量与端基'}
        </button>
      </div>
      {revealed && <p role="status">{prediction === expected ? '预测符合计量。' : '用主链连接数复核预测。'} 每两个相邻单体片段之间只需形成一条连接，终态共有 {endingWater} 条连接，净生成 {endingWater} 个水分子。</p>}
    </aside>
  </section>
}

function slider({ min, max }: { min: number; max: number }) {
  return { min, max, step: 1 }
}

function residualText(values: ReturnType<typeof vinylState>['atomResidual']) {
  return Object.entries(values).map(([element, value]) => element + ' ' + value).join(' · ')
}
