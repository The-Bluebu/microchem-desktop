import type { SimulationParameters, SimulationState } from '../model'

/**
 * Magnesium hydroxide dissolves in ammonium chloride because NH4+ removes the
 * hydroxide released by the solid:
 *   Mg(OH)2(s) ⇌ Mg²⁺ + 2 OH⁻            Ksp = 8.9×10⁻¹²   (OpenStax Chemistry 2e, Appendix J)
 *   NH3 + H2O ⇌ NH4⁺ + OH⁻               Kb  = 1.8×10⁻⁵    (OpenStax Chemistry 2e, Appendix I)
 * The net reaction Mg(OH)2(s) + 2 NH4⁺ ⇌ Mg²⁺ + 2 NH3 + 2 H2O has
 * K = Ksp / Kb² ≈ 2.7×10⁻² at 25 °C.
 *
 * The model keeps a fixed 10 mL virtual volume, treats NH4Cl as a fully
 * dissociated source of NH4+ and Cl-, and solves the charge balance
 *   2[Mg²⁺] + [NH4⁺] + [H⁺] = [Cl⁻] + [OH⁻]
 * for pH at every frame. When solid remains, [Mg²⁺] is pinned by Ksp; when the
 * solid is used up, [Mg²⁺] is set by the initial solid amount.
 */
export const magnesiumHydroxideAmmonium = {
  volumeL: .01,
  ksp: 8.9e-12,
  kb: 1.8e-5,
  kw: 1e-14,
  sources: [
    {
      id: 'openstax-chemistry-2e-appendix-j-magnesium-hydroxide',
      title: 'OpenStax Chemistry 2e · Appendix J',
      url: 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products',
      locator: 'Appendix J · Solubility Products · Mg(OH)₂ · Ksp = 8.9×10⁻¹²',
      kind: 'data' as const,
    },
    {
      id: 'openstax-chemistry-2e-appendix-i-ammonia',
      title: 'OpenStax Chemistry 2e · Appendix I',
      url: 'https://openstax.org/books/chemistry-2e/pages/i-ionization-constants-of-weak-bases',
      locator: 'Appendix I · Ionization Constants of Weak Bases · ammonia · Kb = 1.8 × 10⁻⁵（25 °C）',
      kind: 'data' as const,
    },
  ],
} as const

const ka = magnesiumHydroxideAmmonium.kw / magnesiumHydroxideAmmonium.kb

export interface MagnesiumHydroxideAmmoniumState extends SimulationState {
  reactionQuotient: number
  magnesiumHydroxideAmmonium: {
    ph: number
    chlorideMol: number
    ammoniumMol: number
    ammoniaMol: number
    dissolvedMagnesiumMol: number
    freeMagnesiumMolPerL: number
    endpointRegime: 'saturated' | 'undersaturated'
    saturationSolubilityMolPerL: number
    chargeResidual: number
    magnesiumResidual: number
    nitrogenResidual: number
  }
}

export function isMagnesiumHydroxideAmmoniumState(state: SimulationState): state is MagnesiumHydroxideAmmoniumState {
  return 'magnesiumHydroxideAmmonium' in state && typeof state.reactionQuotient === 'number'
}

export function ammoniumFraction(ph: number) {
  const hydrogen = 10 ** -ph
  return hydrogen / (hydrogen + ka)
}

/** Charge balance residual, decreasing in pH; zero at the equilibrium pH. */
function chargeResidual(ph: number, magnesium: number, chloride: number) {
  const hydrogen = 10 ** -ph
  const hydroxide = magnesiumHydroxideAmmonium.kw / hydrogen
  return 2 * magnesium + chloride * ammoniumFraction(ph) + hydrogen - chloride - hydroxide
}

function solvePh(magnesium: number, chloride: number) {
  let low = 0
  let high = 14
  for (let iteration = 0; iteration < 90; iteration += 1) {
    const mid = (low + high) / 2
    if (chargeResidual(mid, magnesium, chloride) > 0) low = mid
    else high = mid
  }
  return (low + high) / 2
}

/** pH when the solution is saturated and solid Mg(OH)2 is still present. */
function saturationPh(chloride: number) {
  const { ksp, kw } = magnesiumHydroxideAmmonium
  let low = 0
  let high = 14
  for (let iteration = 0; iteration < 90; iteration += 1) {
    const mid = (low + high) / 2
    const hydroxide = kw / 10 ** -mid
    const magnesium = ksp / (hydroxide * hydroxide)
    if (chargeResidual(mid, magnesium, chloride) > 0) low = mid
    else high = mid
  }
  return (low + high) / 2
}

export function createMagnesiumHydroxideAmmoniumSampler({ first, second }: Pick<SimulationParameters, 'first' | 'second'>) {
  const solidId = 'magnesium-hydroxide'
  const magnesiumId = 'magnesium-ion'
  const ammoniumId = 'ammonium'
  const ammoniaId = 'ammonia'
  const chlorideId = 'chloride'
  const { volumeL, ksp, kw } = magnesiumHydroxideAmmonium
  const solidMol = Math.max(0, first) * 1e-6
  const chlorideMol = Math.max(0, second) * 1e-6
  const chloride = chlorideMol / volumeL

  const phSaturated = saturationPh(chloride)
  const hydroxideSaturated = kw / 10 ** -phSaturated
  const saturationSolubilityMolPerL = ksp / (hydroxideSaturated * hydroxideSaturated)
  const saturationMol = saturationSolubilityMolPerL * volumeL
  const endpoint = Math.min(saturationMol, solidMol)
  const regime: 'saturated' | 'undersaturated' = saturationMol < solidMol ? 'saturated' : 'undersaturated'
  const initial = { [solidId]: solidMol, [magnesiumId]: 0, [ammoniumId]: chlorideMol, [ammoniaId]: 0, [chlorideId]: chlorideMol }

  return (progress: number): MagnesiumHydroxideAmmoniumState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const extent = fraction * endpoint
    const magnesium = extent / volumeL
    const ph = solvePh(magnesium, chloride)
    const hydrogen = 10 ** -ph
    const hydroxide = kw / hydrogen
    const alpha = ammoniumFraction(ph)
    const ammoniumMol = chlorideMol * alpha
    const ammoniaMol = chlorideMol * (1 - alpha)
    const left = Math.max(0, solidMol - extent)
    const charge = 2 * magnesium + chloride * alpha + hydrogen - chloride - hydroxide
    return {
      time, fraction, extent, endpoint, initial,
      amounts: {
        [solidId]: left,
        [magnesiumId]: extent,
        [ammoniumId]: ammoniumMol,
        [ammoniaId]: ammoniaMol,
        [chlorideId]: chlorideMol,
      },
      limitingSpecies: [],
      reactionQuotient: magnesium * hydroxide * hydroxide,
      calculatedAtEquilibrium: time === 1 || endpoint === 0,
      magnesiumHydroxideAmmonium: {
        ph,
        chlorideMol,
        ammoniumMol,
        ammoniaMol,
        dissolvedMagnesiumMol: extent,
        freeMagnesiumMolPerL: magnesium,
        endpointRegime: regime,
        saturationSolubilityMolPerL,
        chargeResidual: charge,
        magnesiumResidual: left + extent - solidMol,
        nitrogenResidual: ammoniumMol + ammoniaMol - chlorideMol,
      },
    }
  }
}