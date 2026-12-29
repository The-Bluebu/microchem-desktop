import { downloadBlob } from '../../export/exportUtils'
import {
  createManganeseSulfideSampler, manganeseSulfide, type ManganeseSulfideState,
} from '../simulation/manganese-sulfide/manganeseSulfideModel'

const micromoles = (value: number) => (value * 1e6).toFixed(4) + ' µmol'

export function ManganeseSulfidePhaseLedger({ state }: { state: ManganeseSulfideState }) {
  const { ph, alpha2, dissolvedManganeseMol, totalSulfideMol, freeSulfideMol, endpointRegime } = state.manganeseSulfide
  const solid = state.initial['manganese-ii-sulfide'] ?? 0
  function exportCsv() {
    const header = ['ph', 'alpha2', 'solid_umol', 'dissolved_mn_umol', 'total_sulfide_umol', 'free_sulfide_umol', 'q_over_ksp', 'endpoint_regime']
    const rows = []
    for (let ph = 0; ph <= 14; ph += 1) {
      const sample = createManganeseSulfideSampler({ first: solid * 1e6, second: ph })(1)
      rows.push([
        ph.toFixed(0),
        sample.manganeseSulfide.alpha2.toExponential(4),
        (solid * 1e6).toFixed(4),
        (sample.amounts['manganese-ii-ion']! * 1e6).toFixed(4),
        (sample.manganeseSulfide.totalSulfideMol * 1e6).toFixed(4),
        (sample.manganeseSulfide.freeSulfideMol * 1e6).toExponential(4),
        sample.endpoint > 0 ? (sample.reactionQuotient / manganeseSulfide.ksp).toFixed(4) : '0.0000',
        sample.manganeseSulfide.endpointRegime,
      ].join(','))
    }
    const meta = [
      '# Microchem manganese(II) sulfide dissolution vs pH',
      '# Ksp=' + manganeseSulfide.ksp + '; Ka1=' + manganeseSulfide.ka1 + '; Ka2=' + manganeseSulfide.ka2 + '; volume_L=' + manganeseSulfide.volumeL,
      '# sources=' + manganeseSulfide.sources.map(({ locator }) => locator).join(' | '),
    ]
    downloadBlob(new Blob([[...meta, header.join(','), ...rows].join('\n') + '\n'], { type: 'text/csv' }),
      'microchem-mns-dissolution-ph.csv')
  }
  return <section aria-label="硫化锰溶解和酸度账">
    <h3>酸度与硫形态</h3>
    <dl aria-label="硫化锰溶解读数">
      <div><dt>固定 pH</dt><dd>{ph.toFixed(1)}</dd></div>
      <div><dt>溶解的锰(Ⅱ)</dt><dd>{micromoles(dissolvedManganeseMol)}</dd></div>
      <div><dt>总溶解硫</dt><dd>{micromoles(totalSulfideMol)}</dd></div>
      <div><dt>自由 S²⁻</dt><dd>{freeSulfideMol.toExponential(2)} mol（占 {alpha2.toExponential(2)}）</dd></div>
      <div><dt>当前 Qₛₚ／Kₛₚ</dt><dd>{state.endpoint > 0 ? (state.reactionQuotient / manganeseSulfide.ksp).toFixed(4) : '—'}</dd></div>
      <div><dt>计算终点</dt><dd>{endpointRegime === 'saturated' ? '饱和 · 固相剩余' : '未饱和 · 固相耗尽'}</dd></div>
    </dl>
    <p>pH 只改变 S²⁻ 在总溶解硫中的比例；固相存在时 Qₛₚ 仍等于 Kₛₚ。缓冲对的电荷与酸碱反应未建模。</p>
    <button onClick={exportCsv}>导出硫化锰 pH 曲线 CSV</button>
  </section>
}