import { useEffect, useRef, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { chartColours, chartPointAt, drawChemistryChart, formatPlotValue } from '../../charts/chartCanvas'
import { chartCsv } from '../../charts/chartData'
import '../../charts/chemistry-chart.css'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  bleachingSource, defaultHypochlorousAcidSettings, evidenceChoices, formChoices, hypochlorousAcidCheckpointSchema,
  hypochlorousAcidId, hypochlorousAcidTitle, hypochlorousAt, hypochlorousBalance, hypochlorousBoundary,
  hypochlorousChart, hypochlorousDefaultSample, hypochlorousEquation, hypochlorousLastSample, hypochlorousPka,
  hypochlorousSamples, hypochlorousSource,
} from './hypochlorousAcidModel'

const examplePoints = [
  { pH: 6.5, label: '看 pH 6.5' },
  { pH: hypochlorousPka, label: '定位 pKₐ' },
  { pH: 8.5, label: '看 pH 8.5' },
] as const

function restoreSettings(checkpoint: CheckpointProps['checkpoint']) {
  if (!checkpoint) return defaultHypochlorousAcidSettings
  if (checkpoint.modelId !== hypochlorousAcidId || checkpoint.modelRevision !== 1) {
    throw new RangeError('当前版本无法恢复这个次氯酸专题存档。')
  }
  return hypochlorousAcidCheckpointSchema.parse(checkpoint.parameters)
}

