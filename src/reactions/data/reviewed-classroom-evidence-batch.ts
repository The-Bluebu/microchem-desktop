import { parseEquation, type ReactionRecord, type Term } from '../core'

const appendixUrl = 'https://openstax.org/books/chemistry-2e/pages/l-standard-electrode-half-cell-potentials'
const conventionUrl = 'https://openstax.org/books/chemistry-2e/pages/17-3-electrode-and-cell-potentials'

const species: Readonly<Record<string, readonly [id: string, name: string, structureId?: string]>> = {
  'e⁻': ['electron', '电子'], 'H⁺': ['proton', '氢离子'], 'H₃O⁺': ['hydronium', '水合氢离子'],
  'OH⁻': ['hydroxide', '氢氧根'], 'H₂O': ['water', '水', 'h2o'],
  'O₂': ['oxygen', '氧气', 'mol-mymofizgzyhomd-uhfffaoysa-n'],
  'H₂O₂': ['hydrogen-peroxide', '过氧化氢', 'mol-mhajpdpjqmaiiy-uhfffaoysa-n'],
  'NH₃': ['ammonia', '氨', 'nh3'], 'NO₃⁻': ['nitrate', '硝酸根'], 'NO₂⁻': ['nitrite', '亚硝酸根'], 'Cl⁻': ['chloride', '氯离子'],
  '[PtCl₆]²⁻': ['hexachloroplatinate-iv', '六氯合铂(Ⅳ)离子'], '[PtCl₄]²⁻': ['tetrachloroplatinate-ii', '四氯合铂(Ⅱ)离子'],
  Ag: ['silver-metal', '银'], '[Ag(NH₃)₂]⁺': ['diamminesilver-i', '二氨合银(Ⅰ)离子'],
  Al: ['aluminium-metal', '铝'], 'Al³⁺': ['aluminium-ion', '铝离子'],
  Ba: ['barium-metal', '钡'], 'Ba²⁺': ['barium-ion', '钡离子'],
  Ca: ['calcium-metal', '钙'], 'Ca²⁺': ['calcium-ion', '钙离子'],
  Co: ['cobalt-metal', '钴'], 'Co²⁺': ['cobalt-ii-ion', '钴(Ⅱ)离子'],
  '[Co(NH₃)₆]²⁺': ['hexaamminecobalt-ii', '六氨合钴(Ⅱ)离子'],
  '[Co(NH₃)₆]³⁺': ['hexaamminecobalt-iii', '六氨合钴(Ⅲ)离子'],
  Cu: ['copper-metal', '铜'], 'Cu⁺': ['cuprous', '铜(Ⅰ)离子'], 'Cu²⁺': ['cupric', '铜(Ⅱ)离子'],
  Fe: ['iron-metal', '铁'], 'Fe(OH)₂': ['iron-ii-hydroxide', '氢氧化亚铁'],
  'Mn²⁺': ['manganese-ii-ion', '锰(Ⅱ)离子'], 'MnO₂': ['manganese-dioxide', '二氧化锰'],
  'MnO₄⁻': ['permanganate', '高锰酸根'], 'Mn(OH)₂': ['manganese-ii-hydroxide', '氢氧化锰(Ⅱ)'],
  Ni: ['nickel-metal', '镍'], 'Ni²⁺': ['nickel-ii-ion', '镍(Ⅱ)离子'],
  '[Ni(NH₃)₆]²⁺': ['hexaamminenickel-ii', '六氨合镍(Ⅱ)离子'],
  Sn: ['tin-metal', '锡'], 'Sn²⁺': ['tin-ii-ion', '锡(Ⅱ)离子'], 'Sn⁴⁺': ['tin-iv-ion', '锡(Ⅳ)离子'],
}

type Row = readonly [id: string, title: string, expression: string, volts: string, boundary: string]

