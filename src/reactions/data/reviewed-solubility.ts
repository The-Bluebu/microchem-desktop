import { parseEquation, type ReactionRecord } from '../core'

type NamedSpecies = readonly [id: string, name: string]

const identities: Record<string, NamedSpecies> = {
  'Ag⁺': ['silver-ion', '银离子'], AgBr: ['silver-bromide', '溴化银'], AgI: ['silver-iodide', '碘化银'],
  'Ba²⁺': ['barium-ion', '钡离子'], 'BaCO₃': ['barium-carbonate', '碳酸钡'], 'BaSO₄': ['barium-sulfate', '硫酸钡'],
  'Br⁻': ['bromide', '溴离子'], 'Ca²⁺': ['calcium-ion', '钙离子'], 'CaF₂': ['calcium-fluoride', '氟化钙'],
  'CaSO₄·2H₂O': ['gypsum', '二水合硫酸钙'], 'Cl⁻': ['chloride', '氯离子'], 'CO₃²⁻': ['carbonate', '碳酸根'],
  CuCl: ['copper-i-chloride', '氯化亚铜'], 'Cu⁺': ['cuprous', '铜(Ⅰ)离子'], 'F⁻': ['fluoride', '氟离子'],
  'Fe²⁺': ['ferrous', '亚铁离子'], 'FeCO₃': ['iron-ii-carbonate', '碳酸亚铁'], 'H₂O': ['water', '水'],
  'I⁻': ['iodide', '碘离子'], 'Mg²⁺': ['magnesium-ion', '镁离子'], 'MgF₂': ['magnesium-fluoride', '氟化镁'],
  'Pb²⁺': ['lead-ii-ion', '铅(Ⅱ)离子'], 'PbSO₄': ['lead-ii-sulfate', '硫酸铅(Ⅱ)'], 'SO₄²⁻': ['sulfate', '硫酸根'],
  'Sr²⁺': ['strontium-ion', '锶离子'], 'SrCO₃': ['strontium-carbonate', '碳酸锶'], 'SrSO₄': ['strontium-sulfate', '硫酸锶'],
}

interface Equilibrium {
  expression: string
  section: string
  scope: NonNullable<ReactionRecord['scope']>
  replacedSeeds?: readonly string[]
}

const equilibria: readonly Equilibrium[] = [
  { expression: 'BaSO₄(s) ⇌ Ba²⁺(aq) + SO₄²⁻(aq)', section: 'barium', scope: 'classroom_core', replacedSeeds: ['v3-seed-a-20', 'v3-seed-d-15'] },
  { expression: 'BaCO₃(s) ⇌ Ba²⁺(aq) + CO₃²⁻(aq)', section: 'barium', scope: 'advanced_reference' },
  { expression: 'CaF₂(s) ⇌ Ca²⁺(aq) + 2F⁻(aq)', section: 'calcium', scope: 'classroom_core', replacedSeeds: ['v3-seed-d-18'] },
  { expression: 'CaSO₄·2H₂O(s) ⇌ Ca²⁺(aq) + SO₄²⁻(aq) + 2H₂O(l)', section: 'calcium', scope: 'advanced_reference' },
  { expression: 'CuCl(s) ⇌ Cu⁺(aq) + Cl⁻(aq)', section: 'copper', scope: 'advanced_reference' },
  { expression: 'FeCO₃(s) ⇌ Fe²⁺(aq) + CO₃²⁻(aq)', section: 'iron', scope: 'advanced_reference' },
  { expression: 'PbSO₄(s) ⇌ Pb²⁺(aq) + SO₄²⁻(aq)', section: 'lead', scope: 'advanced_reference' },
  { expression: 'MgF₂(s) ⇌ Mg²⁺(aq) + 2F⁻(aq)', section: 'magnesium', scope: 'advanced_reference' },
  { expression: 'AgBr(s) ⇌ Ag⁺(aq) + Br⁻(aq)', section: 'silver', scope: 'classroom_core', replacedSeeds: ['v3-seed-a-18'] },
  { expression: 'AgI(s) ⇌ Ag⁺(aq) + I⁻(aq)', section: 'silver', scope: 'classroom_core', replacedSeeds: ['v3-seed-a-19'] },
  { expression: 'SrCO₃(s) ⇌ Sr²⁺(aq) + CO₃²⁻(aq)', section: 'strontium', scope: 'advanced_reference' },
  { expression: 'SrSO₄(s) ⇌ Sr²⁺(aq) + SO₄²⁻(aq)', section: 'strontium', scope: 'advanced_reference' },
]

const solubilityUrl = 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products'
export const supersededSolubilitySeeds = new Set(equilibria.flatMap(({ replacedSeeds }) => replacedSeeds ?? []))

export const reviewedSolubility: ReactionRecord[] = equilibria.map(({ expression, section, scope }) => {
  const parsed = parseEquation(expression)
  function identify<T extends { formula: string }>(term: T) {
    const pair = identities[term.formula]
    if (!pair) throw new Error('溶解平衡物种未登记：' + term.formula)
    return { ...term, speciesId: pair[0], nameZh: pair[1] }
  }
  const reactants = parsed.reactants.map(identify)
  const solid = reactants[0]!
  const products = parsed.products.map(identify)
  return {
    id: 'rx-reviewed-sp-' + solid.speciesId,
    revision: 1,
    titleZh: solid.nameZh + '溶解平衡',
    aliases: [solid.nameZh + '沉淀', expression],
    reactants,
    products,
    reversible: true,
    conditions: ['水溶液与指定固相共存时可达平衡；附录表按 25 °C 列出。'],
    modelKind: 'equilibrium',
    topics: ['precipitation', 'ion-reactions', 'aqueous-equilibrium'],
    sources: [{
      id: 'openstax-chem2e-appendix-j-' + solid.speciesId,
      title: 'OpenStax Chemistry 2e · Appendix J',
      url: solubilityUrl,
      locator: 'Solubility Products 表 · ' + section + ' 分组 · ' + solid.formula + ' 对应行',
      kind: 'textbook',
    }],
    phenomenon: '难溶固相与水合离子存在动态平衡；离子活度积高于溶度积时，热力学上有生成该固相的趋势。',
    limitations: ['仅展示指定相的理想平衡计量，不计算活度、络合、水解、多相竞争、速率或成核。原表的数值未录入。'],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    scope,
  }
})
