import type { SimulationParameters, SimulationState } from '../model'

const sampleMassGrams = 100
// Common molecular weight used only to bridge the player's mol-based water rows.
const waterMolarMass = 18.0153
const maxSaltMassPercent = 20
const maxDepressionC = 20
const degreesPerInputUnit = 5
const massPercentPerInputUnit = 5

export const iceBrinePhase = {
  classification: 'physical-phase-transition',
  sampleMassGrams,
  maxSaltMassPercent,
  maxDepressionC,
  degreesPerInputUnit,
  massPercentPerInputUnit,
  defaultInput: { first: 1, second: 2 },
  comparisonInput: { first: 3, second: 2 },
  source: {
    id: 'bodnar-1993-nacl-ice-liquidus',
    title: 'Bodnar, 1993 · Geochimica et Cosmochimica Acta 57, 683–684',
    url: 'https://doi.org/10.1016/0016-7037(93)90378-A',
    locator: '第 683 页式（1）及第 684 页表 1，NaCl–H₂O 二元冰液共存边界',
    kind: 'paper',
  },
} as const

export const iceBrineSpecies = { liquidWater: 'water', ice: 'water-ice' } as const

export interface IceBrinePhaseReading {
  temperatureC: number
  phase: 'liquid' | 'ice-and-liquid' | 'ice'
  bulkSaltMassPercent: number
  liquidusSaltMassPercent: number
  liquidSaltMassPercent: number | null
  iceGrams: number
  liquidWaterGrams: number
  dissolvedSaltGrams: number
  liquidGrams: number
  totalGrams: number
}

export interface IceBrinePhaseState extends SimulationState {
  iceBrine: IceBrinePhaseReading & { freezingOnsetC: number; targetTemperatureC: number }
}

export function isIceBrinePhaseState(state: SimulationState): state is IceBrinePhaseState {
  return 'iceBrine' in state
}

function insideRange(value: number, lower: number, upper: number, name: string) {
  if (!Number.isFinite(value) || value < lower || value > upper) {
    throw new RangeError(name + '须在 ' + lower + ' 至 ' + upper + ' 范围内。')
  }
}

/** NaCl wt% of the liquid coexisting with ice. Bodnar (1993), Eq. (1). */
export function brineIceLiquidusSaltMassPercent(temperatureC: number) {
  insideRange(temperatureC, -maxDepressionC, 0, '模型温度')
  const depression = -temperatureC
  return depression * (1.78 + depression * (-0.0442 + depression * 0.000557))
}

export function iceBrineFreezingOnsetC(bulkSaltMassPercent: number) {
  insideRange(bulkSaltMassPercent, 0, maxSaltMassPercent, '初始盐质量百分数')
  if (bulkSaltMassPercent === 0) return 0
  // The ice liquidus salinity increases monotonically over this interval of depressions.
  let shallow = 0
  let deep = maxDepressionC
  for (let iteration = 0; iteration < 50; iteration += 1) {
    const mid = (shallow + deep) / 2
    if (brineIceLiquidusSaltMassPercent(-mid) < bulkSaltMassPercent) shallow = mid
    else deep = mid
  }
  return -(shallow + deep) / 2
}

export function iceBrineAtTemperature(bulkSaltMassPercent: number, temperatureC: number): IceBrinePhaseReading {
  insideRange(bulkSaltMassPercent, 0, maxSaltMassPercent, '初始盐质量百分数')
  const liquidusSaltMassPercent = brineIceLiquidusSaltMassPercent(temperatureC)
  const dissolvedSaltGrams = sampleMassGrams * bulkSaltMassPercent / 100
  // Within this phase-diagram window, assigning zero NaCl to ice leaves all NaCl in the liquid.
  // At pure water's 0 °C coexistence point, the chosen initial state is all liquid.
  const liquidGrams = bulkSaltMassPercent === 0 && temperatureC < 0 ? 0
    : bulkSaltMassPercent < liquidusSaltMassPercent && bulkSaltMassPercent > 0
      ? sampleMassGrams * bulkSaltMassPercent / liquidusSaltMassPercent
      : sampleMassGrams
  const iceGrams = sampleMassGrams - liquidGrams
  return {
    temperatureC,
    phase: liquidGrams === 0 ? 'ice' : iceGrams === 0 ? 'liquid' : 'ice-and-liquid',
    bulkSaltMassPercent,
    liquidusSaltMassPercent,
    liquidSaltMassPercent: liquidGrams ? 100 * dissolvedSaltGrams / liquidGrams : null,
    iceGrams,
    liquidWaterGrams: liquidGrams - dissolvedSaltGrams,
    dissolvedSaltGrams,
    liquidGrams,
    totalGrams: liquidGrams + iceGrams,
  }
}

/**
 * Stored controls both use the shared 0–4 bounds.
 * first × 5 is bulk wt% NaCl; second × 5 is the target depression from 0 °C.
 * Each cursor position independently represents a fixed-temperature equilibrium.
 */
export function createIceBrinePhaseSampler({ first, second }: Pick<SimulationParameters, 'first' | 'second'>) {
  const bulkSaltMassPercent = first * massPercentPerInputUnit
  const targetTemperatureC = second === 0 ? 0 : -second * degreesPerInputUnit
  const end = iceBrineAtTemperature(bulkSaltMassPercent, targetTemperatureC)
  const initial = { [iceBrineSpecies.liquidWater]: (sampleMassGrams - end.dissolvedSaltGrams) / waterMolarMass, [iceBrineSpecies.ice]: 0 }
  const endpoint = end.iceGrams / waterMolarMass
  const freezingOnsetC = iceBrineFreezingOnsetC(bulkSaltMassPercent)

  return (progress: number): IceBrinePhaseState => {
    const time = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0
    const temperatureC = time === 0 || targetTemperatureC === 0 ? 0 : time * targetTemperatureC
    const reading = iceBrineAtTemperature(bulkSaltMassPercent, temperatureC)
    const extent = reading.iceGrams / waterMolarMass
    return {
      time,
      fraction: endpoint > 0 ? Math.min(1, extent / endpoint) : 0,
      extent,
      endpoint,
      amounts: { [iceBrineSpecies.liquidWater]: reading.liquidWaterGrams / waterMolarMass, [iceBrineSpecies.ice]: extent },
      initial,
      limitingSpecies: [],
      calculatedAtEquilibrium: true,
      iceBrine: { ...reading, freezingOnsetC, targetTemperatureC },
    }
  }
}
