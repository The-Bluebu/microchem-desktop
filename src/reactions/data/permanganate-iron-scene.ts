import {
  permanganateBoundary, permanganateLimitations, permanganateReaction,
} from '../expansion/permanganate/permanganateModel'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'

export const permanganateIronScene: Flagship = {
  kind: 'acidic-permanganate-iron',
  reaction: {
    ...permanganateReaction,
    conditions: [...(permanganateReaction.conditions ?? []), permanganateBoundary, '固定高锰酸根初始量为 0.5 µmol。'],
    limitations: [permanganateLimitations, '播放轴推进理想计量进度；画布颜色用于区分账目条目。'],
  },
  teaching: '保持 0.5 µmol 高锰酸根。先预测可用酸当量从 2 µmol 增至 8 µmol 时，4 µmol 二价铁能转化多少。再把二价铁降至 1 µmol，观察限量物质的变化。',
  misconception: '这里的酸当量是该净式所需的物料账。酸不足时只计算通往 Mn²⁺ 的理想计量上限，实际产物需要另行验证。',
  template: '酸性高锰酸根与二价铁的计量',
  quantityUnit: 'µmol',
  defaultParameters: { ...defaults, first: 4, second: 2 },
  amountLabels: ['Fe²⁺ 初始量（µmol）', '可用酸当量 H⁺（µmol）'],
  amountMax: [4, 12],
}
