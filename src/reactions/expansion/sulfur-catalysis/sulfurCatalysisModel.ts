const r = 8.31446261815324
const barLiters = r / 100
type Polynomial = readonly [A: number, B: number, C: number, D: number, E: number, F: number, G: number]

const shomate = {
  sulfurDioxide: [21.43049, 74.35094, -57.75217, 16.35534, .086731, -305.7688, 254.8872],
  sulfurTrioxide: [24.02503, 119.4607, -94.38686, 26.96237, -.117517, -407.8526, 253.5186],
  oxygenLow: [31.32234, -20.23531, 57.86644, -36.50624, -.007374, -8.903471, 246.7945],
  oxygenHigh: [30.03235, 8.772972, -3.988133, .788313, -.741599, -11.32468, 236.1663],
} as const satisfies Record<string, Polynomial>

const nist = 'https://webbook.nist.gov/cgi/cbook.cgi?ID='
export const sulfurCatalysisSources = [
  { url: nist + 'C7446095&Mask=1', title: 'NIST Chemistry WebBook · SO₂', locator: 'Chase 1998 Shomate 拟合，298–1200 K 段' },
  { url: nist + 'C7446119&Mask=1', title: 'NIST Chemistry WebBook · SO₃', locator: 'Chase 1998 Shomate 拟合，298–1200 K 段' },
  { url: nist + 'C7782447&Mask=1', title: 'NIST Chemistry WebBook · O₂', locator: 'Shomate 拟合，100–700 K 和 700–2000 K 两段' },
] as const

function enthalpyAndEntropy([a, b, c, d, e, f, g]: Polynomial, temperature: number) {
  const t = temperature / 1000
  // The published sensible enthalpy subtracts the formation reference H.
  // Including that reference again leaves the F-based absolute expression below.
  return {
    enthalpy: a * t + b * t ** 2 / 2 + c * t ** 3 / 3 + d * t ** 4 / 4 - e / t + f,
    entropy: a * Math.log(t) + b * t + c * t ** 2 / 2 + d * t ** 3 / 3 - e / (2 * t ** 2) + g,
  }
}

export const sulfurCatalysisLimits = {
  temperature: { min: 500, max: 1000 }, dioxide: { min: 1, max: 60 }, oxygen: { min: 1, max: 45 },
  multiplier: { min: 1, max: 6 },
} as const
export interface SulfurCatalysisInput {
  temperature: number
  dioxide: number
  oxygen: number
  multiplier: number
}

export function sulfurThermodynamics(temperature: number) {
  const { min, max } = sulfurCatalysisLimits.temperature
  if (!(temperature >= min && temperature <= max)) throw new RangeError('温度超出本专题模型范围。')
  const reactant = enthalpyAndEntropy(shomate.sulfurDioxide, temperature)
  const oxygen = enthalpyAndEntropy(temperature < 700 ? shomate.oxygenLow : shomate.oxygenHigh, temperature)
  const product = enthalpyAndEntropy(shomate.sulfurTrioxide, temperature)
  const enthalpy = 2 * product.enthalpy - 2 * reactant.enthalpy - oxygen.enthalpy
  const entropy = 2 * product.entropy - 2 * reactant.entropy - oxygen.entropy
  return { enthalpy, entropy, equilibriumConstant: Math.exp(-(enthalpy * 1000 - temperature * entropy) / (r * temperature)) }
}

const modelVolume = 3
const standardPressureBar = 1
export const sulfurCatalysisBoundary = '固定体积的单一理想气相，K 由文献热力学计算。动力学曲线用同一平衡终点的经验指数松弛表示，速率参数取教学值，时间轴为无量纲。曲线用于比较趋近平衡的快慢，与真实催化剂性能、反应速率及工艺条件分别记录。'

export function planSulfurCatalysis(input: SulfurCatalysisInput) {
  for (const [key, { min, max }] of Object.entries(sulfurCatalysisLimits)) {
    const value = input[key as keyof SulfurCatalysisInput]
    if (!(value >= min && value <= max)) throw new RangeError('硫氧化模型输入超出范围。')
  }
  const { temperature, dioxide, oxygen, multiplier } = input
  const equilibrium = sulfurThermodynamics(temperature)
  const pressureFactor = barLiters * temperature / (modelVolume * 1000 * standardPressureBar)
  const maximum = Math.min(dioxide / 2, oxygen)
  // Solve in the remaining extent to retain precision when a reagent is nearly exhausted.
  function quantities(remainingExtent: number) {
    const extent = maximum - remainingExtent
    const leftDioxide = (dioxide - 2 * maximum) + 2 * remainingExtent
    const leftOxygen = (oxygen - maximum) + remainingExtent
    const trioxide = 2 * extent
    const quotient = (trioxide * pressureFactor) ** 2 / ((leftDioxide * pressureFactor) ** 2 * leftOxygen * pressureFactor)
    return {
      extent, leftDioxide, leftOxygen, trioxide, quotient,
      sulfurResidual: leftDioxide + trioxide - dioxide,
      oxygenResidual: 2 * leftDioxide + 2 * leftOxygen + 3 * trioxide - 2 * (dioxide + oxygen),
    }
  }
  let lower = 0
  let upper = maximum
  for (let step = 0; step < 80; step++) {
    const midpoint = (lower + upper) / 2
    if (quantities(midpoint).quotient > equilibrium.equilibriumConstant) lower = midpoint
    else upper = midpoint
  }
  const remainder = (lower + upper) / 2
  const end = quantities(remainder)
  return {
    equilibrium: { ...equilibrium, ...end }, maximum,
    pointAt(elapsed: number, catalyzed: boolean) {
      if (!(elapsed >= 0 && elapsed <= 12)) throw new RangeError('教学进度超出范围。')
      const speed = .45 * (catalyzed ? multiplier : 1)
      return quantities(remainder + end.extent * Math.exp(-speed * elapsed))
    },
  }
}
