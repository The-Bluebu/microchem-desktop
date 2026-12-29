export type Reagent = 'acid' | 'base'
export interface AmphotericParameters {
  aluminumMmol: number
  first: Reagent
  firstEquivalents: number
  oppositeEquivalents: number
}
export const defaultAmphoteric = { aluminumMmol: 1, first: 'acid', firstEquivalents: 4, oppositeEquivalents: 6 } as const

export const amphotericReference = {
  title: 'OpenStax Chemistry 2e §15.3 · Coupled Equilibria',
  url: 'https://openstax.org/books/chemistry-2e/pages/15-3-coupled-equilibria',
  locator: '氢氧化铝溶解与羟基络合相加所得的 Net 净式；例 15.15 对照纯水和酸性水相中的溶解度',
}
export const amphotericBoundary = '此图为同一样本的理想分段计量。假设酸碱先折算净当量，固相和两端溶解形态以完全计量近似。数值无体积、活度、Ksp、络合分布或水解平衡输入，无法推断实际 pH、颗粒、沉淀相、反应速率或真实转折位置。'
export const equations = {
  acid: 'Al(OH)₃(s) + 3 H₃O⁺(aq) → Al³⁺(aq) + 6 H₂O(l)',
  base: 'Al(OH)₃(s) + OH⁻(aq) → [Al(OH)₄]⁻(aq)',
  formal: 'Al(OH)₃(s) + OH⁻(aq) → AlO₂⁻(aq) + 2 H₂O(l)',
  restoreFromAcid: 'Al³⁺(aq) + 3 OH⁻(aq) → Al(OH)₃(s)',
  restoreFromBase: '[Al(OH)₄]⁻(aq) + H₃O⁺(aq) → Al(OH)₃(s) + 2 H₂O(l)',
  neutralise: 'H₃O⁺(aq) + OH⁻(aq) → 2 H₂O(l)',
} as const

export type AmphotericRegion = 'balanced' | 'acid-limited' | 'base-limited' | 'acid-equivalent' | 'base-equivalent' | 'acid-excess' | 'base-excess'
export function aluminumAllocation(aluminumMmol: number, acidMmol: number, baseMmol: number) {
  if (!Number.isFinite(aluminumMmol) || aluminumMmol <= 0 || aluminumMmol > 10
    || ![acidMmol, baseMmol].every((value) => Number.isFinite(value) && value >= 0 && value <= 120)) {
    throw new RangeError('模型铝总量需为 0–10 mmol 内的正数，两种累计当量取 0–120 mmol。')
  }
  const signedDose = acidMmol - baseMmol
  const acidAluminum = Math.min(aluminumMmol, Math.max(signedDose, 0) / 3)
  const alkalineAluminum = Math.min(aluminumMmol, Math.max(-signedDose, 0))
  const solidAluminum = Math.max(0, aluminumMmol - (acidAluminum + alkalineAluminum))
  const acidRetained = Math.max(0, signedDose - 3 * acidAluminum)
  const baseRetained = Math.max(0, -signedDose - alkalineAluminum)
  const acidAnion = acidMmol
  const baseCation = baseMmol
  const epsilon = aluminumMmol * 1e-10
  let region: AmphotericRegion
  if (Math.abs(signedDose) <= epsilon) region = 'balanced'
  else if (acidRetained > epsilon) region = 'acid-excess'
  else if (baseRetained > epsilon) region = 'base-excess'
  else if (signedDose > 0) region = solidAluminum > epsilon ? 'acid-limited' : 'acid-equivalent'
  else region = solidAluminum > epsilon ? 'base-limited' : 'base-equivalent'

  return {
    aluminumMmol, acidMmol, baseMmol, signedDose, equivalents: signedDose / aluminumMmol, acidAluminum, alkalineAluminum, solidAluminum,
    acidAnion, baseCation, acidRetained, baseRetained, region,
    aluminumResidual: aluminumMmol - acidAluminum - alkalineAluminum - solidAluminum,
    chargeResidual: (3 * acidAluminum + acidRetained + baseCation) - (alkalineAluminum + baseRetained + acidAnion),
  }
}

