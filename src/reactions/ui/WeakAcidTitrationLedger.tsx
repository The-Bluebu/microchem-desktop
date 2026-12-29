import { downloadBlob } from '../../export/exportUtils'
import type { SimulationState } from '../simulation/model'
import { isWeakAcidTitrationState, type WeakAcidTitrationState } from '../simulation/weakAcidTitration'

export function WeakAcidTitrationLedger({ state, sampler }: {
  state: WeakAcidTitrationState
  sampler: (progress: number) => SimulationState
}) {
  const point = state.weakAcidTitration
  function exportCsv() {
    const metadata = '# OpenStax Chemistry 2e §14.7 and Table H1; ideal aqueous model at 25 C'
    const header = 'progress,base_equivalents,base_ml,mixed_ml,pH,acetic_acid_mmol,acetate_mmol,free_hydroxide_molar,acid_family_residual_mmol,charge_residual_molar'
    const rows = Array.from({ length: 21 }, (_, index) => {
      const sample = sampler(index / 20)
      if (!isWeakAcidTitrationState(sample)) throw new Error('乙酸滴定采样状态缺失。')
      const p = sample.weakAcidTitration
      return [
        sample.time.toFixed(2), p.equivalents.toFixed(4), p.addedMl.toFixed(4), (p.mixedVolumeL * 1000).toFixed(4),
        p.pH.toFixed(6), p.acidMmol.toFixed(8), p.acetateMmol.toFixed(8), p.freeHydroxideMolarity.toExponential(7),
        p.acidFamilyResidualMmol.toExponential(4), p.chargeResidual.toExponential(4),
      ].join(',')
    })
    downloadBlob(new Blob([[metadata, header, ...rows].join('\n') + '\n'], { type: 'text/csv' }), 'microchem-weak-acid-player-titration.csv')
  }
  return <section className="rx-panel rx-quantity" aria-label="乙酸滴定读数">
    <h2>当前滴定平衡</h2>
    <dl>
      <div><dt>已加入 NaOH</dt><dd>{point.equivalents.toFixed(3)} 当量 · {point.addedMl.toFixed(2)} mL</dd></div>
      <div><dt>pH</dt><dd>{point.pH.toFixed(3)}</dd></div>
      <div><dt>乙酸</dt><dd>{point.acidMmol.toFixed(5)} mmol</dd></div>
      <div><dt>乙酸根</dt><dd>{point.acetateMmol.toFixed(5)} mmol</dd></div>
      <div><dt>游离 OH⁻ 浓度</dt><dd>{point.freeHydroxideMolarity.toExponential(4)} mol/L</dd></div>
    </dl>
    <details><summary>守恒核对</summary><p>
      酸族余量 {point.acidFamilyResidualMmol.toExponential(2)} mmol，电荷余量 {point.chargeResidual.toExponential(2)} mol/L。
    </p></details>
    <button type="button" onClick={exportCsv}>导出乙酸滴定 CSV</button>
  </section>
}
