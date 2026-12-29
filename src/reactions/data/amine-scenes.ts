import { electrolyteSources, modelBoundary } from '../expansion/electrolytes/electrolyteModel'
import { amines, type AmineKind } from '../simulation/amineSweep'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'
import { reviewedWeakBasesAppendixI } from './reviewed-weak-bases-appendix-i'

const lessons = {
  'aniline-dilution': ['苯胺稀释与水的自电离', '起始 10 mL，按累计加水量改变体积。', '先预测稀释后质子化比例与 pH 是否同向变化。', '极稀时 OH⁻ 不能全部归因于苯胺。'],
  'methylamine-acid': ['甲胺的强酸滴定', '固定 1 mL，以虚拟 HCl 当量计，忽略体积变化。', '先预测等当点是酸性还是中性，再比较半当量与等当量。', '等当点存在甲胺鎓离子水解，不能直接设 pH 为 7。'],
  'dimethylamine-salt': ['二甲胺与共轭酸盐', '固定 1 mL，加入完全解离的二甲胺盐酸盐，忽略体积变化。', '先预测加盐后质子化总量和扣除盐贡献的净生成量如何变化。', '共轭酸总量包括盐提供的部分，不能全部算作游离胺电离。'],
} as const

export const amineScenes: Flagship[] = (Object.keys(lessons) as AmineKind[]).map(kind => {
  const config = amines[kind]
  const record = reviewedWeakBasesAppendixI.find(r => r.id === 'rx-reviewed-weak-base-' + config.id)
  if (!record) throw new Error('缺少弱碱常数来源')
  const [titleZh, condition, teaching, misconception] = lessons[kind]
  return {
    kind, teaching, misconception, template: titleZh,
    reaction: {
      ...record, titleZh, aliases: [record.titleZh],
      conditions: [...(record.conditions ?? []), condition],
      limitations: [...(record.limitations ?? []), modelBoundary],
      sources: [...(record.sources ?? []), { id: 'amine-water-kw', ...electrolyteSources[1] }],
    },
    defaultParameters: { ...defaults, first: 4, second: config.dose },
    amountLabels: ['起始胺（µmol）', config.label], amountMax: [4, config.max],
  }
})
