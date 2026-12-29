import { parseEquation, type EvidenceRef, type ReactionRecord } from '../core'

const species = {
  CO: ['carbon-monoxide', '一氧化碳'],
  'CO₂': ['carbon-dioxide', '二氧化碳', 'co2'],
  'H₂': ['hydrogen', '氢气'],
  'H₂O': ['water', '水蒸气', 'h2o'],
  'CH₃OH': ['methanol', '甲醇'],
  'C₂H₄': ['ethene', '乙烯'],
} as const

const cases = [{
  id: 'co-methanol-jiangsu-2025', titleZh: '一氧化碳气相加氢生成甲醇',
  equation: 'CO(g) + 2 H₂(g) ⇌ CH₃OH(g)',
  locator: '2025 年江苏卷第 17 题（1）的图文，公开 PDF 第 9 页',
  url: 'https://img.gaokaozhitongche.com/resource/pdf/paper/202510/20251031062530_f9Iv02.pdf#page=9',
  phenomenon: '每转化 1 mol 一氧化碳，反应按净式消耗 2 mol 氢气并形成 1 mol 气相甲醇。',
}, {
  id: 'co2-ethylene-jiangsu-2026', titleZh: '二氧化碳气相加氢生成乙烯的题设净式',
  equation: '2 CO₂(g) + 6 H₂(g) ⇌ C₂H₄(g) + 4 H₂O(g)',
  locator: '2026 年江苏卷第 13 题题干反应Ⅰ，公开扫描第 5 页',
  url: 'https://img.gaokaozhitongche.com/uploads/img/2026/0921/1789976712655956.png',
  phenomenon: '题设指定净式每形成 1 mol 乙烯消耗 2 mol 二氧化碳，生成 4 mol 气相水。',
}] as const

export const reviewedJiangsuGases: ReactionRecord[] = cases.map(({ id, titleZh, equation, locator, url, phenomenon }) => {
  const parsed = parseEquation(equation)
  const identify = (term: (typeof parsed.reactants)[number]) => {
    if (!Object.hasOwn(species, term.formula)) throw new Error('江苏气相题设物种未登记。')
    const [speciesId, nameZh, structureId] = species[term.formula as keyof typeof species]
    return { ...term, speciesId, nameZh, structureId }
  }
  const source: EvidenceRef = { id, title: '江苏普通高中学业水平选择性考试化学试题公开副本', locator, url, kind: 'exam' }
  return {
    id: 'rx-reviewed-' + id, revision: 1, titleZh, reactants: parsed.reactants.map(identify), products: parsed.products.map(identify),
    reversible: parsed.reversible, modelKind: 'equilibrium', scope: 'jiangsu_context', topics: ['equilibrium', 'thermochemistry'],
    sources: [source], conditions: ['按试卷题设的可逆净式，物种采用式中标明的气相。'], phenomenon,
    limitations: ['计量可用于题设读图核对。实际平衡常数、路径和反应选择性需要独立数据。'],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})
