import { parseEquation, parseFormula, prepareStoichiometry } from '../../core'

export const oxidationKeys = ['ethanol', 'oxygen'] as const
export const oxidationControls = {
  ethanol: { label: '起始乙醇', min: 0, max: 12, step: .25 },
  oxygen: { label: '起始 O₂ 当量', min: 0, max: 12, step: .25 },
} as const
export type OxidationInputs = Record<(typeof oxidationKeys)[number], number>
export const defaultOxidation: OxidationInputs = { ethanol: 4, oxygen: 3 }
export const oxidationRoutes = ['aldehyde', 'acid'] as const
export const trackedCarbons = ['C1', 'C2'] as const
export const oxidationPredictions = ['none', 'aldehyde', 'acid', 'neither'] as const
export type OxidationRoute = (typeof oxidationRoutes)[number]
export type TrackedCarbon = (typeof trackedCarbons)[number]
export type OxidationPrediction = (typeof oxidationPredictions)[number]

export const oxidationStages = [
  { formula: '2 C₂H₆O + O₂ → 2 C₂H₄O + 2 H₂O', structure: 'CH₃CH₂OH → CH₃CHO' },
  { formula: '2 C₂H₄O + O₂ → 2 C₂H₄O₂', structure: 'CH₃CHO → CH₃COOH' },
] as const

export const oxidationSources = [
  {
    title: 'OpenStax Chemistry 2e §20.3',
    locator: 'Aldehydes and Ketones 小节的乙醛结构图及有机氧化数定义',
    url: 'https://openstax.org/books/chemistry-2e/pages/20-3-aldehydes-ketones-carboxylic-acids-and-esters',
  },
  {
    title: 'OpenStax Organic Chemistry §17.7',
    locator: 'Oxidation of Alcohols 开头关于伯醇生成醛与羧酸的讨论',
    url: 'https://openstax.org/books/organic-chemistry/pages/17-7-oxidation-of-alcohols',
  },
  {
    title: 'OpenStax Organic Chemistry §19.3',
    locator: 'Oxidation of Aldehydes and Ketones 小节的醛至羧酸净转化及水合物讨论',
    url: 'https://openstax.org/books/organic-chemistry/pages/19-3-oxidation-of-aldehydes-and-ketones',
  },
] as const

export const oxidationBoundary = '两条净式把氧化剂统一为 O₂ 当量，用于原子与形式电子的等效计量。观察进度是理想物料账目的播放位置。路线由用户指定，供氧量本身不能推断真实选择性。模型省略催化、介质、速率、中间体、并行反应和氧同位素归属。'

const species = {
  ethanol: { formula: 'C₂H₆O', label: '乙醇 CH₃CH₂OH' },
  ethanal: { formula: 'C₂H₄O', label: '乙醛 CH₃CHO' },
  acid: { formula: 'C₂H₄O₂', label: '乙酸 CH₃COOH' },
  oxygen: { formula: 'O₂', label: 'O₂ 当量' },
  water: { formula: 'H₂O', label: '水 H₂O' },
} as const
export const oxidationSpecies = species
type SpeciesId = keyof typeof species
type Inventory = Record<SpeciesId, number>

const elements = ['C', 'H', 'O'] as const
const speciesIds = Object.keys(species) as SpeciesId[]
const compositions = new Map(speciesIds.map((key) => [key, parseFormula(species[key].formula).atoms] as const))
const idsByFormula = new Map<string, SpeciesId>(speciesIds.map((id) => [species[id].formula, id]))

function identifyEquation(expression: string) {
  const parsed = parseEquation(expression)
  const identify = (term: (typeof parsed.reactants)[number]) => {
    const speciesId = idsByFormula.get(term.formula)
    if (!speciesId) throw new Error('乙醇氧化账目缺少物种：' + term.formula)
    return { ...term, speciesId }
  }
  return { reactants: parsed.reactants.map(identify), products: parsed.products.map(identify) }
}

export const oxidationReactions = [identifyEquation(oxidationStages[0].formula),
  identifyEquation(oxidationStages[1].formula)] as const

export const carbonStructures = {
  ethanol: { name: '乙醇', description: 'C1—C2—OH', bonds: { C1: [3, 0], C2: [2, 1] } },
  ethanal: { name: '乙醛', description: 'C1—C2(=O)—H', bonds: { C1: [3, 0], C2: [1, 2] } },
  acid: { name: '乙酸', description: 'C1—C2(=O)—OH', bonds: { C1: [3, 0], C2: [0, 3] } },
} as const
export type StructureId = keyof typeof carbonStructures

export function describeCarbon(structure: StructureId, carbon: TrackedCarbon) {
  const [hydrogenBonds, oxygenBondOrder] = carbonStructures[structure].bonds[carbon]
  return { hydrogenBonds, oxygenBondOrder, oxidation: oxygenBondOrder - hydrogenBonds }
}

export function planOxidation(input: OxidationInputs, route: OxidationRoute) {
  for (const key of oxidationKeys) {
    const { min, max, label } = oxidationControls[key]
    if (!(input[key] >= min && input[key] <= max)) throw new RangeError(label + '超出模型范围。')
  }
  if (!oxidationRoutes.includes(route)) throw new RangeError('未知的乙醇氧化路线。')

  const initial: Inventory = { ...input, ethanal: 0, acid: 0, water: 0 }
  const first = prepareStoichiometry(oxidationReactions[0], { ethanol: initial.ethanol, oxygen: initial.oxygen })
  const afterFirst = first.sample(first.maxExtent).amounts
  const second = prepareStoichiometry(oxidationReactions[1], { ethanal: afterFirst.ethanal!, oxygen: afterFirst.oxygen! })
  const firstEnd = route === 'aldehyde' ? 1 : 0.5

  return {
    firstEnd,
    at(progress: number) {
      if (!(progress >= 0 && progress <= 1)) throw new RangeError('模型进度须在 0% 至 100%。')
      const firstExtent = first.maxExtent * Math.min(progress / firstEnd, 1)
      const firstSample = first.sample(firstExtent).amounts
      const secondExtent = route === 'acid' ? second.maxExtent * Math.max(0, (progress - firstEnd) / (1 - firstEnd)) : 0
      const secondSample = second.sample(secondExtent).amounts
      const amounts: Inventory = {
        ethanol: firstSample.ethanol!, water: firstSample.water!, acid: secondSample.acid!,
        ethanal: progress > firstEnd ? secondSample.ethanal! : firstSample.ethanal!,
        oxygen: progress > firstEnd ? secondSample.oxygen! : firstSample.oxygen!,
      }
      const residual = { C: 0, H: 0, O: 0 }
      for (const id of speciesIds) {
        const atoms = compositions.get(id)!
        const delta = amounts[id] - initial[id]
        for (const element of elements) residual[element] += delta * (atoms[element] ?? 0)
      }
      return { amounts, residual, lostElectrons: 4 * (firstExtent + secondExtent), gainedElectrons: 4 * (initial.oxygen - amounts.oxygen) }
    },
  }
}
