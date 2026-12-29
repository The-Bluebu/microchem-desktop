export const crystallizationSources = [
  { title: 'Potter & Clynne (1978), U.S. Geological Survey', locator: '第 703 页表 1 · KCl 实验列',
    url: 'https://pubs.usgs.gov/journal/1978/vol6issue6/report.pdf#page=11' },
  { title: 'IUPAC–NIST Solubility Data Series, Vol. 47', locator: '第 339 页 · Potter & Clynne 的 KCl–H₂O 实验转录',
    url: 'https://srdata.nist.gov/solubility/IUPAC/SDS-47/SDS-47.pdf#page=368' },
] as const

export const kclEvidenceReference = {
  temperatureC: 39.94, measuredMassPercent: 25.50, fittedMassPercent: 28.48,
} as const

export const outlierNote = '原表和 IUPAC–NIST 转录都记录 39.94 °C、25.50%。该点比原文同温拟合值 28.48% 低约 3 个百分点。原值保留在实测表中，课堂插值跨过该点。'

/** The paper reports grams of dry KCl per 100 g of saturated solution. */
export const kclMeasurements = [
  { temperatureC: 25.42, massPercent: 26.40, used: true },
  { temperatureC: 29.78, massPercent: 26.96, used: true },
  { temperatureC: 29.79, massPercent: 26.96, used: true },
  { temperatureC: 29.88, massPercent: 26.99, used: true },
  { temperatureC: 30.06, massPercent: 27.03, used: true },
  { temperatureC: kclEvidenceReference.temperatureC, massPercent: kclEvidenceReference.measuredMassPercent, used: false },
  { temperatureC: 40.98, massPercent: 28.61, used: true },
  { temperatureC: 50.49, massPercent: 30.00, used: true },
  { temperatureC: 61.28, massPercent: 31.40, used: true },
  { temperatureC: 72.44, massPercent: 32.71, used: true },
  { temperatureC: 83.18, massPercent: 33.91, used: true },
  { temperatureC: 93.40, massPercent: 34.99, used: true },
] as const

export const interpolationNodes = kclMeasurements.filter(({ used }) => used)
const first = interpolationNodes[0]!
const last = interpolationNodes.at(-1)!

export function gramsPer100Water(massPercent: number) {
  return 100 * massPercent / (100 - massPercent)
}

function inRange(value: number, low: number, high: number, parameter: string) {
  if (!Number.isFinite(value) || value < low || value > high) {
    throw new RangeError(parameter + '需在 ' + low + '–' + high + ' 之间。')
  }
}

export function kclSolubility(temperatureC: number) {
  inRange(temperatureC, first.temperatureC, last.temperatureC, '温度（°C）')
  const index = interpolationNodes.findIndex((node) => node.temperatureC >= temperatureC)
  const high = interpolationNodes[index]!
  const low = interpolationNodes[Math.max(0, index - 1)]!
  const measured = high.temperatureC === temperatureC
  const massPercent = measured ? high.massPercent : low.massPercent + (high.massPercent - low.massPercent)
    * (temperatureC - low.temperatureC) / (high.temperatureC - low.temperatureC)
  return { massPercent, per100Water: gramsPer100Water(massPercent), basis: measured ? 'measured' : 'interpolated', low, high } as const
}

export interface CrystallizationInput {
  startC: number
  endCoolingC: number
  initialWaterG: number
  soluteG: number
  endWaterPercent: number
}

export const initialCrystallization: CrystallizationInput = {
  startC: 75, endCoolingC: 30, initialWaterG: 100, soluteG: 45, endWaterPercent: 60,
}

function equilibrium(temperatureC: number, waterG: number, initialWaterG: number, soluteG: number) {
  const solubility = kclSolubility(temperatureC)
  const capacity = waterG * solubility.per100Water / 100
  const dissolvedG = Math.min(capacity, soluteG)
  const solidG = soluteG - dissolvedG
  const removedWaterG = initialWaterG - waterG
  return {
    temperatureC, waterG, dissolvedG, solidG, removedWaterG, capacity, solubility,
    liquidMassPercent: 100 * dissolvedG / (waterG + dissolvedG),
    waterResidualG: waterG + removedWaterG - initialWaterG,
    soluteResidualG: dissolvedG + solidG - soluteG,
  }
}

export function crystallizationAt(input: CrystallizationInput, progress: number) {
  inRange(progress, 0, 1, '路径进度')
  inRange(input.startC, first.temperatureC, last.temperatureC, '起始温度（°C）')
  inRange(input.endCoolingC, first.temperatureC, input.startC, '冷却终点（°C）')
  inRange(input.initialWaterG, 25, 250, '起始水质量（g）')
  inRange(input.soluteG, 0, 150, '氯化钾分析投料（g）')
  inRange(input.endWaterPercent, 20, 100, '蒸发终点剩余水比例（%）')

  const { startC, endCoolingC, initialWaterG, soluteG, endWaterPercent } = input
  const coolingC = progress === 1 ? endCoolingC : startC + (endCoolingC - startC) * progress
  const evaporationWaterG = initialWaterG * (1 - (1 - endWaterPercent / 100) * progress)
  const startingSolidG = equilibrium(startC, initialWaterG, initialWaterG, soluteG).solidG
  const cooling = equilibrium(coolingC, initialWaterG, initialWaterG, soluteG)
  const evaporation = equilibrium(startC, evaporationWaterG, initialWaterG, soluteG)
  return {
    progress, startingSolidG,
    cooling: { ...cooling, gainedSolidG: Math.max(0, cooling.solidG - startingSolidG) },
    evaporation: { ...evaporation, gainedSolidG: Math.max(0, evaporation.solidG - startingSolidG) },
  }
}
