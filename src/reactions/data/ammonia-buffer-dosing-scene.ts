import { ammoniaReferences, aqueousBoundary } from '../expansion/ammonia-buffer/ammoniaModel'
import { ammoniaBufferDosingLimits, ammoniaBufferTotalMmol } from '../simulation/ammoniaBufferDosing'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'
import { reviewedNetwork } from './reviewed-network'

const record = reviewedNetwork.find(({ id }) => id === 'rx-reviewed-ammonium-hydrolysis')
if (!record) throw new Error('缺少铵根水解的来源复核记录。')

export const ammoniaBufferDosingScene: Flagship = {
  kind: 'ammonia-buffer-dosing',
  reaction: {
    ...record,
    conditions: [...(record.conditions ?? []), '固定 1 L 水相，总氨 ' + ammoniaBufferTotalMmol + ' mmol，起始按等量氨和氯化铵投料。'],
    limitations: [...(record.limitations ?? []), aqueousBoundary, '假定无气相损失。酸碱分别以 HCl、NaOH 的虚拟模型量给定，Na⁺ 和 Cl⁻ 留在水相作为旁观离子。'],
    sources: [...(record.sources ?? []), ...ammoniaReferences.slice(0, 3)],
  },
  teaching: '先预测同加 0.5 mmol 酸后，纯水与缓冲液的 pH 各改变多少。再用等量碱作对照，最后提高剂量，观察缓冲能力何时下降。',
  misconception: '缓冲能力有限。大剂量下氨或铵根接近耗尽时，缓冲液的 pH 也会明显变化。',
  template: '氨与铵根缓冲及纯水对照',
  defaultParameters: { ...defaults, first: .5, second: 0 },
  amountLabels: ['终点加酸（mmol）', '终点加碱（mmol）'],
  amountMax: ammoniaBufferDosingLimits,
}
