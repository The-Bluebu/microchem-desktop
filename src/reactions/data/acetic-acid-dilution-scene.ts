import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'
import { reviewedAcidDissociations } from './reviewed-acid-dissociations'

const record = reviewedAcidDissociations.find(({ id }) => id === 'rx-reviewed-proton-transfer-acetic-acid')
if (!record) throw new Error('缺少乙酸的来源复核记录。')

export const aceticAcidDilutionScene: Flagship = {
  kind: 'acetic-acid-dilution',
  reaction: {
    ...record,
    conditions: [...(record.conditions ?? []), '以 10 mL 为起点，加入的乙酸钠完全解离，Na⁺ 作为旁观离子。温度固定 25 °C。'],
    limitations: [...(record.limitations ?? []), '活度用浓度近似。播放沿体积扫描逐点重算平衡，不对应倒水速度或质子转移速率。'],
  },
  teaching: '设定 4 µmol 乙酸与 5 倍终体积。先预测无乙酸钠时，加水后乙酸根比例和浓度各怎样变。再加入 4 µmol 乙酸钠，对照同一体积下的 pH 以及净新增乙酸根。',
  misconception: '乙酸根浓度与它占酸族的比例是两个量。加盐后的乙酸根总量也包含盐提供的乙酸根，计算净新增量时要扣除这一份。',
  template: '乙酸稀释与共同离子',
  quantityUnit: 'µmol',
  defaultParameters: { ...defaults, first: 4, second: 0, volume: 5 },
  amountLabels: ['乙酸投入量（µmol）', '乙酸钠投入量（µmol）'],
  amountMax: [4, 20],
}
