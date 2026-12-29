import { parseFormula, prepareStoichiometry, type EvidenceRef, type ReactionRecord } from '../../core'

export const ironHydroxideSources = {
  textbook: {
    id: 'pep-chem-compulsory-1-iron-hydroxide',
    title: '人教版高中化学必修第一册 · 铁的氢氧化物',
    url: 'https://r3-ndr.ykt.cbern.com.cn/edu_product/esp/assets_document/5cd19072-e40d-4a73-8580-7b7ada5d4005.pkg/pdf.pdf#page=77',
    locator: '第三章第一节，PDF 第 77 页的颜色观察、溶解氧说明与氢氧化亚铁氧化方程式',
    kind: 'textbook',
  },
  study: {
    id: 'lin-1996-iron-hydroxide-oxidation',
    title: 'Lin 等（1996）· 氢氧化亚铁氧化形成 γ-FeOOH',
    url: 'https://doi.org/10.1016/0927-7757(96)03553-4',
    locator: 'Colloids and Surfaces A 113，79–96，摘要中的 Fe(II) 氧化与 γ-FeOOH',
    kind: 'paper',
  },
  solidPhases: {
    id: 'lin-ferrous-hydroxide-unt-report',
    title: '氢氧化亚铁氧化研究报告 · UNT Digital Library',
    url: 'https://digital.library.unt.edu/ark:/67531/metadc1094022/m2/1/high_res_d/5544276.pdf#page=3',
    locator: 'Introduction，PDF 第 3 页关于 Fe₃O₄ 与 α/γ-FeOOH 等已报道固相及条件差异',
    kind: 'paper',
  },
  colour: {
    id: 'rsc-corrosion-particle-colour',
    title: 'RSC · 铁腐蚀体系的固相与颜色',
    url: 'https://doi.org/10.1039/D2CP03470K',
    locator: 'Results and discussion，对照氢氧化物、羟基氧化物与混合固相的颜色',
    kind: 'paper',
  },
} as const satisfies Record<string, EvidenceRef>

export const ironModelId = 'ideal-ferrous-hydroxide-oxidation-v1'
export const ironModelBoundary = '按教材净式计算计量上限，以 Fe(OH)₃(s) 表示理想铁(Ⅲ)产物，水始终过量。可用氧按水相 O₂ 记账。'
export const ironModelLimitations = '真实固相取决于酸度、供氧及共存物种，可包括 α/γ-FeOOH 等羟基氧化物或混合价固相。模型不计算真实结构、颜色、动力学或气液传质。'

export const ironHydroxideEquation = '4 Fe(OH)₂(s) + O₂(aq) + 2 H₂O(l) → 4 Fe(OH)₃(s)'
export const ironHydroxideHalfEquations = [
  'Fe(OH)₂(s) + OH⁻(aq) → Fe(OH)₃(s) + e⁻',
  'O₂(aq) + 2 H₂O(l) + 4 e⁻ → 4 OH⁻(aq)',
] as const

export const ironHydroxideReaction: ReactionRecord = {
  id: 'rx-ideal-iron-ii-hydroxide-oxidation',
  revision: 1,
  titleZh: '氢氧化亚铁氧化',
  aliases: [ironHydroxideEquation, 'Fe(II) 氧化', '氢氧化铁生成'],
  reactants: [
    { speciesId: 'iron-ii-hydroxide', formula: 'Fe(OH)₂', coefficient: 4, phase: 's', nameZh: '氢氧化亚铁' },
    { speciesId: 'oxygen', formula: 'O₂', coefficient: 1, phase: 'aq', nameZh: '溶解氧' },
    { speciesId: 'water', formula: 'H₂O', coefficient: 2, phase: 'l', nameZh: '水', structureId: 'h2o' },
  ],
  products: [
    { speciesId: 'iron-iii-hydroxide', formula: 'Fe(OH)₃', coefficient: 4, phase: 's', nameZh: '理想氢氧化铁' },
  ],
  conditions: [ironModelBoundary],
  modelKind: 'stoichiometry',
  topics: ['redox', 'matter', 'elements'],
  phenomenon: '教材用浅色／灰绿色到红褐色描述固体外观变化。颜色情景依赖，不能从色相确定实际固体组成。',
  limitations: [ironModelLimitations],
  sources: [ironHydroxideSources.textbook, ironHydroxideSources.study, ironHydroxideSources.solidPhases, ironHydroxideSources.colour],
  reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  scope: 'classroom_core',
}

export interface IronInputs {
  ferrousMmol: number
  oxygenMmol: number
}

export const ironBounds = {
  ferrousMmol: { min: 0, max: 8, step: .25 },
  oxygenMmol: { min: 0, max: 3, step: .05 },
} as const

export const defaultIronInputs: IronInputs = { ferrousMmol: 4, oxygenMmol: .75 }
export const excessWaterMmol = 20

const trackedElements = ['Fe', 'H', 'O'] as const
const atomInventory = [...ironHydroxideReaction.reactants, ...ironHydroxideReaction.products]
  .map(({ speciesId, formula }) => ({ speciesId, atoms: parseFormula(formula).atoms }))

function countAtoms(amounts: Readonly<Record<string, number>>) {
  const totals = { Fe: 0, H: 0, O: 0 }
  for (const { atoms, speciesId } of atomInventory) {
    for (const element of trackedElements) {
      totals[element] += (atoms[element] ?? 0) * (amounts[speciesId] ?? 0)
    }
  }
  return totals
}

export function createIronHydroxideModel(inputs: IronInputs) {
  for (const key of ['ferrousMmol', 'oxygenMmol'] as const) {
    const value = inputs[key]
    if (!Number.isFinite(value) || value < ironBounds[key].min || value > ironBounds[key].max) {
      throw new RangeError('铁(Ⅱ)或氧的初始量超出模型范围。')
    }
  }

  const { ferrousMmol: initialIron, oxygenMmol: initialOxygen } = inputs
  const inventory = { 'iron-ii-hydroxide': initialIron, oxygen: initialOxygen, water: excessWaterMmol }
  const initialAtoms = countAtoms(inventory)
  const stoichiometry = prepareStoichiometry(ironHydroxideReaction, inventory)

  function at(progress: number) {
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
      throw new RangeError('播放进度应为 0%–100%。')
    }
    const sample = stoichiometry.sample(progress * stoichiometry.maxExtent)
    const ferrousMmol = sample.amounts['iron-ii-hydroxide']!
    const ferricMmol = sample.amounts['iron-iii-hydroxide']!
    const oxygenMmol = sample.amounts.oxygen!
    const waterMmol = sample.amounts.water!
    const electronsLostMmol = ferricMmol
    const electronsGainedMmol = 4 * (initialOxygen - oxygenMmol)
    const remainingAtoms = countAtoms(sample.amounts)
    const atomResiduals = Object.fromEntries(trackedElements.map((element) =>
      [element, remainingAtoms[element] - initialAtoms[element]] as const))
    return {
      extentMmol: sample.extent,
      ferrousMmol, ferricMmol, oxygenMmol, waterMmol,
      oxygenConsumedMmol: initialOxygen - oxygenMmol,
      waterConsumedMmol: excessWaterMmol - waterMmol,
      ferricFraction: initialIron > 0 ? ferricMmol / initialIron : 0,
      electronsLostMmol, electronsGainedMmol, atomResiduals,
    }
  }
  return {
    extentMaxMmol: stoichiometry.maxExtent,
    limitingSpecies: stoichiometry.limitingSpecies,
    at,
  }
}

export type IronHydroxidePoint = ReturnType<ReturnType<typeof createIronHydroxideModel>['at']>
