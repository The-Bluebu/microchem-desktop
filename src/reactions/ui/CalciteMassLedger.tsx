import { atomicWeights, thermogravimetrySources } from '../expansion/thermogravimetry/thermogravimetryModel'
import { calciteMassLedger } from '../simulation/calciteMassModel'
import type { SimulationState } from '../simulation/model'
import './calcite-mass.css'

function measured(value: number) {
  return Math.abs(value) < .0005 ? '0.000' : value.toFixed(3)
}

export function CalciteMassLedger({ state }: { state: SimulationState }) {
  const { initialMass, retainedMass, accountedMass, atoms, mass, massResidual } = calciteMassLedger(state)
  return <>
    <h3>固体留样与气体质量</h3>
    <dl className="rx-calcite-mass" aria-label="方解石模型质量账">
      <div><dt>初始方解石</dt><dd>{measured(initialMass)} g</dd></div>
      <div><dt>固体留样</dt><dd>{measured(retainedMass)} g</dd></div>
      <div><dt>逸出 CO₂</dt><dd>{measured(mass.gas)} g</dd></div>
      <div><dt>固体与气体合计</dt><dd>{measured(accountedMass)} g</dd></div>
      <div><dt>质量余差</dt><dd>{measured(massResidual)} g</dd></div>
    </dl>
    <p>读数保留三位小数，合计按舍入前的质量计算。</p>
    <details>
      <summary>两相原子账与质量依据</summary>
      <table className="rx-calcite-atoms" aria-label="方解石模型原子账">
        <caption>原子的物质的量（mol）</caption>
        <thead><tr>
          <th scope="col">元素</th><th scope="col">初始</th><th scope="col">固体</th><th scope="col">气体</th><th scope="col">余差</th>
        </tr></thead>
        <tbody>{atoms.map(({ element, initialMol, retainedMol, gasMol, residualMol }) => <tr key={element}>
          <th scope="row">{element}</th>
          <td>{measured(initialMol)}</td><td>{measured(retainedMol)}</td>
          <td>{measured(gasMol)}</td><td>{measured(residualMol)}</td>
        </tr>)}</tbody>
      </table>
      <p>用物质的量乘以摩尔质量，按每种物质的相态归入固体或气体。缩略标准原子量取 Ca {atomicWeights.Ca}、C {atomicWeights.C}、O {atomicWeights.O}。</p>
      <a href={thermogravimetrySources.weights.url} target="_blank" rel="noreferrer">{thermogravimetrySources.weights.title}</a>
    </details>
  </>
}
