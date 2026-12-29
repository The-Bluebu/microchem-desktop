import { fluorite, type FluoriteState } from '../simulation/fluorite/fluoriteModel'

const micromoles = (value: number) => (value * 1e6).toFixed(4) + ' µmol'

export function FluoritePhaseLedger({ state }: { state: FluoriteState }) {
  const { dissolvedFluorideFromSolidMol, commonFluorideMol, endpointRegime, calciumResidualMol, fluorideResidualMol,
    chargeResidualMol } = state.fluorite
  return <section aria-label="萤石溶解和共同离子账">
    <h3>共同离子与终态</h3>
    <dl aria-label="萤石溶解读数">
      <div><dt>预存水相氟</dt><dd>{micromoles(commonFluorideMol)}</dd></div>
      <div><dt>来自固相的水相氟</dt><dd>{micromoles(dissolvedFluorideFromSolidMol)}</dd></div>
      <div><dt>当前 Qₛₚ／Kₛₚ</dt><dd>{(state.reactionQuotient / fluorite.ksp).toFixed(4)}</dd></div>
      <div><dt>计算终点</dt><dd>{endpointRegime === 'saturated' ? '饱和' : '未饱和 · 固相耗尽'}</dd></div>
    </dl>
    <p>在固定虚拟体积下比较 Qₛₚ 的 Ca²⁺ 一次项与 F⁻ 二次项。</p>
    <details>
      <summary>钙、氟与电荷余差</summary>
      <p>钙 {calciumResidualMol.toExponential(2)} mol，氟 {fluorideResidualMol.toExponential(2)} mol，
        电荷 {chargeResidualMol.toExponential(2)} mol 当量。</p>
    </details>
  </section>
}
