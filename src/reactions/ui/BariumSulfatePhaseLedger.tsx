import {
  bariumSulfatePhase, type BariumSulfatePhaseState,
} from '../simulation/barium-sulfate-phase/bariumSulfatePhaseModel'

const saturationLabels = { undersaturated: '未饱和', saturated: '饱和', supersaturated: '过饱和' } as const
const ratio = (value: number) => (value / bariumSulfatePhase.ksp).toFixed(4)

export function BariumSulfatePhaseLedger({ state }: { state: BariumSulfatePhaseState }) {
  const { currentSaturation, initialQsp, equilibriumQsp, solidPresent, bariumResidualMol, sulfateResidualMol,
    chargeResidualMol } = state.bariumSulfate
  return <section aria-label="硫酸钡饱和与守恒账">
    <h3>水相离子积与固相</h3>
    <dl>
      <div><dt>初始 Qₛₚ／Kₛₚ</dt><dd>{ratio(initialQsp)}</dd></div>
      <div><dt>当前 Qₛₚ／Kₛₚ</dt><dd>{ratio(state.reactionQuotient)}</dd></div>
      <div><dt>计算终点 Qₛₚ／Kₛₚ</dt><dd>{ratio(equilibriumQsp)}</dd></div>
      <div><dt>当前状态</dt><dd>{saturationLabels[currentSaturation]} · {solidPresent ? '有固相' : '无固相'}</dd></div>
    </dl>
    <p>固定 40 mL、25 °C。USGS 溶度积 Kₛₚ ≈ 1.072×10⁻¹⁰。比值采用无量纲活度近似。</p>
    <details>
      <summary>检查钡、硫酸根与电荷余差</summary>
      <p>钡 {bariumResidualMol.toExponential(2)} mol，硫酸根 {sulfateResidualMol.toExponential(2)} mol，
        计入旁观离子后的电荷 {chargeResidualMol.toExponential(2)} mol。</p>
    </details>
  </section>
}
