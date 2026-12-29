import { downloadBlob } from '../../export/exportUtils'
import { leadIodide, leadIodideIds, isLeadIodideState, type LeadIodideState } from '../simulation/lead-iodide/leadIodideModel'
import type { SimulationState } from '../simulation/model'

const micromoles = (value: number) => (value * 1e6).toFixed(4) + ' µmol'

export function LeadIodidePhaseLedger({ state, sampler }: {
  state: LeadIodideState
  sampler: (progress: number) => SimulationState
}) {
  const { dissolvedLeadMol, commonIodideMol, endpointRegime } = state.leadIodide
  function exportCsv() {
    const header = ['progress', 'solid_umol', 'lead_umol', 'iodide_umol', 'q_over_ksp', 'endpoint_regime']
    const rows = Array.from({ length: 11 }, (_, index) => {
      const sample = sampler(index / 10)
      if (!isLeadIodideState(sample)) throw new Error('碘化铅采样状态缺失。')
      return [
        (index / 10).toFixed(2),
        (sample.amounts[leadIodideIds.solid]! * 1e6).toFixed(4),
        (sample.amounts[leadIodideIds.lead]! * 1e6).toFixed(4),
        (sample.amounts[leadIodideIds.iodide]! * 1e6).toFixed(4),
        (sample.reactionQuotient / leadIodide.ksp).toExponential(4),
        sample.leadIodide.endpointRegime,
      ].join(',')
    })
    const meta = [
      '# Microchem lead(II) iodide dissolution',
      '# Ksp=' + leadIodide.ksp + '; log10Ksp=' + leadIodide.logKsp.toFixed(4) + '; volume_L=' + leadIodide.volumeL,
      '# source=' + leadIodide.source.locator,
    ]
    downloadBlob(new Blob([[...meta, header.join(','), ...rows].join('\n') + '\n'], { type: 'text/csv' }),
      'microchem-lead-iodide-dissolution.csv')
  }
  return <section aria-label="碘化铅溶解和共同离子账">
    <h3>共同离子与终态</h3>
    <dl aria-label="碘化铅溶解读数">
      <div><dt>预存水相碘</dt><dd>{micromoles(commonIodideMol)}</dd></div>
      <div><dt>来自固相的铅</dt><dd>{micromoles(dissolvedLeadMol)}</dd></div>
      <div><dt>当前 Qₛₚ／Kₛₚ</dt><dd>{(state.reactionQuotient / leadIodide.ksp).toFixed(4)}</dd></div>
      <div><dt>计算终点</dt><dd>{endpointRegime === 'saturated' ? '饱和' : '未饱和 · 固相耗尽'}</dd></div>
    </dl>
    <p>固定虚拟体积下比较 Qₛₚ 与 c(Pb²⁺)·c(I⁻)²。预存碘离子越多，能溶解的固相越少。</p>
    <button onClick={exportCsv}>导出碘化铅溶解 CSV</button>
    <details>
      <summary>铅、碘与电荷余量</summary>
      <p>铅 {state.leadIodide.leadResidualMol.toExponential(2)} mol，碘 {state.leadIodide.iodideResidualMol.toExponential(2)} mol，
        电荷 {state.leadIodide.chargeResidualMol.toExponential(2)} mol 当量。</p>
    </details>
  </section>
}