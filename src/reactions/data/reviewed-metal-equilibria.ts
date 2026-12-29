import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]
const species: Record<string, NamedSpecies> = {
  'Ag⁺': ['silver-ion', '银离子'], 'Al³⁺': ['aluminium-ion', '铝离子'],
  'Ca²⁺': ['calcium-ion', '钙离子'], 'Mg²⁺': ['magnesium-ion', '镁离子'],
  'Co²⁺': ['cobalt-ii-ion', '钴(Ⅱ)离子'], 'Co³⁺': ['cobalt-iii-ion', '钴(Ⅲ)离子'],
  'Cu²⁺': ['cupric', '铜(Ⅱ)离子'], 'Ni²⁺': ['nickel-ii-ion', '镍(Ⅱ)离子'],
  'Fe²⁺': ['ferrous', '亚铁离子'], 'Fe³⁺': ['ferric', '三价铁离子'],
  'Mn²⁺': ['manganese-ii-ion', '锰(Ⅱ)离子'], 'Pb²⁺': ['lead-ii-ion', '铅(Ⅱ)离子'],
  'F⁻': ['fluoride', '氟离子'], 'Cl⁻': ['chloride', '氯离子'], 'I⁻': ['iodide', '碘离子'],
  'SO₄²⁻': ['sulfate', '硫酸根'], 'SCN⁻': ['thiocyanate', '硫氰酸根'], 'NH₃': ['ammonia', '氨', 'nh3'],
  'PO₄³⁻': ['phosphate', '磷酸根'], 'HPO₄²⁻': ['hydrogen-phosphate', '磷酸氢根'],
  'H₂PO₄⁻': ['dihydrogen-phosphate', '磷酸二氢根'], 'H₂O': ['water', '水', 'h2o'], 'H⁺': ['proton', '氢离子'],

  '[AlF₆]³⁻': ['hexafluoroaluminate', '六氟合铝(Ⅲ)离子'],
  '[Ag(NH₃)₂]⁺': ['diamminesilver-i', '二氨合银(Ⅰ)离子'],
  '[Cu(NH₃)₄]²⁺': ['tetraamminecopper-ii', '四氨合铜(Ⅱ)离子'],
  '[Co(NH₃)₆]²⁺': ['hexaamminecobalt-ii', '六氨合钴(Ⅱ)离子'],
  '[Co(NH₃)₆]³⁺': ['hexaamminecobalt-iii', '六氨合钴(Ⅲ)离子'],
  '[Ni(NH₃)₆]²⁺': ['hexaamminenickel-ii', '六氨合镍(Ⅱ)离子'],
  '[AgCl₂]⁻': ['aqueous-dichloridoargentate-i', '二氯合银(Ⅰ)离子'],
  '[Fe(SCN)]²⁺': ['aqueous-thiocyanatoiron-iii', '硫氰酸根合铁(Ⅲ)离子'],
  '[Co(SCN)₄]²⁻': ['aqueous-tetrathiocyanatocobalt-ii', '四硫氰酸根合钴(Ⅱ)离子'],
  '[PbI₄]²⁻': ['aqueous-tetraiodidoplumbate-ii', '四碘合铅(Ⅱ)离子'],

  'CaPO₄⁻': ['aqueous-calcium-phosphate-anion', '磷酸根合钙离子'],
  'CaH₂PO₄⁺': ['aqueous-calcium-dihydrogen-phosphate-cation', '磷酸二氢根合钙离子'],
  'CaF⁺': ['aqueous-calcium-fluoride-cation', '氟合钙离子'],
  'MgPO₄⁻': ['aqueous-magnesium-phosphate-anion', '磷酸根合镁离子'],
  'MgHPO₄': ['aqueous-magnesium-hydrogen-phosphate-pair', '磷酸氢根合镁离子对'],
  'FeOH⁺': ['aqueous-iron-ii-hydroxido-cation', '羟合铁(Ⅱ)离子'],
  'FeOH²⁺': ['aqueous-iron-iii-hydroxido-cation', '羟合铁(Ⅲ)离子'],
  'FeCl⁺': ['aqueous-iron-ii-chloride-cation', '氯合铁(Ⅱ)离子'],
  'FeCl²⁺': ['aqueous-iron-iii-chloride-cation', '氯合铁(Ⅲ)离子'],
  'FeSO₄': ['aqueous-iron-ii-sulfate-pair', '硫酸根合铁(Ⅱ)离子对'],
  'FeSO₄⁺': ['aqueous-iron-iii-sulfate-cation', '硫酸根合铁(Ⅲ)离子'],
  'MnCl⁺': ['aqueous-manganese-ii-chloride-cation', '氯合锰(Ⅱ)离子'],
  'MnF⁺': ['aqueous-manganese-ii-fluoride-cation', '氟合锰(Ⅱ)离子'],
  'MnOH⁺': ['aqueous-manganese-ii-hydroxido-cation', '羟合锰(Ⅱ)离子'],
}

