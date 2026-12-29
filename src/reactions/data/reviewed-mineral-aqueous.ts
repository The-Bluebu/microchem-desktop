import { parseEquation, type EvidenceRef, type ReactionRecord } from '../core'

type NamedSpecies = readonly [id: string, name: string, structureId?: string]

const species: Record<string, NamedSpecies> = {
  'Al³⁺': ['aluminium-ion', '铝离子'], 'Al(OH)₃': ['aluminium-hydroxide', '氢氧化铝'],
  '[Al(OH)₄]⁻': ['tetrahydroxoaluminate', '四羟基合铝酸根'],
  'Ca²⁺': ['calcium-ion', '钙离子'], 'CaCO₃': ['calcium-carbonate', '碳酸钙'],
  'Ca₃(PO₄)₂': ['calcium-phosphate', '磷酸钙'], 'Cu²⁺': ['cupric', '铜(Ⅱ)离子'],
  'Cu(OH)₂': ['copper-ii-hydroxide', '氢氧化铜(Ⅱ)'],
  'Fe²⁺': ['ferrous', '亚铁离子'], 'Fe³⁺': ['ferric', '三价铁离子'],
  'Fe(OH)₂': ['iron-ii-hydroxide', '氢氧化亚铁'],
  'Fe(OH)₃': ['iron-iii-hydroxide', '氢氧化铁(Ⅲ)'],
  'Mg²⁺': ['magnesium-ion', '镁离子'], 'Mg(OH)₂': ['magnesium-hydroxide', '氢氧化镁'],
  'MgCO₃·3H₂O': ['magnesium-carbonate-trihydrate', '三水合碳酸镁'],
  'MgC₂O₄': ['magnesium-oxalate', '草酸镁'],
  'C₂O₄²⁻': ['oxalate', '草酸根'], 'CO₂': ['carbon-dioxide', '二氧化碳', 'co2'],
  'HCO₃⁻': ['bicarbonate', '碳酸氢根'], 'CO₃²⁻': ['carbonate', '碳酸根'],
  'H₂O': ['water', '水', 'h2o'], 'H₃O⁺': ['hydronium', '水合氢离子'],
  'OH⁻': ['hydroxide', '氢氧根'], 'PO₄³⁻': ['phosphate', '磷酸根'],
}

const openStax = 'https://openstax.org/books/chemistry-2e/pages/'
const classroomTopics = ['precipitation', 'ion-reactions', 'aqueous-equilibrium']

type Scope = NonNullable<ReactionRecord['scope']>

interface SolubilityReference {
  expression: string
  grouping: string
  note: string
  replaces?: readonly string[]
  scope?: Scope
}

const solubilityProducts: readonly SolubilityReference[] = [
  {
    expression: 'CaCO₃(s) ⇌ Ca²⁺(aq) + CO₃²⁻(aq)', grouping: 'calcium',
    note: '随 pH 和 CO₂ 边界变化，水相碳酸根会参与质子化。不同 CaCO₃ 晶型的常数须单独核对。',
    replaces: ['v3-seed-a-21', 'v3-seed-d-16'],
  },
  {
    expression: 'Mg(OH)₂(s) ⇌ Mg²⁺(aq) + 2 OH⁻(aq)', grouping: 'magnesium',
    note: '本式适用于所示单一固相；溶液中的 CO₂ 与其他可析出固相会另外改变镁的分布。',
    replaces: ['v3-seed-a-22', 'v3-seed-d-17'],
  },
  {
    expression: 'Cu(OH)₂(s) ⇌ Cu²⁺(aq) + 2 OH⁻(aq)', grouping: 'copper',
    note: '溶液中有氨等配体时要计入铜的络合；本式不用于鉴定实际固体或预测颜色。',
    replaces: ['v3-seed-a-23'],
  },
  {
    expression: 'Fe(OH)₂(s) ⇌ Fe²⁺(aq) + 2 OH⁻(aq)', grouping: 'iron',
    note: '以二价铁保持的体系为边界。溶解氧可氧化二价铁并改变固相组成。',
    replaces: ['v3-seed-a-24'],
  },
  {
    expression: 'Fe(OH)₃(s) ⇌ Fe³⁺(aq) + 3 OH⁻(aq)', grouping: 'iron',
    note: '用表中形式的 Fe(OH)₃ 作为固相。真实三价铁沉淀可含不同水合氧化物，需独立鉴定。',
    replaces: ['v3-seed-a-25'],
  },
  {
    expression: 'Al(OH)₃(s) ⇌ Al³⁺(aq) + 3 OH⁻(aq)', grouping: 'aluminum',
    note: '这是指定固相的溶度积子平衡。覆盖两性行为需要把水解、酸碱与羟基络合同时纳入。',
    replaces: ['v3-seed-a-26'],
  },
  {
    expression: 'Ca₃(PO₄)₂(s) ⇌ 3 Ca²⁺(aq) + 2 PO₄³⁻(aq)', grouping: 'calcium',
    note: '磷酸根质子化和其他含磷钙固相均需独立平衡。表中组分未细分同化学式的晶型。',
    scope: 'advanced_reference',
    replaces: ['v3-seed-d-19'],
  },
  {
    expression: 'MgCO₃·3H₂O(s) ⇌ Mg²⁺(aq) + CO₃²⁻(aq) + 3 H₂O(l)', grouping: 'magnesium',
    note: '固相为表中三水合物，与无水碳酸镁分开。水的活度在稀水溶液中近似为 1。',
    scope: 'advanced_reference',
  },
  {
    expression: 'MgC₂O₄(s) ⇌ Mg²⁺(aq) + C₂O₄²⁻(aq)', grouping: 'magnesium',
    note: '沿用表中固相的名义组成。水合相鉴定、草酸根质子化与络合需另行核对。',
    scope: 'advanced_reference',
  },
]

