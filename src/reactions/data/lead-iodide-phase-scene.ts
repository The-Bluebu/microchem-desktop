import { leadIodide } from '../simulation/lead-iodide/leadIodideModel'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'
import { reviewedSupplement } from './reviewed-supplement'

const sourceReaction = reviewedSupplement.find(({ id }) => id === 'rx-reviewed-lead-iodide')
if (!sourceReaction) throw new Error('缺少碘化铅(Ⅱ)沉淀资料。')

export const leadIodidePhaseScene: Flagship = {
  kind: 'lead-iodide-phase',
  reaction: {
    ...sourceReaction,
    titleZh: '碘化铅(Ⅱ)溶解与共同碘离子',
    modelKind: 'equilibrium',
    conditions: ['25 °C、10 mL 的固定虚拟体积。加入的碘离子按 KI 处理，钾离子作为配平电荷的旁观离子。'],
    limitations: [
      '只考虑碘化铅(Ⅱ)纯固相和理想稀水相。活度用浓度除以 1 mol/L 近似，未考虑铅的羟合、碘配位、离子对与其它相。',
      'Ksp = 1.4×10⁻⁸ 取自 OpenStax Chemistry 2e 附录 J 的 PbI₂ 行；原教材净式只说明沉淀方向，不给出平衡量。',
      '播放轴在已指定初态与计算终态之间做守恒插值。各中间帧不代表实测的时间、溶解速率或颗粒轨迹。',
    ],
    sources: [leadIodide.source, ...(sourceReaction.sources ?? [])],
  },
  teaching: '比较无共同碘离子和有共同碘离子时的计算溶解量。增大预存碘离子，再看固相是否剩余、Qₛₚ 如何逼近 Kₛₚ。',
  misconception: '碘化铅每溶解一份，水相增加一份铅离子和两份碘离子。离子积中的碘离子项为二次方；只有固相仍存在时水相才保持饱和，固相可以先耗尽。',
  template: '碘化铅溶解及共同碘离子',
  defaultParameters: { ...defaults, first: 4, second: 0 },
  quantityUnit: 'µmol',
  amountLabels: ['PbI₂ 初始固相（µmol）', 'I⁻ 初始水相（µmol）'],
  amountMax: [4, 200],
}