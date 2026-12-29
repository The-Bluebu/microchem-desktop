import { downloadBlob } from '../../export/exportUtils'
import { esterInventoryLabels, esterPlayerK, isEsterAdditionState, type EsterAdditionState } from '../simulation/esterAddition'
import type { SimulationState } from '../simulation/model'

export function EsterAdditionLedger({ state, sampler }: {
  state: EsterAdditionState
  sampler: (progress: number) => SimulationState
}) {
  const data = state.esterAddition
  function exportCsv() {
    const metadata = '# OpenStax Chemistry 2e §20.3 Esters; ideal liquid model; teaching K=' + esterPlayerK
    const header = 'progress,added_ethanol_model_units,added_water_model_units,mixed_q_over_k,shifted_q_over_k,net_extent,acetic_acid,ethanol,ethyl_acetate,water,c_residual,h_residual,o_residual'
    const rows = Array.from({ length: 21 }, (_, index) => {
      const sample = sampler(index / 20)
      if (!isEsterAdditionState(sample)) throw new Error('酯化平衡采样状态缺失。')
      const p = sample.esterAddition
      return [
        sample.time.toFixed(2), p.addedEthanol.toFixed(4), p.addedWater.toFixed(4),
        (10 ** p.mixedLogRatio).toFixed(8), (10 ** p.logResidual).toFixed(8), p.extent.toFixed(8),
        ...esterInventoryLabels.map(([key]) => p.amounts[key].toFixed(8)),
        p.conservation.carbon.toExponential(4), p.conservation.hydrogen.toExponential(4), p.conservation.oxygen.toExponential(4),
      ].join(',')
    })
    downloadBlob(new Blob([[metadata, header, ...rows].join('\n') + '\n'], { type: 'text/csv' }), 'microchem-ester-addition.csv')
  }
  return <section className="rx-panel rx-quantity" aria-label="酯化平衡读数">
    <h2>混合与新平衡</h2>
    <dl>
      <div><dt>当前加入乙醇</dt><dd>{data.addedEthanol.toFixed(2)} 份</dd></div>
      <div><dt>当前加入水</dt><dd>{data.addedWater.toFixed(2)} 份</dd></div>
      <div><dt>混合即刻 Q/K</dt><dd>{(10 ** data.mixedLogRatio).toFixed(4)}</dd></div>
      <div><dt>新平衡 Q/K</dt><dd>{(10 ** data.logResidual).toFixed(4)}</dd></div>
      <div><dt>平衡移动方向</dt><dd>{Math.abs(data.extent) < 1e-10 ? '原平衡无移动' : data.extent > 0 ? '向酯化方向移动' : '向水解方向移动'}</dd></div>
    </dl>
    <table aria-label="酯化模型份数">
      <thead><tr><th scope="col">物种</th><th scope="col">混合即刻</th><th scope="col">新平衡</th></tr></thead>
      <tbody>{esterInventoryLabels.map(([key, name]) => <tr key={key}>
        <th scope="row">{name}</th><td>{data.mixed[key].toFixed(4)}</td><td>{data.amounts[key].toFixed(4)}</td>
      </tr>)}</tbody>
    </table>
    <details><summary>守恒核对</summary><p>
      C {data.conservation.carbon.toExponential(2)}，H {data.conservation.hydrogen.toExponential(2)}，O {data.conservation.oxygen.toExponential(2)} 模型份。
    </p></details>
    <button type="button" onClick={exportCsv}>导出酯化平衡 CSV</button>
  </section>
}
