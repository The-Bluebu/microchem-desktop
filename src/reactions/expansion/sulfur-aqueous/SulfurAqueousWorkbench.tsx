import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  defaultSulfurAqueousSettings, distributionBoundary, halfReactionSource, oxidationBoundary, oxidationLimits,
  sulfurAqueousCheckpointSchema, sulfurAqueousId, sulfurAqueousTitle, sulfurDistributionAt, sulfurDistributionChart,
  sulfurFormIds, sulfurForms, sulfurIdentitySource, sulfurOxidationAt, sulfurOxidationChart, sulfurOxidationEquation, sulfurPhSamples,
  sulfurPka, sulfurSource, sulfurConstantsNote, type SulfurAqueousSettings,
} from './sulfurAqueousModel'

const finalPhIndex = sulfurPhSamples.length - 1
const defaultPhIndex = sulfurPhSamples.indexOf(4.5)
const format = formatPlotValue
const cases = [
  { id: 'distribution', title: '水相形态分配' },
  { id: 'oxidation', title: '形式电子计数' },
] as const
const oxidationChoices = [
  { id: 'complete', title: '全部 S(IV) 可转化' },
  { id: 'partial', title: '仍有 S(IV) 剩余' },
] as const

function restoredSettings(checkpoint: CheckpointProps['checkpoint']) {
  if (!checkpoint) return defaultSulfurAqueousSettings
  if (checkpoint.modelId !== sulfurAqueousId || checkpoint.modelRevision !== 1) {
    throw new RangeError('当前版本无法恢复此水相硫课件。')
  }
  return sulfurAqueousCheckpointSchema.parse(checkpoint.parameters)
}

