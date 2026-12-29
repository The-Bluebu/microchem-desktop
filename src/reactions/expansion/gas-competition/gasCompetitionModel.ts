export const gasCompetitionTopic = {
  title: '2023 年江苏普通高中学业水平选择性考试化学试卷公开副本',
  url: 'https://www.jszs.com/uploads/file/202312/05/1701770432229120.pdf#page=2',
  locator: 'PDF 第 2 页第 13 题主反应。',
}

export const gasCompetitionTheory = {
  title: 'OpenStax Chemistry 2e · 平衡常数',
  url: 'https://openstax.org/books/chemistry-2e/pages/13-2-equilibrium-constants',
  locator: '第 13.2 节，反应商、计量幂和 Q = K。',
}

export const gasCompetitionSecondarySource = {
  title: '美国能源部 · 水煤气变换',
  url: 'https://www.energy.gov/eere/fuelcells/hydrogen-production-natural-gas-reforming',
  locator: 'Water-gas shift reaction 小节，所列净式的逆向对应本模型 CO 通道。',
}

export const gasCompetitionBoundary = '封闭定容理想气相，水始终按气相计。各物质的相对活度按模型量除以相对容积计算。K₁、K₂ 为无量纲教学参数。播放依次扫描各自独立的平衡状态，实际温压、速率、催化、相变和工艺转化率需另取证。'
export const methaneEquation = 'CO₂(g) + 4H₂(g) ⇌ CH₄(g) + 2H₂O(g)'
export const monoxideEquation = 'CO₂(g) + H₂(g) ⇌ CO(g) + H₂O(g)'

export const gasCompetitionControls = {
  carbon: { label: '初始 CO₂ 模型量', initial: 1, min: .5, max: 3, step: .05 },
  hydrogen: { label: '初始 H₂ 模型量', initial: 4, min: .5, max: 12, step: .05 },
  volume: { label: '相对容积', initial: 1, min: .5, max: 4, step: .05 },
  logMethaneK: { label: '甲烷通道 log₁₀ K₁', initial: .6, min: -3, max: 3, step: .1 },
  logMonoxideK: { label: '一氧化碳通道 log₁₀ K₂', initial: -.3, min: -3, max: 3, step: .1 },
} as const

export type GasCompetitionInput = Record<keyof typeof gasCompetitionControls, number>
export const defaultGasCompetition: GasCompetitionInput = { carbon: 1, hydrogen: 4, volume: 1, logMethaneK: .6, logMonoxideK: -.3 }
const parameterNames = Object.keys(gasCompetitionControls) as (keyof GasCompetitionInput)[]
const maxLogResidual = 1e-8

function monotoneRoot(maximum: number, residual: (extent: number) => number) {
  // Solve in log fraction so a strongly suppressed channel can still have a positive, verified trace.
  let start = -300
  let end = 0
  let best = maximum / 2
  let bestError = Infinity
  for (let index = 0; index < 72; index += 1) {
    const middle = start + (end - start) / 2
    if (middle === end || middle === start) break
    const extent = maximum * 10 ** middle
    if (extent >= maximum) { end = middle; continue }
    const error = residual(extent)
    if (Math.abs(error) < bestError) {
      best = extent
      bestError = Math.abs(error)
    }
    if (bestError < 1e-12) break
    if (error < 0) start = middle
    else end = middle
  }
  if (bestError > maxLogResidual) throw new Error('在当前模型精度下无法核实平衡。')
  return best
}

export function solveGasCompetition(input: GasCompetitionInput, allowCompetition = true) {
  for (const key of parameterNames) {
    const { min, max, label } = gasCompetitionControls[key]
    if (!(input[key] >= min && input[key] <= max)) throw new RangeError(`${label}超出模型范围。`)
  }
  const { carbon, hydrogen, volume, logMethaneK, logMonoxideK } = input
  const logVolumeSquared = 2 * Math.log10(volume)
  function methaneResidual(x: number, y: number) {
    return Math.log10(x) + 2 * Math.log10(2 * x + y) - Math.log10(carbon - x - y)
      - 4 * Math.log10(hydrogen - 4 * x - y) + logVolumeSquared - logMethaneK
  }
  function monoxideResidual(x: number, y: number) {
    return Math.log10(y) + Math.log10(2 * x + y) - Math.log10(carbon - x - y)
      - Math.log10(hydrogen - 4 * x - y) - logMonoxideK
  }
  function monoxideAt(x: number) {
    return allowCompetition ? monotoneRoot(Math.min(carbon - x, hydrogen - 4 * x), (y) => monoxideResidual(x, y)) : 0
  }

  // The ideal fixed-volume free energy is strictly convex in the two independent extents.
  // Re-equilibrate CO at each fixed methane extent, then zero the remaining derivative.
  const x = monotoneRoot(Math.min(carbon, hydrogen / 4), (methaneExtent) => methaneResidual(methaneExtent, monoxideAt(methaneExtent)))
  const y = monoxideAt(x)
  const amounts = { carbon: carbon - x - y, hydrogen: hydrogen - 4 * x - y, methane: x, monoxide: y, water: 2 * x + y }
  const conversion = (x + y) / carbon
  return {
    amounts, conversion, methaneSelectivity: x / (x + y),
    methaneLogResidual: methaneResidual(x, y), monoxideLogResidual: allowCompetition ? monoxideResidual(x, y) : null,
    conservation: {
      carbon: amounts.carbon + amounts.methane + amounts.monoxide - carbon,
      hydrogen: 2 * amounts.hydrogen + 4 * amounts.methane + 2 * amounts.water - 2 * hydrogen,
      oxygen: 2 * amounts.carbon + amounts.monoxide + amounts.water - 2 * carbon,
    },
  }
}

export const gasCompetitionSpecies = [
  ['carbon', 'CO₂(g)'], ['hydrogen', 'H₂(g)'], ['methane', 'CH₄(g)'], ['monoxide', 'CO(g)'], ['water', 'H₂O(g)'],
] as const
