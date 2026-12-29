import type { Flagship } from './flagships'
import { iceBrinePhase, iceBrineSpecies } from '../simulation/ice-brine-phase/iceBrinePhaseModel'

export const iceBrineFreezingScene = {
  kind: 'ice-brine-phase',
  classification: iceBrinePhase.classification,
  reaction: {
    id: 'rx-ice-brine-freezing', revision: 1, titleZh: '盐水结冰与液相浓缩',
    aliases: ['凝固点降低', '冰液共存', '盐水析冰', '低温相图'],
    reactants: [{ speciesId: iceBrineSpecies.liquidWater, formula: 'H₂O', coefficient: 1, phase: 'l', nameZh: '液态水' }],
    products: [{ speciesId: iceBrineSpecies.ice, formula: 'H₂O', coefficient: 1, phase: 's', nameZh: '冰' }],
    reversible: true,
    conditions: ['常压附近，封闭二元 NaCl–H₂O，样品总量 100 g，温度 0 至 −20 °C，整体盐质量分数 0 至 20%。'],
    modelKind: 'equilibrium',
    topics: ['phase-equilibrium', 'aqueous-equilibrium'],
    phenomenon: '低于盐水凝固起始温度时出现冰。水从液相转入冰，留在液相的盐使剩余盐水浓缩。',
    limitations: [
      '本课例是水的物态变化。样品总水量、总盐量各自守恒。',
      '逐点按指定温度求冰与液相的平衡。播放进度表示温度设定，未计算过冷、成核、传热或结冰所需时间。',
      '计算将冰视为纯水，未计算真实冰体的盐水夹带、共晶及水合盐析出。',
    ],
    sources: [
      iceBrinePhase.source,
      {
        id: 'nbs-167-nacl-water-phase',
        title: 'NBS Monograph 167 · Physical Properties Data for Rock Salt',
        url: 'https://nvlpubs.nist.gov/nistpubs/Legacy/MONO/nbsmonograph167.pdf#page=76',
        locator: '图 2.2，NaCl–H₂O 体系的冰、盐水和水合盐区域',
        kind: 'reference',
      },
    ],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    scope: 'classroom_core',
  },
  defaultParameters: { ...iceBrinePhase.defaultInput, equilibriumK: 10, volume: 1 },
  teaching: '将 100 g、盐质量分数 5% 的样品冷却至 −10 °C。记录冰、液态水和 NaCl 的质量，再用同一温度对照 15% 的样品。',
  misconception: '冰与盐水共存时，剩余盐水的盐质量分数可以升高。盐的总质量仍由初始配比决定。',
  template: '冰液两相与盐水浓缩',
} as const satisfies Omit<Flagship, 'kind'> & {
  kind: 'ice-brine-phase'
  classification: typeof iceBrinePhase.classification
}