interface EquilibriumRow {
  id: string
  title: string
  expression: string
  sourceRow: string
  value: string
  boundary: string
  seed?: string
  hydrolysis?: boolean
}

const formationRows: readonly EquilibriumRow[] = [
  { id: 'hexafluoroaluminate-formation', title: '六氟合铝(Ⅲ)的总生成平衡',
    expression: 'Al³⁺(aq) + 6 F⁻(aq) ⇌ [AlF₆]³⁻(aq)', sourceRow: 'Al³⁺ 与 6 F⁻',
    value: '7 × 10¹⁹', boundary: '计算对象为六配位产物，其他氟配位态、氟的质子化及铝的水解需另外纳入。' },
  { id: 'diamminesilver-formation', title: '二氨合银(Ⅰ)的总生成平衡',
    expression: 'Ag⁺(aq) + 2 NH₃(aq) ⇌ [Ag(NH₃)₂]⁺(aq)', sourceRow: 'Ag⁺ 与 2 NH₃',
    value: '1.7 × 10⁷', seed: 'v3-seed-d-21', boundary: '起始银按游离 Ag⁺ 表示。氯化银固相的溶解和 NH₄⁺ 的酸碱平衡须分别考虑。' },
  { id: 'tetraamminecopper-formation', title: '四氨合铜(Ⅱ)的总生成平衡',
    expression: 'Cu²⁺(aq) + 4 NH₃(aq) ⇌ [Cu(NH₃)₄]²⁺(aq)', sourceRow: 'Cu²⁺ 与 4 NH₃',
    value: '1.7 × 10¹³', seed: 'v3-seed-d-22', boundary: '采用教材简化配位式，水合与轴向配位省略。氨的质子化和氢氧化物固相另算。' },
  { id: 'hexaamminecobalt-ii-formation', title: '六氨合钴(Ⅱ)的总生成平衡',
    expression: 'Co²⁺(aq) + 6 NH₃(aq) ⇌ [Co(NH₃)₆]²⁺(aq)', sourceRow: 'Co²⁺ 与 6 NH₃',
    value: '1.3 × 10⁵', boundary: '只计算钴(Ⅱ)配位，若有 Co(Ⅱ)/Co(Ⅲ) 氧化还原或其他配体，须增加相应平衡。' },
  { id: 'hexaamminecobalt-iii-formation', title: '六氨合钴(Ⅲ)的总生成平衡',
    expression: 'Co³⁺(aq) + 6 NH₃(aq) ⇌ [Co(NH₃)₆]³⁺(aq)', sourceRow: 'Co³⁺ 与 6 NH₃',
    value: '2.3 × 10³³', boundary: '按钴(Ⅲ)活度定义总生成常数。本式不预测由钴(Ⅱ)原料生成钴(Ⅲ)的条件或反应时间。' },
  { id: 'hexaamminenickel-formation', title: '六氨合镍(Ⅱ)的总生成平衡',
    expression: 'Ni²⁺(aq) + 6 NH₃(aq) ⇌ [Ni(NH₃)₆]²⁺(aq)', sourceRow: 'Ni²⁺ 与 6 NH₃',
    value: '2.0 × 10⁸', boundary: '只包括六氨配位态。低配位态、氨质子化及镍氢氧化物固相需额外平衡。' },
  { id: 'dichloridoargentate-formation', title: '二氯合银(Ⅰ)的总生成平衡',
    expression: 'Ag⁺(aq) + 2 Cl⁻(aq) ⇌ [AgCl₂]⁻(aq)', sourceRow: 'Ag⁺ 与 2 Cl⁻',
    value: '1.8 × 10⁵', boundary: '生成物为溶解态。并存的 AgCl(s) 溶解或析出、其他氯合形态及较高盐度的活度效应需另算。' },
  { id: 'thiocyanatoiron-iii-formation', title: '铁(Ⅲ)与硫氰酸根的一配位平衡',
    expression: 'Fe³⁺(aq) + SCN⁻(aq) ⇌ [Fe(SCN)]²⁺(aq)', sourceRow: 'Fe³⁺ 与 1 SCN⁻',
    value: '8.9 × 10²', seed: 'v3-seed-d-20', boundary: '仅为一个 SCN⁻ 配位的行。不同配位数与铁水解、显色强度还依赖各水相物种分布。' },
  { id: 'tetrathiocyanatocobalt-ii-formation', title: '四硫氰酸根合钴(Ⅱ)的总生成平衡',
    expression: 'Co²⁺(aq) + 4 SCN⁻(aq) ⇌ [Co(SCN)₄]²⁻(aq)', sourceRow: 'Co²⁺ 与 4 SCN⁻',
    value: '1 × 10³', boundary: '只引用该水相配位行。溶剂组成改变后不可直接使用此常数预测相分配或显色。' },
  { id: 'tetraiodidoplumbate-formation', title: '四碘合铅(Ⅱ)的总生成平衡',
    expression: 'Pb²⁺(aq) + 4 I⁻(aq) ⇌ [PbI₄]²⁻(aq)', sourceRow: 'Pb²⁺ 与 4 I⁻',
    value: '3.0 × 10⁴', boundary: '水相配合物与碘化铅固相属于不同平衡。残余固相或总铅浓度需联立其他物种。' },
]

