import { downloadBlob } from '../../export/exportUtils'
import type { SimulationState } from '../simulation/model'

const inventoryKeys = ['iron-ii-hydroxide', 'oxygen', 'iron-iii-hydroxide', 'water'] as const
const names = ['剩余 Fe(OH)₂', '剩余溶解氧', '理想 Fe(OH)₃', '剩余水']
const amount = (mol: number) => (mol * 1e6).toFixed(4)

export function FerrousHydroxideLedger({ state, sampler }: {
  state: SimulationState
  sampler: (progress: number) => SimulationState
}) {
  const limiting = ['iron-ii-hydroxide', 'oxygen']
    .filter((id) => state.limitingSpecies.includes(id))
    .map((id) => id === 'oxygen' ? '溶解氧' : '氢氧化亚铁')
  function exportCsv() {
    const rows = Array.from({ length: 11 }, (_, index) => {
      const point = sampler(index / 10)
      return [point.time.toFixed(1), ...inventoryKeys.map((id) => amount(point.amounts[id] ?? 0)),
        amount(point.electronMol ?? 0)].join(',')
    })
    const header = 'progress,fe_ii_solid_umol,dissolved_oxygen_umol,ideal_fe_iii_solid_umol,water_umol,transferred_electron_umol'
    downloadBlob(new Blob([[header, ...rows].join('\n') + '\n'], { type: 'text/csv' }), 'microchem-ferrous-hydroxide.csv')
  }
  return <section aria-label="氢氧化亚铁氧化计量账">
    <h3>氧化还原计量</h3>
    <dl aria-label="氢氧化亚铁氧化读数">
      {inventoryKeys.map((id, index) => <div key={id}>
        <dt>{names[index]}</dt><dd>{amount(state.amounts[id] ?? 0)} µmol</dd>
      </div>)}
      <div><dt>形式转移电子量</dt><dd>{amount(state.electronMol ?? 0)} µmol</dd></div>
      <div><dt>计算终点的限量物质</dt><dd>{limiting.join('、') || '—'}</dd></div>
    </dl>
    <button type="button" onClick={exportCsv}>导出氢氧化亚铁计量 CSV</button>
  </section>
}
