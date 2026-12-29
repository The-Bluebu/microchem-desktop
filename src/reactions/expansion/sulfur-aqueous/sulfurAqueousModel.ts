import { z } from 'zod'
import { parseEquation, validateReaction } from '../../core'
import type { ComputedChart } from '../../charts/chartData'

export const sulfurAqueousId = 'sulfurAqueous'
export const sulfurAqueousTitle = '水相亚硫酸盐分配与氧化'
export const sulfurForms = ['SO₂*', 'HSO₃⁻', 'SO₃²⁻'] as const
export const sulfurFormIds = ['neutral', 'hydrogen-sulfite', 'sulfite'] as const
export const sulfurKa = [1.6e-2, 6.4e-8] as const
export const sulfurPka = [-Math.log10(sulfurKa[0]), -Math.log10(sulfurKa[1])] as const
export const sulfurOxidationEquation = 'SO₃²⁻(aq) + H₂O(l) → SO₄²⁻(aq) + 2 H⁺(aq) + 2 e⁻'
export const sulfurSource = {
  title: 'OpenStax Chemistry 2e · Appendix H',
  url: 'https://openstax.org/books/chemistry-2e/pages/h-ionization-constants-of-weak-acids',
  locator: '25 °C 下表 H1 的 sulfurous 和 bisulfite 两行，依次取 Kₐ₁ = 1.6×10⁻²、Kₐ₂ = 6.4×10⁻⁸',
}
export const sulfurIdentitySource = {
  title: 'OpenStax Chemistry 2e · §18.9',
  url: 'https://openstax.org/books/chemistry-2e/pages/18-9-occurrence-preparation-and-compounds-of-oxygen',
  locator: 'Sulfurous Acid 段，区分水中溶解态二氧化硫和形式酸式',
}
export const halfReactionSource = {
  title: 'OpenStax Chemistry 2e · §17.1',
  url: 'https://openstax.org/books/chemistry-2e/pages/17-1-review-of-redox-chemistry',
  locator: 'Balancing Redox Reactions 半反应配平方法。本页硫的半式由该方法推导',
}
export const sulfurConstantsNote = '本模型统一采用附录表 H1 的 25 °C 常数。同书第 18.9 节列的是另一组值，Kₐ₁ = 1.2×10⁻²、Kₐ₂ = 6.2×10⁻⁸。'
export const distributionBoundary = '25 °C，指定 pH，以浓度比近似活度比。总硫仅在三种水相 S(IV) 形态间分配。SO₂* 是合并的中性溶解形态。每点为独立平衡，省略气相、离子缔合和 S(IV) 氧化。'
export const oxidationBoundary = '独立的形式电子计数题。库存和可受入电子数为虚拟整数，横轴表示要求转化的硫原子数。模型由半式计量统一受入电子，省略真实受体、反应速率、平衡和实验条件。'
export const oxidationLimits = { sulfur: { min: 1, max: 12 }, slots: { min: 0, max: 24 } } as const
export type SulfurForm = (typeof sulfurForms)[number]
export type SulfurAqueousChart = Pick<ComputedChart, 'preset' | 'points' | 'parameters' | 'yRange'>

export const sulfurAqueousCheckpointSchema = z.strictObject({
  mode: z.enum(['distribution', 'oxidation']),
  sulfur: z.number().int().min(oxidationLimits.sulfur.min).max(oxidationLimits.sulfur.max),
  slots: z.number().int().min(oxidationLimits.slots.min).max(oxidationLimits.slots.max),
  predictedForm: z.enum(['none', ...sulfurFormIds]),
  predictedEnd: z.enum(['none', 'complete', 'partial']),
  revealed: z.boolean(),
}).refine((settings) => !settings.revealed || (settings.mode === 'distribution'
  ? settings.predictedForm !== 'none' : settings.predictedEnd !== 'none'))

export type SulfurAqueousSettings = z.infer<typeof sulfurAqueousCheckpointSchema>

export const defaultSulfurAqueousSettings: SulfurAqueousSettings = {
  mode: 'distribution', sulfur: 6, slots: 9, predictedForm: 'none', predictedEnd: 'none', revealed: false,
}

const parsedHalfReaction = parseEquation(sulfurOxidationEquation)
const addIdentity = (term: (typeof parsedHalfReaction.reactants)[number]) => ({ ...term, speciesId: term.formula })
export const sulfurHalfReaction = {
  reactants: parsedHalfReaction.reactants.map(addIdentity),
  products: parsedHalfReaction.products.map(addIdentity),
}
const electronCoefficient = sulfurHalfReaction.products.find(({ formula }) => formula === 'e⁻')!.coefficient
const protonCoefficient = sulfurHalfReaction.products.find(({ formula }) => formula === 'H⁺')!.coefficient
export const sulfurHalfReactionCheck = validateReaction(sulfurHalfReaction)

