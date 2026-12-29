import { parseFormula } from '../../core/formula'

export const atomicWeights = { Ca: 40.078, C: 12.011, O: 15.999 } as const
export const formulae = { calcite: 'CaCO₃', lime: 'CaO', gas: 'CO₂' } as const

function molarMass(formula: string) {
  return Object.entries(parseFormula(formula).atoms).reduce((sum, [element, count]) => {
    const weight = atomicWeights[element as keyof typeof atomicWeights]
    if (weight === undefined) throw new Error('无此元素的原子量。')
    return sum + weight * count
  }, 0)
}

export const molarMasses = {
  calcite: molarMass(formulae.calcite),
  lime: molarMass(formulae.lime),
  gas: molarMass(formulae.gas),
}

export const pureCalciteLossFraction = molarMasses.gas / molarMasses.calcite

export const thermogravimetrySources = {
  weights: {
    title: 'CIAAW · Abridged Standard Atomic Weights 2024',
    url: 'https://www.ciaaw.org/abridged-atomic-weights.htm',
    locator: 'C、O、Ca 的缩略标准原子量',
  },
  observation: {
    title: 'Kemp 等 · Applied Geochemistry（2022）',
    url: 'https://doi.org/10.1016/j.apgeochem.2022.105465',
    locator: '表 1 的方解石分解式，图 2a 的方解石标准样品热重失重',
    observedLossPercent: 43.97,
  },
}

export interface ThermogravimetryCondition {
  sampleMassMg: number
  inertPercent: number
}

export const thermogravimetryBounds = {
  sampleMassMg: { min: 5, max: 100, step: 1 },
  inertPercent: { min: 0, max: 100, step: 1 },
} as const

export const thermogravimetryDefaults = {
  sampleMassMg: 50,
  inertPercent: 0,
} as const satisfies ThermogravimetryCondition

export function createThermogravimetryModel({ sampleMassMg, inertPercent }: ThermogravimetryCondition) {
  const { min, max } = thermogravimetryBounds.sampleMassMg
  if (!Number.isFinite(sampleMassMg) || sampleMassMg < min || sampleMassMg > max) {
    throw new RangeError('模型样品质量须为 5–100 mg。')
  }
  if (!Number.isFinite(inertPercent) || inertPercent < 0 || inertPercent > 100) {
    throw new RangeError('惰性杂质须为 0%–100%。')
  }

  const initialCalciteMassMg = sampleMassMg * (1 - inertPercent / 100)
  const inertMassMg = sampleMassMg - initialCalciteMassMg
  // Dividing mg by g/mol produces mmol.
  const initialCalciteMmol = initialCalciteMassMg / molarMasses.calcite

  function at(progress: number) {
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
      throw new RangeError('理想分解进度须为 0%–100%。')
    }
    const extentMmol = progress * initialCalciteMmol
    const remainingCalciteMassMg = initialCalciteMassMg * (1 - progress)
    const limeMassMg = extentMmol * molarMasses.lime
    const gasMassMg = extentMmol * molarMasses.gas
    const solidMassMg = remainingCalciteMassMg + limeMassMg + inertMassMg
    const accountedMassMg = solidMassMg + gasMassMg
    return {
      progress,
      extentMmol,
      remainingCalciteMassMg,
      limeMassMg,
      gasMassMg,
      inertMassMg,
      solidMassMg,
      accountedMassMg,
      lostFraction: gasMassMg / sampleMassMg,
      massBalanceResidualMg: accountedMassMg - sampleMassMg,
    }
  }

  return { sampleMassMg, initialCalciteMassMg, initialCalciteMmol, at }
}
