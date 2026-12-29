import { z } from 'zod'
import type { Term } from '../../core/reaction'
import { equationText, termText } from '../../ui/equationText'
import { reviewedThermochemicalEvidenceBatch } from '../../data/reviewed-thermochemical-evidence-batch'
import { tableFormationEnthalpy, tableReactionEnthalpy } from '../../data/standardEnthalpyReference'

export const formationEnthalpyModelId = 'formationEnthalpy'
export const formationEnthalpyPrecisionNote =
  '计算保留表列数字以便复算。多显示的小数位仅用于核对算术，不代表新增测量精度。'

export const formationEnthalpyCaseIds = ['barium-sulfate', 'gypsum-water', 'copper-oxides'] as const
const productIds = ['barium-sulfate', 'calcium-sulfate', 'water', 'copper-ii-oxide'] as const
export const formationEnthalpyCaseSchema = z.enum(formationEnthalpyCaseIds)
type CaseId = z.infer<typeof formationEnthalpyCaseSchema>
type ProductId = typeof productIds[number]

function reviewedReaction(id: string) {
  const record = reviewedThermochemicalEvidenceBatch.find((entry) => entry.id === 'rx-reviewed-thermochemical-' + id)
  if (!record || record.reviewState?.evidence !== 'source-reviewed') throw new Error('热化学算例缺少已核对的资料。')
  return record
}

export const formationEnthalpyCases = {
  'barium-sulfate': {
    title: '硫酸钡生成：整数方程式与每摩尔产物',
    reaction: reviewedReaction('barium-sulfate-from-elements'),
    defaultProduct: 'barium-sulfate',
  },
  'gypsum-water': {
    title: '石膏与液态水：比较两个产物基准',
    reaction: reviewedReaction('gypsum-anhydrous-liquid-water-hess'),
    defaultProduct: 'calcium-sulfate',
  },
  'copper-oxides': {
    title: '氧化亚铜到氧化铜：盖斯定律',
    reaction: reviewedReaction('copper-oxide-oxygen-uptake-hess'),
    defaultProduct: 'copper-ii-oxide',
  },
} as const satisfies Record<CaseId, { title: string; reaction: ReturnType<typeof reviewedReaction>; defaultProduct: ProductId }>

export const formationEnthalpyCheckpointSchema = z.strictObject({
  caseId: formationEnthalpyCaseSchema,
  productId: z.enum(productIds),
}).refine(({ caseId, productId }) => formationEnthalpyCases[caseId].reaction.products.some((term) => term.speciesId === productId), {
  path: ['productId'], message: '指定产物必须属于所选算例。',
})

export type FormationEnthalpySelection = z.infer<typeof formationEnthalpyCheckpointSchema>
export const maxFormationEnthalpyExtent = 2
export const formationEnthalpyExtentSchema = z.number().finite().min(0).max(maxFormationEnthalpyExtent)

export function defaultFormationEnthalpySelection(caseId: CaseId): FormationEnthalpySelection {
  return { caseId, productId: formationEnthalpyCases[caseId].defaultProduct }
}

function contribution(side: 'reactant' | 'product', term: Term) {
  const formation = tableFormationEnthalpy(term)
  const signedCoefficient = side === 'product' ? term.coefficient : -term.coefficient
  return { side, term, formation, signedContribution: formation === 0 ? 0 : signedCoefficient * formation }
}

export function readFormationEnthalpy(selection: FormationEnthalpySelection) {
  const { caseId, productId } = formationEnthalpyCheckpointSchema.parse(selection)
  const { title, reaction } = formationEnthalpyCases[caseId]
  const product = reaction.products.find((term) => term.speciesId === productId)!
  const perReactionMol = tableReactionEnthalpy(reaction)
  return {
    title,
    reaction,
    product,
    perReactionMol,
    perProductMol: perReactionMol / product.coefficient,
    productFormationMol: tableFormationEnthalpy(product),
    extentPerProductMol: 1 / product.coefficient,
    contributions: [
      ...reaction.reactants.map((term) => contribution('reactant', term)),
      ...reaction.products.map((term) => contribution('product', term)),
    ],
  }
}

export function formationEnthalpyAtExtent(model: ReturnType<typeof readFormationEnthalpy>, extentMol: number) {
  const extent = formationEnthalpyExtentSchema.parse(extentMol)
  return {
    heatKj: extent === 0 ? 0 : model.perReactionMol * extent,
    productMol: model.product.coefficient * extent,
  }
}

const numberFormatter = new Intl.NumberFormat('zh-CN', { useGrouping: false, maximumFractionDigits: 4 })
export const formatEnthalpyNumber = (value: number) => numberFormatter.format(value)
export const formatSignedHeat = (value: number) =>
  (value < 0 ? '−' : value > 0 ? '+' : '') + formatEnthalpyNumber(Math.abs(value))

export function formationEnthalpyCsv(selection: FormationEnthalpySelection, extent: number) {
  const model = readFormationEnthalpy(selection)
  const { heatKj, productMol } = formationEnthalpyAtExtent(model, extent)
  const rows = [
    ['分组', '项目', '值', '单位', '化学计量系数', '对 ΔrH° 的带符号贡献（kJ/mol 反应）'],
    ['设置', '算例 ID', selection.caseId],
    ['设置', '方程式', equationText(model.reaction)],
    ['设置', '指定产物', termText({ ...model.product, coefficient: 1 })],
    ['按表列值计算', '生成每 1 mol 指定产物对应的反应焓变', formatEnthalpyNumber(model.perProductMol), 'kJ/mol 产物'],
    ['教材参考值', '指定产物的标准生成焓 ΔfH°', formatEnthalpyNumber(model.productFormationMol), 'kJ/mol 物质'],
    ['按表列值计算', '按所写方程式每 1 mol 反应的标准焓变 ΔrH°', formatEnthalpyNumber(model.perReactionMol), 'kJ/mol 反应'],
    ['当前状态', '反应进度', String(extent), 'mol'],
    ['当前状态', '指定产物生成量', formatEnthalpyNumber(productMol), 'mol'],
    ['当前状态', '当前计算总焓变', formatEnthalpyNumber(heatKj), 'kJ'],
    ['说明', '数值精度', formationEnthalpyPrecisionNote],
    ...(model.reaction.conditions ?? []).map((condition) => ['说明', '标准态约定', condition]),
    ...(model.reaction.limitations ?? []).map((limitation) => ['说明', '模型边界', limitation]),
    ...(model.reaction.sources ?? []).map(({ title, url, locator }) => ['来源', title, locator ?? '', url ?? '']),
    ...model.contributions.map(({ side, term, formation, signedContribution }) => [
      side === 'reactant' ? '反应物' : '产物',
      termText({ ...term, coefficient: 1 }),
      formatEnthalpyNumber(formation),
      'kJ/mol 物质',
      String(term.coefficient),
      formatEnthalpyNumber(signedContribution),
    ]),
  ]
  return '\uFEFF' + rows.map((cells) => Array.from({ length: 6 }, (_, index) => cells[index] ?? '').map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n'
}
