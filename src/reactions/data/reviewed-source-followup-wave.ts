import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const appendixUrl = 'https://openstax.org/books/chemistry-2e/pages/l-standard-electrode-half-cell-potentials'
const standardElectrodeConvention: EvidenceRef = {
  id: 'openstax-chem2e-standard-electrode-convention',
  title: 'OpenStax Chemistry 2e §17.3',
  url: 'https://openstax.org/books/chemistry-2e/pages/17-3-electrode-and-cell-potentials',
  locator: 'Standard Electrode Potentials · 标准氢电极和表列电位的定义',
  kind: 'textbook',
}

type NamedSpecies = readonly [speciesId: string, nameZh: string]
const species: Readonly<Record<string, NamedSpecies>> = {
  'e⁻': ['electron', '电子'],
  'H⁺': ['proton', '氢离子'],
  'OH⁻': ['hydroxide', '氢氧根'],
  'H₂O': ['water', '水'],
  'F⁻': ['fluoride', '氟离子'],
  'Cl⁻': ['chloride', '氯离子'],
  'Br⁻': ['bromide', '溴离子'],
  '[AlF₆]³⁻': ['hexafluoroaluminate', '六氟合铝(Ⅲ)离子'],
  Al: ['aluminium-metal', '铝'],
  'Co(OH)₃': ['cobalt-iii-hydroxide', '氢氧化钴(Ⅲ)'],
  'Co(OH)₂': ['cobalt-ii-hydroxide', '氢氧化钴(Ⅱ)'],
  '[Cr(OH)₄]⁻': ['tetrahydroxidochromate-iii', '四羟基合铬(Ⅲ)离子'],
  'Cr(OH)₃': ['chromium-iii-hydroxide', '氢氧化铬(Ⅲ)'],
  Cr: ['chromium-metal', '铬'],
  'NiO₂': ['nickel-dioxide', '二氧化镍'],
  'Ni²⁺': ['nickel-ii-ion', '镍(Ⅱ)离子'],
  'Ni(OH)₂': ['nickel-ii-hydroxide', '氢氧化镍(Ⅱ)'],
  '[PdCl₄]²⁻': ['tetrachloropalladate-ii', '四氯合钯(Ⅱ)离子'],
  Pd: ['palladium-metal', '钯'],
  '[PtBr₄]²⁻': ['tetrabromoplatinate-ii', '四溴合铂(Ⅱ)离子'],
  '[PtCl₄]²⁻': ['tetrachloroplatinate-ii', '四氯合铂(Ⅱ)离子'],
  Pt: ['platinum-metal', '铂'],
  '[RhCl₆]³⁻': ['hexachlororhodate-iii', '六氯合铑(Ⅲ)离子'],
  Rh: ['rhodium-metal', '铑'],
  '[SiF₆]²⁻': ['hexafluorosilicate', '六氟合硅酸根'],
  'SiO₂': ['silicon-dioxide', '二氧化硅'],
  Si: ['silicon', '硅'],
  '[SnF₆]²⁻': ['hexafluorostannate-iv', '六氟合锡(Ⅳ)离子'],
  Sn: ['tin-metal', '锡'],
  'Zn(OH)₂': ['zinc-hydroxide', '氢氧化锌'],
  Zn: ['zinc-metal', '锌'],
}

type ElectrodeRow = readonly [id: string, title: string, equation: string, volts: string, comparison: string]

