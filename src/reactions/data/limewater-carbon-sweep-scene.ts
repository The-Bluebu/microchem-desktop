import { limewaterAssumptions } from '../expansion/limewater/limewaterCurves'
import { defaultLimewater, limewaterSources } from '../expansion/limewater/limewaterModel'
import { limewaterSweepLimits, limewaterSweepVolumeL } from '../simulation/limewaterCarbonSweep'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'
import { reviewedMainGroup } from './reviewed-main-group'

const record = reviewedMainGroup.find(({ id }) => id === 'rx-reviewed-calcium-carbonate-carbon-dioxide-water')
if (!record) throw new Error('缺少含二氧化碳水溶解碳酸钙的来源复核记录。')

export const limewaterCarbonSweepScene: Flagship = {
  kind: 'limewater-carbon-sweep',
  reaction: {
    ...record,
    titleZh: '石灰水的过量二氧化碳效应',
    aliases: [...(record.aliases ?? []), record.titleZh, '石灰水', 'CO₂ 投碳'],
    modelKind: 'equilibrium',
    conditions: [...(record.conditions ?? []), limewaterAssumptions, '虚拟体积为 ' + limewaterSweepVolumeL + ' L，初始碱度等于总钙浓度的两倍。'],
    limitations: [...(record.limitations ?? []), '所列净式聚焦高投碳端的再溶解。播放器各帧为封闭总无机碳约束下的平衡样点，省略气相、传质、成核和反应速率。'],
    sources: [
      ...(record.sources ?? []),
      ...limewaterSources.map((source, index) => ({ id: 'limewater-sweep-reference-' + index, ...source })),
    ],
  },
  teaching: '先预测方解石会随投碳量一直增加，还是先增加再减少。把终点投碳设为 12 mmol/L，比较 2 mmol/L 附近和终点的固相、溶解钙与碳酸氢根。',
  misconception: '投碳改变 pH，碳酸氢根与碳酸根的份额也随之变化。过量二氧化碳可以使固相回到水相。',
  template: '封闭投碳、沉淀与再溶解',
  defaultParameters: { ...defaults, first: defaultLimewater.calciumMmolPerL, second: defaultLimewater.carbonMaximumMmolPerL },
  amountLabels: ['起始总钙（mmol/L）', '终点总投碳（mmol/L）'],
  amountMax: limewaterSweepLimits,
}
