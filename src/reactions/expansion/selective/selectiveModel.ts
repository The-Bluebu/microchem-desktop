export const sourceJ = {
  title: 'OpenStax Chemistry 2e · 附录 J 表 J1',
  url: 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products',
  locator: 'Solubility Products · silver · AgCl、AgI · 25 °C',
}
export const selectiveModel = 'ideal-two-silver-halide-equilibria-v1'
export const chlorideKsp = 1.6e-10
export const iodideKsp = 1.5e-16
export const boundary = '25 °C，固定体积的理想水溶液。以 c/c° 近似活度（c° = 1 mol/L），纯固相活度取 1。假定各采样点达到平衡，省略络合、活度系数、其他固相、动力学及成核。实验画面只展示虚拟模型。'
export const maxHalide = .01
export const minHalide = 1e-15
export const silverEquivalentsRange = { min: .25, max: 3 } as const
export const simultaneousThresholdTolerance = 1e-10

export interface SelectiveParameters {
  chloride: number
  iodide: number
  silverEquivalents: number
}
export type SelectivePhase = 'AgCl' | 'AgI'
export type PhaseState = 'solid' | 'boundary' | 'unsaturated'
export type SelectivePrediction = SelectivePhase | 'simultaneous'
export const selectivePredictionLabels: Record<SelectivePrediction, string> = {
  AgCl: 'AgCl 先到饱和', AgI: 'AgI 先到饱和', simultaneous: '同时达饱和',
}
export const selectiveReasonLabels = {
  threshold: '用各自的 Ksp 除以初始阴离子浓度，比较达到饱和所需的游离 Ag⁺ 浓度。',
  constant: '只比较两种盐的 Ksp，较小的一定先到饱和。',
  feed: '只比较初始阴离子浓度，较高的一定先到饱和。',
} as const

export const presets = [
  { id: 'iodide-first', title: '碘化银先出现', parameters: { chloride: .001, iodide: .0006, silverEquivalents: 1.5 } },
  { id: 'coincidence', title: '同时达饱和', parameters: { chloride: .001, iodide: .001 * iodideKsp / chlorideKsp, silverEquivalents: 1.5 } },
  { id: 'chloride-first', title: '氯化银先出现', parameters: { chloride: .001, iodide: 1e-10, silverEquivalents: 1.5 } },
] as const

type HalideAmount = { phase: SelectivePhase; total: number; ksp: number; threshold: number }
interface PrecipitationOnset {
  phase: SelectivePhase
  silverFree: number
  silverTotal: number
}

export function validHalide(value: number) {
  return value === 0 || (Number.isFinite(value) && value >= minHalide && value <= maxHalide)
}

export function firstSaturation(onsets: readonly PrecipitationOnset[]): SelectivePrediction | undefined {
  const [first, second] = onsets
  if (!first || !second) return undefined
  const largest = Math.max(first.silverFree, second.silverFree)
  return Math.abs(first.silverFree - second.silverFree) / largest <= simultaneousThresholdTolerance ? 'simultaneous' : first.phase
}

function prepareHalides(chloride: number, iodide: number): HalideAmount[] {
  if (!validHalide(chloride) || !validHalide(iodide) || chloride + iodide <= 0) {
    throw new RangeError('Cl⁻ 与 I⁻ 各应为 0 或 1e−15–0.01 mol/L，至少一种离子的浓度大于 0。')
  }
  return [
    { phase: 'AgCl' as const, total: chloride, ksp: chlorideKsp, threshold: chlorideKsp / chloride },
    { phase: 'AgI' as const, total: iodide, ksp: iodideKsp, threshold: iodideKsp / iodide },
  ].sort((left, right) => left.threshold - right.threshold)
}

function totalSilverToReach(halides: readonly HalideAmount[], free: number) {
  return free + halides.reduce((total, { total: target, ksp, threshold }) => total + (free > threshold ? target - ksp / free : 0), 0)
}

function prepareOnsets(halides: readonly HalideAmount[]): PrecipitationOnset[] {
  return halides.filter(({ total }) => total > 0).map(({ phase, threshold }) => ({
    phase,
    silverFree: threshold,
    silverTotal: totalSilverToReach(halides, threshold),
  }))
}

function positiveRoot(delta: number, totalKsp: number) {
  const discriminant = Math.hypot(delta, 2 * Math.sqrt(totalKsp))
  return delta >= 0 ? (delta + discriminant) / 2 : (2 * totalKsp) / (discriminant - delta)
}

function solvePrepared(halides: readonly HalideAmount[], onsets: readonly PrecipitationOnset[], silverTotal: number) {
  if (!Number.isFinite(silverTotal) || silverTotal < 0 || silverTotal > .06) throw new RangeError('总银折算浓度需在 0–0.06 mol/L。')
  const active = halides.filter(({ phase }) => onsets.some((onset) => onset.phase === phase && onset.silverTotal < silverTotal))
  const activeSum = active.reduce((sum, { total }) => sum + total, 0)
  const activeKsp = active.reduce((sum, { ksp }) => sum + ksp, 0)
  const silver = active.length ? positiveRoot(silverTotal - activeSum, activeKsp) : silverTotal

  const phases = halides.map(({ total, phase, ksp, threshold }) => {
    const dissolved = silver > threshold ? ksp / silver : total
    const solid = total - dissolved
    const q = silver * dissolved
    const saturation = q / ksp
    const tolerance = Math.max(total * 32 * Number.EPSILON, 1e-25)
    const state: PhaseState = solid > tolerance ? 'solid' : Math.abs(1 - saturation) < 1e-9 ? 'boundary' : 'unsaturated'
    return { phase, total, dissolved, solid, q, saturation, state, fraction: total ? solid / total : 0, massResidual: total - (dissolved + solid) }
  })
  const chloride = phases.find(({ phase }) => phase === 'AgCl')!
  const iodide = phases.find(({ phase }) => phase === 'AgI')!
  const sodium = chloride.total + iodide.total
  const nitrate = silverTotal
  const silverResidual = silverTotal - (silver + chloride.solid + iodide.solid)
  const chargeResidual = silver + sodium - chloride.dissolved - iodide.dissolved - nitrate
  return { silverTotal, silver, chloride, iodide, sodium, nitrate, silverResidual, chargeResidual }
}

