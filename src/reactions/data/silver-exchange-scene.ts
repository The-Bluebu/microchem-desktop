import type { Flagship } from './flagships'
import { silverExchangeReaction } from './reviewed-silver-exchange'

export const silverExchangeScene: Flagship = {
  kind: 'silver-exchange',
  reaction: {
    ...silverExchangeReaction,
    conditions: ['给定两种初始量，按所示正向净式的计量关系记账。专题实验另用 25 °C 的溶度积求平衡组成。'],
    limitations: [
      '播放按给定初始量展示正向净式的计量上限。进度是示意顺序，终点只表示限制组分耗尽时的理论上限。',
      '固相与水相只显示净式中的四种物种。溶解银、陪伴离子和各相的实际平衡量未纳入本场景。',
      ...(silverExchangeReaction.limitations ?? []),
    ],
  },
  teaching: '先比较初始 AgCl 与 I⁻。把 I⁻ 初始量从 0.6 mol 调到 1.4 mol，预测谁会留在终点，再分别检查固相和水相的银、氯、碘账目。',
  misconception: '模型每转化 1 mol AgCl，消耗 1 mol I⁻，形成 1 mol AgI，并把 1 mol Cl⁻ 记入水相。实验中两种固相与游离离子的平衡量需另行计算或测量。',
  template: '两种固相与水相离子账目',
  defaultParameters: { first: 1, second: .6, equilibriumK: 10, volume: 1 },
}
