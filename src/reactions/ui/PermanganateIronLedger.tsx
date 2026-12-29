import { downloadBlob } from '../../export/exportUtils'
import type { SimulationState } from '../simulation/model'

const species = [
  ['permanganate', '剩余 MnO₄⁻'], ['ferrous', '剩余 Fe²⁺'], ['proton', '剩余酸当量'],
  ['manganese-ii-ion', '生成 Mn²⁺'], ['ferric', '生成 Fe³⁺'], ['water', '净生成水'],
] as const

export function PermanganateIronLedger({ state, sampler }: {
  state: SimulationState
  sampler: (progress: number) => SimulationState
}) {
  const format = (value: number) => (value * 1e6).toFixed(4)
  const read = (point: SimulationState) => [...species.map(([id]) => point.amounts[id] ?? 0), point.electronMol ?? 0].map(format)
  const limiting = species.filter(([id]) => state.limitingSpecies.includes(id))
    .map(([, name]) => name.replace(/^剩余/, ''))
  function exportCsv() {
    const header = ['progress', ...species.map(([id]) => id + '_umol'), 'electrons_umol']
    const rows = Array.from({ length: 11 }, (_, index) => [(index / 10).toFixed(1), ...read(sampler(index / 10))])
    const csv = [header, ...rows].map((row) => row.join(',')).join('\n') + '\n'
    downloadBlob(new Blob([csv], { type: 'text/csv' }), 'microchem-permanganate-iron.csv')
  }
  const names = [...species.map(([, name]) => name), '形式转移电子量']
  return <section aria-label="酸性高锰酸根计量账">
    <h3>酸性净式计量</h3>
    <dl aria-label="酸性高锰酸根读数">
      {read(state).map((value, index) => <div key={names[index]}>
        <dt>{names[index]}</dt><dd>{value} µmol</dd>
      </div>)}
      <div><dt>计算终点的限量物质</dt><dd>{limiting.join('、') || '—'}</dd></div>
    </dl>
    <p>初始 MnO₄⁻ 固定为 0.5 µmol。读数按生成 Mn²⁺ 的净式计算，酸当量不足时只能给出该通道的计量上限。</p>
    <button type="button" onClick={exportCsv}>导出高锰酸根计量 CSV</button>
  </section>
}