// Table L1 lists reduction directions. These are equilibrium references for individual half-cells.
const rows: readonly Row[] = [
  ['diammine-silver-metal-reduction', '二氨合银(Ⅰ)离子还原为银',
    '[Ag(NH₃)₂]⁺(aq) + e⁻ → Ag(s) + 2 NH₃(aq)', '+0.373', '在反应账中释放两个氨配体。用于与游离银离子电对比较，实际电位还与配体活度有关。'],
  ['aluminium-metal-reduction', '铝(Ⅲ)离子与金属铝电对',
    'Al³⁺(aq) + 3 e⁻ → Al(s)', '−1.662', '以游离铝离子与金属铝为标准态物种。水解、钝化和析氢竞争均需另行考虑。'],
  ['barium-metal-reduction', '钡(Ⅱ)离子与金属钡电对',
    'Ba²⁺(aq) + 2 e⁻ → Ba(s)', '−2.912', '用来理解活泼金属电对的标准热力学顺序。单独的水相半式无法决定实际电解产物。'],
  ['calcium-metal-reduction', '钙(Ⅱ)离子与金属钙电对',
    'Ca²⁺(aq) + 2 e⁻ → Ca(s)', '−2.868', '水相标准电位是电对的热力学参照。水的还原和金属钙与水的反应会改变实际产物。'],
  ['cobalt-ii-metal-reduction', '钴(Ⅱ)离子还原为钴',
    'Co²⁺(aq) + 2 e⁻ → Co(s)', '−0.28', '使用游离钴(Ⅱ)离子。钴的水解、表面状态与络合变化会影响实际行为。'],
  ['hexaamminecobalt-redox-reduction', '六氨合钴的Ⅲ／Ⅱ价电对',
    '[Co(NH₃)₆]³⁺(aq) + e⁻ → [Co(NH₃)₆]²⁺(aq)', '+0.1', '两侧都保留六个氨配体。游离钴离子电对具有不同的标准电位和适用条件。'],
  ['copper-ii-i-reduction', '铜(Ⅱ)离子还原为铜(Ⅰ)离子',
    'Cu²⁺(aq) + e⁻ → Cu⁺(aq)', '+0.153', '只核算游离铜离子的一个电子步骤。铜(Ⅰ)可能歧化、络合或形成固相。'],
  ['copper-i-metal-reduction', '铜(Ⅰ)离子还原为铜',
    'Cu⁺(aq) + e⁻ → Cu(s)', '+0.521', '以游离铜(Ⅰ)离子与金属铜为参照。与铜(Ⅱ)直接接受两个电子的电对分列。'],
  ['ferrous-hydroxide-metal-reduction', '氢氧化亚铁还原为铁',
    'Fe(OH)₂(s) + 2 e⁻ → Fe(s) + 2 OH⁻(aq)', '−0.88', '固体氢氧化物为电对起点，适合对照游离 Fe²⁺ 的半式。固相存续和 pH 影响实际电位。'],
  ['peroxide-water-acid-reduction', '酸性条件下过氧化氢还原为水',
    'H₂O₂(aq) + 2 H₃O⁺(aq) + 2 e⁻ → 4 H₂O(l)', '+1.776', '保留原表的水合氢离子写法。半式只描述作为氧化剂的过氧化氢及其还原产物。'],
  ['manganese-dioxide-hydroxide-reduction', '二氧化锰还原为氢氧化锰(Ⅱ)',
    'MnO₂(s) + 2 H₂O(l) + 2 e⁻ → Mn(OH)₂(s) + 2 OH⁻(aq)', '−0.05', '指定产物为氢氧化锰(Ⅱ)的两电子半式。已收录的 MnOOH 放电机制对应另一条一电子半式。'],
  ['permanganate-manganese-dioxide-reduction', '高锰酸根还原为二氧化锰',
    'MnO₄⁻(aq) + 2 H₂O(l) + 3 e⁻ → MnO₂(s) + 4 OH⁻(aq)', '+0.558', '用水和氢氧根表达指定固相产物。实际产物需按 pH、组成和反应条件判断。'],
  ['manganese-dioxide-aqueous-ii-reduction', '酸性条件下二氧化锰还原为锰(Ⅱ)离子',
    'MnO₂(s) + 4 H⁺(aq) + 2 e⁻ → Mn²⁺(aq) + 2 H₂O(l)', '+1.23', '用酸性水相的二价锰产物对照氢氧根形式下的其他锰固相。有效电位取决于水相组成和固相。'],
  ['nickel-ii-metal-reduction', '游离镍(Ⅱ)离子还原为镍',
    'Ni²⁺(aq) + 2 e⁻ → Ni(s)', '−0.257', '该数值对应游离镍(Ⅱ)。含配体的水溶液需要按形态分布和游离离子活度分析。'],
  ['hexaamminenickel-metal-reduction', '六氨合镍(Ⅱ)还原为镍',
    '[Ni(NH₃)₆]²⁺(aq) + 2 e⁻ → Ni(s) + 6 NH₃(aq)', '−0.49', '还原账目同时记录六个氨配体的释放。氨的质子化与其他络合平衡另行处理。'],
  ['chloridoplatinate-iv-ii-reduction', '氯合铂(Ⅳ)还原为氯合铂(Ⅱ)',
    '[PtCl₆]²⁻(aq) + 2 e⁻ → [PtCl₄]²⁻(aq) + 2 Cl⁻(aq)', '+0.68', '铂接受两个电子，配合物释放两个氯配体。游离氯离子活度影响实际电位及铂的配位形态。'],
  ['nitrate-nitrite-basic-reduction', '碱式水相中硝酸根还原为亚硝酸根',
    'NO₃⁻(aq) + H₂O(l) + 2 e⁻ → NO₂⁻(aq) + 2 OH⁻(aq)', '+0.10', '用氢氧根和亚硝酸根写出标准态反应。亚硝酸根的质子化与其他还原途径依据实际酸度另行判断。'],
  ['oxygen-peroxide-acid-reduction', '酸性条件下氧的两电子还原',
    'O₂(g) + 2 H⁺(aq) + 2 e⁻ → H₂O₂(aq)', '+0.695', '该账目保留过氧化氢这一中间价态。不能仅由标准电位判断电极的两电子与四电子选择性。'],
  ['tin-iv-ii-reduction', '锡(Ⅳ)离子还原为锡(Ⅱ)离子',
    'Sn⁴⁺(aq) + 2 e⁻ → Sn²⁺(aq)', '+0.151', '用游离锡离子定义标准电对。实际酸性水相中的水解和配体效应应依据体系重算。'],
  ['tin-ii-metal-reduction', '锡(Ⅱ)离子还原为锡',
    'Sn²⁺(aq) + 2 e⁻ → Sn(s)', '−0.1375', '指定二价锡到金属锡的电对。该半式与四价锡到二价锡的电对分别记账。'],
]

