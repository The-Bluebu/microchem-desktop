import type { Flagship } from './flagships'
import { reviewedSolubility } from './reviewed-solubility'
import { bariumSulfatePhase } from '../simulation/barium-sulfate-phase/bariumSulfatePhaseModel'
import { defaults } from '../simulation/model'

const sourceReaction = reviewedSolubility.find(({ id }) => id === 'rx-reviewed-sp-barium-sulfate')
if (!sourceReaction) throw new Error('缺少硫酸钡溶解平衡资料。')

export const bariumSulfatePhaseScene: Flagship = {
  kind: 'barium-sulfate-phase',
  reaction: {
    ...sourceReaction,
    reactants: sourceReaction.products,
    products: sourceReaction.reactants,
    conditions: [bariumSulfatePhase.assumptions, '模型体积固定为 40 mL，初始未加入固相。'],
    sources: [
      ...(sourceReaction.sources ?? []),
      { id: 'usgs-phreeqc-barite-solubility', ...bariumSulfatePhase.source, kind: 'data' },
    ],
    limitations: [
      '数值采用 USGS 的重晶石条目。OpenStax 定位用于核对反应关系，表中溶度积与所用 USGS 数值不同。',
      '播放轴在初始假设与计算终态之间插值。中间点表示守恒计量，实际成核、速率和颗粒形态需另行观察。',
    ],
  },
  teaching: '先看初始离子积是否超过溶度积。将两种初始量分别改为 0.2 µmol，再比较水相与固相终点。',
  misconception: '在有固相的计算终态，离子积等于溶度积，水相仍有两类游离离子。开始时未达饱和的模型保持无固相。',
  template: '离子积与单一固相平衡',
  quantityUnit: 'µmol',
  defaultParameters: { ...defaults, ...bariumSulfatePhase.defaultInput },
}
