import type { Flagship } from './flagships'
import {
  alkalineZincManganeseCases, alkalineZincManganeseReaction,
} from '../simulation/cell-transport-carrier/alkalineZincManganeseModel'

export const alkalineZincManganeseCarrierScene = {
  kind: 'alkaline-zinc-manganese-carrier',
  reaction: {
    ...alkalineZincManganeseReaction,
    limitations: [
      ...(alkalineZincManganeseReaction.limitations ?? []),
      '假设两侧的净半反应同步。OH⁻ 按阴极生成、阳极消耗进行计量，省略其他载流离子、溶剂交换及中间体。',
      '阴极保留足量可核对的虚拟水库存。阳极水读数只显示净式的新增量，初态不代表实际阳极无水。',
      '进度为示意插值，未计算电流、功率、迁移速度或工程性能。',
    ],
  },
  teaching: '比较 Zn 1 µmol、MnO₂ 3 µmol 和 Zn 3 µmol、MnO₂ 4 µmol 两种虚拟库存。预测限制组分，再用外路电子、OH⁻ 和两极水账解释净消耗。',
  misconception: '电子和 OH⁻ 分走不同路径且方向相反。阴极用水和阳极产水的数量不同，两侧合并后仍有净耗水。',
  template: '碱性电池的一电子段与双路径计量',
  defaultParameters: { ...alkalineZincManganeseCases.zincLimited, equilibriumK: 10, volume: 1 },
  quantityUnit: 'µmol',
  amountLabels: ['Zn 初始固相（µmol）', 'MnO₂ 初始固相（µmol）'],
} as const satisfies Omit<Flagship, 'kind'> & { kind: 'alkaline-zinc-manganese-carrier' }