const aqueousRows: readonly EquilibriumRow[] = [
  { id: 'calcium-phosphate-aqueous-association', title: '水相磷酸根合钙离子',
    expression: 'Ca²⁺(aq) + PO₄³⁻(aq) ⇌ CaPO₄⁻(aq)', sourceRow: 'Ca+2 + PO4-3 = CaPO4-',
    value: '6.459', boundary: '只计算自由 PO₄³⁻ 与 Ca²⁺ 的缔合。磷酸质子化和磷酸钙类固相另计。' },
  { id: 'calcium-dihydrogen-phosphate-aqueous-association', title: '水相磷酸二氢根合钙离子',
    expression: 'Ca²⁺(aq) + H₂PO₄⁻(aq) ⇌ CaH₂PO₄⁺(aq)', sourceRow: 'Ca+2 + H2PO4- = CaH2PO4+',
    value: '1.408', boundary: '结合的是 H₂PO₄⁻，与自由 PO₄³⁻ 形成的配合物含氢数和电荷均不同。' },
  { id: 'calcium-fluoride-aqueous-association', title: '水相氟合钙离子',
    expression: 'Ca²⁺(aq) + F⁻(aq) ⇌ CaF⁺(aq)', sourceRow: 'Ca+2 + F- = CaF+',
    value: '0.940', boundary: '一配位钙离子在水相。氟化氢与 CaF₂(s) 不属于这个缔合式。' },
  { id: 'magnesium-phosphate-aqueous-association', title: '水相磷酸根合镁离子',
    expression: 'Mg²⁺(aq) + PO₄³⁻(aq) ⇌ MgPO₄⁻(aq)', sourceRow: 'Mg+2 + PO4-3 = MgPO4-',
    value: '6.589', boundary: '只使用游离 PO₄³⁻ 的活度。含铵磷酸镁和其余磷酸盐固相须另计。' },
  { id: 'magnesium-hydrogen-phosphate-aqueous-association', title: '水相磷酸氢根合镁离子对',
    expression: 'Mg²⁺(aq) + HPO₄²⁻(aq) ⇌ MgHPO₄(aq)', sourceRow: 'Mg+2 + HPO4-2 = MgHPO4',
    value: '2.87', boundary: '产物电中性且仍为溶解态。它与同组成固相和其他质子化配位态分别计量。' },
  { id: 'iron-ii-first-hydrolysis', title: '铁(Ⅱ)离子的第一级水解',
    expression: 'Fe²⁺(aq) + H₂O(l) ⇌ FeOH⁺(aq) + H⁺(aq)', sourceRow: 'Fe+2 + H2O = FeOH+ + H+',
    value: '−9.500', hydrolysis: true, boundary: '铁仍处于二价。水相氧化、氢氧化亚铁固相及其他配体需独立建模。' },
  { id: 'iron-iii-first-hydrolysis', title: '铁(Ⅲ)离子的第一级水解',
    expression: 'Fe³⁺(aq) + H₂O(l) ⇌ FeOH²⁺(aq) + H⁺(aq)', sourceRow: 'Fe+3 + H2O = FeOH+2 + H+',
    value: '−2.19', hydrolysis: true, boundary: '只描述一次质子转移，高次和多核水解以及铁(Ⅲ)固相的形成需另外计量。' },
  { id: 'iron-ii-chloride-aqueous-association', title: '水相氯合铁(Ⅱ)离子',
    expression: 'Fe²⁺(aq) + Cl⁻(aq) ⇌ FeCl⁺(aq)', sourceRow: 'Fe+2 + Cl- = FeCl+',
    value: '0.140', boundary: '水相亚铁与一份氯离子缔合；铁的氧化及高盐度的活度影响需另计。' },
  { id: 'iron-iii-chloride-aqueous-association', title: '水相氯合铁(Ⅲ)离子',
    expression: 'Fe³⁺(aq) + Cl⁻(aq) ⇌ FeCl²⁺(aq)', sourceRow: 'Fe+3 + Cl- = FeCl+2',
    value: '1.48', boundary: '产物带两个正电荷，含一个氯配体。更高氯配位态有各自常数。' },
  { id: 'iron-ii-sulfate-aqueous-association', title: '水相硫酸根合铁(Ⅱ)离子对',
    expression: 'Fe²⁺(aq) + SO₄²⁻(aq) ⇌ FeSO₄(aq)', sourceRow: 'Fe+2 + SO4-2 = FeSO4',
    value: '2.250', boundary: '数据库中的 FeSO₄(aq) 是指定中性水相物种。固体硫酸亚铁及分析总铁分开处理。' },
  { id: 'iron-iii-sulfate-aqueous-association', title: '水相硫酸根合铁(Ⅲ)离子',
    expression: 'Fe³⁺(aq) + SO₄²⁻(aq) ⇌ FeSO₄⁺(aq)', sourceRow: 'Fe+3 + SO4-2 = FeSO4+',
    value: '4.04', boundary: '只处理一份硫酸根的三价铁配位态。其他硫酸根配位数、硫酸氢根与水解需另计。' },
  { id: 'manganese-ii-chloride-aqueous-association', title: '水相氯合锰(Ⅱ)离子',
    expression: 'Mn²⁺(aq) + Cl⁻(aq) ⇌ MnCl⁺(aq)', sourceRow: 'Mn+2 + Cl- = MnCl+',
    value: '0.610', boundary: '只描述一个 Cl⁻ 的配位物。其他配位数和离子强度效应需要单独的数据。' },
  { id: 'manganese-ii-fluoride-aqueous-association', title: '水相氟合锰(Ⅱ)离子',
    expression: 'Mn²⁺(aq) + F⁻(aq) ⇌ MnF⁺(aq)', sourceRow: 'Mn+2 + F- = MnF+',
    value: '0.840', boundary: '只使用游离锰(Ⅱ)与游离氟离子活度。氟的质子化及锰的其他价态并未联立。' },
  { id: 'manganese-ii-first-hydrolysis', title: '锰(Ⅱ)离子的第一级水解',
    expression: 'Mn²⁺(aq) + H₂O(l) ⇌ MnOH⁺(aq) + H⁺(aq)', sourceRow: 'Mn+2 + H2O = MnOH+ + H+',
    value: '−10.590', hydrolysis: true, boundary: '本式保持锰为二价，固态氢氧化锰、氧化和氧化物沉积均需要其他平衡。' },
]