export function amphotericPoint(parameters: AmphotericParameters, progress: number) {
  const { aluminumMmol, first, firstEquivalents, oppositeEquivalents } = parameters
  if (!(progress >= 0 && progress <= 1) || !(firstEquivalents >= 0 && firstEquivalents <= 6)
    || !(oppositeEquivalents >= 0 && oppositeEquivalents <= 10) || (first !== 'acid' && first !== 'base')) {
    throw new RangeError('初段需为 0–6 当量，反向段为 0–10 当量，进度为 0–1。')
  }
  const split = oppositeEquivalents === 0 ? 1 : firstEquivalents === 0 ? 0 : .5
  const forward = split > 0 ? aluminumMmol * firstEquivalents * Math.min(progress / split, 1) : 0
  const reverse = progress > split ? aluminumMmol * oppositeEquivalents * (progress - split) / (1 - split) : 0
  const stages = first === 'acid' ? { acid: forward, base: reverse } : { acid: reverse, base: forward }
  return { progress, reversing: progress > split, ...aluminumAllocation(aluminumMmol, stages.acid, stages.base) }
}

export type AmphotericPoint = ReturnType<typeof amphotericPoint>

export function waypoints(parameters: AmphotericParameters) {
  const { first, firstEquivalents, oppositeEquivalents } = parameters
  const direction = first === 'acid' ? 1 : -1
  const split = oppositeEquivalents === 0 ? 1 : firstEquivalents === 0 ? 0 : .5
  const events = [{ progress: 0, label: '起始固相' }]
  const firstThreshold = direction === 1 ? 3 : 1
  if (firstEquivalents >= firstThreshold) events.push({ progress: split * firstThreshold / firstEquivalents, label: '初段转入水相' })
  if (oppositeEquivalents > 0) {
    if (split > 0) events.push({ progress: split, label: '开始反向加料' })
    if (firstEquivalents > 0 && oppositeEquivalents >= firstEquivalents) {
      events.push({ progress: split + (1 - split) * firstEquivalents / oppositeEquivalents, label: '回到固相基准' })
    }
    const farThreshold = firstEquivalents + (direction === 1 ? 1 : 3)
    if (oppositeEquivalents >= farThreshold) {
      events.push({ progress: split + (1 - split) * farThreshold / oppositeEquivalents, label: '转入另一端水相' })
    }
  }
  events.push({ progress: 1, label: '终点' })
  return events
}

export function amphotericSeries(parameters: AmphotericParameters) {
  const marks = new Set(Array.from({ length: 121 }, (_, index) => index / 120))
  waypoints(parameters).forEach(({ progress }) => marks.add(progress))
  return [...marks].sort((a, b) => a - b).map((position) => amphotericPoint(parameters, position))
}

export function amphotericCsv(parameters: AmphotericParameters) {
  const meta = [
    '模型,amphoteric-aluminum-stoichiometry-v1', '边界,' + amphotericBoundary,
    '铝总量 mmol,' + parameters.aluminumMmol, '初段,' + (parameters.first === 'acid' ? '酸' : '碱'),
    '初段模型当量,' + parameters.firstEquivalents, '反向模型当量,' + parameters.oppositeEquivalents,
    '源,' + amphotericReference.title + ',' + amphotericReference.url,
    '酸侧方程式,' + equations.acid, '碱侧水合方程式,' + equations.base, '碱侧形式方程式,' + equations.formal, '',
  ]
  const headings = ['进度 %', '累计 H₃O⁺ mmol', '累计 OH⁻ mmol', '带符号净酸当量 equiv/Al', '固相 Al mmol', 'Al³⁺ mmol',
    '[Al(OH)₄]⁻ mmol', 'H₃O⁺ 计量过量 mmol', 'OH⁻ 计量过量 mmol', '酸侧旁观阴离子 mmol', '碱侧旁观阳离子 mmol',
    '铝残差 mmol', '电荷残差 mmol'].join(',')
  const data = amphotericSeries(parameters).map((p) => [
    p.progress * 100, p.acidMmol, p.baseMmol, p.equivalents, p.solidAluminum, p.acidAluminum, p.alkalineAluminum,
    p.acidRetained, p.baseRetained, p.acidAnion, p.baseCation, p.aluminumResidual, p.chargeResidual,
  ].map((value) => value === 0 ? '0' : value.toPrecision(12)).join(','))
  return '\uFEFF' + [...meta, headings, ...data].join('\r\n') + '\r\n'
}
