import { downloadBlob } from '../../export/exportUtils'
import {
  createMagnesiumHydroxideAmmoniumSampler, magnesiumHydroxideAmmonium, type MagnesiumHydroxideAmmoniumState,
} from '../simulation/magnesium-hydroxide-ammonium/magnesiumHydroxideAmmoniumModel'

const micromoles = (value: number) => (value * 1e6).toFixed(4) + ' µmol'

export function MagnesiumHydroxideAmmoniumLedger({ state }: { state: MagnesiumHydroxideAmmoniumState }) {
  const detail = state.magnesiumHydroxideAmmonium
  const solid = state.initial['magnesium-hydroxide'] ?? 0
  const remaining = state.amounts['magnesium-hydroxide'] ?? 0
  function exportCsv() {
    const header = ['total_nh4cl_umol', 'solid_umol', 'ph', 'dissolved_mg_umol', 'ammonia_umol', 'ammonium_umol', 'q_over_ksp', 'endpoint_regime']
    const rows = []
    for (let dose = 0; dose <= 200; dose += 10) {
      const sample = createMagnesiumHydroxideAmmoniumSampler({ first: solid * 1e6, second: dose })(1)
      const item = sample.magnesiumHydroxideAmmonium
      rows.push([
        dose.toFixed(0),
        (solid * 1e6).toFixed(4),
        item.ph.toFixed(2),
        (sample.extent * 1e6).toFixed(4),
        (item.ammoniaMol * 1e6).toFixed(4),
        (item.ammoniumMol * 1e6).toFixed(4),
        sample.endpoint > 0 ? (sample.reactionQuotient / magnesiumHydroxideAmmonium.ksp).toFixed(4) : '0.0000',
        item.endpointRegime,
      ].join(','))
    }
    const meta = [
      '# Microchem magnesium hydroxide dissolution in ammonium chloride',
      '# Ksp=' + magnesiumHydroxideAmmonium.ksp + '; Kb=' + magnesiumHydroxideAmmonium.kb + '; Kw=' + magnesiumHydroxideAmmonium.kw + '; volume_L=' + magnesiumHydroxideAmmonium.volumeL,
      '# sources=' + magnesiumHydroxideAmmonium.sources.map(({ locator }) => locator).join(' | '),
    ]
    downloadBlob(new Blob([[...meta, header.join(','), ...rows].join('\n') + '\n'], { type: 'text/csv' }),
      'microchem-mgoh2-ammonium.csv')
  }
  return <section aria-label="氢氧化镁铵盐溶解">
    <h3>铵盐剂量与溶液酸度</h3>
    <dl aria-label="氢氧化镁铵盐溶解读数">
      <div><dt>pH</dt><dd>{detail.ph.toFixed(2)}</dd></div>
      <div><dt>溶解的镁(Ⅱ)</dt><dd>{micromoles(detail.dissolvedMagnesiumMol)}</dd></div>
      <div><dt>剩余固相</dt><dd>{micromoles(remaining)}</dd></div>
      <div><dt>总氨（NH₃ + NH₄⁺）</dt><dd>{micromoles(detail.ammoniumMol + detail.ammoniaMol)}</dd></div>
      <div><dt>NH₃</dt><dd>{micromoles(detail.ammoniaMol)}</dd></div>
      <div><dt>NH₄⁺</dt><dd>{micromoles(detail.ammoniumMol)}</dd></div>
      <div><dt>当前 Qₛₚ／Kₛₚ</dt><dd>{state.endpoint > 0 ? (state.reactionQuotient / magnesiumHydroxideAmmonium.ksp).toFixed(4) : '0.0000'}</dd></div>
      <div><dt>计算终点</dt><dd>{detail.endpointRegime === 'saturated' ? '饱和 · 固相剩余' : '未饱和 · 固相耗尽'}</dd></div>
    </dl>
    <p>铵根消耗溶解产生的氢氧根，促使更多固相溶解。计算终点若仍有固相，Qₛₚ 等于 Kₛₚ。固相耗尽时，溶液可以未饱和。播放轴按物料守恒插值，pH 逐帧由电荷平衡计算。</p>
    <button onClick={exportCsv}>导出氢氧化镁铵盐曲线 CSV</button>
  </section>
}
