/**
 * Ideal, homogeneous aqueous equilibrium models. Concentrations use mol/L;
 * equilibrium constants compare activities using c° = 1 mol/L and unit
 * activity for a pure solid. Temperature and activity effects must be handled
 * by the caller when selecting constants.
 */

export interface AqueousIon {
  id: string
  charge: number
  concentration: number
}

export interface AcidBaseFamily {
  id: string
  /** Sum of concentrations for all protonation states. */
  total: number
  /** Charge z of the most protonated state. Each step changes charge by -1. */
  fullyProtonatedCharge: number
  /** Stepwise dimensionless acid dissociation constants. */
  ka: readonly number[]
}

export interface AqueousAcidBaseInput {
  kw: number
  families: readonly AcidBaseFamily[]
  spectators: readonly AqueousIon[]
}

export interface ProtonationState {
  releasedProtons: number
  charge: number
  fraction: number
  concentration: number
}

export interface SpeciesDistribution {
  id: string
  states: ProtonationState[]
  massResidual: number
}

const maxConcentration = 1e6
const maxAbsoluteCharge = 32
const maxFamilies = 32
const maxSpectators = 64
const maxProtons = 8

function assertConcentration(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > maxConcentration) {
    throw new Error('浓度须为限值内的有限非负数（mol/L）。')
  }
}

function assertConstant(value: number) {
  if (!Number.isFinite(value) || value < 1e-100 || value > 1e100) {
    throw new Error('平衡常数须为限值内的正数。')
  }
}

function assertCharge(value: number) {
  if (!Number.isInteger(value) || Math.abs(value) > maxAbsoluteCharge) {
    throw new Error('电荷须为限值内的整数。')
  }
}

function assertId(id: string, known: Set<string>) {
  if (typeof id !== 'string' || !id.trim() || id.length > 160 || known.has(id)) {
    throw new Error('各离子和质子化系列须有不同的有效 ID。')
  }
  known.add(id)
}

function fixedAqueousCharge(spectators: readonly AqueousIon[], known = new Set<string>()) {
  if (!Array.isArray(spectators) || spectators.length > maxSpectators) {
    throw new Error('旁观离子的数量超出限值。')
  }
  let signed = 0
  let absolute = 0
  for (const ion of spectators as readonly AqueousIon[]) {
    assertId(ion.id, known)
    assertConcentration(ion.concentration)
    assertCharge(ion.charge)
    if (!ion.charge) throw new Error('旁观离子须具有非零电荷。')
    const charge = ion.charge * ion.concentration
    signed += charge
    absolute += Math.abs(charge)
  }
  return { signed, absolute }
}

/** Locate a sign change in an increasing function between opposite signs. */
function increasingRoot(lower: number, upper: number, residual: (value: number) => number) {
  let left = lower
  let right = upper
  let leftResidual = residual(left)
  let rightResidual = residual(right)
  if (leftResidual === 0) return left
  if (rightResidual === 0) return right
  if (!(leftResidual < 0 && rightResidual > 0)) {
    throw new Error('给定参数在该模型范围内没有可验证的平衡根。')
  }
  for (let iteration = 0; iteration < 160; iteration += 1) {
    const middle = left + (right - left) / 2
    if (middle === left || middle === right) break
    const value = residual(middle)
    if (value === 0) return middle
    if (value < 0) {
      left = middle
      leftResidual = value
    } else {
      right = middle
      rightResidual = value
    }
  }
  return Math.abs(leftResidual) <= Math.abs(rightResidual) ? left : right
}

function protonationWeights(ka: readonly number[]) {
  if (!Array.isArray(ka) || ka.length < 1 || ka.length > maxProtons) {
    throw new Error('每个质子化系列须给出 1 至 8 个逐级酸电离常数。')
  }
  const logConstants = [0]
  for (const constant of ka as readonly number[]) {
    assertConstant(constant)
    logConstants.push(logConstants.at(-1)! + Math.log10(constant))
  }
  return logConstants
}

function protonationStates(family: AcidBaseFamily, logConstants: number[], logHydrogen: number) {
  const weights = logConstants.map((constant, released) => constant - released * logHydrogen)
  const max = Math.max(...weights)
  const exponentials = weights.map((weight) => 10 ** (weight - max))
  const normalizer = exponentials.reduce((sum, value) => sum + value, 0)
  return exponentials.map((value, releasedProtons): ProtonationState => {
    const fraction = value / normalizer
    return {
      releasedProtons,
      charge: family.fullyProtonatedCharge - releasedProtons,
      fraction,
      concentration: fraction * family.total,
    }
  })
}

/** Enforces family mass balance, electroneutrality, and the specified Kw. */
export function fractionsAtPh(family: AcidBaseFamily, pH: number) {
  if (!Number.isFinite(pH)) throw Error('Invalid pH')
  return protonationStates(family, protonationWeights(family.ka), -pH).map(s => s.fraction)
}

