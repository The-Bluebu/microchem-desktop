import { downloadBlob } from '../../export/exportUtils'
import { phosphateSpecies } from '../expansion/phosphate-equilibrium/phosphateModel'
import type { SimulationState } from '../simulation/model'
import { isPhosphateTitrationState, type PhosphateTitrationState } from '../simulation/phosphateTitration'

export function PhosphateTitrationLedger({ state, sampler }: {
  state: PhosphateTitrationState
  sampler: (progress: number) => SimulationState
}) {
  const point = state.phosphateTitration
  function exportCsv() {
    const header = 'progress,base_equivalents,base_ml,total_volume_ml,pH,h3po4_fraction,h2po4_fraction,hpo4_fraction,po4_fraction,charge_residual_mol_per_l,phosphorus_residual_mol_per_l'
    const metadata = '# OpenStax Chemistry 2e Table H1 (phosphoric); ideal dilute equilibrium at 25 C'
    const rows = Array.from({ length: 21 }, (_, index) => {
      const sample = sampler(index / 20)
      if (!isPhosphateTitrationState(sample)) throw new Error('磷酸滴定采样状态缺失。')
      const p = sample.phosphateTitration
      return [
        sample.time.toFixed(2), p.equivalents.toFixed(4), p.baseVolume.toFixed(4), p.mixedVolumeMl.toFixed(4),
        p.pH.toFixed(5), ...p.fractions.map((fraction) => p.total > 0 ? fraction.toFixed(8) : ''),
        p.chargeResidual.toExponential(6), p.phosphateResidual.toExponential(6),
      ].join(',')
    })
    downloadBlob(new Blob([[metadata, header, ...rows].join('\n') + '\n'], { type: 'text/csv' }), 'microchem-phosphate-player-titration.csv')
  }
  return <section className="rx-panel rx-quantity" aria-label="磷酸滴定读数">
    <h2>当前滴定平衡</h2>
    <dl>
      <div><dt>已加入 NaOH</dt><dd>{point.equivalents.toFixed(3)} 当量 · {point.baseVolume.toFixed(2)} mL</dd></div>
      <div><dt>混合体积</dt><dd>{point.mixedVolumeMl.toFixed(2)} mL</dd></div>
      <div><dt>pH</dt><dd>{point.pH.toFixed(3)}</dd></div>
      {phosphateSpecies.map((formula, index) => <div key={formula}>
        <dt>{formula} 占总磷比例</dt><dd>{point.total > 0 ? (100 * point.fractions[index]!).toFixed(2) + '%' : '—'}</dd>
      </div>)}
    </dl>
    <details><summary>守恒核对</summary>
      <p>总磷余量 {point.phosphateResidual.toExponential(2)} mol/L，电荷余量 {point.chargeResidual.toExponential(2)} mol/L。</p>
    </details>
    <button type="button" onClick={exportCsv}>导出磷酸滴定 CSV</button>
  </section>
}
