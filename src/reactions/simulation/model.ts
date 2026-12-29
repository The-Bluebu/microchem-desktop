import { amineSampler, isAmine } from './amineSweep'
import { displacementPair } from './displacement'
import { createHydrationSampler } from './naclHydrationSweep'
import { computeStoichiometry } from '../core'
import type { Flagship } from '../data/flagships'
import { createAlkalineZincManganeseSampler } from './cell-transport-carrier/alkalineZincManganeseModel'
import { createFluoriteSampler } from './fluorite/fluoriteModel'
import { createFerrousHydroxideSampler } from './ferrousHydroxide'
import { createEthanolToEthanalSampler } from './ethanolToEthanal'
import { createAceticAcidDilutionSampler } from './aceticAcidDilution'
import { createPhosphateTitrationSampler } from './phosphateTitration'
import { createEsterAdditionSampler } from './esterAddition'
import { createAmmoniaBufferDosingSampler } from './ammoniaBufferDosing'
import { createWeakAcidTitrationSampler } from './weakAcidTitration'
import { createLimewaterCarbonSweepSampler } from './limewaterCarbonSweep'
import { createAluminumAmphotericSweepSampler } from './aluminumAmphotericSweep'
import { createPermanganateIronSampler } from './permanganateIron'
import { createLeadIodideSampler } from './lead-iodide/leadIodideModel'
import { createMagnesiumHydroxideAmmoniumSampler } from './magnesium-hydroxide-ammonium/magnesiumHydroxideAmmoniumModel'
import { createManganeseSulfideSampler } from './manganese-sulfide/manganeseSulfideModel'
import { createSilverAmmoniaSampler } from './silver-ammonia/silverAmmoniaModel'
import { createBariumSulfatePhaseSampler } from './barium-sulfate-phase/bariumSulfatePhaseModel'

export interface SimulationParameters {
  first: number
  second: number
  equilibriumK: number
  volume: number
}

export const defaults: Readonly<SimulationParameters> = { first: 1, second: 1, equilibriumK: 10, volume: 1 }

export interface SimulationState {
  time: number
  fraction: number
  extent: number
  endpoint: number
  amounts: Record<string, number>
  initial: Record<string, number>
  limitingSpecies: string[]
  reactionQuotient?: number
  calculatedAtEquilibrium: boolean
  electronMol?: number
}

function bounded(value: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min
}

export function normalizeParameters(params: SimulationParameters, limits?: readonly [number, number?]): SimulationParameters {
  return {
    first: bounded(params.first, 0, limits?.[0] ?? 4),
    second: bounded(params.second, 0, limits?.[1] ?? 4),
    equilibriumK: bounded(params.equilibriumK, .01, 100),
    volume: bounded(params.volume, .2, 5),
  }
}

/** Q = ([N2O4]/c°)/([NO2]/c°)^2 at constant volume, c° = 1 mol L⁻¹. */
export function dimerQuotient(initial: number, extent: number, volume: number): number | undefined {
  const reactant = (initial - 2 * extent) / volume
  if (reactant <= 0) return undefined
  return extent / volume / (reactant * reactant)
}

export function dimerEquilibrium(initial: number, equilibriumK: number, volume: number) {
  let lower = 0
  let upper = initial / 2
  if (upper <= 0) return 0
  for (let iteration = 0; iteration < 56; iteration += 1) {
    const mid = (lower + upper) / 2
    const q = dimerQuotient(initial, mid, volume)
    if (q === undefined || q > equilibriumK) upper = mid
    else lower = mid
  }
  return (lower + upper) / 2
}

/** Concentrations are divided by c° = 1 mol/L; initial NH3 is zero. */
export function ammoniaQuotient(nitrogen: number, hydrogen: number, extent: number, volume: number) {
  const n2 = (nitrogen - extent) / volume
  const h2 = (hydrogen - 3 * extent) / volume
  if (n2 <= 0 || h2 <= 0) return undefined
  if (extent === 0) return 0
  return Math.exp(2 * Math.log(2 * extent / volume) - Math.log(n2) - 3 * Math.log(h2))
}

export function ammoniaEquilibrium(nitrogen: number, hydrogen: number, equilibriumK: number, volume: number) {
  let lower = 0
  let upper = Math.min(nitrogen, hydrogen / 3)
  if (upper <= 0) return 0
  for (let iteration = 0; iteration < 64; iteration += 1) {
    const mid = (lower + upper) / 2
    const q = ammoniaQuotient(nitrogen, hydrogen, mid, volume)
    if (q === undefined || q >= equilibriumK) upper = mid
    else lower = mid
  }
  return lower + (upper - lower) / 2
}