export function solveAqueousAcidBase({ kw, families, spectators }: AqueousAcidBaseInput) {
  assertConstant(kw)
  if (!Array.isArray(families) || families.length > maxFamilies) {
    throw new Error('质子化系列的数量超出限值。')
  }
  const known = new Set<string>()
  const fixed = fixedAqueousCharge(spectators, known)
  const prepared = (families as readonly AcidBaseFamily[]).map((family) => {
    assertId(family.id, known)
    assertConcentration(family.total)
    assertCharge(family.fullyProtonatedCharge)
    const logConstants = protonationWeights(family.ka)
    assertCharge(family.fullyProtonatedCharge - family.ka.length)
    return { family, logConstants }
  })

  const logKw = Math.log10(kw)
  function concentrations(logHydrogen: number) {
    return { hydrogen: 10 ** logHydrogen, hydroxide: 10 ** (logKw - logHydrogen) }
  }
  function residual(logHydrogen: number) {
    const { hydrogen, hydroxide } = concentrations(logHydrogen)
    let sum = hydrogen - hydroxide + fixed.signed
    for (const { family, logConstants } of prepared) {
      for (const state of protonationStates(family, logConstants, logHydrogen)) {
        sum += state.charge * state.concentration
      }
    }
    return sum
  }

  const logHydrogen = increasingRoot(-120, 120, residual)
  const distributions: SpeciesDistribution[] = prepared.map(({ family, logConstants }) => {
    const states = protonationStates(family, logConstants, logHydrogen)
    return {
      id: family.id,
      states,
      massResidual: states.reduce((sum, state) => sum + state.concentration, 0) - family.total,
    }
  })

  return {
    ...concentrations(logHydrogen),
    pH: -logHydrogen,
    chargeResidual: residual(logHydrogen),
    distributions,
  }
}

export interface SaltIon {
  coefficient: number
  charge: number
  initial: number
}

export interface BinarySaltInput {
  ksp: number
  cation: SaltIon
  anion: SaltIon
  /** Initial solid formula amount divided by the fixed solution volume, in mol/L equivalents. */
  initialSolid: number
  spectators: readonly AqueousIon[]
}

function assertSaltIon(ion: SaltIon) {
  assertCharge(ion.charge)
  assertConcentration(ion.initial)
  if (!Number.isInteger(ion.coefficient) || ion.coefficient < 1 || ion.coefficient > 16) {
    throw new Error('离子系数须为 1 至 16 的整数。')
  }
}

function logIonProduct(c: number, a: number, cCoefficient: number, aCoefficient: number) {
  return cCoefficient * Math.log10(c) + aCoefficient * Math.log10(a)
}

/** One binary solid plus spectator ions. Excludes competing solids, complexes and hydrolysis. */
export function solveBinarySaltEquilibrium({ ksp, cation, anion, initialSolid, spectators }: BinarySaltInput) {
  assertConstant(ksp)
  assertConcentration(initialSolid)
  assertSaltIon(cation)
  assertSaltIon(anion)
  if (!(cation.charge > 0 && anion.charge < 0) ||
    cation.charge * cation.coefficient + anion.charge * anion.coefficient !== 0) {
    throw new Error('固体式单位必须由给定的阳离子与阴离子守恒组成。')
  }
  const fixed = fixedAqueousCharge(spectators)
  const cationCharge = cation.charge * cation.initial
  const anionCharge = anion.charge * anion.initial
  const initialCharge = cationCharge + anionCharge + fixed.signed
  const tolerance = 32 * Number.EPSILON * (Math.abs(cationCharge) + Math.abs(anionCharge) + fixed.absolute)
  if (Math.abs(initialCharge) > tolerance) {
    throw new Error('初始溶液总电荷不守恒。请补齐已知旁观离子。')
  }

  const lower = -Math.min(cation.initial / cation.coefficient, anion.initial / anion.coefficient)
  const upper = initialSolid
  const logConstant = Math.log10(ksp)
  function state(extent: number) {
    return {
      cationConcentration: Math.max(0, cation.initial + cation.coefficient * extent),
      anionConcentration: Math.max(0, anion.initial + anion.coefficient * extent),
      solidConcentration: initialSolid - extent,
    }
  }
  function residual(extent: number) {
    const { cationConcentration, anionConcentration } = state(extent)
    return logIonProduct(cationConcentration, anionConcentration, cation.coefficient, anion.coefficient) - logConstant
  }

  const saturated = residual(upper) >= 0
  const extent = saturated ? increasingRoot(lower, upper, residual) || 0 : upper
  if (saturated && Math.abs(residual(extent)) > 1e-8) {
    throw new Error('当前浓度和常数组合的平衡根超出数值分辨率。')
  }
  const { cationConcentration, anionConcentration, solidConcentration } = state(extent)
  const ionProduct = 10 ** logIonProduct(cationConcentration, anionConcentration, cation.coefficient, anion.coefficient)
  return {
    extent,
    direction: extent > 0 ? 'dissolution' as const : extent < 0 ? 'precipitation' as const : 'unchanged' as const,
    regime: saturated ? 'saturated' as const : 'undersaturated' as const,
    cationConcentration,
    anionConcentration,
    solidConcentration,
    ionProduct,
    chargeResidual: cationConcentration * cation.charge + anionConcentration * anion.charge + fixed.signed,
    cationMassResidual: (cationConcentration - cation.initial) + cation.coefficient * (solidConcentration - initialSolid),
    anionMassResidual: (anionConcentration - anion.initial) + anion.coefficient * (solidConcentration - initialSolid),
  }
}
