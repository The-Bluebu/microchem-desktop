export interface KineticsCondition {
  temperatureK: number
  concentrationMolL: number
}

export const kineticsBounds = {
  temperatureK: { min: 260, max: 350, step: 1 },
  concentrationMolL: { min: 0, max: 1, step: .01 },
} as const

export const kineticAssumptions = {
  volumeL: 1,
  referenceTemperatureK: 300,
  referenceRateConstantPerSecond: .05,
  activationEnergyKJMol: 50,
  gasConstantJMolK: 8.314,
} as const

export const kineticsSources = [
  {
    title: 'OpenStax Chemistry 2e · 12.3 Rate Laws',
    url: 'https://openstax.org/books/chemistry-2e/pages/12-3-rate-laws',
    locator: 'Rate Laws · Reaction Order',
  },
  {
    title: 'OpenStax Chemistry 2e · 12.4 Integrated Rate Laws',
    url: 'https://openstax.org/books/chemistry-2e/pages/12-4-integrated-rate-laws',
    locator: 'First-Order Reactions · Half-Life for First-Order Reactions',
  },
  {
    title: 'OpenStax Chemistry 2e · 12.5 Collision Theory',
    url: 'https://openstax.org/books/chemistry-2e/pages/12-5-collision-theory',
    locator: 'Activation Energy and the Arrhenius Equation',
  },
] as const

export const teachingComparison = {
  reference: { temperatureK: 300, concentrationMolL: .4 },
  temperature: { temperatureK: 315, concentrationMolL: .4 },
  concentration: { temperatureK: 300, concentrationMolL: .8 },
} satisfies Record<string, KineticsCondition>

function checkRange(value: number, bounds: { min: number; max: number }, name: string, units: string) {
  if (!Number.isFinite(value) || value < bounds.min || value > bounds.max) {
    throw new RangeError(name + '须为 ' + bounds.min + '–' + bounds.max + ' ' + units + '。')
  }
}

export function solveFirstOrder({ temperatureK, concentrationMolL }: KineticsCondition) {
  checkRange(temperatureK, kineticsBounds.temperatureK, '绝对温度', 'K')
  checkRange(concentrationMolL, kineticsBounds.concentrationMolL, '初始浓度', 'mol/L')
  const { activationEnergyKJMol, gasConstantJMolK, referenceRateConstantPerSecond, referenceTemperatureK, volumeL } = kineticAssumptions
  const exponent = -activationEnergyKJMol * 1000 / gasConstantJMolK * (1 / temperatureK - 1 / referenceTemperatureK)
  const rateConstantPerSecond = referenceRateConstantPerSecond * Math.exp(exponent)
  const initialExtentLimitMol = concentrationMolL * volumeL

  function at(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('模型时间须为有限非负数。')
    const exponent = -rateConstantPerSecond * seconds
    const reactantMolL = concentrationMolL * Math.exp(exponent)
    const reactedFraction = seconds === 0 ? 0 : -Math.expm1(exponent)
    const productMolL = concentrationMolL * reactedFraction
    return {
      seconds,
      reactantMolL,
      productMolL,
      rateMolLSecond: rateConstantPerSecond * reactantMolL,
      extentMol: productMolL * volumeL,
      convertedFraction: concentrationMolL === 0 ? undefined : reactedFraction,
      massBalanceResidualMol: (reactantMolL + productMolL - concentrationMolL) * volumeL,
    }
  }

  return {
    initialExtentLimitMol,
    rateConstantPerSecond,
    halfLifeSeconds: Math.log(2) / rateConstantPerSecond,
    at,
  }
}

export type FirstOrderModel = ReturnType<typeof solveFirstOrder>
