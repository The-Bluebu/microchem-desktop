import type { Flagship } from './flagships'

export const ammoniaEquilibriumScene: Flagship = {
  kind: 'ammonia-equilibrium',
  reaction: {
    id: 'rx-ammonia-gas-equilibrium',
    revision: 1,
    titleZh: '合成氨理想气相平衡',
    aliases: ['氮气', '氢气', '氨气', 'NH3', '气相平衡', '平衡转化率', '体积影响'],
    reactants: [
      { speciesId: 'nitrogen', nameZh: '氮气', formula: 'N₂', coefficient: 1, phase: 'g', structureId: 'mol-ijgrmhoshxdmsa-uhfffaoysa-n' },
      { speciesId: 'hydrogen', nameZh: '氢气', formula: 'H₂', coefficient: 3, phase: 'g' },
    ],
    products: [{ speciesId: 'ammonia', nameZh: '氨', formula: 'NH₃', coefficient: 2, phase: 'g', structureId: 'nh3' }],
    reversible: true,
    modelKind: 'equilibrium',
    conditions: ['各组对照固定温度，封闭、恒容、初始无 NH₃。用 aᵢ ≈ cᵢ/c°，c° = 1 mol/L。K 由场景设定。'],
    phenomenon: '在同一 K 和初始投料下，减小体积会提高该理想模型的平衡转化率。',
    limitations: ['播放时间用于展示平衡进度，不用于推断反应速率。', '课堂 K、投料和体积是演算参数。没有工业工况、实验产率、催化机理或高压气体非理想性。'],
    topics: ['equilibrium', 'industrial-process'],
    sources: [{
      id: 'openstax-ammonia-equilibrium-shifting',
      title: 'OpenStax Chemistry 2e · 13.3 平衡移动',
      url: 'https://openstax.org/books/chemistry-2e/pages/13-3-shifting-equilibria-le-chateliers-principle',
      locator: 'Effect of a Change in Volume or Pressure 及后文合成氨的气相净式；本场景只引用净式和定性关系。',
      kind: 'textbook',
    }],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    scope: 'classroom_core',
  },
  teaching: '比较相同初始量和 K 的两组，分别设定不同体积。先预测终态氮气转化率，再拖到平衡点核对 Q 与 K。',
  misconception: '体积改变会影响当前 Q 和平衡组成。在温度保持不变的对照中，K 保持原值。平衡转化率是模型结果，实际产率还需要实验或生产证据。',
  template: '反应商、平衡进度与转化率',
  defaultParameters: { first: 1, second: 3, equilibriumK: 10, volume: 1 },
}