export function createSimulationSampler(flagship: Flagship, supplied: SimulationParameters) {
  const params = normalizeParameters(supplied, flagship.amountMax)
  if (flagship.kind === 'ferrous-hydroxide-oxidation') return createFerrousHydroxideSampler(params)
  if (flagship.kind === 'ethanol-to-ethanal') return createEthanolToEthanalSampler(params)
  if (flagship.kind === 'acetic-acid-dilution') return createAceticAcidDilutionSampler(params)
  if (flagship.kind === 'phosphate-titration') return createPhosphateTitrationSampler(params)
  if (flagship.kind === 'ester-addition') return createEsterAdditionSampler(params)
  if (flagship.kind === 'ammonia-buffer-dosing') return createAmmoniaBufferDosingSampler(params)
  if (flagship.kind === 'weak-acid-titration') return createWeakAcidTitrationSampler(params)
  if (flagship.kind === 'limewater-carbon-sweep') return createLimewaterCarbonSweepSampler(params)
  if (isAmine(flagship.kind)) return amineSampler(flagship.kind, params)
  if (flagship.kind === 'nacl-hydration') return createHydrationSampler(params)
  if (flagship.kind === 'aluminum-amphoteric-sweep') return createAluminumAmphotericSweepSampler(params)
  if (flagship.kind === 'acidic-permanganate-iron') return createPermanganateIronSampler(params)
  if (flagship.kind === 'alkaline-zinc-manganese-carrier') return createAlkalineZincManganeseSampler(params)
  if (flagship.kind === 'fluorite-phase') return createFluoriteSampler(params)
  if (flagship.kind === 'lead-iodide-phase') return createLeadIodideSampler(params)
  if (flagship.kind === 'manganese-sulfide-phase') return createManganeseSulfideSampler(params)
  if (flagship.kind === 'magnesium-hydroxide-ammonium') return createMagnesiumHydroxideAmmoniumSampler(params)
  if (flagship.kind === 'silver-ammonia-complexation') return createSilverAmmoniaSampler(params)
  if (flagship.kind === 'barium-sulfate-phase') return createBariumSulfatePhaseSampler(params)
  const first = flagship.reaction.reactants[0]
  const second = flagship.reaction.reactants[1]
  if (!first) throw new Error('场景缺少首个反应物。')
  const initial = { [first.speciesId]: params.first, ...(second ? { [second.speciesId]: params.second } : {}) }
  // v1 has two independent feeds. Additional net reactants follow the first feed.
  if (flagship.kind === 'net-model') {
    for (const term of flagship.reaction.reactants.slice(2))
      initial[term.speciesId] = params.first * term.coefficient / first.coefficient
  }
  const initialState = computeStoichiometry(flagship.reaction, initial, 0)
  const dimer = flagship.kind === 'equilibrium'
  const ammonia = flagship.kind === 'ammonia-equilibrium'
  const equilibrium = dimer || ammonia
  const endpoint = dimer ? dimerEquilibrium(params.first, params.equilibriumK, params.volume)
    : ammonia ? ammoniaEquilibrium(params.first, params.second, params.equilibriumK, params.volume) : initialState.maxExtent
  const endState = computeStoichiometry(flagship.reaction, initial, endpoint)
  const keys = Object.keys(initialState.amounts)
  return (progress: number): SimulationState => {
    const time = bounded(progress, 0, 1)
    const eased = time * time * (3 - 2 * time)
    const fraction = equilibrium ? (1 - Math.exp(-4 * eased)) / (1 - Math.exp(-4)) : eased
    const extent = endpoint * fraction
    const electron = flagship.kind === 'iron-redox' || flagship.kind === 'galvanic' || displacementPair(flagship.kind) ? extent * 2 : undefined
    return {
      time,
      fraction,
      extent,
      endpoint,
      amounts: Object.fromEntries(keys.map((key) => {
        const start = initialState.amounts[key]!
        return [key, start + (endState.amounts[key]! - start) * fraction]
      })),
      initial,
      limitingSpecies: equilibrium ? [] : initialState.limitingSpecies,
      reactionQuotient: dimer ? dimerQuotient(params.first, extent, params.volume)
        : ammonia ? ammoniaQuotient(params.first, params.second, extent, params.volume) : undefined,
      calculatedAtEquilibrium: equilibrium && time === 1 && endpoint > 0,
      electronMol: electron,
    }
  }
}

export function sampleSimulation(flagship: Flagship, progress: number, params: SimulationParameters) {
  return createSimulationSampler(flagship, params)(progress)
}