const appendix = 'https://openstax.org/books/chemistry-2e/pages/k-formation-constants-for-complex-ions'
const attachment = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
const phreeqcLogConvention: EvidenceRef = {
  id: 'usgs-phreeqc-solution-species-log-k', title: 'USGS PHREEQC Version 3 · SOLUTION_SPECIES',
  url: 'https://water.usgs.gov/water-resources/software/PHREEQC/documentation/phreeqc3-html/phreeqc3-50.htm#50593793_96148',
  locator: 'Line 2 · log_k 在 25 °C 的定义', kind: 'reference',
}

function namedTerm(term: ReturnType<typeof parseEquation>['reactants'][number]): Term {
  const identity = species[term.formula]
  if (!identity) throw new Error('金属平衡物种未登记：' + term.formula)
  const [speciesId, nameZh, structureId] = identity
  return { ...term, speciesId, nameZh, structureId }
}

function source(row: EquilibriumRow, dataset: 'formation' | 'aqueous'): EvidenceRef {
  if (dataset === 'formation') return {
    id: 'openstax-k1-' + row.id, title: 'OpenStax Chemistry 2e · Appendix K', kind: 'textbook',
    url: appendix, locator: '表 K1 · ' + row.sourceRow + ' 对应的配位产物行',
  }
  return {
    id: 'usgs-phreeqc-' + row.id, title: 'USGS PHREEQC · Attachment B', kind: 'reference',
    url: attachment, locator: 'phreeqc.dat · SOLUTION_SPECIES · ' + row.sourceRow,
  }
}

