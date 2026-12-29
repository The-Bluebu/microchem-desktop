import { electrolyteSources, modelBoundary } from '../expansion/electrolytes/electrolyteModel'
import { defaults } from '../simulation/model'
import { weakTitrationInitialMl, weakTitrationLimits, weakTitrationNaohMolarity } from '../simulation/weakAcidTitration'
import type { Flagship } from './flagships'
import { reviewedVerifiedAnnexCandidates } from './reviewed-verified-annex-candidates'

const record = reviewedVerifiedAnnexCandidates.find(({ id }) => id === 'rx-reviewed-acetic-acid-hydroxide-titration')
if (!record) throw new Error('缺少乙酸与氢氧根滴定的来源复核记录。')

export const weakAcidTitrationScene: Flagship = {
  kind: 'weak-acid-titration',
  reaction: {
    ...record,
    titleZh: '乙酸与强碱滴定',
    aliases: [...(record.aliases ?? []), record.titleZh, '弱酸强碱滴定'],
    modelKind: 'equilibrium',
    conditions: [...(record.conditions ?? []), '初始体积 ' + weakTitrationInitialMl + ' mL，NaOH 浓度 ' + weakTitrationNaohMolarity + ' mol/L。'],
    limitations: [...(record.limitations ?? []), modelBoundary, '计量点由投料比确定，模拟未给出指示剂或真实实验终点。'],
    sources: [...(record.sources ?? []), { id: 'os-h1-titration-acetate', ...electrolyteSources[2] }],
  },
  teaching: '先预测计量点的 pH 是否等于 7，再比较半当量点、1 当量和过量碱三段。改变乙酸投料时，比较达到 1 当量所需的体积和 pH。',
  misconception: '计量点由投料比给出。水相中的乙酸根发生水解，所以计量点可以呈碱性。',
  template: '一元弱酸滴定与乙酸根水解',
  defaultParameters: { ...defaults, first: 2.5, second: 2 },
  amountLabels: ['乙酸投料（mmol）', '终点 NaOH 当量'],
  amountMax: weakTitrationLimits,
}
