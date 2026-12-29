import { fluorite } from '../simulation/fluorite/fluoriteModel'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'
import { reviewedSolubility } from './reviewed-solubility'

const sourceReaction = reviewedSolubility.find(({ id }) => id === 'rx-reviewed-sp-calcium-fluoride')
if (!sourceReaction) throw new Error('缺少氟化钙溶解平衡资料。')

export const fluoritePhaseScene: Flagship = {
  kind: 'fluorite-phase',
  reaction: {
    ...sourceReaction,
    conditions: ['25 °C、10 mL 的固定虚拟体积。初始水相只考虑给定游离氟离子及配平电荷的旁观离子。'],
    limitations: [
      '只考虑萤石纯固相和理想稀水相。活度用浓度除以 1 mol/L 近似，未考虑酸碱形态、络合、水解和其他相。',
      '数值采用 USGS 萤石条目。OpenStax 表 J1 所列氟化钙的溶度积另为 4.0×10⁻¹¹。',
      '播放轴在已指定初态与计算终态之间进行守恒插值。各中间帧不代表实测的时间、溶解速率或颗粒轨迹。',
    ],
    sources: [fluorite.source, ...(sourceReaction.sources ?? [])],
  },
  teaching: '比较无共同离子和有共同氟离子的计算溶解量。减少初始固相，再检查水相是否能达到饱和。',
  misconception: '萤石每溶解一份，水相增加一份钙和两份氟。离子积中的氟离子项为二次方。有固相时才要求达到饱和，固相可以先耗尽。',
  template: '萤石溶解及共同氟离子',
  defaultParameters: { ...defaults, first: 4, second: 0 },
  quantityUnit: 'µmol',
  amountLabels: ['CaF₂ 初始固相（µmol）', 'F⁻ 初始水相（µmol）'],
}
