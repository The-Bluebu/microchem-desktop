import { phosphateBoundary, phosphateSource } from '../expansion/phosphate-equilibrium/phosphateModel'
import { defaults } from '../simulation/model'
import { phosphateInitialVolumeMl, phosphateTitrantMolarity, phosphateTitrationLimits } from '../simulation/phosphateTitration'
import type { Flagship } from './flagships'
import { reviewedAcidDissociations } from './reviewed-acid-dissociations'

const record = reviewedAcidDissociations.find(({ id }) => id === 'rx-reviewed-proton-transfer-phosphoric-acid')
if (!record) throw new Error('缺少磷酸第一步电离的来源复核记录。')

export const phosphateTitrationScene: Flagship = {
  kind: 'phosphate-titration',
  reaction: {
    ...record,
    titleZh: '磷酸滴定与四种形态',
    aliases: [...(record.aliases ?? []), record.titleZh, '多元酸', '磷酸逐级电离'],
    conditions: [...(record.conditions ?? []), '初始体积 ' + phosphateInitialVolumeMl + ' mL，NaOH 分析浓度 ' + 1000 * phosphateTitrantMolarity + ' mmol/L。'],
    limitations: [...(record.limitations ?? []), phosphateBoundary, '所列净式为第一级电离。滴定同时求解三级平衡，各帧不表示滴定动力学。'],
    sources: [...(record.sources ?? []), { id: 'os-h1-phosphate-series', ...phosphateSource }],
  },
  teaching: '将终点设为 3 当量，预测第三个计量点是否主要由 PO₄³⁻ 构成。查看四种形态和 pH，再改变酸浓度做对照。',
  misconception: 'NaOH 投料当量按总磷计算。第三个计量点仍有 HPO₄²⁻，它与 PO₄³⁻ 的比例由平衡决定。',
  template: '三元酸滴定与形态分布',
  defaultParameters: { ...defaults, first: 4, second: 3 },
  amountLabels: ['磷酸起始浓度（mmol/L）', '终点 NaOH 当量'],
  amountMax: phosphateTitrationLimits,
}