interface CoupledReference {
  id: string
  titleZh: string
  expression: string
  source: EvidenceRef
  condition: string
  phenomenon: string
  note: string
  replaces?: readonly string[]
}

const coupledEquilibria: readonly CoupledReference[] = [
  {
    id: 'aluminium-hydroxide-basic-dissolution',
    titleZh: '氢氧化铝受碱性络合作用而溶解',
    expression: 'Al(OH)₃(s) + OH⁻(aq) ⇌ [Al(OH)₄]⁻(aq)',
    source: {
      id: 'os153-aluminate-net', title: 'OpenStax Chemistry 2e §15.3',
      url: openStax + '15-3-coupled-equilibria',
      locator: 'Coupled Equilibria · 铝的羟基络合和溶解相加后的 Net 方程式', kind: 'textbook',
    },
    condition: '富含 OH⁻ 的水相中，所示四羟基合铝酸根可以成为重要溶解态。',
    phenomenon: '固相消耗氢氧根并进入水相，铝保持 +3 形式价态。',
    note: '本式突出一项络合过程，未给中间 pH 下其他铝水解态、晶型或固相剩余量。',
    replaces: ['v3-seed-a-27'],
  },
  {
    id: 'aluminium-hydroxide-acid-dissolution',
    titleZh: '氢氧化铝酸溶',
    expression: 'Al(OH)₃(s) + 3 H₃O⁺(aq) ⇌ Al³⁺(aq) + 6 H₂O(l)',
    source: {
      id: 'os153-aluminium-acid-net', title: 'OpenStax Chemistry 2e §15.3',
      url: openStax + '15-3-coupled-equilibria',
      locator: '例 15.15(a) 的固相溶解式与 (b) 的酸性溶解度对照，净式由固相溶解叠加三次水合氢离子中和得出', kind: 'textbook',
    },
    condition: '酸性水相中水合氢离子消耗 OH⁻，将所示溶解平衡推向水相铝。',
    phenomenon: '氢氧化铝消耗水合氢离子溶解，铝进入水相。',
    note: 'Al³⁺ 表示水合三价铝的常用净式写法。未给出水解、络合或固相晶型的变化。',
    replaces: ['v3-seed-a-28'],
  },
  {
    id: 'calcium-carbonate-bicarbonate-acid-equilibrium',
    titleZh: '碳酸钙生成碳酸氢根的酸性平衡',
    expression: 'CaCO₃(s) + H₃O⁺(aq) ⇌ Ca²⁺(aq) + HCO₃⁻(aq) + H₂O(l)',
    source: {
      id: 'os153-calcite-bicarbonate', title: 'OpenStax Chemistry 2e §15.3',
      url: openStax + '15-3-coupled-equilibria',
      locator: '耦合碳酸钙溶解与碳酸根质子化的净式，图 15.7 前', kind: 'textbook',
    },
    condition: '酸度对固相溶解显著且水相保留 HCO₃⁻ 的条件。',
    phenomenon: '溶解释放钙离子，转入水相的碳酸族通过一次质子转移形成 HCO₃⁻。',
    note: '这是碳酸氢根阶段。更高酸度和气液交换条件下，CO₂ 的平衡要另外计算。',
  },
  {
    id: 'calcium-carbonate-acid-gas',
    titleZh: '碳酸钙在酸性水相中转化并释放二氧化碳',
    expression: 'CaCO₃(s) + 2 H₃O⁺(aq) → Ca²⁺(aq) + CO₂(g) + 3 H₂O(l)',
    source: {
      id: 'os186-calcium-carbonate-acid', title: 'OpenStax Chemistry 2e §18.6',
      url: openStax + '18-6-occurrence-preparation-and-properties-of-carbonates',
      locator: '图 18.31 前 CaCO₃ 与水溶液酸的分子式，移去旁观氯离子并改写为水合氢离子', kind: 'textbook',
    },
    condition: '水相酸度足以进一步质子化，且体系允许 CO₂ 进入气相。',
    phenomenon: '固相转入钙离子与碳酸族，形成的 CO₂ 可以逸出。',
    note: '这是总净计量，并未将全部碳酸族设为气相。平衡分布、气液传质与速率另行计算。',
    replaces: ['v3-seed-a-31'],
  },
]

