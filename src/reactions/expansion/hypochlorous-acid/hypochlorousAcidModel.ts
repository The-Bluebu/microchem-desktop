import { z } from 'zod'
import type { ComputedChart } from '../../charts/chartData'
import { parseEquation, validateReaction } from '../../core'

export const hypochlorousAcidId = 'hypochlorousAcid'
export const hypochlorousAcidTitle = '次氯酸形态与漂白证据'
export const hypochlorousEquation = 'HClO(aq) + H₂O(l) ⇌ H₃O⁺(aq) + ClO⁻(aq)'
export const hypochlorousKa = 2.9e-8
export const hypochlorousPka = -Math.log10(hypochlorousKa)
export const hypochlorousPhRange = { min: 6, max: 10 } as const

export const hypochlorousSource = {
  title: 'OpenStax Chemistry 2e · 附录 H',
  url: 'https://openstax.org/books/chemistry-2e/pages/h-ionization-constants-of-weak-acids',
  locator: '表 H1 的 hypochlorous 行，25 °C，Kₐ = 2.9×10⁻⁸',
}
export const bleachingSource = {
  title: 'OpenStax Chemistry 2e · §18.11',
  url: 'https://openstax.org/books/chemistry-2e/pages/18-11-occurrence-preparation-and-properties-of-halogens',
  locator: 'Applications 段的有色物质氧化说明',
}
export const hypochlorousBoundary = '25 °C 理想稀水溶液，给定 pH。以浓度比近似活度比，比例以固定的 HClO 与 ClO⁻ 两形态总量为分母。各点是独立平衡。其他含氯物种、氧化动力学和漂白效果不在计算中。'

export const hypochlorousSamples = [
  ...Array.from({ length: 81 }, (_, i) => hypochlorousPhRange.min + i / 20),
  hypochlorousPka,
].sort((a, b) => a - b)
export const hypochlorousLastSample = hypochlorousSamples.length - 1
export const hypochlorousDefaultSample = hypochlorousSamples.indexOf(7)

export const formChoices = [
  { id: 'acid', label: 'HClO 占比更高' },
  { id: 'base', label: 'ClO⁻ 占比更高' },
  { id: 'equal', label: '两种形态比例相等' },
] as const
export const evidenceChoices = [
  { id: 'fraction-only', label: '比例足以判定褪色' },
  { id: 'measurement', label: '需要独立观测褪色' },
] as const

export const hypochlorousAcidCheckpointSchema = z.strictObject({
  predictedForm: z.enum(['none', 'acid', 'base', 'equal']),
  predictedEvidence: z.enum(['none', 'fraction-only', 'measurement']),
  predictionIndex: z.number().int().min(0).max(hypochlorousLastSample),
  revealed: z.boolean(),
}).refine(({ predictedForm, predictedEvidence, revealed }) => !revealed
  || (predictedForm !== 'none' && predictedEvidence !== 'none'))

export type HypochlorousAcidSettings = z.infer<typeof hypochlorousAcidCheckpointSchema>
export const defaultHypochlorousAcidSettings: HypochlorousAcidSettings = {
  predictedForm: 'none', predictedEvidence: 'none', predictionIndex: hypochlorousDefaultSample, revealed: false,
}

const equation = parseEquation(hypochlorousEquation)
const addIdentity = (term: (typeof equation.reactants)[number]) => ({ ...term, speciesId: term.formula })
export const hypochlorousBalance = validateReaction({
  reactants: equation.reactants.map(addIdentity), products: equation.products.map(addIdentity),
})

export function hypochlorousAt(pH: number) {
  if (!Number.isFinite(pH) || pH < hypochlorousPhRange.min || pH > hypochlorousPhRange.max) {
    throw new RangeError('pH 超出课例样点范围。')
  }
  const ratio = 10 ** (pH - hypochlorousPka)
  const acid = 1 / (1 + ratio)
  const base = ratio / (1 + ratio)
  const leading = ratio === 1 ? 'equal' : ratio < 1 ? 'acid' : 'base'
  return { acid, base, leading, familyResidual: acid + base - 1 }
}

export const hypochlorousChart: Pick<ComputedChart, 'preset' | 'points' | 'parameters' | 'yRange' | 'marker'> = {
  preset: {
    title: 'HClO 与 ClO⁻ 的水相形态分配', version: 'hypochlorous-family-distribution-v1',
    x: { label: '模型指定 pH' }, y: { label: '两形态总量中的占比', unit: '%' },
    series: [{ label: 'HClO', unit: '%' }, { label: 'ClO⁻', unit: '%' }],
    diagnostics: [{ label: '两形态分数和减 1' }], parameters: [],
    assumptions: hypochlorousBoundary, source: hypochlorousSource,
  },
  parameters: {},
  yRange: [0, 100],
  marker: { x: hypochlorousPka, label: 'pKₐ' },
  points: hypochlorousSamples.map((pH) => {
    const { acid, base, familyResidual } = hypochlorousAt(pH)
    return { x: pH, values: [100 * acid, 100 * base], diagnostics: [familyResidual] }
  }),
}