// Each row retains the published reduction direction and displayed precision.
const rows: readonly ElectrodeRow[] = [
  ['hexafluoroaluminate-aluminium-reduction', '六氟合铝(Ⅲ)离子还原为铝',
    '[AlF₆]³⁻(aq) + 3 e⁻ → Al(s) + 6 F⁻(aq)', '−2.07',
    '三电子与六份氟配体各自守恒。与自由 Al³⁺ 还原半式比较时，必须保留两种反应物的化学身份。'],
  ['cobalt-iii-hydroxide-cobalt-ii-hydroxide-reduction', '氢氧化钴(Ⅲ)还原为氢氧化钴(Ⅱ)',
    'Co(OH)₃(s) + e⁻ → Co(OH)₂(s) + OH⁻(aq)', '+0.17',
    '在两个表列固相之间转移一个电子，另释放一份氢氧根。真实固相的水合和组成需独立鉴定。'],
  ['tetrahydroxidochromate-chromium-reduction', '四羟基合铬(Ⅲ)离子还原为铬',
    '[Cr(OH)₄]⁻(aq) + 3 e⁻ → Cr(s) + 4 OH⁻(aq)', '−1.2',
    '起点为表列水相羟基络合物。不能把总铬或名义固体沉淀代入这条半式。'],
  ['chromium-iii-hydroxide-chromium-reduction', '氢氧化铬(Ⅲ)还原为铬',
    'Cr(OH)₃(s) + 3 e⁻ → Cr(s) + 3 OH⁻(aq)', '−1.48',
    '起点为表列名义固相。固相的真实组成、并存的水相络合物及其活度需分别核对。'],
  ['nickel-dioxide-aqueous-nickel-ii-reduction', '二氧化镍还原为水相镍(Ⅱ)',
    'NiO₂(s) + 4 H⁺(aq) + 2 e⁻ → Ni²⁺(aq) + 2 H₂O(l)', '+1.593',
    '按含氢离子的原表半式，终点是自由镍(Ⅱ)。镍氧羟化物电对的组成和守恒式另计。'],
  ['nickel-dioxide-nickel-ii-hydroxide-reduction', '二氧化镍还原为氢氧化镍(Ⅱ)',
    'NiO₂(s) + 2 H₂O(l) + 2 e⁻ → Ni(OH)₂(s) + 2 OH⁻(aq)', '+0.49',
    '按产生氢氧根的原表半式，终点是固体氢氧化镍(Ⅱ)。水相镍(Ⅱ)和电池实际活性相另计。'],
  ['tetrachloropalladate-palladium-reduction', '四氯合钯(Ⅱ)离子还原为钯',
    '[PdCl₄]²⁻(aq) + 2 e⁻ → Pd(s) + 4 Cl⁻(aq)', '+0.591',
    '还原时四份氯转入水相自由离子账目。其他水相钯配合物的分布需单独核对。'],
  ['tetrabromoplatinate-platinum-reduction', '四溴合铂(Ⅱ)离子还原为铂',
    '[PtBr₄]²⁻(aq) + 2 e⁻ → Pt(s) + 4 Br⁻(aq)', '+0.58',
    '按溴配体计量，与同价氯合物分别核对。配体种类和自由活度影响电位解释。'],
  ['tetrachloroplatinate-platinum-reduction', '四氯合铂(Ⅱ)离子还原为铂',
    '[PtCl₄]²⁻(aq) + 2 e⁻ → Pt(s) + 4 Cl⁻(aq)', '+0.755',
    '这一步给出金属铂，与起始铂(Ⅳ)还原为铂(Ⅱ)的络合物间转化有不同终点。'],
  ['hexachlororhodate-rhodium-reduction', '六氯合铑(Ⅲ)离子还原为铑',
    '[RhCl₆]³⁻(aq) + 3 e⁻ → Rh(s) + 6 Cl⁻(aq)', '+0.44',
    '用原表指定的氯合物作为参照。半式计入六份氯配体及三个转移电子。'],
  ['hexafluorosilicate-silicon-reduction', '六氟合硅酸根还原为硅',
    '[SiF₆]²⁻(aq) + 4 e⁻ → Si(s) + 6 F⁻(aq)', '−1.2',
    '用所示含氟络合物作为硅的起点。硅的水解、氧化物固相与电极动力学需另行考虑。'],
  ['silicon-dioxide-silicon-reduction', '二氧化硅的四电子还原',
    'SiO₂(s) + 4 H⁺(aq) + 4 e⁻ → Si(s) + 2 H₂O(l)', '−0.86',
    '采用原表所示 SiO₂ 组成和含氢离子半式。未按晶型校正，也不推断水溶液中的实际制备过程。'],
  ['hexafluorostannate-tin-reduction', '六氟合锡(Ⅳ)离子还原为锡',
    '[SnF₆]²⁻(aq) + 4 e⁻ → Sn(s) + 6 F⁻(aq)', '−0.25',
    '总半式给出锡(Ⅳ)到金属锡的电子数。中间价态、具体配合物分布和反应路径另行核对。'],
  ['zinc-hydroxide-zinc-reduction', '氢氧化锌还原为锌',
    'Zn(OH)₂(s) + 2 e⁻ → Zn(s) + 2 OH⁻(aq)', '−1.245',
    '起点为表列名义固相，水相羟基合锌酸根和自由锌离子属于不同电对。'],
]

function identify(term: Omit<Term, 'speciesId'>): Term {
  const label = species[term.formula]
  if (!label) throw new Error('来源半反应物种未登记：' + term.formula)
  const [speciesId, nameZh] = label
  return { ...term, speciesId, nameZh }
}

export const reviewedSourceFollowupWave: ReactionRecord[] = rows.map(([id, titleZh, equation, volts, comparison]) => {
  const { reactants, products } = parseEquation(equation)
  return {
    id: 'rx-reviewed-' + id,
    revision: 1,
    titleZh,
    reactants: reactants.map(identify),
    products: products.map(identify),
    modelKind: 'electrochemical',
    scope: 'advanced_reference',
    topics: ['electrochemistry', 'redox'],
    conditions: ['标准还原电位 E° = ' + volts + ' V，以标准氢电极为参照。标准态约定见 §17.3。'],
    phenomenon: comparison,
    limitations: ['只核算表列半反应的净计量和标准电位。实际电位还取决于活度和物种分布，反应路径与速率不由表值确定。'],
    sources: [
      {
        id: 'openstax-chem2e-l1-' + id,
        title: 'OpenStax Chemistry 2e 附录 L',
        url: appendixUrl,
        locator: '表 L1 · ' + equation + ' · E° = ' + volts + ' V（相标按物种身份补足）',
        kind: 'textbook',
      },
      standardElectrodeConvention,
    ],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})
