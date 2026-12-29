import { downloadBlob } from '../../export/exportUtils'
import { type AmmoniaBufferDosingState, isAmmoniaBufferDosingState } from '../simulation/ammoniaBufferDosing'
import type { SimulationState } from '../simulation/model'

export function AmmoniaBufferDosingLedger({ state, sampler }: {
  state: AmmoniaBufferDosingState
  sampler: (progress: number) => SimulationState
}) {
  const point = state.ammoniaBufferDosing
  function exportCsv() {
    const metadata = '# OpenStax Chemistry 2e §14.6; 25 C, fixed aqueous volume 1 L'
    const header = 'progress,acid_mmol,base_mmol,buffer_ph,water_ph,buffer_delta_ph,water_delta_ph,nh3_mmol,nh4_mmol,nitrogen_residual_mmol,charge_residual_mmol'
    const rows = Array.from({ length: 21 }, (_, index) => {
      const sample = sampler(index / 20)
      if (!isAmmoniaBufferDosingState(sample)) throw new Error('缓冲液采样状态缺失。')
      const p = sample.ammoniaBufferDosing
      return [
        sample.time.toFixed(2), p.acidMmol.toFixed(4), p.baseMmol.toFixed(4),
        p.bufferPH.toFixed(6), p.waterPH.toFixed(6), p.bufferDeltaPH.toFixed(6), p.waterDeltaPH.toFixed(6),
        p.ammoniaMmol.toFixed(8), p.ammoniumMmol.toFixed(8),
        p.massResidualMmol.toExponential(4), p.chargeResidualMmol.toExponential(4),
      ].join(',')
    })
    downloadBlob(new Blob([[metadata, header, ...rows].join('\n') + '\n'], { type: 'text/csv' }), 'microchem-ammonia-buffer-dosing.csv')
  }
  return <section className="rx-panel rx-quantity" aria-label="缓冲液与纯水读数">
    <h2>同剂量 pH 对照</h2>
    <dl>
      <div><dt>当前加酸</dt><dd>{point.acidMmol.toFixed(3)} mmol</dd></div>
      <div><dt>当前加碱</dt><dd>{point.baseMmol.toFixed(3)} mmol</dd></div>
      <div><dt>缓冲液 pH</dt><dd>{point.bufferPH.toFixed(4)}</dd></div>
      <div><dt>纯水 pH</dt><dd>{point.waterPH.toFixed(4)}</dd></div>
      <div><dt>缓冲液 ΔpH</dt><dd>{point.bufferDeltaPH.toFixed(4)}</dd></div>
      <div><dt>纯水 ΔpH</dt><dd>{point.waterDeltaPH.toFixed(4)}</dd></div>
      <div><dt>NH₃(aq)</dt><dd>{point.ammoniaMmol.toFixed(4)} mmol</dd></div>
      <div><dt>NH₄⁺(aq)</dt><dd>{point.ammoniumMmol.toFixed(4)} mmol</dd></div>
    </dl>
    <details><summary>守恒核对</summary><p>
      总氨余量 {point.massResidualMmol.toExponential(2)} mmol，电荷余量 {point.chargeResidualMmol.toExponential(2)} mmol。
    </p></details>
    <button type="button" onClick={exportCsv}>导出缓冲加料 CSV</button>
  </section>
}
