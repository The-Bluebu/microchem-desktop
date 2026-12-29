import { solveBinarySaltEquilibrium } from '../../core/aqueous'
import type { SimulationParameters, SimulationState } from '../model'

export const leadIodideIds = { solid: 'lead-ii-iodide', lead: 'lead-ii-ion', iodide: 'iodide' } as const
export const leadIodide = {
  volumeL: .01,
  logKsp: Math.log10(1.4e-8),
  ksp: 1.4e-8,
  source: {
    id: 'openstax-chemistry-2e-appendix-j-lead-iodide',
    title: 'OpenStax Chemistry 2e · Appendix J',
    url: 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products',
    locator: 'Appendix J · Solubility Products · PbI₂ · Ksp = 1.4×10⁻⁸',
    kind: 'data',
  },
} as const

export interface LeadIodideState extends SimulationState {
  reactionQuotient: number
  leadIodide: {
    dissolvedLeadMol: number
    commonIodideMol: number
    endpointRegime: 'saturated' | 'undersaturated'
    leadResidualMol: number
    iodideResidualMol: number
    chargeResidualMol: number
  }
}

export function isLeadIodideState(state: SimulationState): state is LeadIodideState {
  return 'leadIodide' in state && typeof state.reactionQuotient === 'number'
}

export function createLeadIodideSampler({ first, second }: Pick<SimulationParameters, 'first' | 'second'>) {
  const { solid, lead, iodide } = leadIodideIds
  // Controls use micromoles. Stored state and diagnostics retain canonical moles.
  const solidMol = first * 1e-6
  const commonIodideMol = second * 1e-6
  const commonConcentration = commonIodideMol / leadIodide.volumeL
  const solution = solveBinarySaltEquilibrium({
    ksp: leadIodide.ksp,
    cation: { coefficient: 1, charge: 2, initial: 0 },
    anion: { coefficient: 2, charge: -1, initial: commonConcentration },
    initialSolid: solidMol / leadIodide.volumeL,
    // The added iodide is balanced by potassium spectators in the virtual solution.
    spectators: [{ id: 'potassium', charge: 1, concentration: commonConcentration }],
  })
  const endpoint = solution.extent * leadIodide.volumeL
  const initial = { [solid]: solidMol, [lead]: 0, [iodide]: commonIodideMol }
  return (progress: number): LeadIodideState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const extent = fraction * endpoint
    const left = Math.max(0, solidMol - extent)
    const liberated = 2 * extent
    const waterIodide = commonIodideMol + liberated
    return {
      time, fraction, extent, endpoint, initial,
      amounts: { [solid]: left, [lead]: extent, [iodide]: waterIodide },
      limitingSpecies: [],
      reactionQuotient: (extent / leadIodide.volumeL) * (waterIodide / leadIodide.volumeL) ** 2,
      calculatedAtEquilibrium: time === 1 || endpoint === 0,
      leadIodide: {
        dissolvedLeadMol: extent,
        commonIodideMol,
        endpointRegime: solution.regime,
        leadResidualMol: left + extent - solidMol,
        iodideResidualMol: 2 * left + waterIodide - 2 * solidMol - commonIodideMol,
        chargeResidualMol: 2 * extent - waterIodide + commonIodideMol,
      },
    }
  }
}