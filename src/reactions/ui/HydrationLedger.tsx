import { downloadBlob } from '../../export/exportUtils'
import { naclHydrationCsv } from '../expansion/nacl-hydration/naclHydrationModel'
import type { HydrationFrame } from '../simulation/naclHydrationSweep'

export function HydrationLedger({ state }: { state: HydrationFrame }) {
  const p = state.hydration
  const status = !p.saltG ? '纯水' : p.progress < 1 ? '溶解过程示意'
    : !p.saturatedAtEnd ? '未饱和 · 全溶' : p.solidG > 0 ? '饱和 · 固相剩余' : '恰好饱和'
  return <section className="rx-panel rx-quantity" aria-label="食盐溶解读数">
    <h2>25 °C · {status}</h2>
    <dl>
      <div><dt>总水量</dt><dd>{p.waterG.toFixed(2)} g</dd></div>
      <div><dt>溶解容量</dt><dd>{p.capacityG.toFixed(3)} g</dd></div>
      <div><dt>已溶食盐</dt><dd>{p.dissolvedG.toFixed(3)} g</dd></div>
      <div><dt>剩余固体</dt><dd>{p.solidG.toFixed(3)} g</dd></div>
      <div><dt>Na⁺／Cl⁻</dt><dd>{p.sodiumMmol.toFixed(3)}／{p.chlorideMmol.toFixed(3)} mmol</dd></div>
      <div><dt>质量摩尔浓度</dt><dd>{p.molality.toFixed(4)} mol/kg</dd></div>
      <div><dt>盐质量残差</dt><dd>{p.saltResidualG.toExponential(1)} g</dd></div>
      <div><dt>水相净电荷</dt><dd>{p.liquidChargeMmol} mmol</dd></div>
    </dl>
    <button type="button" onClick={() => downloadBlob(new Blob([naclHydrationCsv(p)], { type: 'text/csv;charset=utf-8' }),
      'microchem-hydration-player.csv')}>导出溶解 CSV</button>
  </section>
}
