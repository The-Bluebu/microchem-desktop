export const limewaterSources = [
  {
    title: 'U.S. Geological Survey Professional Paper 1273-F',
    locator: '印刷页 F19 表 6、298.15 K 与 1 atm 标准条件。CO₂(aq)、HCO₃⁻ 解离与方解石溶解三行',
    url: 'https://pubs.usgs.gov/pp/1273f/report.pdf#page=27',
  },
  {
    title: 'OpenStax Chemistry 2e §14.2 pH and pOH',
    locator: '25 °C 液态水的离子积',
    url: 'https://openstax.org/books/chemistry-2e/pages/14-2-ph-and-poh',
  },
] as const

export const limewaterConstants = {
  temperatureC: 25,
  pKa1: 6.352,
  pKa2: 10.329,
  pKsp: 8.480,
  pKw: 14,
  ka1: 10 ** -6.352,
  ka2: 10 ** -10.329,
  ksp: 10 ** -8.480,
  kw: 1e-14,
} as const

export interface LimewaterSetup {
  calciumMmolPerL: number
  /** Added strong-ion charge equivalents relative to 2× calcium, which gives the initial alkalinity. */
  alkalinityOffsetMmolPerL: number
  carbonMaximumMmolPerL: number
}

export const defaultLimewater: LimewaterSetup = {
  calciumMmolPerL: 2,
  alkalinityOffsetMmolPerL: 0,
  carbonMaximumMmolPerL: 12,
}

export const limewaterSteps = 240

function allowedRange(value: number, lower: number, upper: number, label: string) {
  if (!Number.isFinite(value) || value < lower || value > upper) {
    throw new RangeError(label + '需在 ' + lower + '–' + upper + ' 之间。')
  }
}

function dissolvedCarbon(calcium: number, totalCarbon: number, backgroundCharge: number) {
  const { ka1, ka2, kw } = limewaterConstants
  function at(logHydrogen: number) {
    const hydrogen = 10 ** logHydrogen
    const hydroxide = kw / hydrogen
    const divisor = hydrogen * hydrogen + ka1 * hydrogen + ka1 * ka2
    const neutral = totalCarbon * hydrogen * hydrogen / divisor
    const bicarbonate = totalCarbon * ka1 * hydrogen / divisor
    const carbonate = totalCarbon * ka1 * ka2 / divisor
    const charge = hydrogen + 2 * calcium + backgroundCharge - hydroxide - bicarbonate - 2 * carbonate
    return { pH: -logHydrogen, hydrogen, hydroxide, neutral, bicarbonate, carbonate, charge }
  }
  // Increasing log(H) increases the residual, because carbonate loses negative
  // charge and hydroxide decreases. These bounds bracket all supported inputs.
  let left = -16
  let right = 1
  for (let iteration = 0; iteration < 53; iteration += 1) {
    const middle = (left + right) / 2
    if (middle === left || middle === right) break
    if (at(middle).charge < 0) left = middle
    else right = middle
  }
  return at((left + right) / 2)
}

export function limewaterState(setup: LimewaterSetup, carbonMmolPerL: number) {
  allowedRange(setup.calciumMmolPerL, 0, 4, '起始钙（mmol/L）')
  allowedRange(setup.alkalinityOffsetMmolPerL, -1, 1, '起始碱度偏移（mmol/L 电荷当量）')
  allowedRange(setup.carbonMaximumMmolPerL, 0, 26, '终点总投碳（mmol/L）')
  allowedRange(carbonMmolPerL, 0, setup.carbonMaximumMmolPerL, '总投碳（mmol/L）')

  const totalCalcium = setup.calciumMmolPerL / 1000
  const totalCarbon = carbonMmolPerL / 1000
  const backgroundCharge = setup.alkalinityOffsetMmolPerL / 1000
  const initialAlkalinity = 2 * totalCalcium + backgroundCharge
  const ksp = limewaterConstants.ksp

  function at(solid: number) {
    const calcium = totalCalcium - solid
    const aqueous = dissolvedCarbon(calcium, totalCarbon - solid, backgroundCharge)
    return { solid, calcium, aqueous, ionProduct: calcium * aqueous.carbonate }
  }

  let equilibrium = at(0)
  if (equilibrium.ionProduct > ksp) {
    // Increasing solid removes Ca and inorganic carbon and lowers total liquid
    // alkalinity by twice the removed solid. At a fixed pH the residual changes
    // by -2 + the family mean negative charge (between 0 and 2). Thus the root
    // shifts toward higher H, lowering the carbonate fraction as well.
    let lower = 0
    let upper = Math.min(totalCalcium, totalCarbon)
    for (let iteration = 0; iteration < 48; iteration += 1) {
      const middle = (lower + upper) / 2
      equilibrium = at(middle)
      if (equilibrium.ionProduct > ksp) lower = middle
      else upper = middle
    }
    equilibrium = at((lower + upper) / 2)
  }
  const { solid, calcium, aqueous, ionProduct } = equilibrium
  const dissolvedTotal = aqueous.neutral + aqueous.bicarbonate + aqueous.carbonate
  const alkalinity = aqueous.bicarbonate + 2 * aqueous.carbonate + aqueous.hydroxide - aqueous.hydrogen
  return {
    ...aqueous,
    carbonMmolPerL, totalCalcium, initialAlkalinity, backgroundCharge, dissolvedTotal, solid, calcium, ionProduct,
    alkalinity,
    saturationRatio: ionProduct / ksp,
    carbonResidual: dissolvedTotal + solid - totalCarbon,
    calciumResidual: calcium + solid - totalCalcium,
    alkalinityResidual: alkalinity + 2 * solid - initialAlkalinity,
  }
}
