import type { SimulationParameters, SimulationState } from '../model'

/** H2S ⇌ HS⁻ + H⁺ (log K = −6.994) and HS⁻ ⇌ S²⁻ + H⁺ (log K = −12.918) from phreeqc.dat. */
export const manganeseSulfide = {
  volumeL: .01,
  logKsp: Math.log10(2.3e-13),
  ksp: 2.3e-13,
  ka1: 10 ** -6.994,
  ka2: 10 ** -12.918,
  sources: [
    {
      id: 'openstax-chemistry-2e-appendix-j-manganese-sulfide',
      title: 'OpenStax Chemistry 2e · Appendix J',
      url: 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products',
      locator: 'Appendix J · Solubility Products · MnS · Ksp = 2.3×10⁻¹³',
      kind: 'data' as const,
    },
    {
      id: 'usgs-phreeqc-v1-sulfide-acid-base',
      title: 'USGS PHREEQC · Attachment B',
      url: 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm',
      locator: 'phreeqc.dat · SOLUTION_SPECIES · HS- + H+ = H2S (log_k 6.994) and HS- = S-2 + H+ (log_k −12.918)',
      kind: 'data' as const,
    },
  ],
} as const

export interface ManganeseSulfideState extends SimulationState {
  reactionQuotient: number
  manganeseSulfide: {
    ph: number
    alpha2: number
    dissolvedManganeseMol: number
    totalSulfideMol: number
    freeSulfideMol: number
    endpointRegime: 'saturated' | 'undersaturated'
    equilibriumSolubilityMolPerL: number
  }
}

export function isManganeseSulfideState(state: SimulationState): state is ManganeseSulfideState {
  return 'manganeseSulfide' in state && typeof state.reactionQuotient === 'number'
}

export function sulfideAlpha2(ph: number) {
  const hydrogen = 10 ** -ph
  const { ka1, ka2 } = manganeseSulfide
  return (ka1 * ka2) / (hydrogen * hydrogen + ka1 * hydrogen + ka1 * ka2)
}

export function createManganeseSulfideSampler({ first, second }: Pick<SimulationParameters, 'first' | 'second'>) {
  const solidIds = { solid: 'manganese-ii-sulfide', manganese: 'manganese-ii-ion', sulfide: 'sulfide' }
  const solidMol = first * 1e-6
  const ph = Math.max(0, Math.min(14, second))
  const alpha2 = sulfideAlpha2(ph)
  const equilibriumSolubilityMolPerL = Math.sqrt(manganeseSulfide.ksp / alpha2)
  const saturated = equilibriumSolubilityMolPerL * manganeseSulfide.volumeL < solidMol
  const endpoint = Math.min(solidMol / manganeseSulfide.volumeL, equilibriumSolubilityMolPerL) * manganeseSulfide.volumeL
  const initial = { [solidIds.solid]: solidMol, [solidIds.manganese]: 0, [solidIds.sulfide]: 0 }
  return (progress: number): ManganeseSulfideState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const extent = fraction * endpoint
    const left = Math.max(0, solidMol - extent)
    return {
      time, fraction, extent, endpoint, initial,
      amounts: { [solidIds.solid]: left, [solidIds.manganese]: extent, [solidIds.sulfide]: extent },
      limitingSpecies: [],
      reactionQuotient: (extent / manganeseSulfide.volumeL) * ((extent * alpha2) / manganeseSulfide.volumeL),
      calculatedAtEquilibrium: time === 1 || endpoint === 0,
      manganeseSulfide: {
        ph,
        alpha2,
        dissolvedManganeseMol: extent,
        totalSulfideMol: extent,
        freeSulfideMol: extent * alpha2,
        endpointRegime: saturated ? 'saturated' : 'undersaturated',
        equilibriumSolubilityMolPerL,
      },
    }
  }
}