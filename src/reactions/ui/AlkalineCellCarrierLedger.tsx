import type { AlkalineZincManganeseState } from '../simulation/cell-transport-carrier/alkalineZincManganeseModel'

const amount = (value: number) => (value * 1e6).toFixed(3) + ' µmol'
const formattedResidual = (value: number) => value.toExponential(2)

export function AlkalineCellCarrierLedger({ state }: { state: AlkalineZincManganeseState }) {
  const { electronsMol, hydroxideMol, waterMol, residualsMol } = state.carrierLedger
  return <section aria-label="锌锰电池两极计量账">
    <h3>电子、氢氧根与水</h3>
    <dl className="chemistry-chart-point" aria-label="锌锰电池载流读数">
      <div><dt>外路电子 · 由负极到正极</dt><dd>{amount(electronsMol.releasedAtAnode)}</dd></div>
      <div><dt>氢氧根 · 由正极账到负极账</dt><dd>{amount(hydroxideMol.consumedAtAnode)}</dd></div>
      <div><dt>正极耗水</dt><dd>{amount(waterMol.cathodeConsumed)}</dd></div>
      <div><dt>负极产水</dt><dd>{amount(waterMol.anodeProduced)}</dd></div>
      <div><dt>两极合计净耗水</dt><dd>{amount(waterMol.netConsumed)}</dd></div>
    </dl>
    <p>以两个理想净半反应核对载流与水账。图示路径说明计量方向。</p>
    <details>
      <summary>分极余差</summary>
      <p>电子 {formattedResidual(residualsMol.electrons)} mol，氢氧根 {formattedResidual(residualsMol.hydroxide)} mol，
        水 {formattedResidual(residualsMol.waterLedger)} mol。</p>
      <p>负极电荷 {formattedResidual(residualsMol.anodeCharge)} mol 当量，正极电荷 {formattedResidual(residualsMol.cathodeCharge)} mol 当量。</p>
    </details>
  </section>
}
