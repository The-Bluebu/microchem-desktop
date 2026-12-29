import type { Flagship } from './flagships'
import { reviewedElectrochemicalSeries } from './reviewed-electrochemical-series'

export const displacementScenes: Flagship[] = (['iron-copper-displacement', 'copper-silver-cell-net'] as const).map(kind => {
  const record = reviewedElectrochemicalSeries.find(row => row.id === 'rx-reviewed-' + kind)
  if (!record) throw new Error('缺少置换反应来源 ' + kind)
  const iron = kind === 'iron-copper-displacement'
  return {
    kind,
    reaction: {
      ...record, modelKind: 'stoichiometry',
      conditions: [...(record.conditions ?? []), '本场景只演示金属与溶液直接接触时的理想净计量。'],
      limitations: [...(record.limitations ?? []), '进度轴不代表时间，色块不代表实测颜色或镀层厚度。'],
    },
    teaching: iron ? '先预测铜离子过量时，剩余铁与析出铜各是多少。比较两种二价离子的总量。'
      : '先预测 1 mol 铜遇到 1 mol 银离子时能否耗尽。比较反应前后的阳离子总量与正电荷。',
    misconception: iron ? '等物质的量置换并不意味着铁和铜质量相等。' : '两个 Ag⁺ 接受一个 Cu 供出的两个电子。离子数减少，正电荷总量不变。',
    template: iron ? '二价离子等量交换' : '一价银与二价铜的电荷账',
  }
})
