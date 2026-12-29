import { solveAqueousAcidBase } from '../core/aqueous'
import { acetateKa, waterKw } from '../expansion/electrolytes/electrolyteModel'
import type { SimulationParameters, SimulationState } from './model'

export const weakTitrationInitialMl = 25
export const weakTitrationNaohMolarity = .1
export const weakTitrationLimits = [4, 2] as const

function point(acidMmol: number, equivalents: number) {
  const baseMmol = acidMmol * equivalents
  const addedMl = baseMmol / weakTitrationNaohMolarity
  const mixedVolumeL = (weakTitrationInitialMl + addedMl) / 1000
  const total = acidMmol / 1000 / mixedVolumeL
  const solved = solveAqueousAcidBase({
    kw: waterKw,
    families: [{ id: 'acetic-acid', total, fullyProtonatedCharge: 0, ka: [acetateKa] }],
    spectators: [{ id: 'sodium', charge: 1, concentration: baseMmol / 1000 / mixedVolumeL }],
  })
  const distribution = solved.distributions[0]!
  const [acid, acetate] = distribution.states
  return {
    equivalents, addedMl, mixedVolumeL, pH: solved.pH,
    acidMmol: acid!.concentration * mixedVolumeL * 1000,
    acetateMmol: acetate!.concentration * mixedVolumeL * 1000,
    freeHydroxideMolarity: solved.hydroxide,
    chargeResidual: solved.chargeResidual, acidFamilyResidualMmol: distribution.massResidual * mixedVolumeL * 1000,
  }
}

export interface WeakAcidTitrationState extends SimulationState {
  weakAcidTitration: ReturnType<typeof point>
}

export function isWeakAcidTitrationState(state: SimulationState): state is WeakAcidTitrationState {
  return 'weakAcidTitration' in state
}

export function createWeakAcidTitrationSampler({ first, second }: SimulationParameters) {
  const endEquivalents = first > 0 ? second : 0
  const start = point(first, 0)
  const end = point(first, endEquivalents)
  const amounts = (sample: ReturnType<typeof point>) => ({
    'acetic-acid': sample.acidMmol / 1000, acetate: sample.acetateMmol / 1000,
    hydroxide: sample.freeHydroxideMolarity * sample.mixedVolumeL,
  })
  const initial = amounts(start)
  return (progress: number): WeakAcidTitrationState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const sample = time === 0 ? start : time === 1 ? end : point(first, time * endEquivalents)
    return {
      time, fraction: time, initial, amounts: amounts(sample), extent: (sample.acetateMmol - start.acetateMmol) / 1000,
      endpoint: (end.acetateMmol - start.acetateMmol) / 1000, limitingSpecies: [],
      calculatedAtEquilibrium: true, weakAcidTitration: sample,
    }
  }
}
