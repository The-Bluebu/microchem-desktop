import { solveAqueousAcidBase, solveBinarySaltEquilibrium } from '../core/aqueous'

export type ChartKind = 'titration' | 'weak-titration' | 'speciation' | 'common-ion'

interface Parameter {
  id: string
  label: string
  unit?: string
  initial: number
  min: number
  max: number
  step: number
}

interface ChartColumn {
  label: string
  unit?: string
}

interface ChartPreset {
  title: string
  version: string
  x: ChartColumn
  y: ChartColumn
  series: readonly ChartColumn[]
  diagnostics: readonly ChartColumn[]
  parameters: readonly Parameter[]
  assumptions: string
  source?: { title: string; url: string; locator: string }
}

export interface ChartPoint {
  x: number
  values: number[]
  diagnostics: number[]
}

export interface ComputedChart {
  preset: ChartPreset
  kind: ChartKind
  parameters: Record<string, number>
  points: ChartPoint[]
  yRange: readonly [number, number]
  marker?: { x: number; label: string }
}

const pKw: Parameter = { id: 'pKw', label: 'pKw（水的离子积负对数）', initial: 14, min: 12, max: 16, step: .1 }
const chargeError: ChartColumn = { label: '电荷残差', unit: 'mol/L' }
const massError: ChartColumn = { label: '物料残差', unit: 'mol/L' }
const titrationVolume: Parameter = { id: 'acidVolume', label: '酸液起始体积', unit: 'mL', initial: 25, min: 1, max: 100, step: 1 }
const titrationBase: Parameter = { id: 'base', label: '强碱浓度', unit: 'mol/L', initial: .1, min: .001, max: 1, step: .001 }
const titrationX: ChartColumn = { label: '加入碱液体积', unit: 'mL' }
const pHColumn: ChartColumn = { label: 'pH' }
const titrationDiagnostics = [{ label: '氢离子', unit: 'mol/L' }, { label: '氢氧根', unit: 'mol/L' }, chargeError]

export const chartPresets: Readonly<Record<ChartKind, ChartPreset>> = {
  titration: {
    title: '强酸强碱滴定', version: 'ideal-strong-acid-base-v1',
    x: titrationX, y: pHColumn,
    series: [pHColumn],
    diagnostics: titrationDiagnostics,
    parameters: [
      titrationVolume,
      { id: 'acid', label: '强酸浓度', unit: 'mol/L', initial: .1, min: .001, max: 1, step: .001 },
      titrationBase,
      pKw,
    ],
    assumptions: '理想水溶液，按强酸强碱完全电离、加入前后体积可加和、给定 pKw 计算。pH 和计量点均为模型计算值。',
  },
  'weak-titration': {
    title: '弱酸强碱滴定', version: 'ideal-monoprotic-acid-strong-base-v1',
    x: titrationX, y: pHColumn,
    series: [pHColumn],
    diagnostics: [...titrationDiagnostics, { label: '弱酸 HA', unit: 'mol/L' }, { label: '共轭碱 A⁻', unit: 'mol/L' }, massError],
    parameters: [
      titrationVolume,
      { id: 'acid', label: '弱酸分析浓度', unit: 'mol/L', initial: .1, min: .001, max: 1, step: .001 },
      titrationBase,
      { id: 'pKa', label: 'pKa（弱酸电离常数负对数）', initial: 4.745, min: 2, max: 10, step: .001 },
      pKw,
    ],
    assumptions: '理想一元弱酸。初态、缓冲段、计量点和过量强碱段使用同一守恒方程求解。假设体积可加和，计量点由投料比计算。默认弱酸常数近似 25 °C 的乙酸；不提供真实实验终点或指示剂误差。',
    source: { title: 'OpenStax Chemistry 2e · 14.7 酸碱滴定', url: 'https://openstax.org/books/chemistry-2e/pages/14-7-acid-base-titrations', locator: 'Titration of a Weak Acid with a Strong Base · 乙酸示例，图 14.18' },
  },
  speciation: {
    title: '二元酸物种分布', version: 'ideal-diprotic-acid-v1',
    x: { label: '设定 pH' }, y: { label: '酸族组成', unit: '%' },
    series: [{ label: 'H₂A', unit: '%' }, { label: 'HA⁻', unit: '%' }, { label: 'A²⁻', unit: '%' }],
    diagnostics: [{ label: '复算 pH' }, { label: '背景离子净电荷', unit: 'mol/L' }, chargeError, massError],
    parameters: [
      { id: 'pKa1', label: 'pKa₁（一级电离常数负对数）', initial: 3, min: 0, max: 14, step: .1 },
      { id: 'pKa2', label: 'pKa₂（二级电离常数负对数）', initial: 7, min: 0, max: 14, step: .1 },
      { id: 'total', label: '酸族总浓度', unit: 'mol/L', initial: .05, min: .001, max: .5, step: .001 },
      pKw,
    ],
    assumptions: '以一般二元酸 H₂A 表示。每个设定 pH 用理想背景电荷维持电中性，复算逐级电离和酸族物料守恒。默认常数用于课堂比较。',
  },
  'common-ion': {
    title: '共同离子与溶解平衡', version: 'ideal-binary-common-ion-v1',
    x: { label: '初始共同离子 F⁻', unit: 'mmol/L' }, y: { label: '物质浓度', unit: 'mmol/L' },
    series: [{ label: '平衡 Ca²⁺ 浓度', unit: 'mmol/L' }],
    diagnostics: [{ label: '平衡 F⁻ 浓度', unit: 'mmol/L' }, { label: '剩余固体折合浓度', unit: 'mmol/L' },
      { label: '离子积 Qsp' }, chargeError, { label: '钙物料残差', unit: 'mol/L' }, { label: '氟物料残差', unit: 'mol/L' }],
    parameters: [
      { id: 'pKsp', label: 'pKsp（溶度积负对数）', initial: 10, min: 4, max: 14, step: .1 },
      { id: 'solid', label: '初始固体折合浓度', unit: 'mol/L', initial: .005, min: 0, max: .05, step: .0001 },
      { id: 'common', label: '共同离子扫描上限', unit: 'mol/L', initial: .02, min: .001, max: .2, step: .001 },
    ],
    assumptions: '以 CaF₂(s) ⇌ Ca²⁺(aq) + 2F⁻(aq) 表示一个理想二元固体。假设溶液体积固定，由等量 Na⁺ 补偿背景 F⁻ 的电荷；不考虑络合、水解、其他固体或动力学。默认常数为教学参数。',
  },
}

