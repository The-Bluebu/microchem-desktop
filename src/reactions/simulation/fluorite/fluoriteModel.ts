import { solveBinarySaltEquilibrium } from '../../core/aqueous'
import type { SimulationParameters, SimulationState } from '../model'

export const fluoriteIds = { solid: 'calcium-fluoride', calcium: 'calcium-ion', fluoride: 'fluoride' } as const
export const fluorite = {
  volumeL: .01,
  logKsp: -10.600,
  ksp: 10 ** -10.600,
  source: {
    id: 'usgs-phreeqc-v1-fluorite-phase',
    title: 'USGS · PHREEQC Version 1，附录 B',
    url: 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm',
    locator: 'phreeqc.dat · PHASES · Fluorite，CaF2 = Ca+2 + 2 F-，log_k = −10.600',
    kind: 'data',
  },
} as const

export interface FluoriteState extends SimulationState {
  reactionQuotient: number
  fluorite: {
    dissolvedFluorideFromSolidMol: number
    commonFluorideMol: number
    endpointRegime: 'saturated' | 'undersaturated'
    calciumResidualMol: number
    fluorideResidualMol: number
    chargeResidualMol: number
  }
}

export function isFluoriteState(state: SimulationState): state is FluoriteState {
  return 'fluorite' in state && typeof state.reactionQuotient === 'number'
}

export function createFluoriteSampler({ first, second }: Pick<SimulationParameters, 'first' | 'second'>) {
  const { solid, calcium, fluoride } = fluoriteIds
  // Controls use micromoles. Stored state and diagnostics retain canonical moles.
  const solidMol = first * 1e-6
  const commonFluorideMol = second * 1e-6
  const commonConcentration = commonFluorideMol / fluorite.volumeL
  const solution = solveBinarySaltEquilibrium({
    ksp: fluorite.ksp,
    cation: { coefficient: 1, charge: 2, initial: 0 },
    anion: { coefficient: 2, charge: -1, initial: commonConcentration },
    initialSolid: solidMol / fluorite.volumeL,
    spectators: [{ id: 'sodium', charge: 1, concentration: commonConcentration }],
  })
  const endpoint = solution.extent * fluorite.volumeL
  const initial = { [solid]: solidMol, [calcium]: 0, [fluoride]: commonFluorideMol }
  return (progress: number): FluoriteState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const extent = fraction * endpoint
    const left = Math.max(0, solidMol - extent)
    const liberated = 2 * extent
    const waterFluoride = commonFluorideMol + liberated
    return {
      time, fraction, extent, endpoint, initial,
      amounts: { [solid]: left, [calcium]: extent, [fluoride]: waterFluoride },
      limitingSpecies: [],
      reactionQuotient: (extent / fluorite.volumeL) * (waterFluoride / fluorite.volumeL) ** 2,
      calculatedAtEquilibrium: time === 1 || endpoint === 0,
      fluorite: {
        dissolvedFluorideFromSolidMol: liberated,
        commonFluorideMol,
        endpointRegime: solution.regime,
        calciumResidualMol: left + extent - solidMol,
        fluorideResidualMol: 2 * left + waterFluoride - 2 * solidMol - commonFluorideMol,
        chargeResidualMol: 2 * extent - waterFluoride + commonFluorideMol,
      },
    }
  }
}