function toRecord(row: EquilibriumRow, dataset: 'formation' | 'aqueous'): ReactionRecord {
  const parsed = parseEquation(row.expression)
  const condition = dataset === 'formation'
    ? '教材水相总生成平衡，原表 Kf = ' + row.value + '。表中未列温度与离子强度。'
    : '25 °C。USGS 数据库所列反应方向的 log₁₀ K = ' + row.value + '，按活度表达。'
  return {
    id: 'rx-reviewed-' + row.id, revision: 1, titleZh: row.title, aliases: [row.expression],
    reactants: parsed.reactants.map(namedTerm), products: parsed.products.map(namedTerm),
    reversible: parsed.reversible, modelKind: 'equilibrium', scope: 'advanced_reference',
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    conditions: [condition],
    phenomenon: row.hydrolysis
      ? '水合金属离子发生一次质子转移，水相中形成所列羟合物种和 H⁺。'
      : '游离金属离子与配体按所列计量形成指定水相物种。金属在该净式中不改变氧化态。',
    topics: row.hydrolysis ? ['aqueous-equilibrium', 'ion-reactions', 'acid-base'] : ['aqueous-equilibrium', 'ion-reactions'],
    limitations: [row.boundary, '记录常数与来源中指定的方程式，不以分析总浓度近似游离物种活度。'],
    sources: dataset === 'formation' ? [source(row, dataset)] : [source(row, dataset), phreeqcLogConvention],
  }
}

export const reviewedMetalEquilibria: ReactionRecord[] = [
  ...formationRows.map((row) => toRecord(row, 'formation')),
  ...aqueousRows.map((row) => toRecord(row, 'aqueous')),
]

export const supersededMetalEquilibriaSeeds = new Set(formationRows.flatMap(({ seed }) => seed ? [seed] : []))
