import { useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import '../../charts/chemistry-chart.css'
import { equationText, termText } from '../../ui/equationText'
import type { CheckpointProps } from '../experimentCheckpoint'
import {
  defaultFormationEnthalpySelection, formationEnthalpyAtExtent, formationEnthalpyCaseIds,
  formationEnthalpyCases, formationEnthalpyCaseSchema, formationEnthalpyCheckpointSchema,
  formationEnthalpyCsv, formationEnthalpyExtentSchema, formationEnthalpyModelId, formationEnthalpyPrecisionNote,
  formatEnthalpyNumber, formatSignedHeat, maxFormationEnthalpyExtent, readFormationEnthalpy,
} from './formationEnthalpyModel'
import './formation-enthalpy.css'

const title = '标准生成焓与盖斯定律'

export default function FormationEnthalpyWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [selection, setSelection] = useState(() => {
    if (!checkpoint) return defaultFormationEnthalpySelection('barium-sulfate')
    if (checkpoint.modelId !== formationEnthalpyModelId || checkpoint.modelRevision !== 1) {
      throw new RangeError('当前版本无法恢复标准生成焓课件。')
    }
    return formationEnthalpyCheckpointSchema.parse(checkpoint.parameters)
  })
  const [extent, setExtent] = useState(() => checkpoint
    ? formationEnthalpyExtentSchema.parse(checkpoint.progress * maxFormationEnthalpyExtent)
    : 1)
  const model = readFormationEnthalpy(selection)
  const current = formationEnthalpyAtExtent(model, extent)

  return <section aria-label="标准生成焓与盖斯定律工作台" className="chemistry-chart formation-enthalpy">
    <header className="chemistry-chart-header">
      <div>
        <h2>{title}</h2>
        <p>改变反应进度与指定产物，比较表列生成焓、按方程式计算的反应焓和本次总焓变。</p>
      </div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => onSave(selection, extent / maxFormationEnthalpyExtent)}>
          保存实验到课件
        </button>}
        <button type="button" onClick={() => {
          const file = new Blob([formationEnthalpyCsv(selection, extent)], { type: 'text/csv;charset=utf-8' })
          downloadBlob(file, 'microchem-formation-enthalpy-' + selection.caseId + '.csv')
        }}>导出生成焓计算 CSV</button>
      </div>
    </header>

    <div className="chemistry-chart-layout">
      <aside aria-label="算例与产物设定" className="chemistry-chart-controls">
        <label>热化学算例
          <select value={selection.caseId} onChange={(event) => {
            setSelection(defaultFormationEnthalpySelection(formationEnthalpyCaseSchema.parse(event.currentTarget.value)))
            setExtent(1)
          }}>
            {formationEnthalpyCaseIds.map((id) => <option key={id} value={id}>{formationEnthalpyCases[id].title}</option>)}
          </select>
        </label>
        <label>指定产物
          <select value={selection.productId} onChange={(event) => {
            setSelection(formationEnthalpyCheckpointSchema.parse({ ...selection, productId: event.currentTarget.value }))
          }}>
            {model.reaction.products.map((term) => <option key={term.speciesId} value={term.speciesId}>
              {termText({ ...term, coefficient: 1 })}
            </option>)}
          </select>
        </label>
        <p>反应进度每增加 1 mol，指定产物生成 {model.product.coefficient} mol。</p>
      </aside>
      <article className="chemistry-chart-main">
        <h3>{equationText(model.reaction)}</h3>
        <label className="chemistry-chart-position">反应进度
          <input type="range" min={0} max={maxFormationEnthalpyExtent} step={0.005} value={extent}
            aria-valuetext={formatEnthalpyNumber(extent) + ' mol'}
            onChange={(event) => setExtent(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="比较计量基准">
          <button type="button" onClick={() => setExtent(1)}>推进 1 mol 反应</button>
          <button type="button" onClick={() => setExtent(model.extentPerProductMol)}>生成 1 mol 指定产物</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="当前计算结果">
          <div><dt>反应进度</dt><dd>{formatEnthalpyNumber(extent)} mol</dd></div>
          <div><dt>指定产物生成量</dt><dd>{formatEnthalpyNumber(current.productMol)} mol</dd></div>
          <div><dt>当前计算总焓变</dt><dd>{formatSignedHeat(current.heatKj)} kJ</dd></div>
        </dl>
        <dl className="chemistry-chart-point" aria-label="焓变计量基准">
          <div><dt>表列标准生成焓 ΔfH°</dt><dd>{formatSignedHeat(model.productFormationMol)} kJ/mol 物质</dd></div>
          <div><dt>所写方程式的标准反应焓 ΔrH°</dt><dd>{formatSignedHeat(model.perReactionMol)} kJ/mol 反应</dd></div>
          <div><dt>生成每 1 mol 指定产物对应的反应焓变</dt><dd>{formatSignedHeat(model.perProductMol)} kJ/mol 产物</dd></div>
        </dl>
        <p className="chemistry-chart-boundary">表列 ΔfH° 对应标准态元素生成 1 mol 指定物态的物质。ΔrH° 按所写方程式计算，指定产物归一值还要除以其计量系数。</p>
        <p className="chemistry-chart-boundary">{model.reaction.limitations?.[0]}</p>
      </article>
    </div>

    <details className="chemistry-chart-diagnostics">
      <summary>逐项计算、适用条件与来源</summary>
      <p>ΔrH° = Σ（产物计量系数 × ΔfH°）− Σ（反应物计量系数 × ΔfH°）。当前总焓变为 ΔrH° 乘以反应进度。</p>
      {(model.reaction.conditions ?? []).map((condition) => <p key={condition}>{condition}</p>)}
      <p>{formationEnthalpyPrecisionNote} 本页为标准状态之间的焓变计算，量热实测数据与实际转化条件需另行查证。</p>
      <div className="formation-enthalpy-table">
        <table aria-label="按物种核对生成焓和贡献">
          <thead><tr>
            <th scope="col">项</th>
            <th scope="col">系数</th>
            <th scope="col">ΔfH°（kJ/mol 物质）</th>
            <th scope="col">对 ΔrH° 的贡献（kJ/mol 反应）</th>
          </tr></thead>
          <tbody>{model.contributions.map(({ side, term, formation, signedContribution }) => <tr key={side + '-' + term.speciesId}>
            <th scope="row">{side === 'reactant' ? '反应物' : '产物'} {termText({ ...term, coefficient: 1 })}</th>
            <td>{term.coefficient}</td>
            <td>{formatSignedHeat(formation)}</td>
            <td>{formatSignedHeat(signedContribution)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {(model.reaction.sources ?? []).map((source) => <p key={source.id}>
        {source.locator}{' '}<a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
      </p>)}
    </details>
  </section>
}