function parseIdentifiedEquation(expression: string) {
  const { reactants, products, reversible } = parseEquation(expression)
  function identify<T extends { formula: string }>(term: T) {
    const identity = species[term.formula]
    if (!identity) throw new Error('矿物反应物种未登记：' + term.formula)
    const [speciesId, nameZh, structureId] = identity
    return { ...term, speciesId, nameZh, structureId }
  }
  return { reactants: reactants.map(identify), products: products.map(identify), reversible }
}

const reviewState = { evidence: 'source-reviewed', teacher: 'unreviewed' } as const

const dissolution: ReactionRecord[] = solubilityProducts.map(({ expression, grouping, note, scope }) => {
  const equation = parseIdentifiedEquation(expression)
  const solid = equation.reactants[0]!
  return {
    ...equation,
    id: 'rx-reviewed-sp-' + solid.speciesId,
    revision: 1,
    titleZh: solid.nameZh + '溶解平衡',
    aliases: [solid.nameZh + '沉淀', expression],
    modelKind: 'equilibrium',
    conditions: ['水相与指定固相的溶解平衡。参照表列条件为 25 °C。'],
    phenomenon: '净溶解形成方程式所列离子。离子活度积高于溶度积时，有形成指定固相的热力学趋势。',
    limitations: [note, '只给平衡计量，不给实际水样的浓度或析出动力学。'],
    sources: [{
      id: 'os-appendix-j-' + solid.speciesId, title: 'OpenStax Chemistry 2e · Appendix J',
      url: openStax + 'j-solubility-products',
      locator: '25 °C Solubility Products 表 · ' + grouping + ' 分组 · ' + solid.formula + ' 行', kind: 'textbook',
    }],
    topics: classroomTopics,
    reviewState,
    scope: scope ?? 'classroom_core',
  }
})

const coupled: ReactionRecord[] = coupledEquilibria.map(({ id, titleZh, expression, source, condition, phenomenon, note }) => {
  const equation = parseIdentifiedEquation(expression)
  return {
    ...equation,
    id: 'rx-reviewed-' + id,
    revision: 1,
    titleZh,
    aliases: [expression],
    modelKind: equation.reversible ? 'equilibrium' : 'stoichiometry',
    conditions: [condition],
    phenomenon,
    limitations: [note],
    sources: [source],
    topics: classroomTopics,
    reviewState,
    scope: 'classroom_core',
  }
})

export const reviewedMineralAqueous: ReactionRecord[] = [...dissolution, ...coupled]
export const supersededMineralAqueousSeeds = new Set(
  [...solubilityProducts, ...coupledEquilibria].flatMap(({ replaces }) => replaces ?? []),
)
