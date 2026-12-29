import { downloadBlob } from '../../export/exportUtils'
import type { SimulationState } from '../simulation/model'

const fields = [
  ['ethanol', '剩余乙醇'], ['oxygen', '剩余 O₂ 当量'], ['ethanal', '生成乙醛'], ['water', '净生成水'],
] as const
const format = (mol: number) => (mol * 1e6).toFixed(4)

export function EthanolOxidationLedger({ state, sampler }: {
  state: SimulationState
  sampler: (progress: number) => SimulationState
}) {
  const read = (point: SimulationState) => [...fields.map(([id]) => point.amounts[id] ?? 0), point.electronMol ?? 0].map(format)
  const labels = [...fields.map(([, label]) => label), '碳的形式失电子量']
  function exportCsv() {
    const metadata = '# Designated product: ethanal. Oxygen is an oxidant equivalent. Progress is a model coordinate.'
    const header = 'progress,ethanol_umol,oxygen_equivalent_umol,ethanal_umol,net_water_umol,formal_electron_umol'
    const rows = Array.from({ length: 11 }, (_, i) => [(i / 10).toFixed(1), ...read(sampler(i / 10))].join(','))
    downloadBlob(new Blob([[metadata, header, ...rows].join('\n') + '\n'], { type: 'text/csv' }), 'microchem-ethanol-to-ethanal.csv')
  }
  return <section aria-label="乙醇氧化计量账">
    <h3>乙醇至乙醛的指定通道</h3>
    <dl aria-label="乙醇氧化读数">
      {read(state).map((value, index) => <div key={labels[index]}>
        <dt>{labels[index]}</dt><dd>{value} µmol</dd>
      </div>)}
    </dl>
    <p>甲基碳始终为 −3。连接羟基的碳从 −1 变为羰基碳的 +1，每生成一份乙醛记两份形式电子。</p>
    <button type="button" onClick={exportCsv}>导出乙醇氧化计量 CSV</button>
  </section>
}
