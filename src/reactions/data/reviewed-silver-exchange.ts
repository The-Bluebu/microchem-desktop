import type { ReactionRecord } from '../core'

export const silverExchangeReaction: ReactionRecord = {
  id: 'rx-reviewed-silver-halide-exchange', revision: 1, titleZh: '氯化银与碘化银的固相转化',
  aliases: ['银盐固相转化', 'AgCl/AgI', '氯化银和碘离子'],
  reactants: [
    { speciesId: 'silver-chloride', nameZh: '氯化银', formula: 'AgCl', phase: 's', coefficient: 1 },
    { speciesId: 'iodide', nameZh: '碘离子', formula: 'I⁻', phase: 'aq', coefficient: 1 },
  ],
  products: [
    { speciesId: 'silver-iodide', nameZh: '碘化银', formula: 'AgI', phase: 's', coefficient: 1 },
    { speciesId: 'chloride', nameZh: '氯离子', formula: 'Cl⁻', phase: 'aq', coefficient: 1 },
  ],
  reversible: true, modelKind: 'equilibrium', conditions: ['25 °C，指定两种纯固相和理想水相的模型。两固相共存时用 Q = a(Cl⁻)/a(I⁻)。'],
  topics: ['equilibrium', 'ion-reactions', 'precipitation', 'aqueous-equilibrium'],
  phenomenon: '当碘离子改变水相饱和条件时，氯化银固相可能减少，碘化银固相可能增加。',
  limitations: ['净式由两条有来源的溶度积平衡相加推导。没有给出真实颗粒的转变路径、速率、光照响应或实验产率。'],
  sources: [{
    id: 'openstax-appendix-j-silver-halide-exchange', title: 'OpenStax Chemistry 2e · 附录 J 表 J1',
    url: 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products',
    locator: 'Solubility Products · silver 子表中的 AgCl 与 AgI 行；将 AgCl 溶解和 AgI 析出的平衡相加。', kind: 'data',
  }],
  reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' }, scope: 'classroom_core',
}
