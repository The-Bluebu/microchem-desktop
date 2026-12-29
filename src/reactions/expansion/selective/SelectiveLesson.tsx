import { concentration } from './selectiveDrawing'
import { selectiveCheckpointSchema, type SelectiveLesson } from './selectiveCheckpoint'
import {
  chlorideKsp, firstSaturation, iodideKsp, selectivePredictionLabels, selectiveReasonLabels, simultaneousThresholdTolerance,
  type SelectiveSweep,
} from './selectiveModel'

export function SelectivePredictionForm({ lesson, pending, onChange }: {
  lesson: SelectiveLesson
  pending: boolean
  onChange: (change: Partial<SelectiveLesson>) => void
}) {
  return <section className="rx-selective-readout rx-selective-lesson" aria-label="沉淀预判">
    <h3>先预判首个饱和边界</h3>
    <p>在固定体积的理想模型中，游离 Ag⁺ 从零开始增加。用上面已应用的初始浓度和两条溶度积常数作判断。</p>
    <p>AgCl 的 Ksp 为 {concentration(chlorideKsp)}，AgI 的 Ksp 为 {concentration(iodideKsp)}。</p>
    <label>预判首个饱和边界
      <select value={lesson.prediction ?? ''} onChange={(event) => onChange({
        prediction: selectiveCheckpointSchema.shape.prediction.parse(event.currentTarget.value || undefined),
      })}>
        <option value="">选择一个结果</option>
        {Object.entries(selectivePredictionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label>预判依据
      <select value={lesson.reason ?? ''} onChange={(event) => onChange({
        reason: selectiveCheckpointSchema.shape.reason.parse(event.currentTarget.value || undefined),
      })}>
        <option value="">选择一个依据</option>
        {Object.entries(selectiveReasonLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {pending && <p role="status">请先应用编辑中的浓度和扫描范围，再提交预判。</p>}
    <button type="button" disabled={pending || !lesson.prediction || !lesson.reason}
      onClick={() => onChange({ lessonStage: 'revealed' })}>提交预判并揭示</button>
  </section>
}

function reportConcentration(value: number) {
  return value.toExponential(4)
}

export function SelectivePredictionEvidence({ lesson, sweep }: { lesson: SelectiveLesson; sweep: SelectiveSweep }) {
  const observed = firstSaturation(sweep.onsets)
  if (!observed || !lesson.prediction || !lesson.reason) return null
  return <section className="rx-selective-readout rx-selective-lesson" aria-label="沉淀预判证据">
    <h3>核对饱和边界与物料账</h3>
    <p role="status">{lesson.prediction === observed ? '预判与模型一致。' : '预判与模型有差异。'}
      {lesson.reason === 'threshold' ? '依据同时考虑了 Ksp 和初始浓度。' : '请用 Ksp 和初始浓度共同核查。'}</p>
    <p>你的预判：{selectivePredictionLabels[lesson.prediction]}。依据：{selectiveReasonLabels[lesson.reason]}</p>
    <p>计算结论：{selectivePredictionLabels[observed]}。相对阈值差不超过 {simultaneousThresholdTolerance.toExponential(0)} 时，界面判为同时达饱和。</p>
    <table>
      <caption>计算的游离银阈值与所需总银（mol/L）</caption>
      <thead><tr><th scope="col">固相物种</th><th scope="col">临界游离 Ag⁺</th>
        <th scope="col">临界总银</th><th scope="col">达饱和点</th></tr></thead>
      <tbody>{sweep.onsets.map(({ phase, silverFree, silverTotal, progress }) => <tr key={phase}>
        <th scope="row">{phase}</th><td>{reportConcentration(silverFree)}</td><td>{reportConcentration(silverTotal)}</td>
        <td>{progress <= 1 ? '扫描范围内' : '在扫描范围之外'}</td>
      </tr>)}</tbody>
    </table>
    <p>游离 Ag⁺ 到达 Ksp/[X⁻] 时，离子积 Qsp/Ksp = 1。首个饱和点之前两种卤离子仍为初始浓度；先析出后，达到另一盐的饱和边界所需总银要计入已经进入固相的银。</p>
    <p>定位边界后单步越过，再核对固相量及总银与游离银。饱和边界指平衡条件，形成可计量固相要越过该边界。</p>
  </section>
}
