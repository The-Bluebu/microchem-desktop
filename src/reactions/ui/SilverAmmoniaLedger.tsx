import { downloadBlob } from '../../export/exportUtils'
import {
  createSilverAmmoniaSampler, silverAmmonia, type SilverAmmoniaState,
} from '../simulation/silver-ammonia/silverAmmoniaModel'

const micromoles = (value: number) => (value * 1e6).toFixed(4) + ' µmol'

export function SilverAmmoniaLedger({ state }: { state: SilverAmmoniaState }) {
  const {
    ph, alphaNh3, dissolvedSilverChlorideMol, freeSilverMol, complexMol, freeAmmoniaMol,
    ammoniumMol, totalNitrogenMol, endpointRegime, nitrogenResidualMol, silverResidualMol,
    chlorideResidualMol,
  } = state.silverAmmonia
  const solid = state.initial['silver-chloride'] ?? 0

  function exportCsv() {
    const header = ['total_nh3_umol', 'solid_umol', 'dissolved_agcl_umol', 'free_ag_mol_per_l', 'complex_umol', 'free_nh3_umol', 'nh4_umol', 'q_over_ksp', 'regime']
    const rows = []
    for (let dose = 0; dose <= 200; dose += 5) {
      const sample = createSilverAmmoniaSampler({ first: solid * 1e6, second: dose })(1)
      const data = sample.silverAmmonia
      rows.push([
        dose.toFixed(0),
        (solid * 1e6).toFixed(4),
        (data.dissolvedSilverChlorideMol * 1e6).toFixed(4),
        (data.freeSilverMol / silverAmmonia.volumeL).toExponential(4),
        (data.complexMol * 1e6).toFixed(4),
        (data.freeAmmoniaMol * 1e6).toFixed(4),
        (data.ammoniumMol * 1e6).toFixed(4),
        (sample.reactionQuotient / silverAmmonia.ksp).toFixed(4),
        data.endpointRegime,
      ].join(','))
    }
    const meta = [
      '# Microchem silver chloride dissolution in ammonia',
      '# pH=' + silverAmmonia.ph + '; Ksp=' + silverAmmonia.ksp + '; Kf=' + silverAmmonia.kf + '; Ka_NH4=' + silverAmmonia.ka + '; volume_L=' + silverAmmonia.volumeL,
      '# sources=' + silverAmmonia.sources.map(({ locator }) => locator).join(' | '),
    ]
    downloadBlob(new Blob([[...meta, header.join(','), ...rows].join('\n') + '\n'], { type: 'text/csv' }),
      'microchem-agcl-ammonia-dissolution.csv')
  }

  return <section aria-label="氯化银氨络合溶解账">
    <h3>络合与物料账</h3>
    <dl aria-label="氯化银氨络合读数">
      <div><dt>固定 pH</dt><dd>{ph.toFixed(1)}</dd></div>
      <div><dt>游离 NH₃ 占总氨比例</dt><dd>{alphaNh3.toFixed(3)}</dd></div>
      <div><dt>溶解的 AgCl</dt><dd>{micromoles(dissolvedSilverChlorideMol)}</dd></div>
      <div><dt>二氨合银(Ⅰ)</dt><dd>{micromoles(complexMol)}</dd></div>
      <div><dt>游离 Ag⁺</dt><dd>{micromoles(freeSilverMol)}（{(freeSilverMol / silverAmmonia.volumeL).toExponential(2)} mol/L）</dd></div>
      <div><dt>游离 NH₃／NH₄⁺</dt><dd>{micromoles(freeAmmoniaMol)}／{micromoles(ammoniumMol)}</dd></div>
      <div><dt>投入总氨</dt><dd>{micromoles(totalNitrogenMol)}</dd></div>
      <div><dt>Qₛₚ／Kₛₚ</dt><dd>{(state.reactionQuotient / silverAmmonia.ksp).toFixed(4)}</dd></div>
      <div><dt>计算终点</dt><dd>{endpointRegime === 'saturated' ? '饱和 · 固相剩余' : '未饱和 · 固相耗尽'}</dd></div>
      <div><dt>物料余量（Ag／Cl／N）</dt><dd>{silverResidualMol.toExponential(1)}／{chlorideResidualMol.toExponential(1)}／{nitrogenResidualMol.toExponential(1)} mol</dd></div>
    </dl>
    <p>Ksp 不随氨浓度改变；氨只是通过络合降低游离 Ag⁺。pH 固定 10.0，缓冲对的电荷与酸碱反应未建模。</p>
    <button onClick={exportCsv}>导出氯化银氨溶解 CSV</button>
  </section>
}