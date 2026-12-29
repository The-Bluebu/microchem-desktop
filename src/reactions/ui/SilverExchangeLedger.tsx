import type { SimulationState } from '../simulation/model'
import { silverExchangeInventory } from '../simulation/silverExchangeInventory'
import './silver-exchange-ledger.css'

const numbers = new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 4, useGrouping: false })
const format = (value: number) => numbers.format(Math.abs(value) < 1e-12 ? 0 : value)

export function SilverExchangeLedger({ state }: { state: SimulationState }) {
  const { solids, aqueous, elements, endpoint } = silverExchangeInventory(state)
  return <section className="rx-silver-ledger" aria-label="银盐固液计量账">
    <h3>固相与水相</h3>
    <dl aria-label="银盐分相物质的量">
      <div><dt>固相 AgCl</dt><dd>{format(solids.agCl)} mol</dd></div>
      <div><dt>固相 AgI</dt><dd>{format(solids.agI)} mol</dd></div>
      <div><dt>水相 Cl⁻</dt><dd>{format(aqueous.chloride)} mol</dd></div>
      <div><dt>水相 I⁻</dt><dd>{format(aqueous.iodide)} mol</dd></div>
    </dl>
    <p>正向计量上限 {format(endpoint)} mol。该值只由两种初始量决定。平衡组成另见银盐固相转化专题实验。</p>
    <table aria-label="银氯碘元素守恒账">
      <caption>元素的物质的量（mol）</caption>
      <thead><tr><th scope="col">元素</th><th scope="col">初始</th><th scope="col">固相</th><th scope="col">水相</th><th scope="col">余差</th></tr></thead>
      <tbody>{elements.map(({ element, initialMol, solidMol, aqueousMol, residualMol }) => (
        <tr key={element}><th scope="row">{element}</th><td>{format(initialMol)}</td><td>{format(solidMol)}</td>
          <td>{format(aqueousMol)}</td><td>{format(residualMol)}</td></tr>
      ))}</tbody>
    </table>
    <p>固相的 Ag 保持总量守恒。Cl 与 I 在两相之间重新分配，读数按各自精度显示。</p>
  </section>
}