export default function SulfurAqueousWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState(() => restoredSettings(checkpoint))
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(9000)
    clock.seek(checkpoint?.progress ?? defaultPhIndex / finalPhIndex)
    return clock
  })
  const [position, setPosition] = useState(timeline.snapshot)
  const surface = useRef<HTMLCanvasElement>(null)
  const lastDrawn = useRef(0)
  const { mode, sulfur, slots, predictedForm, predictedEnd, revealed } = settings
  const isDistribution = mode === 'distribution'
  const endIndex = isDistribution ? finalPhIndex : sulfur
  const index = Math.round(position.progress * endIndex)
  const pH = isDistribution ? sulfurPhSamples[index]! : sulfurPhSamples[defaultPhIndex]!
  const distribution = sulfurDistributionAt(pH)
  const oxidation = sulfurOxidationAt(sulfur, slots, isDistribution ? 0 : index)
  const chart = useMemo(() => isDistribution ? sulfurDistributionChart : sulfurOxidationChart(sulfur, slots), [isDistribution, sulfur, slots])
  const canReveal = isDistribution ? predictedForm !== 'none' : predictedEnd !== 'none'
  const predictedLabel = sulfurForms[sulfurFormIds.findIndex((id) => id === predictedForm)]
  const correctEnd = oxidation.capacity === sulfur ? 'complete' : 'partial'

  useEffect(() => timeline.subscribe((next) => {
    setPosition((previous) => previous.playing === next.playing
      && Math.round(previous.progress * endIndex) === Math.round(next.progress * endIndex) ? previous : next)
  }), [timeline, endIndex])
  useEffect(() => () => timeline.dispose(), [timeline])

  useEffect(() => {
    lastDrawn.current = index
    if (surface.current) drawChemistryChart(surface.current, chart, index)
  }, [chart, index, revealed])

  useEffect(() => {
    const canvas = surface.current
    if (!canvas || !revealed || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => drawChemistryChart(canvas, chart, lastDrawn.current))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [chart, revealed])

  function seek(sample: number) {
    timeline.pause()
    timeline.seek(sample / endIndex)
  }

  function selectMode(next: SulfurAqueousSettings['mode']) {
    if (next === mode) return
    timeline.pause()
    timeline.seek(next === 'distribution' ? defaultPhIndex / finalPhIndex : 0)
    setPosition(timeline.snapshot)
    setSettings((previous) => ({ ...previous, mode: next, predictedForm: 'none', predictedEnd: 'none', revealed: false }))
  }

  function setOxidationInput(key: 'sulfur' | 'slots', value: number) {
    timeline.reset()
    setPosition(timeline.snapshot)
    setSettings((previous) => ({ ...previous, [key]: value, predictedEnd: 'none', revealed: false }))
  }

  function toggleResult() {
    if (revealed) {
      timeline.pause()
      setSettings((previous) => ({ ...previous, predictedForm: 'none', predictedEnd: 'none', revealed: false }))
      return
    }
    if (!isDistribution) seek(endIndex)
    setSettings((previous) => ({ ...previous, revealed: true }))
  }

  useExperimentTimeline(timeline, revealed)
  return <section className="chemistry-chart" aria-label={sulfurAqueousTitle + '工作台'}>
    <header className="chemistry-chart-header">
      <div><h2>{sulfurAqueousTitle}</h2><p>比较同一价态的水相分配，与硫价态改变时的电子账。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(settings, Math.round(timeline.snapshot.progress * endIndex) / endIndex)
        }}>保存实验到课件</button>}
        <button type="button" disabled={!revealed} onClick={() => downloadBlob(
          new Blob([chartCsv(chart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-sulfur-aqueous-' + mode + '.csv',
        )}>导出硫的模型数据 CSV</button>
      </div>
    </header>

    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="模型选择与用于计数的参数">
        <div className="chemistry-chart-choices" role="group" aria-label="选择水相硫模型">
          {cases.map(({ id, title }) => <button key={id} type="button" aria-pressed={mode === id}
            onClick={() => selectMode(id)}>{title}</button>)}
        </div>
        {isDistribution ? <p>三种形态的硫都为 +4 价。SO₂* 合并水相中的中性溶解形态。</p> : <>
          <label>起始 S(IV) 模型数
            <input aria-label="起始 S(IV) 模型数" type="range" {...oxidationLimits.sulfur} step={1} value={sulfur}
              onChange={(event) => setOxidationInput('sulfur', event.currentTarget.valueAsNumber)} />
            <output>{sulfur}</output>
          </label>
          <label>电子受入名额
            <input aria-label="电子受入名额" type="range" {...oxidationLimits.slots} step={1} value={slots}
              onChange={(event) => setOxidationInput('slots', event.currentTarget.valueAsNumber)} />
            <output>{slots}</output>
          </label>
          <p>起点为 SO₃²⁻。每个硫由 +4 价转为 +6 价，半式计为给出 2 个电子。</p>
        </>}
      </aside>

      <article className="chemistry-chart-main">
        <label className="chemistry-chart-position">
          {isDistribution ? '指定 pH' : '请求转化的硫原子数'} · {isDistribution ? format(pH) : index}
          <input aria-label={isDistribution ? '指定 pH 样点' : '请求转化的硫原子数'}
            aria-valuetext={isDistribution ? 'pH ' + format(pH) : String(index)}
            type="range" min={0} max={endIndex} step={1} value={index}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="样点与扫描">
          <button type="button" onClick={() => seek(0)}>起点</button>
          {isDistribution && sulfurPka.map((value, offset) => <button key={value} type="button"
            onClick={() => seek(sulfurPhSamples.indexOf(value))}>第 {offset + 1} 级 pKₐ</button>)}
          <button type="button" onClick={() => seek(endIndex)}>{isDistribution ? '最后样点' : '请求全部转化'}</button>
          <button type="button" disabled={!revealed} onClick={() => position.playing ? timeline.pause() : timeline.play()}>
            {position.playing ? '暂停扫描' : '播放样点扫描'}
          </button>
        </div>

        <div className="chemistry-chart-choices" role="group" aria-label={isDistribution ? '预测占比最高的水相形态' : '预测全部请求时的结果'}>
          {isDistribution ? sulfurFormIds.map((id, column) => <button key={id} type="button" disabled={revealed}
            aria-pressed={predictedForm === id}
            onClick={() => setSettings((previous) => ({ ...previous, predictedForm: id }))}>{sulfurForms[column]}</button>)
            : oxidationChoices.map(({ id, title }) => <button key={id} type="button" disabled={revealed}
              aria-pressed={predictedEnd === id}
              onClick={() => setSettings((previous) => ({ ...previous, predictedEnd: id }))}>{title}</button>)}
          <button type="button" aria-expanded={revealed} disabled={!canReveal} onClick={toggleResult}>
            {revealed ? '重新预测' : '计算并核对预测'}
          </button>
        </div>
        {!revealed && <p>{isDistribution ? '选定一个 pH，再判断哪种水相形态所占比例最高。'
          : '想象请求转化全部 S(IV)，再判断电子名额是否足够。'}</p>}

        {revealed && <>
          <p role="status">{isDistribution
            ? '你的预测为 ' + predictedLabel + '，当前样点的最高占比形态为 ' + distribution.leadingForms.join('、') + '。'
            : '你的预测为「' + oxidationChoices.find(({ id }) => id === predictedEnd)!.title + '」。模型在请求全部转化时「'
              + oxidationChoices.find(({ id }) => id === correctEnd)!.title + '」。'}</p>
          <div className="chemistry-chart-legend" aria-label="硫的模型曲线图例">
            {chart.preset.series.map(({ label }, line) => <span key={label}>
              <i aria-hidden="true" data-line={line} style={{ color: chartColours[line] }} />{label}
            </span>)}
          </div>
          <canvas ref={surface} className="chemistry-chart-canvas" role="img" aria-label={chart.preset.title + '曲线'}
            onPointerDown={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect()
              seek(chartPointAt(chart, event.clientX - bounds.left, bounds.width, bounds.height))
            }} />
          {isDistribution ? <dl className="chemistry-chart-point" aria-label="水相硫形态占比">
            {sulfurForms.map((form, column) => <div key={form}>
              <dt>{form}</dt><dd>{format(100 * distribution.fractions[column]!)}%</dd>
            </div>)}
          </dl> : <dl className="chemistry-chart-point" aria-label="硫和电子计数">
            <div><dt>保留 S(IV)</dt><dd>{oxidation.remaining}</dd></div>
            <div><dt>生成 S(VI)</dt><dd>{oxidation.converted}</dd></div>
            <div><dt>受入电子</dt><dd>{oxidation.electronCount}</dd></div>
            <div><dt>剩余电子名额</dt><dd>{oxidation.unusedSlots}</dd></div>
          </dl>}
        </>}
      </article>
    </div>

    <details className="chemistry-chart-diagnostics">
      <summary>守恒、模型边界与出处</summary>
      {isDistribution ? <>
        <p>{distributionBoundary}</p>
        <p>{sulfurConstantsNote}</p>
        <p>源表用 H₂SO₃ 表示第一步的形式酸。相邻两种形态在相应 pKₐ 处平衡比例相等。</p>
        {revealed && <p>当前三种形态相加后的硫比例余差 {distribution.sulfurResidual.toExponential(2)}。</p>}
        {[sulfurSource, sulfurIdentitySource].map((source) => <p key={source.url}>
          {source.locator}。 <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
        </p>)}
      </> : <>
        <p>{sulfurOxidationEquation}</p>
        <p>{oxidationBoundary}</p>
        {revealed && <p>当前硫余差 {oxidation.sulfurResidual}，半式电荷余差 {oxidation.chargeResidual}。奇数个电子名额可能剩一个。</p>}
        <p>{halfReactionSource.locator}。 <a href={halfReactionSource.url} target="_blank" rel="noreferrer">{halfReactionSource.title}</a></p>
      </>}
    </details>
  </section>
}
