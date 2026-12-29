import { parseEquation, type EquationVariant, type ReactionRecord } from '../core'

const species: Record<string, { id: string; name: string; structureId?: string }> = {
  'Ag⁺': { id: 'silver-ion', name: '银离子' },
  'Ag₂SO₄': { id: 'silver-sulfate', name: '硫酸银' },
  'Cl⁻': { id: 'chloride', name: '氯离子' },
  'H₂O': { id: 'water', name: '水', structureId: 'h2o' },
  'H₂SO₄': { id: 'sulfuric-acid', name: '硫酸' },
  'H₃O⁺': { id: 'hydronium', name: '水合氢离子' },
  'HSO₄⁻': { id: 'hydrogen-sulfate', name: '硫酸氢根' },
  'SO₄²⁻': { id: 'sulfate', name: '硫酸根' },
  'NH₃': { id: 'ammonia', name: '氨', structureId: 'nh3' },
  'NH₄⁺': { id: 'ammonium', name: '铵根' },
  'NH₄Cl': { id: 'ammonium-chloride', name: '氯化铵' },
}

const sections = {
  '14.4': '14-4-hydrolysis-of-salts',
  '14.5': '14-5-polyprotic-acids',
  '15.1': '15-1-precipitation-and-dissolution',
}

interface ReviewedTransformation {
  id: string
  titleZh: string
  expression: string
  section: keyof typeof sections
  locator: string
  condition: string
  phenomenon: string
  limitation: string
  topics: readonly string[]
  variants?: readonly EquationVariant[]
  replacedSeed?: string
  scope?: NonNullable<ReactionRecord['scope']>
}

const acidBase = ['ion-reactions', 'aqueous-equilibrium']
const transformations: readonly ReviewedTransformation[] = [
  {
    id: 'silver-sulfate-solubility',
    titleZh: '硫酸银溶解平衡',
    expression: 'Ag₂SO₄(s) ⇌ 2 Ag⁺(aq) + SO₄²⁻(aq)',
    section: '15.1',
    locator: '首个 Check Your Learning（Write the dissolution equation and the solubility product）· (b) Ag₂SO₄ 的答案',
    condition: '水相与所示硫酸银固相接触，按稀溶液溶解平衡讨论。',
    phenomenon: '固体溶解时释放银离子和硫酸根，其物质的量之比为 2∶1。',
    limitation: '只记录固相与净离子计量。络合、离子活度及其他沉淀竞争需单独求解。',
    topics: ['precipitation', 'ion-reactions', 'aqueous-equilibrium'],
    scope: 'advanced_reference',
  },
  {
    id: 'sulfuric-acid-first-ionization',
    titleZh: '硫酸的第一步电离',
    expression: 'H₂SO₄(aq) + H₂O(l) → H₃O⁺(aq) + HSO₄⁻(aq)',
    section: '14.5',
    locator: 'Diprotic acids · First ionization 的平衡式及 complete dissociation 近似说明',
    condition: '水充足的稀溶液中，将硫酸的第一步质子转移近似为完全电离。',
    phenomenon: '第一步每转移一个质子，形成一个水合氢离子和一个硫酸氢根。',
    limitation: '教材列出平衡表达，课堂近似以单向箭头突出第一步。浓溶液的分布及第二步的平衡需要分别计算。',
    topics: acidBase,
  },
  {
    id: 'hydrogen-sulfate-ionization',
    titleZh: '硫酸氢根电离',
    expression: 'HSO₄⁻(aq) + H₂O(l) ⇌ H₃O⁺(aq) + SO₄²⁻(aq)',
    section: '14.5',
    locator: 'Diprotic acids · Second ionization 独立方程式及其 Kₐ₂',
    condition: '稀水溶液中的独立酸解离平衡，第二步的程度取决于酸度。',
    phenomenon: '部分硫酸氢根向水转移质子，硫酸根与硫酸氢根可以共存。',
    limitation: '实际物种比例取决于第一步所形成的酸度、共存离子和温度。本记录只给出计量和方向。',
    topics: acidBase,
    replacedSeed: 'v3-seed-d-12',
    variants: [{ id: 'v3-seed-d-12', kind: 'net-ionic', expression: 'HSO₄⁻ ⇌ H⁺ + SO₄²⁻', titleZh: '不显式写水合氢离子的简式' }],
  },
  {
    id: 'ammonium-hydrolysis',
    titleZh: '铵根水解与氨的共轭关系',
    expression: 'NH₄⁺(aq) + H₂O(l) ⇌ H₃O⁺(aq) + NH₃(aq)',
    section: '14.4',
    locator: 'The ammonium ion is the conjugate acid of the base ammonia 段后的铵根水解式及 Kₐ = Kw/Kb',
    condition: '低浓度水相，讨论铵根与溶解氨的质子转移平衡。',
    phenomenon: '铵根向水转移质子时，形成水合氢离子和溶解氨。',
    limitation: '方程式只追踪水相中的氮形态。氨的挥发及外加酸碱引起的分布变化需要额外平衡。',
    topics: acidBase,
    replacedSeed: 'v3-seed-a-10',
    variants: [{ id: 'v3-seed-a-10', kind: 'reverse', expression: 'H⁺ + NH₃ → NH₄⁺', titleZh: '酸性水相中氨质子化的简式' }],
  },
  {
    id: 'ammonium-chloride-dissolution',
    titleZh: '氯化铵溶解与解离',
    expression: 'NH₄Cl(s) ⇌ NH₄⁺(aq) + Cl⁻(aq)',
    section: '14.4',
    locator: '首段 dissolving ammonium chloride in water 后的解离式',
    condition: '固态氯化铵与水接触时解离，固体与饱和溶液可达到溶解平衡。',
    phenomenon: '溶解释放等物质的量的铵根和氯离子。',
    limitation: '本式只记录盐的解离。水相酸度还受独立的铵根水解平衡影响。',
    topics: acidBase,
  },
]

export const supersededNetworkSeeds = new Set(transformations.flatMap(({ replacedSeed }) => replacedSeed ? [replacedSeed] : []))

export const reviewedNetwork: ReactionRecord[] = transformations.map((entry) => {
  const equation = parseEquation(entry.expression)
  function identify<T extends { formula: string }>(term: T) {
    const identity = species[term.formula]
    if (!identity) throw new Error('转化物种未登记：' + term.formula)
    return { ...term, speciesId: identity.id, nameZh: identity.name, structureId: identity.structureId }
  }
  return {
    id: 'rx-reviewed-' + entry.id,
    revision: 1,
    titleZh: entry.titleZh,
    aliases: [entry.expression],
    reactants: equation.reactants.map(identify),
    products: equation.products.map(identify),
    reversible: equation.reversible,
    conditions: [entry.condition],
    modelKind: 'equilibrium',
    equationVariants: entry.variants,
    topics: entry.topics,
    sources: [{
      id: 'openstax-chem2e-' + entry.id,
      title: 'OpenStax Chemistry 2e · ' + entry.section,
      url: 'https://openstax.org/books/chemistry-2e/pages/' + sections[entry.section],
      locator: entry.locator,
      kind: 'textbook',
    }],
    phenomenon: entry.phenomenon,
    limitations: [entry.limitation],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    scope: entry.scope ?? 'classroom_core',
  }
})
