import { parseEquation, type ReactionRecord, type Term } from '../core'
import {
  gasCompetitionSecondarySource, gasCompetitionTopic, methaneEquation, monoxideEquation,
} from '../expansion/gas-competition/gasCompetitionModel'

const gasSpecies: Record<string, Pick<Term, 'speciesId' | 'nameZh' | 'structureId'>> = {
  'CO₂': { speciesId: 'carbon-dioxide', nameZh: '二氧化碳', structureId: 'co2' },
  'H₂': { speciesId: 'hydrogen', nameZh: '氢气' },
  'CH₄': { speciesId: 'methane', nameZh: '甲烷', structureId: 'ch4' },
  'H₂O': { speciesId: 'water', nameZh: '水蒸气', structureId: 'h2o' },
  CO: { speciesId: 'carbon-monoxide', nameZh: '一氧化碳' },
}

const reviewed = [
  {
    id: 'rx-reviewed-carbon-dioxide-methanation', titleZh: '二氧化碳气相甲烷化', equation: methaneEquation,
    aliases: ['二氧化碳加氢形成甲烷', '二氧化碳甲烷化'],
    sources: [{ ...gasCompetitionTopic, id: 'js-2023-paper-question-13-net-equation', kind: 'exam' as const }],
    conditions: ['采用 2023 江苏化学第 13 题标明的气相净式，生成的水按气态计入。'],
    phenomenon: '每份 CO₂ 参与甲烷化，净消耗四份 H₂ 并生成两份 H₂O。',
    limitations: ['模型参考题设净式。题目的催化及条件依赖需要另行读取，模型 K 值是无量纲教学参数。'],
    scope: 'jiangsu_context' as const,
  },
  {
    id: 'rx-reviewed-water-gas-shift', titleZh: '水煤气变换平衡', equation: monoxideEquation,
    aliases: ['逆水煤气变换', '二氧化碳加氢生成一氧化碳'],
    sources: [{ ...gasCompetitionSecondarySource, id: 'doe-water-gas-shift-net-equation', kind: 'reference' as const }],
    conditions: ['美国能源部的水煤气变换使用 CO 和水蒸气。此处按教材竞争情境的逆向书写，均取气相。'],
    phenomenon: '净式逆向每消耗一份 CO₂ 和一份 H₂，可生成一份 CO 与一份水蒸气。',
    limitations: ['正逆式共享一个计量记录。实际达到平衡及转化率取决于体系组成和条件。'],
    scope: 'advanced_reference' as const,
    equationVariants: [{ id: 'v3-seed-d-25', kind: 'reverse' as const, titleZh: '能源部列出的水煤气变换方向',
      expression: 'CO(g) + H₂O(g) ⇌ CO₂(g) + H₂(g)' }],
  },
]

export const gasCompetitionReferences: ReactionRecord[] = reviewed.map(({ equation, ...entry }) => {
  const parsed = parseEquation(equation)
  const identify = (term: typeof parsed.reactants[number]) => {
    const identity = gasSpecies[term.formula]
    if (!identity) throw new Error('气相竞争物种未登记：' + term.formula)
    return { ...term, ...identity }
  }
  return {
    ...entry, revision: 1, modelKind: 'equilibrium', reversible: parsed.reversible,
    reactants: parsed.reactants.map(identify), products: parsed.products.map(identify),
    topics: ['equilibrium', 'thermochemistry'], reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})
