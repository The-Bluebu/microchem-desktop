import { z } from 'zod'
import { computeChart, type ChartPoint, type ComputedChart } from '../../charts/chartData'
import { solveAqueousAcidBase } from '../../core/aqueous'

export const indicatorSource = {
  title: 'IUPAC Technical Report · Mass and volume in analytical chemistry',
  locator: '§6.1.4.2 · 表 6.1-1 酸碱滴定用指示剂',
  url: 'https://doi.org/10.1515/pac-2017-0410',
} as const

export const indicatorAssumptions = '25 °C 理想一元酸与强碱，体积可加和并使用统一守恒。指示剂 pH 区间取 IUPAC 表 6.1-1 的水相参考值。原表未单列测温。变色与光学判读为教学示意。'
export const curveModelSource = 'https://openstax.org/books/chemistry-2e/pages/14-7-acid-base-titrations'

export const indicatorErrorId = 'indicatorError'
export const defaultIndicator = 'phenolphthalein'
export const indicatorControls = [
  { key: 'acidVolume', label: '酸液起始体积', unit: 'mL', min: 1, max: 100, step: 1 },
  { key: 'acid', label: '酸分析浓度', unit: 'mol/L', min: .001, max: .2, step: .001 },
  { key: 'base', label: '强碱浓度', unit: 'mol/L', min: .001, max: .2, step: .001 },
  { key: 'pKa', label: '弱酸 pKa', unit: '', min: 2, max: 10, step: .001 },
] as const

export const endpointCriteria = [
  { id: 'start', label: '区间下界' },
  { id: 'midpoint', label: '参考中点' },
  { id: 'end', label: '区间上界' },
] as const

export const endpointPredictions = [
  { id: 'early', label: '早于计量点' },
  { id: 'at', label: '与计量点重合' },
  { id: 'late', label: '晚于计量点' },
  { id: 'outside', label: '当前模型没有对应交点' },
] as const

interface Indicator {
  id: string
  nameZh: string
  nameEn: string
  range: readonly [number, number]
  acid: { label: string; color: string }
  base: { label: string; color: string }
}

const red = { label: '红', color: '#b72f46' }
const yellow = { label: '黄', color: '#f5d747' }
const blue = { label: '蓝', color: '#385dad' }
const colorless = { label: '无色', color: '#f9faf7' }
export const indicators: readonly Indicator[] = [
  { id: 'methyl-orange', nameZh: '甲基橙', nameEn: 'Methyl orange', range: [3.2, 4.4], acid: red, base: yellow },
  { id: 'methyl-red', nameZh: '甲基红', nameEn: 'Methyl red', range: [4.8, 6.0], acid: red, base: yellow },
  { id: 'litmus', nameZh: '石蕊', nameEn: 'Litmus', range: [5.0, 8.0], acid: red, base: blue },
  { id: 'bromothymol-blue', nameZh: '溴百里酚蓝', nameEn: 'Bromothymol blue', range: [6.0, 7.6], acid: yellow, base: blue },
  {
    id: 'phenolphthalein', nameZh: '酚酞', nameEn: 'Phenolphthalein', range: [8.2, 10.0],
    acid: colorless, base: { label: '粉红', color: '#ce4998' },
  },
  { id: 'thymolphthalein', nameZh: '百里酚酞', nameEn: 'Thymolphthalein', range: [9.4, 10.6], acid: colorless, base: blue },
]

export type IndicatorTitrationKind = 'titration' | 'weak-titration'
export interface IndicatorSetup {
  kind: IndicatorTitrationKind
  acidVolume: number
  acid: number
  base: number
  pKa: number
}
export const defaultIndicatorSetup: IndicatorSetup = {
  kind: 'weak-titration', acidVolume: 25, acid: .1, base: .1, pKa: 4.745,
}

export const indicatorErrorCheckpointSchema = z.strictObject({
  kind: z.enum(['titration', 'weak-titration']),
  acidVolume: z.number().min(indicatorControls[0].min).max(indicatorControls[0].max),
  acid: z.number().min(indicatorControls[1].min).max(indicatorControls[1].max),
  base: z.number().min(indicatorControls[2].min).max(indicatorControls[2].max),
  pKa: z.number().min(indicatorControls[3].min).max(indicatorControls[3].max),
  indicator: z.enum(indicators.map(({ id }) => id)),
  criterion: z.enum(['start', 'midpoint', 'end']),
  stage: z.enum(['idle', 'guessing', 'revealed']),
  prediction: z.enum(['none', 'early', 'at', 'late', 'outside']),
  zoom: z.boolean(),
}).refine(({ stage, prediction }) => stage === 'idle' ? prediction === 'none'
  : stage !== 'revealed' || prediction !== 'none')

export type IndicatorErrorSettings = z.infer<typeof indicatorErrorCheckpointSchema>

export const defaultIndicatorErrorSettings: IndicatorErrorSettings = {
  ...defaultIndicatorSetup, indicator: defaultIndicator, criterion: 'midpoint', stage: 'idle', prediction: 'none', zoom: false,
}

const pKw = 14
const kw = 10 ** -pKw