export default function HypochlorousAcidWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState(() => restoreSettings(checkpoint))
  const [index, setIndex] = useState(() => checkpoint
    ? Math.round(checkpoint.progress * hypochlorousLastSample) : hypochlorousDefaultSample)
  const surface = useRef<HTMLCanvasElement>(null)
  const lastDrawn = useRef(index)
  const pH = hypochlorousSamples[index]!
  const reading = hypochlorousAt(pH)
  const predictionPH = hypochlorousSamples[settings.predictionIndex]!
  const answer = hypochlorousAt(predictionPH).leading
  const { predictedForm, predictedEvidence, revealed } = settings

  useEffect(() => {
    lastDrawn.current = index
    if (surface.current) drawChemistryChart(surface.current, hypochlorousChart, index)
  }, [index, revealed])

  useEffect(() => {
    const canvas = surface.current
    if (!canvas || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => drawChemistryChart(canvas, hypochlorousChart, lastDrawn.current))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [revealed])

  function seek(next: number) {
    if (index === next) return
    setIndex(next)
    if (!revealed) setSettings((previous) => ({ ...previous, predictedForm: 'none', predictionIndex: next }))
  }

  function toggleResult() {
    setSettings((previous) => revealed ? { ...defaultHypochlorousAcidSettings, predictionIndex: index }
      : { ...previous, predictionIndex: index, revealed: true })
  }

  return <section className="chemistry-chart" aria-label={hypochlorousAcidTitle + '工作台'}>
    <header className="chemistry-chart-header">
      <div>
        <h2>{hypochlorousAcidTitle}</h2>
        <p>改变模型指定的 pH，比较酸、共轭碱的比例，再判断什么证据可以支持褪色结论。</p>
      </div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => onSave(settings, index / hypochlorousLastSample)}>保存实验到课件</button>}
        <button type="button" disabled={!revealed} onClick={() => downloadBlob(
          new Blob([chartCsv(hypochlorousChart)], { type: 'text/csv;charset=utf-8' }),
          'microchem-hypochlorous-speciation.csv',
        )}>导出形态曲线 CSV</button>
      </div>
    </header>

    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="酸碱平衡依据">
        <h3>水相酸电离</h3>
        <p>{hypochlorousEquation}</p>
        <p>一分子 HClO 向水转移一个质子。左右两侧各有 3 个氢、1 个氯和 2 个氧原子，净电荷为零，氯的形式氧化数均为 +1。</p>
        <p>25 °C，Kₐ = 2.9×10⁻⁸，pKₐ ≈ {formatPlotValue(hypochlorousPka)}。</p>
      </aside>

      <article className="chemistry-chart-main">
        <label className="chemistry-chart-position">
          指定 pH · {formatPlotValue(pH)}
          <input type="range" min={0} max={hypochlorousLastSample} step={1} value={index}
            aria-label="次氯酸水相 pH 样点" aria-valuetext={'pH ' + formatPlotValue(pH)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="快速定位样点">
          {examplePoints.map((point) => <button key={point.pH} type="button"
            onClick={() => seek(hypochlorousSamples.indexOf(point.pH))}>{point.label}</button>)}
        </div>

        <h3>预测当前样点的形态分配</h3>
        <div className="chemistry-chart-choices" role="group" aria-label="预测形态分配">
          {formChoices.map(({ id, label }) => <button key={id} type="button" disabled={revealed}
            aria-pressed={predictedForm === id}
            onClick={() => setSettings((previous) => ({ ...previous, predictedForm: id }))}>{label}</button>)}
        </div>

        <h3>判断形态比例能支持的结论</h3>
        <div className="chemistry-chart-choices" role="group" aria-label="判断漂白证据">
          {evidenceChoices.map(({ id, label }) => <button key={id} type="button" disabled={revealed}
            aria-pressed={predictedEvidence === id}
            onClick={() => setSettings((previous) => ({ ...previous, predictedEvidence: id }))}>{label}</button>)}
        </div>
        <div className="chemistry-chart-choices">
          <button type="button" aria-expanded={revealed} disabled={predictedForm === 'none' || predictedEvidence === 'none'}
            onClick={toggleResult}>{revealed ? '重新预测' : '计算并核对预测'}</button>
        </div>

        {revealed && <>
          <div role="status" aria-label="预测核对">
            <p>在预测样点 pH {formatPlotValue(predictionPH)}，{formChoices.find(({ id }) => id === answer)!.label}。
              {predictedForm === answer ? ' 形态预测与计算相符。' : ' 形态预测与计算有差别。'}</p>
            <p>{predictedEvidence === 'measurement' ? ' 对证据的判断正确。' : ' 形态比例不足以推出褪色。'}
              实际褪色需要观测颜色或吸光度变化，并用适当对照判断是否与氧化有关。</p>
          </div>
          <div className="chemistry-chart-legend" aria-label="次氯酸形态曲线图例">
            {hypochlorousChart.preset.series.map(({ label }, line) => <span key={label}>
              <i aria-hidden="true" data-line={line} style={{ color: chartColours[line] }} />{label}
            </span>)}
          </div>
          <canvas ref={surface} className="chemistry-chart-canvas" role="img" aria-label="HClO 与 ClO⁻ 的占比曲线"
            onPointerDown={({ currentTarget, clientX }) => {
              const bounds = currentTarget.getBoundingClientRect()
              seek(chartPointAt(hypochlorousChart, clientX - bounds.left, bounds.width, bounds.height))
            }} />
          <dl className="chemistry-chart-point" aria-label="次氯酸水相形态比例">
            <div><dt>HClO</dt><dd>{formatPlotValue(100 * reading.acid)}%</dd></div>
            <div><dt>ClO⁻</dt><dd>{formatPlotValue(100 * reading.base)}%</dd></div>
            <div><dt>两形态合计</dt><dd>{formatPlotValue(100 * (reading.acid + reading.base))}%</dd></div>
          </dl>
        </>}
      </article>
    </div>

    <details className="chemistry-chart-diagnostics">
      <summary>守恒、模型边界与出处</summary>
      <p>{hypochlorousBoundary}</p>
      <p>电离反应两侧净电荷差 {hypochlorousBalance.charge}。比例以两种含氯形态的总量归一，完整水溶液的电中性需要考虑其余离子。</p>
      <p>{hypochlorousSource.locator}。 <a href={hypochlorousSource.url} target="_blank" rel="noreferrer">{hypochlorousSource.title}</a></p>
      <p>教材用有色物质被氧化解释一类漂白现象。实际反应和颜色变化还需要针对样本的独立证据。 <a href={bleachingSource.url} target="_blank" rel="noreferrer">{bleachingSource.title}</a></p>
    </details>
  </section>
}