export function defaultChartParameters(kind: ChartKind) {
  return Object.fromEntries(chartPresets[kind].parameters.map(({ id, initial }) => [id, initial]))
}

function validateParameters(preset: ChartPreset, params: Readonly<Record<string, number>>) {
  for (const input of preset.parameters) {
    const value = params[input.id]
    if (value === undefined || !Number.isFinite(value) || value < input.min || value > input.max) {
      throw new Error(input.label + '需在 ' + input.min + ' 至 ' + input.max + ' 之间。')
    }
  }
}

const sampleFractions = Array.from({ length: 101 }, (_, index) => index / 100)
const denseTitrationFractions = [...new Set([
  ...sampleFractions,
  ...[.0001, .00025, .0005, .001, .002, .004].flatMap((offset) => [.5 - offset, .5 + offset]),
])].sort((left, right) => left - right)

function titration({ acidVolume, acid, base, pKw, pKa }: Readonly<Record<string, number>>) {
  const equivalenceVolume = acidVolume! * acid! / base!
  const kw = 10 ** -pKw!
  const points = denseTitrationFractions.map((ratio): ChartPoint => {
    const added = 2 * equivalenceVolume * ratio
    const totalVolume = acidVolume! + added
    const acidTotal = acid! * acidVolume! / totalVolume
    const { pH, hydrogen, hydroxide, chargeResidual, distributions } = solveAqueousAcidBase({
      kw, families: pKa === undefined ? [] : [{ id: 'monoprotic-acid', total: acidTotal, fullyProtonatedCharge: 0, ka: [10 ** -pKa] }], spectators: [
        { id: 'chloride', concentration: pKa === undefined ? acidTotal : 0, charge: -1 },
        { id: 'sodium', concentration: base! * added / totalVolume, charge: 1 },
      ],
    })
    const distribution = distributions[0]
    const diagnostics = [hydrogen, hydroxide, chargeResidual]
    if (distribution) diagnostics.push(...distribution.states.map(({ concentration }) => concentration), distribution.massResidual)
    return { x: added, values: [pH], diagnostics }
  })
  const maximumPH = Math.max(...points.map(({ values }) => values[0]!))
  return {
    points,
    yRange: [0, Math.max(14, Math.ceil(maximumPH / 2) * 2)] as const,
    marker: { x: equivalenceVolume, label: '计量点' },
  }
}

