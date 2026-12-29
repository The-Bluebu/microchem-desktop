import { parseEquation, type ReactionRecord, type Term } from '../core'

export const peroxideWaterEquation = 'Na₂O₂(s) + 2 H₂O(l) → H₂O₂(aq) + 2 NaOH(aq)'
export const peroxideDecayEquation = '2 H₂O₂(aq) → 2 H₂O(l) + O₂(g)'

const substances: Readonly<Record<string, Omit<Term, 'formula' | 'coefficient' | 'phase'>>> = {
  'Na₂O₂': { speciesId: 'sodium-peroxide', nameZh: '过氧化钠' },
  'H₂O': { speciesId: 'water', nameZh: '水', structureId: 'h2o' },
  'H₂O₂': { speciesId: 'hydrogen-peroxide', nameZh: '过氧化氢', structureId: 'mol-mhajpdpjqmaiiy-uhfffaoysa-n' },
  NaOH: { speciesId: 'sodium-hydroxide', nameZh: '氢氧化钠' },
  'O₂': { speciesId: 'oxygen', nameZh: '氧气', structureId: 'mol-mymofizgzyhomd-uhfffaoysa-n' },
}

const evidence = [
  {
    id: 'rx-reviewed-sodium-peroxide-hydrolysis', titleZh: '过氧化钠与水的产物计量', expression: peroxideWaterEquation,
    scope: 'jiangsu_context' as const,
    conditions: ['按 2022 年江苏化学第 2 题给出的生成过氧化氢的净式，加入模型相态。'],
    phenomenon: '账目中消耗过氧化钠和水，得到过氧化氢及氢氧化钠水相。',
    sources: [{ id: 'js-2022-question-2-peroxide', title: '2022 年江苏化学试卷公开副本',
      url: 'https://gaokao.eol.cn/shiti/hx/202208/W020220819559340809401.pdf#page=1',
      locator: 'PDF 第 1 页第 2 题题设方程式', kind: 'exam' as const }],
    limitations: ['按题设表达比较键与计量。水相 NaOH 是以化学式记账，真实水相存在离子；不由该式推断实际中间过程或放氧速率。'],
  },
  {
    id: 'rx-reviewed-hydrogen-peroxide-decomposition', titleZh: '水相过氧化氢分解计量', expression: peroxideDecayEquation,
    scope: 'classroom_core' as const,
    conditions: ['指定水相过氧化氢发生净分解时作产物计量。'],
    phenomenon: '氧的形式氧化数从 −1 分别变为液态水中的 −2 和氧气中的 0。',
    sources: [{ id: 'openstax-chem2e-hydrogen-peroxide-rate-equation', title: 'OpenStax Chemistry 2e · 12.1',
      url: 'https://openstax.org/books/chemistry-2e/pages/12-1-chemical-reaction-rates',
      locator: 'Reaction Rates 小节水相 H₂O₂ 分解方程，并见图 12.2 前文', kind: 'textbook' as const }],
    limitations: ['模型分解份额由使用者指定，用于守恒核对。教材的动力学案例与工况不作为本模型的运算输入。'],
  },
] as const

function reference({ expression, ...entry }: typeof evidence[number]): ReactionRecord {
  const reaction = parseEquation(expression)
  const identify = (term: typeof reaction.reactants[number]) => {
    const identity = substances[term.formula]
    if (!identity) throw new Error('过氧化物专题缺少物种：' + term.formula)
    return { ...term, ...identity }
  }
  return {
    ...entry, aliases: [expression], revision: 1, modelKind: 'stoichiometry', reversible: false,
    topics: ['elements', 'redox', 'reaction-basics'], reactants: reaction.reactants.map(identify), products: reaction.products.map(identify),
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
}

export const reviewedPeroxideChemistry = [reference(evidence[0]), reference(evidence[1])] as const
