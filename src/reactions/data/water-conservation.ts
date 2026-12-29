import type { Flagship } from './flagships'

export const waterConservation: Flagship = {
  kind: 'water-mapping',
  reaction: {
    id: 'rx-water-atom-conservation',
    revision: 1,
    titleZh: '水的形成与原子守恒',
    aliases: ['H₂ + O₂', '水的合成', '配平', '原子守恒', '限量试剂'],
    reactants: [
      { speciesId: 'hydrogen', nameZh: '氢气', formula: 'H₂', coefficient: 2, phase: 'g' },
      { speciesId: 'oxygen', nameZh: '氧气', formula: 'O₂', coefficient: 1, phase: 'g', structureId: 'mol-mymofizgzyhomd-uhfffaoysa-n' },
    ],
    products: [{ speciesId: 'water', nameZh: '水', formula: 'H₂O', coefficient: 2, phase: 'l', structureId: 'h2o' }],
    conditions: ['以液态水为终态记账。模型采用理想完全转化的计量上限。'],
    phenomenon: '追踪反应前后每个氢、氧原子的编号。改变两个初始量，观察哪一项先耗尽。',
    limitations: ['所显示的净键变化为教学示意，运动路径、键切换时刻和播放时间无需对应真实反应历程。', '不模拟燃烧条件、反应速率、热量或产物冷凝。'],
    topics: ['matter', 'reaction-basics', 'bonding'],
    modelKind: 'bond_mapping',
    sources: [{
      id: 'openstax-chem2e-water-atom-conservation',
      title: 'OpenStax Chemistry 2e · 5.3 焓',
      url: 'https://openstax.org/books/chemistry-2e/pages/5-3-enthalpy',
      locator: 'Reaction Enthalpies · 改变化学式系数的产水示例，H₂(g)、O₂(g)、H₂O(l)',
      kind: 'textbook',
    }],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    scope: 'classroom_core',
  },
  teaching: '先给氢气 2 mol、氧气 1 mol，追踪 H1–H4 与 O1–O2。随后只改变氢气量，预测生成水的量及氧气余量。',
  misconception: '系数比较的是分子数或物质的量。把水的下标改为 H₂O₂ 会改变产物身份。',
  template: '原子编号与净键变化',
}
