import { kclEvidenceReference, kclSolubility, type crystallizationAt } from './crystallization'
import {
  crystallizationCheckpointSchema, crystallizationPredictions, crystallizationReasons, type CrystallizationLesson,
} from './crystallizationCheckpoint'

interface LessonProps {
  lesson: CrystallizationLesson
  onChange: (change: Partial<CrystallizationLesson>) => void
}

export function CrystallizationPrediction({ lesson, onChange }: LessonProps) {
  return <section className="crystallization-lesson" aria-label="析晶预判">
    <h3>先预判终点，再观察两条路径</h3>
    <p>共同投料下，比较两条路径相对于共同起点的新析晶量。可先调整左侧参数。</p>
    <label>预测哪条路径在终点新析晶更多
      <select value={lesson.prediction ?? ''} onChange={(event) => onChange({
        prediction: crystallizationCheckpointSchema.shape.prediction.parse(event.currentTarget.value || undefined),
      })}>
        <option value="">选择一个结果</option>
        {Object.entries(crystallizationPredictions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label>预测理由
      <select value={lesson.reason ?? ''} onChange={(event) => onChange({
        reason: crystallizationCheckpointSchema.shape.reason.parse(event.currentTarget.value || undefined),
      })}>
        <option value="">选择一个理由</option>
        {Object.entries(crystallizationReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <button type="button" disabled={!lesson.prediction || !lesson.reason}
      onClick={() => onChange({ lessonStage: 'revealed' })}>提交预判并观察</button>
  </section>
}

export function CrystallizationPredictionReview({ lesson, endpoint }: {
  lesson: CrystallizationLesson
  endpoint?: ReturnType<typeof crystallizationAt>
}) {
  const difference = endpoint && endpoint.evaporation.gainedSolidG - endpoint.cooling.gainedSolidG
  const observed = difference === undefined ? undefined : Math.abs(difference) < 1e-9 ? 'equal' : difference > 0 ? 'evaporation' : 'cooling'
  return <section className="crystallization-lesson" aria-label="预判对照">
    <h3>用路径上的数据核对预判</h3>
    <p>预判：{lesson.prediction && crystallizationPredictions[lesson.prediction]}。理由：{lesson.reason && crystallizationReasons[lesson.reason]}</p>
    {observed === undefined || difference === undefined ? <p>观察哪条路径先增加固态 KCl，再到终点核对两条路径的增量与饱和容量。</p>
      : <p role="status">终点对照：{crystallizationPredictions[observed]}。
        {observed !== 'equal' && `新析晶量相差 ${Math.abs(difference).toPrecision(3)} g。`}
        {lesson.prediction === observed ? '预判与观察一致。' : '预判与观察有差异。'}
        {lesson.reason === 'capacity' ? '预判采用了两条路径的饱和容量。' : '可用两条路径的终点饱和容量重新检验你的理由。'}</p>}
  </section>
}

const { temperatureC, measuredMassPercent, fittedMassPercent } = kclEvidenceReference
const interpolation = kclSolubility(temperatureC)
const evidenceLabels = { measured: '原表实测记录', fitted: '原论文拟合值', interpolated: '课堂线性插值' } as const

export function CrystallizationEvidenceCheck({ lesson, onChange }: LessonProps) {
  const matches = lesson.interpolationAnswer !== undefined
    && Math.round(lesson.interpolationAnswer * 100) === Math.round(interpolation.massPercent * 100)
  return <section className="crystallization-lesson" aria-label="区分实测与插值">
    <h3>核对 {temperatureC.toFixed(2)} °C 的三种证据</h3>
    <p>采用的相邻实测节点是 {interpolation.low.temperatureC.toFixed(2)} °C、{interpolation.low.massPercent.toFixed(2)}% 和
      {' '}{interpolation.high.temperatureC.toFixed(2)} °C、{interpolation.high.massPercent.toFixed(2)}%。
      按 {temperatureC.toFixed(2)} °C 在区间内的温度比例估算 KCl 饱和溶液质量分数。</p>
    <label>课堂插值（%，保留两位小数）
      <input type="number" min={0} max={100} step="any" defaultValue={lesson.interpolationAnswer ?? ''}
        onChange={(event) => {
          const value = event.currentTarget.valueAsNumber
          onChange({ interpolationAnswer: Number.isFinite(value) && value >= 0 && value <= 100 ? value : undefined,
            evidenceChecked: false })
        }} />
    </label>
    <label>{temperatureC.toFixed(2)} °C 的 {measuredMassPercent.toFixed(2)}% 属于哪种证据？
      <select value={lesson.evidenceChoice ?? ''} onChange={(event) => onChange({
        evidenceChoice: crystallizationCheckpointSchema.shape.evidenceChoice.parse(event.currentTarget.value || undefined),
        evidenceChecked: false,
      })}>
        <option value="">选择证据类型</option>
        {Object.entries(evidenceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <button type="button" disabled={lesson.interpolationAnswer === undefined || !lesson.evidenceChoice}
      onClick={() => onChange({ evidenceChecked: true })}>核对实测与插值</button>
    {lesson.evidenceChecked && <div role="status">
      <p>{matches ? '插值核对正确。' : '可用相邻节点的温度和质量分数再核算。'}
        {lesson.evidenceChoice === 'measured' ? '证据类型判断正确。' : '请核对原表的实验列。'}</p>
      <dl className="chemistry-chart-point">
        <div><dt>原表实测</dt><dd>{measuredMassPercent.toFixed(2)}%</dd></div>
        <div><dt>原论文拟合</dt><dd>{fittedMassPercent.toFixed(2)}%</dd></div>
        <div><dt>课堂插值</dt><dd>{interpolation.massPercent.toFixed(2)}%</dd></div>
      </dl>
      <p>三项单位均为 g KCl / 100 g 饱和溶液。插值用来估算平衡量，实测原值仍可在原表中读取。</p>
    </div>}
  </section>
}
