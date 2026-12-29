import { esterBoundary } from '../expansion/ester-equilibrium/esterEquilibriumModel'
import { esterAdditionLimits, esterPlayerK } from '../simulation/esterAddition'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'
import { reviewedOrganicStructure } from './reviewed-organic-structure'

const record = reviewedOrganicStructure.find(({ id }) => id === 'rx-reviewed-ethyl-acetate-fischer')
if (!record) throw new Error('缺少乙酸乙酯可逆平衡的来源记录。')

export const esterAdditionScene: Flagship = {
  kind: 'ester-addition',
  reaction: {
    ...record,
    modelKind: 'equilibrium',
    conditions: [...(record.conditions ?? []), '原平衡中的四种物质各为 2 模型份。教学 K = ' + esterPlayerK + '。'],
    limitations: [...(record.limitations ?? []), esterBoundary, '各帧是不同加入量下的独立平衡，不代表真实加料过程或反应历时。'],
  },
  teaching: '先预测只加乙醇与只加水时乙酸乙酯的变化方向，再用混合瞬间 Q/K 与新平衡的酯量核对。同时加入等量时会怎样？',
  misconception: '加料改变混合瞬间的 Q。这个固定教学模型里的 K 不随加入量改变。',
  template: '平衡扰动与反向水解',
  defaultParameters: { ...defaults, first: 4, second: 0 },
  amountLabels: ['终点加入乙醇（模型份）', '终点加入水（模型份）'],
  amountMax: esterAdditionLimits,
}
