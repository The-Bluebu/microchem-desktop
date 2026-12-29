import type { SimulationParameters, SimulationState } from '../model'

/**
 * Silver chloride dissolves in ammonia through the diamminesilver(I) complex.
 * AgCl(s) ⇌ Ag⁺ + Cl⁻            Ksp = 1.6×10⁻¹⁰   (OpenStax Chemistry 2e, Appendix J)
 * Ag⁺ + 2 NH₃ ⇌ [Ag(NH₃)₂]⁺      Kf  = 1.7×10⁷    (OpenStax Chemistry 2e, Appendix K)
 * NH₄⁺ ⇌ NH₃ + H⁺                Ka  = 10⁻⁹·²⁵    (phreeqc.dat, 25 °C)
 * The pH is held at 10.0 by an unmodelled buffer, so only the free-NH₃ fraction of
 * the total ammonia is available for complexation at any ammonia dose.
 */
export const silverAmmonia = {
  volumeL: .01,
  ph: 10,
  ksp: 1.6e-10,
  kf: 1.7e7,
  ka: 10 ** -9.25,
  sources: [
    {
      id: 'openstax-chemistry-2e-appendix-j-silver-chloride',
      title: 'OpenStax Chemistry 2e · Appendix J',
      url: 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products',
      locator: 'Appendix J · Solubility Products · AgCl · Ksp = 1.6×10⁻¹⁰',
      kind: 'data' as const,
    },
    {
      id: 'openstax-chemistry-2e-appendix-k-diamminesilver',
      title: 'OpenStax Chemistry 2e · Appendix K',
      url: 'https://openstax.org/books/chemistry-2e/pages/k-formation-constants-for-complex-ions',
      locator: 'Appendix K · Formation Constants for Complex Ions · Ag⁺ + 2 NH₃ ⇌ [Ag(NH₃)₂]⁺ · Kf = 1.7×10⁷',
      kind: 'data' as const,
    },
    {
      id: 'usgs-phreeqc-v1-ammonium-acid-base',
      title: 'USGS PHREEQC · Attachment B',
      url: 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm',
      locator: 'phreeqc.dat · SOLUTION_SPECIES · NH4+ = NH3 + H+ (log_k −9.25)',
      kind: 'data' as const,
    },
  ],
} as const

export interface SilverAmmoniaState extends SimulationState {
  reactionQuotient: number
  silverAmmonia: {
    ph: number
    alphaNh3: number
    dissolvedSilverChlorideMol: number
    freeSilverMol: number
    complexMol: number
    freeAmmoniaMol: number
    ammoniumMol: number
    totalNitrogenMol: number
    endpointRegime: 'saturated' | 'undersaturated'
    nitrogenResidualMol: number
    silverResidualMol: number
    chlorideResidualMol: number
    equilibriumFreeAmmoniaMolPerL: number
  }
}

export function isSilverAmmoniaState(state: SimulationState): state is SilverAmmoniaState {
  return 'silverAmmonia' in state && typeof state.reactionQuotient === 'number'
}

export function ammoniaFraction(ph: number) {
  const hydrogen = 10 ** -ph
  return silverAmmonia.ka / (hydrogen + silverAmmonia.ka)
}

/** Total nitrogen (mol/L) consumed by the equilibrium at dissolved concentration x. */
function nitrogenDemand(x: number, alpha: number) {
  const freeSilver = silverAmmonia.ksp / x
  const complex = x - freeSilver
  if (complex <= 0) return 0
  const freeAmmonia = Math.sqrt(complex / (silverAmmonia.kf * freeSilver))
  return freeAmmonia / alpha + 2 * complex
}

/** Free NH3 (mol/L) when the solid is used up and the nitrogen dose fixes the pool. */
function solveUndersaturatedAmmonia(dissolved: number, totalNitrogen: number, alpha: number) {
  if (totalNitrogen <= 0) return 0
  if (dissolved <= 0) return alpha * totalNitrogen
  const complexAt = (freeAmmonia: number) => {
    const ratio = silverAmmonia.kf * freeAmmonia * freeAmmonia
    return dissolved * ratio / (1 + ratio)
  }
  const demand = (freeAmmonia: number) => freeAmmonia / alpha + 2 * complexAt(freeAmmonia)
  let low = 0
  let high = Math.max(totalNitrogen, 1e-12)
  for (let iteration = 0; iteration < 90; iteration += 1) {
    const mid = (low + high) / 2
    if (demand(mid) >= totalNitrogen) high = mid
    else low = mid
  }
  return (low + high) / 2
}