export function equivalentVolume({ acid, acidVolume, base }: IndicatorSetup) {
  return acid * acidVolume / base
}

export type IndicatorBoundary = {
  status: 'crossed'
  pH: number
  volume: number
  delta: number
  relativePercent: number
} | {
  status: 'below-start' | 'unreachable'
  pH: number
}

export function boundaryAtPH(setup: IndicatorSetup, pH: number): IndicatorBoundary {
  const hydrogen = 10 ** -pH
  const waterCharge = hydrogen - kw / hydrogen
  const ka = 10 ** -setup.pKa
  const deprotonated = setup.kind === 'titration' ? 1 : ka / (ka + hydrogen)
  // At fixed pH the charge equation is linear in the base volume:
  // (H−OH)(Va+Vb) + Cb·Vb − α·Ca·Va = 0.
  const numerator = deprotonated * setup.acid - waterCharge
  const denominator = setup.base + waterCharge
  if (numerator < -1e-14) return { status: 'below-start', pH }
  if (denominator <= 1e-14) return { status: 'unreachable', pH }
  const volume = setup.acidVolume * Math.max(0, numerator) / denominator
  const equivalence = equivalentVolume(setup)
  const difference = volume - equivalence
  const delta = Math.abs(difference) < 1e-11 ? 0 : difference
  return { status: 'crossed', pH, volume, delta, relativePercent: 100 * delta / equivalence }
}

export function indicatorBounds(setup: IndicatorSetup, indicator: Indicator) {
  const [first, last] = indicator.range
  const thresholds = [first, (first + last) / 2, last] as const
  return endpointCriteria.map(({ id, label }, index) => ({ id, label, ...boundaryAtPH(setup, thresholds[index]!) }))
}

export function endpointPredictionResult(boundary: IndicatorBoundary): Exclude<IndicatorErrorSettings['prediction'], 'none'> {
  if (boundary.status !== 'crossed') return 'outside'
  if (boundary.delta === 0) return 'at'
  return boundary.delta < 0 ? 'early' : 'late'
}

export function indicatorTitrationPoint(setup: IndicatorSetup, volume: number): ChartPoint {
  const totalVolume = setup.acidVolume + volume
  const acidTotal = setup.acid * setup.acidVolume / totalVolume
  const weak = setup.kind === 'weak-titration'
  const { pH, chargeResidual, hydrogen, hydroxide, distributions } = solveAqueousAcidBase({
    kw, families: weak ? [{ id: 'acid', total: acidTotal, fullyProtonatedCharge: 0, ka: [10 ** -setup.pKa] }] : [],
    spectators: [
      { id: 'chloride', concentration: weak ? 0 : acidTotal, charge: -1 },
      { id: 'sodium', concentration: setup.base * volume / totalVolume, charge: 1 },
    ],
  })
  const distribution = distributions[0]
  const diagnostics = [hydrogen, hydroxide, chargeResidual]
  if (distribution) diagnostics.push(...distribution.states.map(({ concentration }) => concentration), distribution.massResidual)
  return { x: volume, values: [pH], diagnostics }
}

export function indicatorCurve(setup: IndicatorSetup): ComputedChart {
  const { kind, acidVolume, acid, base, pKa } = setup
  const baseChart = computeChart(kind, kind === 'titration' ? { acidVolume, acid, base, pKw } : { acidVolume, acid, base, pKa, pKw })
  return {
    ...baseChart,
    preset: {
      ...baseChart.preset, version: 'indicator-titration-' + baseChart.preset.version,
      assumptions: indicatorAssumptions + ' ' + curveModelSource + ' ' + indicatorSource.url,
    },
  }
}

export function boundaryStatusText(status: Exclude<IndicatorBoundary['status'], 'crossed'>) {
  return { 'below-start': '起始时已超过', unreachable: '理想强碱极限仍未到达' }[status]
}

export function indicatorResultsCsv(setup: IndicatorSetup) {
  const columns = ['指示剂', '区间位置', 'pH', '求解状态', '加入碱体积（mL）', '计量体积（mL）',
    '体积偏差 ΔV（mL）', '相对偏差（%）', '酸模型', '初始体积（mL）', '酸分析浓度（mol/L）', '强碱浓度（mol/L）', '弱酸 pKa', '假设', '指示剂出处']
  const rows = indicators.flatMap((indicator) => indicatorBounds(setup, indicator).map((boundary) => {
    const values = boundary.status === 'crossed'
      ? ['可达', boundary.volume, equivalentVolume(setup), boundary.delta, boundary.relativePercent]
      : [boundaryStatusText(boundary.status), '', equivalentVolume(setup), '', '']
    return [indicator.nameZh, boundary.label, boundary.pH, ...values, setup.kind, setup.acidVolume, setup.acid,
      setup.base, setup.kind === 'weak-titration' ? setup.pKa : '', indicatorAssumptions, indicatorSource.url + ' · ' + indicatorSource.locator]
  }))
  const cell = (value: string | number) => typeof value === 'number' ? String(value) : '"' + value.replaceAll('"', '""') + '"'
  return '\uFEFF' + [columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
