import type { Flagship } from './flagships'
import { reviewedThermalChemistry } from './reviewed-thermal-chemistry'

const calciteReaction = reviewedThermalChemistry.find(({ id }) => id === 'rx-reviewed-thermal-calcite-thermal-decomposition')
if (!calciteReaction) throw new Error('缺少已复核的方解石热分解净式。')

export const calciteMassScene: Flagship = {
  kind: 'calcite-mass',
  reaction: {
    ...calciteReaction,
    limitations: [
      '播放轴只用于定位假定的分解进度。质量和原子读数来自净计量计算。微观图使用任意编号和排布说明原子去向。',
      ...(calciteReaction.limitations ?? []),
    ],
  },
  teaching: '从 1 mol 方解石开始，先预测只称留样固体会读到多少质量，再将逸出的 CO₂ 加回核对。微观层可追踪同一套原子编号在两种生成物中的记账去向。',
  misconception: '完全转化时，每 1 mol 方解石生成 1 mol CaO 和 1 mol CO₂。固体留样减少的是逸出气体的质量。固体与气体合计等于初始样品质量。',
  template: '固体留样与气体质量衡算',
}