function speciation({ pKa1, pKa2, total, pKw }: Readonly<Record<string, number>>) {
  if (pKa1! > pKa2!) throw new Error('该课堂模型要求 pKa₁ 不大于 pKa₂。')
  const kw = 10 ** -pKw!
  const points = sampleFractions.map((ratio): ChartPoint => {
    const targetPH = 14 * ratio
    const hydrogen = 10 ** -targetPH
    // H2A / HA- / A2- mass-action ratios under the imposed pH. Determine
    // the counterion charge needed for electroneutrality and solve again.
    const weights = [1, 10 ** (targetPH - pKa1!), 10 ** (2 * targetPH - pKa1! - pKa2!)]
    const sum = weights.reduce((running, point) => running + point, 0)
    const countercharge = kw / hydrogen - hydrogen + total! * (weights[1]! + 2 * weights[2]!) / sum
    const result = solveAqueousAcidBase({
      kw, families: [{ id: 'diprotic-family', total: total!, fullyProtonatedCharge: 0, ka: [10 ** -pKa1!, 10 ** -pKa2!] }],
      spectators: [{ id: 'counterion', concentration: Math.abs(countercharge), charge: countercharge < 0 ? -1 : 1 }],
    })
    const distribution = result.distributions[0]!
    return {
      x: targetPH,
      values: distribution.states.map(({ fraction }) => 100 * fraction),
      diagnostics: [result.pH, countercharge, result.chargeResidual, distribution.massResidual],
    }
  })
  return { points, yRange: [0, 100] as const }
}

function commonIon({ pKsp, solid, common }: Readonly<Record<string, number>>) {
  const points = sampleFractions.map((ratio): ChartPoint => {
    const fluoride = common! * ratio
    const result = solveBinarySaltEquilibrium({
      ksp: 10 ** -pKsp!, cation: { charge: 2, coefficient: 1, initial: 0 },
      anion: { charge: -1, coefficient: 2, initial: fluoride }, initialSolid: solid!,
      spectators: [{ id: 'sodium', charge: 1, concentration: fluoride }],
    })
    return {
      x: fluoride * 1000,
      values: [result.cationConcentration * 1000],
      diagnostics: [
        result.anionConcentration * 1000, result.solidConcentration * 1000, result.ionProduct,
        result.chargeResidual, result.cationMassResidual, result.anionMassResidual,
      ],
    }
  })
  const max = Math.max(...points.map(({ values }) => values[0]!))
  const magnitude = 10 ** Math.floor(Math.log10(max || .001))
  const displayMax = Math.ceil((max || .001) / magnitude) * magnitude
  return { points, yRange: [0, displayMax] as const }
}

export function computeChart(kind: ChartKind, parameters: Readonly<Record<string, number>>): ComputedChart {
  const preset = chartPresets[kind]
  validateParameters(preset, parameters)
  const calculate = { titration, 'weak-titration': titration, speciation, 'common-ion': commonIon }[kind]
  const modelParameters = Object.fromEntries(preset.parameters.map(({ id }) => [id, parameters[id]!]))
  const calculated = calculate(modelParameters)
  return { kind, preset, parameters: { ...parameters }, ...calculated }
}

export function chartColumnLabel(column: ChartColumn) {
  return column.unit ? column.label + '（' + column.unit + '）' : column.label
}

function csvCell(value: string | number) {
  return typeof value === 'number' ? String(value) : '"' + value.replaceAll('"', '""') + '"'
}

/** Plain UTF-8 CSV with a Windows-compatible BOM and reproducible per-row provenance. */
export function chartCsv(chart: Pick<ComputedChart, 'preset' | 'parameters' | 'points'>) {
  const fields = chart.preset.parameters
  const source = chart.preset.source
  const head = [
    '模型编号', '模型假设', ...(source ? ['参考来源', '参考定位'] : []), ...fields.map(chartColumnLabel), chartColumnLabel(chart.preset.x),
    ...chart.preset.series.map(chartColumnLabel), ...chart.preset.diagnostics.map(chartColumnLabel),
  ]
  const metadata = [chart.preset.version, chart.preset.assumptions, ...(source ? [source.url, source.locator] : []), ...fields.map(({ id }) => chart.parameters[id]!)]
  const rows = chart.points.map((point) => [...metadata, point.x, ...point.values, ...point.diagnostics])
  return '\uFEFF' + [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