export function solveSelectivePrecipitation(chloride: number, iodide: number, silver: number) {
  const halides = prepareHalides(chloride, iodide)
  const onsets = prepareOnsets(halides)
  return { ...solvePrepared(halides, onsets, silver), onsets }
}

export type SelectiveState = ReturnType<typeof solvePrepared>
export type SelectiveSolid = SelectiveState['chloride']
export type SelectivePoint = { progress: number; state: SelectiveState }

export function selectiveSweep({ chloride, iodide, silverEquivalents }: SelectiveParameters) {
  const halides = prepareHalides(chloride, iodide)
  if (!(silverEquivalents >= silverEquivalentsRange.min && silverEquivalents <= silverEquivalentsRange.max)) {
    throw new RangeError('扫描终点需为初始卤离子总分析量的 0.25–3 倍。')
  }
  const onsets = prepareOnsets(halides)
  const limit = Math.min(.06, silverEquivalents * (chloride + iodide))
  const base = Math.min(onsets[0]!.silverTotal * .1, limit * .1)
  const span = Math.log1p(limit / base)
  const onsetPositions = onsets.map((onset) => ({
    ...onset,
    progress: Math.log1p(onset.silverTotal / base) / span,
  }))
  const sample = (progress: number): SelectivePoint => {
    if (!(progress >= 0 && progress <= 1)) throw new RangeError('进度须在 0 到 1 之间。')
    const landmark = onsetPositions.find((onset) => onset.progress === progress)
    const silver = progress === 1 ? limit : landmark?.silverTotal ?? Math.min(limit, base * Math.expm1(progress * span))
    return { progress, state: solvePrepared(halides, onsets, silver) }
  }
  const samples = new Set(Array.from({ length: 151 }, (_, index) => index / 150))
  for (const { progress } of onsetPositions) {
    if (progress > 1) continue
    samples.add(progress)
    samples.add(Math.min(1, progress + .001))
    samples.add(Math.max(0, progress - .001))
  }
  const points = [...samples].sort((left, right) => left - right).map(sample)
  return { sample, points, onsets: onsetPositions, limit }
}

export type SelectiveSweep = ReturnType<typeof selectiveSweep>

export function renderSelectiveCsv(parameters: SelectiveParameters, sweep: SelectiveSweep, lesson?: {
  prediction: SelectivePrediction
  reason: keyof typeof selectiveReasonLabels
}) {
  const observed = firstSaturation(sweep.onsets)
  const header = [
    '模型,' + selectiveModel, '温度 °C,25', '初始 Cl⁻ mol/L,' + parameters.chloride, '初始 I⁻ mol/L,' + parameters.iodide,
    '扫描银当量,' + parameters.silverEquivalents, 'AgCl Ksp,' + chlorideKsp, 'AgI Ksp,' + iodideKsp,
    '来源,' + sourceJ.title + ',' + sourceJ.locator + ',' + sourceJ.url, '条件,' + boundary,
    ...(lesson && observed ? [
      '学生预判,' + selectivePredictionLabels[lesson.prediction], '预判依据,' + selectiveReasonLabels[lesson.reason],
      '计算核对,' + selectivePredictionLabels[observed], '同时达饱和的相对数值容限,' + simultaneousThresholdTolerance,
      '边界物种,临界游离 Ag⁺ mol/L,临界总银 mol/L,扫描范围内',
      ...sweep.onsets.map(({ phase, silverFree, silverTotal, progress }) => [phase, silverFree, silverTotal, progress <= 1 ? '是' : '否'].join(',')),
    ] : []), '',
  ]
  const columns = [
    '扫描进度 %', 'Ag 总分析浓度 mol/L', 'Ag⁺ mol/L', 'Cl⁻ mol/L', 'I⁻ mol/L', 'Na⁺ mol/L', 'NO₃⁻ mol/L',
    'AgCl 固相折算量 mol/L', 'AgI 固相折算量 mol/L', 'AgCl Qsp/Ksp', 'AgI Qsp/Ksp', 'Cl 固相比例 %', 'I 固相比例 %',
    'Ag 物料残差 mol/L', 'Cl 物料残差 mol/L', 'I 物料残差 mol/L', '电荷残差 mol/L',
  ].join(',')
  const rows = sweep.points.map(({ progress, state }) => [
    100 * progress, state.silverTotal, state.silver, state.chloride.dissolved, state.iodide.dissolved, state.sodium, state.nitrate,
    state.chloride.solid, state.iodide.solid, state.chloride.saturation, state.iodide.saturation, 100 * state.chloride.fraction,
    100 * state.iodide.fraction, state.silverResidual, state.chloride.massResidual, state.iodide.massResidual, state.chargeResidual,
  ].map((value) => value === 0 ? '0' : value.toPrecision(11)).join(','))
  return '\uFEFF' + [...header, columns, ...rows].join('\r\n') + '\r\n'
}
