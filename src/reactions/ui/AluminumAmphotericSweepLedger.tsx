import { downloadBlob } from '../../export/exportUtils'
import { amphotericCsv, equations } from '../expansion/aluminum-amphoteric/amphotericModel'
import type { AluminumAmphotericSweepState } from '../simulation/aluminumAmphotericSweep'

export function AluminumAmphotericSweepLedger({ state }: { state: AluminumAmphotericSweepState }) {
  const point = state.aluminumAmphoteric
  function exportCsv() {
    const data = amphotericCsv(state.aluminumParameters)
    downloadBlob(new Blob([data], { type: 'text/csv;charset=utf-8' }), 'microchem-aluminum-amphoteric-player.csv')
  }
  return <section className="rx-panel rx-quantity" aria-label="氢氧化铝分段读数">
    <h2>同一样本的铝形态</h2>
    <dl>
      <div><dt>累计酸当量</dt><dd>{point.acidMmol.toFixed(3)} mmol</dd></div>
      <div><dt>累计碱当量</dt><dd>{point.baseMmol.toFixed(3)} mmol</dd></div>
      <div><dt>固相 Al(OH)₃</dt><dd>{point.solidAluminum.toFixed(4)} mmol</dd></div>
      <div><dt>酸侧 Al³⁺</dt><dd>{point.acidAluminum.toFixed(4)} mmol</dd></div>
      <div><dt>碱侧 [Al(OH)₄]⁻</dt><dd>{point.alkalineAluminum.toFixed(4)} mmol</dd></div>
      <div><dt>计量过量酸／碱</dt><dd>{point.acidRetained.toFixed(4)}／{point.baseRetained.toFixed(4)} mmol</dd></div>
    </dl>
    <details><summary>方程与守恒核对</summary>
      <p>{equations.acid}</p><p>{equations.restoreFromAcid}</p><p>{equations.base}</p>
      <p>铝余量 {point.aluminumResidual.toExponential(2)} mmol，电荷余量 {point.chargeResidual.toExponential(2)} mmol。</p>
    </details>
    <button type="button" onClick={exportCsv}>导出两性计量 CSV</button>
  </section>
}
