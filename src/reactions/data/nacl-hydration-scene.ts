import { naclBoundary, naclReferences } from '../expansion/nacl-hydration/naclHydrationModel'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'
import { reviewedVerifiedAnnexCandidates } from './reviewed-verified-annex-candidates'

const halite = reviewedVerifiedAnnexCandidates.find(row => row.id === 'rx-reviewed-halite-sodium-chloride-dissolution')
if (!halite) throw new Error('缺少岩盐解离来源')

export const naclHydrationScene: Flagship = {
  kind: 'nacl-hydration',
  reaction: {
    ...halite, modelKind: 'stoichiometry', titleZh: '氯化钠溶解与水合',
    aliases: [...(halite.aliases ?? []), halite.titleZh, '食盐'],
    conditions: ['25 °C，每 100 g 水最多溶解约 36.0 g NaCl。起始水量为 10 g。'],
    limitations: [naclBoundary, '只演示初始固体溶解，不模拟再结晶。'],
    sources: [...(halite.sources ?? []), ...naclReferences.map((ref, i) => ({ ...ref, id: 'hydration-' + i }))],
  },
  teaching: '预测 4 g 食盐在 10 g 水中能否全部溶解。再加 10 g 水，比较剩余固体和两种离子的量。',
  misconception: '水合时氧端朝向钠离子，氢端朝向氯离子。水合不改变离子电荷。',
  template: '溶解容量与水合取向',
  defaultParameters: { ...defaults, first: 4, second: 0 },
  amountLabels: ['食盐质量（g）', '额外加水（g）'],
  amountMax: [4, 90],
}