export function createSilverAmmoniaSampler({ first, second }: Pick<SimulationParameters, 'first' | 'second'>) {
  const solid = 'silver-chloride'
  const freeSilverId = 'silver-ion'
  const complexId = 'diamminesilver-i'
  const chloride = 'chloride'
  const solidMol = Math.max(0, first) * 1e-6
  const totalNitrogenMol = Math.max(0, second) * 1e-6
  const totalNitrogen = totalNitrogenMol / silverAmmonia.volumeL
  const alpha = ammoniaFraction(silverAmmonia.ph)
  const solidConcentration = solidMol / silverAmmonia.volumeL
  const lower = Math.sqrt(silverAmmonia.ksp)

  let dissolved: number
  let regime: 'saturated' | 'undersaturated'
  let freeSilverConcentration: number
  let freeAmmoniaConcentration: number
  if (solidConcentration <= lower) {
    dissolved = solidConcentration
    regime = 'undersaturated'
    freeAmmoniaConcentration = solveUndersaturatedAmmonia(dissolved, totalNitrogen, alpha)
    const ratio = silverAmmonia.kf * freeAmmoniaConcentration * freeAmmoniaConcentration
    freeSilverConcentration = dissolved / (1 + ratio)
  } else if (nitrogenDemand(solidConcentration, alpha) <= totalNitrogen) {
    dissolved = solidConcentration
    regime = 'undersaturated'
    freeAmmoniaConcentration = solveUndersaturatedAmmonia(dissolved, totalNitrogen, alpha)
    const ratio = silverAmmonia.kf * freeAmmoniaConcentration * freeAmmoniaConcentration
    freeSilverConcentration = dissolved / (1 + ratio)
  } else {
    let low = lower
    let high = solidConcentration
    for (let iteration = 0; iteration < 90; iteration += 1) {
      const mid = (low + high) / 2
      if (nitrogenDemand(mid, alpha) >= totalNitrogen) high = mid
      else low = mid
    }
    dissolved = (low + high) / 2
    regime = 'saturated'
    freeSilverConcentration = silverAmmonia.ksp / dissolved
    const complex = Math.max(0, dissolved - freeSilverConcentration)
    freeAmmoniaConcentration = complex > 0
      ? Math.sqrt(complex / (silverAmmonia.kf * freeSilverConcentration))
      : 0
  }

  const endpoint = dissolved * silverAmmonia.volumeL
  const initial = { [solid]: solidMol, [freeSilverId]: 0, [complexId]: 0, [chloride]: 0, ammonia: totalNitrogenMol }

  return (progress: number): SilverAmmoniaState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const extent = fraction * endpoint
    const dissolvedNow = extent / silverAmmonia.volumeL
    const freeAmmoniaNow = solveUndersaturatedAmmonia(dissolvedNow, totalNitrogen, alpha)
    const complexRatioNow = silverAmmonia.kf * freeAmmoniaNow * freeAmmoniaNow
    const freeSilverConcentrationNow = dissolvedNow / (1 + complexRatioNow)
    const complexConcentrationNow = dissolvedNow - freeSilverConcentrationNow
    const ammoniumConcentrationNow = freeAmmoniaNow * (1 - alpha) / alpha
    const complexMolNow = complexConcentrationNow * silverAmmonia.volumeL
    const freeSilverMolNow = freeSilverConcentrationNow * silverAmmonia.volumeL
    const freeAmmoniaMolNow = freeAmmoniaNow * silverAmmonia.volumeL
    const ammoniumMolNow = ammoniumConcentrationNow * silverAmmonia.volumeL
    const left = Math.max(0, solidMol - extent)
    return {
      time, fraction, extent, endpoint, initial,
      amounts: {
        [solid]: left,
        [complexId]: complexMolNow,
        [chloride]: extent,
        // Ammonia bound in the complex is removed from the free/ammonium pool.
        ammonia: freeAmmoniaMolNow + ammoniumMolNow,
        [freeSilverId]: freeSilverMolNow,
      },
      limitingSpecies: [],
      reactionQuotient: freeSilverConcentrationNow * dissolvedNow,
      calculatedAtEquilibrium: time === 1 || endpoint === 0,
      silverAmmonia: {
        ph: silverAmmonia.ph,
        alphaNh3: alpha,
        dissolvedSilverChlorideMol: extent,
        freeSilverMol: freeSilverMolNow,
        complexMol: complexMolNow,
        freeAmmoniaMol: freeAmmoniaMolNow,
        ammoniumMol: ammoniumMolNow,
        totalNitrogenMol,
        endpointRegime: regime,
        nitrogenResidualMol: (freeAmmoniaMolNow + ammoniumMolNow + 2 * complexMolNow - totalNitrogenMol),
        silverResidualMol: left + complexMolNow + freeSilverMolNow - solidMol,
        chlorideResidualMol: left + extent - solidMol,
        equilibriumFreeAmmoniaMolPerL: freeAmmoniaConcentration,
      },
    }
  }
}
