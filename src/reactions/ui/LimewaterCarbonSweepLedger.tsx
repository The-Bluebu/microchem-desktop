import { downloadBlob } from '../../export/exportUtils'
import { limewaterConstants } from '../expansion/limewater/limewaterModel'
import { isLimewaterCarbonSweepState, type LimewaterCarbonSweepState } from '../simulation/limewaterCarbonSweep'
import type { SimulationState } from '../simulation/model'

export function LimewaterCarbonSweepLedger({ state, sampler }: {
  state: LimewaterCarbonSweepState
  sampler: (progress: number) => SimulationState
}) {
  const point = state.limewaterCarbonSweep
  function exportCsv() {
    const metadata = '# USGS Professional Paper 1273-F, Table 6; closed carbon inventory at 25 C; pKsp=' + limewaterConstants.pKsp
    const header = 'progress,added_carbon_mmol_per_l,pH,solid_calcite_mmol_per_l,aqueous_calcium_mmol_per_l,aqueous_co2_mmol_per_l,bicarbonate_mmol_per_l,carbonate_mmol_per_l,q_over_ksp,ca_residual_molar,c_residual_molar,charge_residual_molar,alkalinity_residual_molar'
    const rows = Array.from({ length: 41 }, (_, index) => {
      const sample = sampler(index / 40)
      if (!isLimewaterCarbonSweepState(sample)) throw new Error('石灰水投碳采样状态缺失。')
      const p = sample.limewaterCarbonSweep
      return [
        sample.time.toFixed(3), p.carbonMmolPerL.toFixed(4), p.pH.toFixed(5),
        ...[p.solid, p.calcium, p.neutral, p.bicarbonate, p.carbonate].map((value) => (value * 1000).toFixed(7)),
        p.saturationRatio.toFixed(7),
        ...[p.calciumResidual, p.carbonResidual, p.charge, p.alkalinityResidual].map((residual) => residual.toExponential(4)),
      ].join(',')
    })
    downloadBlob(new Blob([[metadata, header, ...rows].join('\n') + '\n'], { type: 'text/csv' }), 'microchem-limewater-carbon-sweep.csv')
  }
  return <section className="rx-panel rx-quantity" aria-label="石灰水投碳读数">
    <h2>钙相态与水相组成</h2>
    <dl>
      <div><dt>累计投碳</dt><dd>{point.carbonMmolPerL.toFixed(3)} mmol/L</dd></div>
      <div><dt>方解石固相</dt><dd>{(point.solid * 1000).toFixed(4)} mmol/L</dd></div>
      <div><dt>溶解钙</dt><dd>{(point.calcium * 1000).toFixed(4)} mmol/L</dd></div>
      <div><dt>水相 HCO₃⁻</dt><dd>{(point.bicarbonate * 1000).toFixed(4)} mmol/L</dd></div>
      <div><dt>pH</dt><dd>{point.pH.toFixed(3)}</dd></div>
      <div><dt>方解石 Q/Kₛₚ</dt><dd>{point.saturationRatio.toFixed(4)}</dd></div>
    </dl>
    <details><summary>守恒核对</summary><p>
      钙 {point.calciumResidual.toExponential(2)} mol/L，碳 {point.carbonResidual.toExponential(2)} mol/L，
      电荷 {point.charge.toExponential(2)} mol/L，碱度 {point.alkalinityResidual.toExponential(2)} mol/L。
    </p></details>
    <button type="button" onClick={exportCsv}>导出石灰水投碳 CSV</button>
  </section>
}
