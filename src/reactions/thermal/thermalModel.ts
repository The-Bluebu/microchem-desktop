export const enthalpySources = [
  {
    title: 'NIST Chemistry WebBook · 一氧化碳',
    locator: 'Gas phase thermochemistry data · ΔfH°gas · CODATA Review',
    url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C630080&Units=SI&Mask=1#Thermo-Gas',
  },
  {
    title: 'NIST Chemistry WebBook · 二氧化碳',
    locator: 'Gas phase thermochemistry data · ΔfH°gas · CODATA Review',
    url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C124389&Units=SI&Mask=1#Thermo-Gas',
  },
  {
    title: 'OpenStax Chemistry 2e · 5.3 Enthalpy',
    locator: 'Hess’s Law · Figure 5.24',
    url: 'https://openstax.org/books/chemistry-2e/pages/5-3-enthalpy',
  },
] as const

export const catalysisSource = {
  title: 'OpenStax Chemistry 2e · 12.7 Catalysis',
  locator: 'Reaction coordinate diagrams · Figure 12.19',
  url: 'https://openstax.org/books/chemistry-2e/pages/12-7-catalysis#CNX_Chem_12_07_CatReCoDig',
}

export const formationData = [
  { id: 'graphite', formula: 'C(s, 石墨)', enthalpy: 0, uncertainty: null },
  { id: 'oxygen', formula: 'O₂(g)', enthalpy: 0, uncertainty: null },
  { id: 'carbonMonoxide', formula: 'CO(g)', enthalpy: -110.53, uncertainty: .17 },
  { id: 'carbonDioxide', formula: 'CO₂(g)', enthalpy: -393.51, uncertainty: .13 },
] as const

type Species = (typeof formationData)[number]['id']
type Composition = Readonly<Partial<Record<Species, number>>>

const hessStates = [
  { graphite: 1, oxygen: 1 },
  { carbonMonoxide: 1, oxygen: .5 },
  { carbonDioxide: 1 },
] as const satisfies readonly Composition[]

export const hessScales = [.5, 1, 2] as const
export type HessScale = (typeof hessScales)[number]
export type HessRoute = 'direct' | 'staged'
export type CatalysisPath = 'uncatalyzed' | 'catalyzed'

export interface ThermalPoint {
  coordinate: number
  energy: number
}

function boundedProgress(progress: number) {
  if (!Number.isFinite(progress)) throw new RangeError('进度必须是有限数。')
  return Math.max(0, Math.min(1, progress))
}

function relativeEnthalpy(composition: Composition) {
  return formationData.reduce((sum, species) => sum + (composition[species.id] ?? 0) * species.enthalpy, 0)
}

function subtractCompositions(first: Composition, second: Composition): Composition {
  return Object.fromEntries(formationData.map(({ id }) => [id, (first[id] ?? 0) - (second[id] ?? 0)]))
}

function coefficientText(coefficient: number) {
  if (coefficient === 1) return ''
  if (coefficient === .5) return '½ '
  if (coefficient === .25) return '¼ '
  return coefficient + ' '
}

function compositionText(composition: Composition, scale: HessScale) {
  return formationData.flatMap(({ id, formula }) => {
    const amount = composition[id] ?? 0
    return amount > 0 ? [coefficientText(scale * amount) + formula] : []
  }).join(' + ')
}

export function makeHessModel(scale: HessScale, reversed: boolean) {
  if (!hessScales.includes(scale)) throw new RangeError('仅支持所列化学计量倍数。')
  const [first, middle, last] = hessStates
  const ordered = reversed ? [last, middle, first] as const : hessStates
  const [start, intermediate, end] = ordered
  const zero = relativeEnthalpy(start)
  const states = ordered.map((composition, index) => ({
    composition,
    label: compositionText(composition, scale),
    coordinate: index / 2,
    energy: (relativeEnthalpy(composition) - zero) * scale,
  }))
  function equation(first: Composition, second: Composition) {
    const reactants = subtractCompositions(first, second)
    const products = subtractCompositions(second, first)
    return {
      text: compositionText(reactants, scale) + ' → ' + compositionText(products, scale),
      delta: (relativeEnthalpy(second) - relativeEnthalpy(first)) * scale,
    }
  }
  return {
    states,
    direct: equation(start, end),
    steps: [equation(start, intermediate), equation(intermediate, end)] as const,
  }
}

export function hessSample(model: ReturnType<typeof makeHessModel>, route: HessRoute, progress: number): ThermalPoint {
  const coordinate = boundedProgress(progress)
  const [start, middle, end] = model.states
  if (route === 'direct') return { coordinate, energy: coordinate * end!.energy }
  const firstLeg = coordinate <= .5
  const before = firstLeg ? start! : middle!
  const after = firstLeg ? middle! : end!
  return { coordinate, energy: before.energy + (after.energy - before.energy) * (coordinate - before.coordinate) * 2 }
}

export const catalysisDefaults = { delta: -40, addedBarrier: 35 } as const

export function makeCatalysisModel(delta: number, addedBarrier: number) {
  if (!Number.isFinite(delta) || delta < -80 || delta > 80 ||
      !Number.isFinite(addedBarrier) || addedBarrier < 15 || addedBarrier > 75) {
    throw new RangeError('反应焓须在 −80 至 80 之间，催化路径附加能垒须在 15 至 75 之间。')
  }
  const uncatalyzed = Math.max(0, delta) + 85
  const catalyzed = Math.max(0, delta) + addedBarrier
  return {
    delta,
    peaks: { uncatalyzed, catalyzed },
    barriers: {
      uncatalyzed: { forward: uncatalyzed, reverse: uncatalyzed - delta },
      catalyzed: { forward: catalyzed, reverse: catalyzed - delta },
    },
  }
}

function smoothstep(position: number) {
  return position * position * (3 - 2 * position)
}

export function catalysisSample(model: ReturnType<typeof makeCatalysisModel>, path: CatalysisPath, progress: number): ThermalPoint {
  const coordinate = boundedProgress(progress)
  const peak = model.peaks[path]
  const energy = coordinate <= .5
    ? peak * smoothstep(coordinate * 2)
    : peak + (model.delta - peak) * smoothstep(coordinate * 2 - 1)
  return { coordinate, energy }
}
