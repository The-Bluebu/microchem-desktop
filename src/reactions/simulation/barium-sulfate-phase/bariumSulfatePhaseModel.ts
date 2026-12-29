import { solveBinarySaltEquilibrium } from '../../core/aqueous'
import {
  bariumAssumptions, bariumKsp, bariumLogKsp, bariumSource, bariumTemperatureC, defaultBariumInputs,
} from '../../expansion/barium-sulfate/bariumSulfateModel'
import type { SimulationParameters, SimulationState } from '../model'

const micromolesPerMole = 1e6
const modelVolumeL = 0.04

export const bariumSulfatePhase = {
  volumeL: modelVolumeL,
  maximumInputMicromoles: 4,
  defaultInput: {
    first: defaultBariumInputs.barium * modelVolumeL,
    second: defaultBariumInputs.sulfate * modelVolumeL,
  },
  ksp: bariumKsp,
  logKsp: bariumLogKsp,
  temperatureC: bariumTemperatureC,
  source: bariumSource,
  assumptions: bariumAssumptions,
} as const

export const bariumPhaseSpecies = {
  barium: 'barium-ion',
  sulfate: 'sulfate',
  solid: 'barium-sulfate',
} as const

type Saturation = 'undersaturated' | 'saturated' | 'supersaturated'

export interface BariumSulfatePhaseState extends SimulationState {
  reactionQuotient: number
  bariumSulfate: {
    solidPresent: boolean
    currentSaturation: Saturation
    initialQsp: number
    equilibriumQsp: number
    freeBariumMolL: number
    freeSulfateMolL: number
    bariumResidualMol: number
    sulfateResidualMol: number
    chargeResidualMol: number
  }
}

export function isBariumSulfatePhaseState(state: SimulationState): state is BariumSulfatePhaseState {
  return 'bariumSulfate' in state && typeof state.reactionQuotient === 'number'
}

function saturation(qsp: number): Saturation {
  // Suppress only binary floating-point roundoff at the saturation boundary.
  const difference = qsp / bariumKsp - 1
  const tolerance = 32 * Number.EPSILON
  if (Math.abs(difference) <= tolerance) return 'saturated'
  return difference < 0 ? 'undersaturated' : 'supersaturated'
}

/**
 * first and second are initial aqueous micromoles in 40 mL, with no initial
 * solid. The returned species amounts and positive precipitation extent use
 * moles. The solution volume and the selected Ksp are fixed for this sampler.
 */
export function createBariumSulfatePhaseSampler({ first, second }: Pick<SimulationParameters, 'first' | 'second'>) {
  for (const input of [first, second]) {
    if (!Number.isFinite(input) || input < 0 || input > bariumSulfatePhase.maximumInputMicromoles) {
      throw new RangeError('硫酸钡模型初始量须在 0–4 µmol。')
    }
  }
  const initialBariumMol = first / micromolesPerMole
  const initialSulfateMol = second / micromolesPerMole
  const initialBariumMolL = initialBariumMol / modelVolumeL
  const initialSulfateMolL = initialSulfateMol / modelVolumeL
  const chlorideMol = 2 * initialBariumMol
  const sodiumMol = 2 * initialSulfateMol
  const initialQsp = initialBariumMolL * initialSulfateMolL
  const equilibrium = saturation(initialQsp) === 'supersaturated' ? solveBinarySaltEquilibrium({
    ksp: bariumKsp,
    cation: { coefficient: 1, charge: 2, initial: initialBariumMolL },
    anion: { coefficient: 1, charge: -2, initial: initialSulfateMolL },
    initialSolid: 0,
    spectators: [
      { id: 'chloride', charge: -1, concentration: chlorideMol / modelVolumeL },
      { id: 'sodium', charge: 1, concentration: sodiumMol / modelVolumeL },
    ],
  }) : {
    cationConcentration: initialBariumMolL, anionConcentration: initialSulfateMolL,
    solidConcentration: 0, ionProduct: initialQsp,
  }

  const endpoint = equilibrium.solidConcentration * modelVolumeL
  const initial = {
    [bariumPhaseSpecies.barium]: initialBariumMol,
    [bariumPhaseSpecies.sulfate]: initialSulfateMol,
    [bariumPhaseSpecies.solid]: 0,
  }

  return (progress: number): BariumSulfatePhaseState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const extent = endpoint * fraction
    const freeBariumMolL = (1 - fraction) * initialBariumMolL + fraction * equilibrium.cationConcentration
    const freeSulfateMolL = (1 - fraction) * initialSulfateMolL + fraction * equilibrium.anionConcentration
    const bariumMol = freeBariumMolL * modelVolumeL
    const sulfateMol = freeSulfateMolL * modelVolumeL
    const reactionQuotient = freeBariumMolL * freeSulfateMolL
    return {
      time,
      fraction,
      extent,
      endpoint,
      initial,
      amounts: {
        [bariumPhaseSpecies.barium]: bariumMol,
        [bariumPhaseSpecies.sulfate]: sulfateMol,
        [bariumPhaseSpecies.solid]: extent,
      },
      // Supersaturation is relieved before complete ion exhaustion.
      limitingSpecies: [],
      reactionQuotient,
      calculatedAtEquilibrium: time === 1 || endpoint === 0,
      bariumSulfate: {
        solidPresent: extent > 0,
        currentSaturation: saturation(reactionQuotient),
        initialQsp,
        equilibriumQsp: equilibrium.ionProduct,
        freeBariumMolL,
        freeSulfateMolL,
        bariumResidualMol: bariumMol + extent - initialBariumMol,
        sulfateResidualMol: sulfateMol + extent - initialSulfateMol,
        chargeResidualMol: 2 * bariumMol - 2 * sulfateMol - chlorideMol + sodiumMol,
      },
    }
  }
}