function identify(term: ReturnType<typeof parseEquation>['reactants'][number]): Term {
  const label = species[term.formula]
  if (!label) throw new Error('半反应物种未登记：' + term.formula)
  const [speciesId, nameZh, structureId] = label
  return { ...term, speciesId, nameZh, structureId }
}

export const reviewedClassroomEvidenceBatch: ReactionRecord[] = rows.map(([id, titleZh, expression, volts, boundary]) => {
  const { reactants, products } = parseEquation(expression)
  return {
    id: 'rx-reviewed-' + id,
    revision: 1,
    titleZh,
    reactants: reactants.map(identify),
    products: products.map(identify),
    modelKind: 'electrochemical',
    scope: 'advanced_reference',
    topics: ['electrochemistry', 'redox'],
    conditions: ['OpenStax 表 L1 的标准还原电位 E° = ' + volts + ' V，以标准氢电极为参照。§17.3 的标准态温度为 298 K。'],
    phenomenon: boundary,
    limitations: ['半式仅描述指定标准态物种的电子账和热力学。组成、pH 与动力学会影响实际过程。'],
    sources: [
      { id: 'openstax-chem2e-l1-' + id, title: 'OpenStax Chemistry 2e 附录 L', url: appendixUrl,
        locator: '表 L1 · ' + expression + ' · E° = ' + volts + ' V（相标按水相半式补足）', kind: 'textbook' },
      { id: 'openstax-chem2e-standard-electrode-convention', title: 'OpenStax Chemistry 2e §17.3', url: conventionUrl,
        locator: 'Standard Electrode Potentials 小节 · 标准氢电极与表列电位的定义', kind: 'textbook' },
    ],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})