export function sulfurDistributionAt(pH: number) {
  if (!Number.isFinite(pH) || pH < 1 || pH > 10) throw new RangeError('pH 超出图示范围。')
  const hydrogen = 10 ** -pH
  const [first, second] = sulfurKa
  const weights = [hydrogen ** 2, first * hydrogen, first * second] as const
  const denominator = weights[0] + weights[1] + weights[2]
  const fractions = weights.map((weight) => weight / denominator)
  const highest = Math.max(...fractions)
  const leadingForms = sulfurForms.filter((_, index) => Math.abs(fractions[index]! - highest) <= 1e-12)
  return {
    pH, fractions, leadingForms,
    sulfurResidual: fractions.reduce((sum, fraction) => sum + fraction, 0) - 1,
  }
}

export const sulfurPhSamples = [...new Set([
  ...Array.from({ length: 181 }, (_, index) => 1 + index / 20),
  ...sulfurPka,
])].sort((a, b) => a - b)

export function sulfurOxidationAt(sulfur: number, slots: number, requested: number) {
  if (!Number.isInteger(sulfur) || sulfur < oxidationLimits.sulfur.min || sulfur > oxidationLimits.sulfur.max
    || !Number.isInteger(slots) || slots < oxidationLimits.slots.min || slots > oxidationLimits.slots.max
    || !Number.isInteger(requested) || requested < 0 || requested > sulfur) {
    throw new RangeError('虚拟库存或请求数超出计数范围。')
  }
  const capacity = Math.min(sulfur, Math.floor(slots / electronCoefficient))
  const converted = Math.min(requested, capacity)
  const remaining = sulfur - converted
  const electronCount = electronCoefficient * converted
  const protonCount = protonCoefficient * converted
  return {
    requested, capacity, converted, remaining, electronCount, protonCount, unusedSlots: slots - electronCount,
    sulfurResidual: remaining + converted - sulfur,
    chargeResidual: (-2 * remaining - 2 * converted + protonCount - electronCount) - (-2 * sulfur),
  }
}

export const sulfurDistributionChart: SulfurAqueousChart = {
  preset: {
    title: '水相 S(IV) 形态分配', version: 'sulfur-iv-distribution-v1',
    x: { label: '模型指定 pH' }, y: { label: '总 S(IV) 的分配', unit: '%' },
    series: sulfurForms.map((label) => ({ label, unit: '%' })),
    diagnostics: [{ label: '硫比例余差' }], parameters: [],
    assumptions: distributionBoundary + ' ' + sulfurConstantsNote, source: sulfurSource,
  },
  parameters: {}, yRange: [0, 100],
  points: sulfurPhSamples.map((pH) => {
    const state = sulfurDistributionAt(pH)
    return { x: pH, values: state.fractions.map((fraction) => fraction * 100), diagnostics: [state.sulfurResidual] }
  }),
}

export function sulfurOxidationChart(sulfur: number, slots: number): SulfurAqueousChart {
  return {
    preset: {
      title: '从 S(IV) 到 S(VI) 的电子计数', version: 'sulfur-iv-to-vi-symbolic-v1',
      x: { label: '请求转化的硫原子数' }, y: { label: '模型计数' },
      series: ['保留 S(IV)', '生成 S(VI)', '受入电子'].map((label) => ({ label })),
      diagnostics: ['剩余电子名额', '半式产生 H⁺', '硫余差', '电荷余差'].map((label) => ({ label })),
      parameters: [
        { id: 'sulfur', label: '起始 S(IV) 模型数', initial: 6, step: 1, ...oxidationLimits.sulfur },
        { id: 'slots', label: '电子受入名额', initial: 9, step: 1, ...oxidationLimits.slots },
      ],
      assumptions: oxidationBoundary, source: halfReactionSource,
    },
    parameters: { sulfur, slots }, yRange: [0, Math.max(sulfur, 2 * sulfurOxidationAt(sulfur, slots, 0).capacity)],
    points: Array.from({ length: sulfur + 1 }, (_, x) => {
      const state = sulfurOxidationAt(sulfur, slots, x)
      return {
        x, values: [state.remaining, state.converted, state.electronCount],
        diagnostics: [state.unusedSlots, state.protonCount, state.sulfurResidual, state.chargeResidual],
      }
    }),
  }
}
