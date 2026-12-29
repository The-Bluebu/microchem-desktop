import { downloadBlob } from '../../export/exportUtils'
import { acetateKa } from '../expansion/electrolytes/electrolyteModel'
import { isAceticAcidDilutionState, type AceticAcidDilutionState } from '../simulation/aceticAcidDilution'
import type { SimulationState } from '../simulation/model'

export function AceticAcidDilutionLedger({ state, sampler }: {
  state: AceticAcidDilutionState
  sampler: (progress: number) => SimulationState
}) {
  const point = state.aceticDilution
  function exportCsv() {
    const metadata = '# 25 C; ideal dilute aqueous solution; Ka=' + acetateKa + '; volume sweep from 10 mL'
    const header = 'progress,volume_ml,ph,acid_mol_per_l,acetate_mol_per_l,acetate_fraction,net_acetate_umol,sodium_mol_per_l,charge_residual_mol_per_l,acid_family_residual_mol'
    const rows = Array.from({ length: 11 }, (_, index) => {
      const sample = sampler(index / 10)
      if (!isAceticAcidDilutionState(sample)) throw new Error('乙酸稀释采样状态缺失。')
      const p = sample.aceticDilution
      return [
        sample.time.toFixed(1), (p.volumeL * 1000).toFixed(2), p.pH.toFixed(5),
        p.acidConcentration.toExponential(6), p.acetateConcentration.toExponential(6),
        p.acetateFraction?.toFixed(7) ?? '', (p.netAcetateMol * 1e6).toFixed(6),
        p.sodium.toExponential(6), p.chargeResidual.toExponential(6), p.massResidual.toExponential(6),
      ].join(',')
    })
    downloadBlob(new Blob([[metadata, header, ...rows].join('\n') + '\n'], { type: 'text/csv' }), 'microchem-acetic-dilution.csv')
  }
  return <section className="rx-panel rx-quantity" aria-label="乙酸稀释平衡">
    <h2>稀释过程的平衡读数</h2>
    <dl aria-label="乙酸稀释读数">
      <div><dt>当前体积</dt><dd>{(point.volumeL * 1000).toFixed(2)} mL</dd></div>
      <div><dt>pH</dt><dd>{point.pH.toFixed(4)}</dd></div>
      <div><dt>乙酸根浓度</dt><dd>{point.acetateConcentration.toExponential(4)} mol/L</dd></div>
      <div><dt>乙酸根占酸族比例</dt><dd>{point.acetateFraction === null ? '—' : (point.acetateFraction * 100).toFixed(2) + '%'}</dd></div>
      <div><dt>乙酸根相对加盐量的净变化</dt><dd>{(point.netAcetateMol * 1e6).toFixed(4)} µmol</dd></div>
    </dl>
    <p>酸族总量包括投入的乙酸和乙酸钠。净乙酸根读数已扣除随盐投入的乙酸根。</p>
    <details><summary>守恒核对</summary>
      <p>酸族物料余量 {point.massResidual.toExponential(2)} mol，电荷余量 {point.chargeResidual.toExponential(2)} mol/L。</p>
    </details>
    <button type="button" onClick={exportCsv}>导出乙酸稀释 CSV</button>
  </section>
}
