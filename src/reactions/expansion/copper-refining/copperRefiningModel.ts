import type { EvidenceRef } from '../../core'

export const copperRefiningModelId = 'ideal-copper-refining-ledger-v1'
export const copperRefiningBoundary = '假定阳极 Cu 和 Fe 按相同的已处理比例溶出。Ag 按该比例从阳极基体释放并以金属银计入阳极泥，阴极电荷只对应 Cu²⁺ 沉积。'
export const copperRefiningLimit = '这是给定分配规则下的电子与物料账目。实际杂质去向受电极状态和水相组成影响，银还可作为含银化合物进入阳极泥。本模型未求副反应、极化、实际纯度或任何操作条件。'

export const copperRefiningSources = [
  {
    id: 'chemprime-17-5-copper-refining',
    title: 'ChemPRIME · 17.5 Refining of Copper',
    url: 'https://chem.libretexts.org/Bookshelves/General_Chemistry/ChemPRIME_(Moore_et_al.)/17%3A_Electrochemical_Cells/17.05%3A_Refining_of_Copper',
    locator: '阳极、阴极式及 Fe²⁺ 留在水相、Ag 进入阳极泥的教材说明',
    kind: 'textbook',
  },
  {
    id: 'bccampus-copper-electrorefining',
    title: 'BCcampus · Hydrometallurgy · Electrorefining',
    url: 'https://pressbooks.bccampus.ca/hydrometallurgy/chapter/electrorefining-23/',
    locator: '杂质去向段中 Fe 进入水相与 Ag 的溶出、含银固相讨论',
    kind: 'textbook',
  },
] as const satisfies readonly EvidenceRef[]

export const copperRefiningEquations = {
  copperAnode: 'Cu(s) → Cu²⁺(aq) + 2 e⁻',
  ironAnode: 'Fe(s) → Fe²⁺(aq) + 2 e⁻',
  copperCathode: 'Cu²⁺(aq) + 2 e⁻ → Cu(s)',
} as const

export const copperControls = {
  copperAnode: { label: '阳极铜初始量', unit: 'mmol', min: 1, max: 8, step: .25 },
  ironAnode: { label: '阳极铁杂质初始量', unit: 'mmol', min: 0, max: 2, step: .25 },
  silverAnode: { label: '阳极银杂质初始量', unit: 'mmol', min: 0, max: 2, step: .25 },
  copperSolution: { label: '水相 Cu²⁺ 初始量', unit: 'mmol', min: .25, max: 6, step: .25 },
  electronBudget: { label: '目标电子通过量', unit: 'mmol e⁻', min: 0, max: 24, step: .5 },
} as const

export type CopperInputKey = keyof typeof copperControls
export type CopperRefiningInputs = Record<CopperInputKey, number>
export const copperInputKeys = Object.keys(copperControls) as CopperInputKey[]

export const defaultCopperInputs: Readonly<CopperRefiningInputs> = {
  copperAnode: 4, ironAnode: 1, silverAnode: .5, copperSolution: 2, electronBudget: 10,
}

export const copperLimitLabels = {
  budget: '达到设定电子量',
  reactiveAnode: '模型阳极的铜和铁已处理完',
  copperBath: '模型水相的可用 Cu²⁺ 已耗尽',
} as const

export function makeCopperRefiningModel(input: CopperRefiningInputs) {
  const starting = { ...input }
  for (const key of copperInputKeys) {
    const rule = copperControls[key]
    if (!Number.isFinite(starting[key]) || starting[key] < rule.min || starting[key] > rule.max) {
      throw new RangeError(rule.label + '超出虚拟模型范围。')
    }
  }
  const { copperAnode, ironAnode, silverAnode, copperSolution, electronBudget } = starting
  const anodeChargeCapacity = 2 * (copperAnode + ironAnode)
  // Per unit of Fe oxidation, one Cu²⁺ is drawn from the existing solution.
  const bathChargeCapacity = ironAnode > 0 ? (copperSolution / ironAnode) * anodeChargeCapacity : Infinity
  const limits = { budget: electronBudget, reactiveAnode: anodeChargeCapacity, copperBath: bathChargeCapacity }
  const maximumElectronMmol = Math.min(...Object.values(limits))
  const limiting = (Object.keys(limits) as (keyof typeof limits)[]).filter((kind) =>
    Math.abs(limits[kind] - maximumElectronMmol) < 1e-10)

  function at(progress: number) {
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
      throw new RangeError('播放进度须在 0%–100%。')
    }
    const totalElectronMmol = progress * maximumElectronMmol
    const anodeFraction = totalElectronMmol / anodeChargeCapacity
    const dissolvedCopperMmol = anodeFraction * copperAnode
    const dissolvedIronMmol = anodeFraction * ironAnode
    const silverSludgeMmol = anodeFraction * silverAnode
    const copperCathodeMmol = totalElectronMmol / 2
    const copperSolutionMmol = Math.max(0, copperSolution + dissolvedCopperMmol - copperCathodeMmol)
    const remainingAnodeCopperMmol = copperAnode - dissolvedCopperMmol
    const remainingAnodeIronMmol = ironAnode - dissolvedIronMmol
    const remainingAnodeSilverMmol = silverAnode - silverSludgeMmol
    const copperElectronsMmol = 2 * dissolvedCopperMmol
    const ironElectronsMmol = 2 * dissolvedIronMmol
    const electronsAnodeMmol = copperElectronsMmol + ironElectronsMmol
    const electronsCathodeMmol = 2 * copperCathodeMmol
    return {
      totalElectronMmol, anodeFraction,
      dissolvedCopperMmol, dissolvedIronMmol, silverSludgeMmol, copperCathodeMmol, copperSolutionMmol,
      remainingAnodeCopperMmol, remainingAnodeIronMmol, remainingAnodeSilverMmol,
      copperElectronsMmol, ironElectronsMmol, electronsAnodeMmol, electronsCathodeMmol,
      copperResidualMmol: remainingAnodeCopperMmol + copperSolutionMmol + copperCathodeMmol - (copperAnode + copperSolution),
      ironResidualMmol: remainingAnodeIronMmol + dissolvedIronMmol - ironAnode,
      silverResidualMmol: remainingAnodeSilverMmol + silverSludgeMmol - silverAnode,
      electronResidualMmol: electronsAnodeMmol - electronsCathodeMmol,
      solutionTrackedChargeResidual: 2 * (copperSolutionMmol + dissolvedIronMmol - copperSolution),
    }
  }

  return { at, maximumElectronMmol, limiting }
}

export type CopperRefiningModel = ReturnType<typeof makeCopperRefiningModel>
export type CopperRefiningPoint = ReturnType<CopperRefiningModel['at']>

const csvQuantities = [
  ['阳极铜溶出（mmol）', 'dissolvedCopperMmol'],
  ['阳极铜剩余（mmol）', 'remainingAnodeCopperMmol'],
  ['水相 Cu²⁺（mmol）', 'copperSolutionMmol'],
  ['阴极铜净增（mmol）', 'copperCathodeMmol'],
  ['水相 Fe²⁺（mmol）', 'dissolvedIronMmol'],
  ['阳极铁剩余（mmol）', 'remainingAnodeIronMmol'],
  ['阳极泥中银（mmol）', 'silverSludgeMmol'],
  ['阳极银剩余（mmol）', 'remainingAnodeSilverMmol'],
  ['阳极 Cu 失电子（mmol e⁻）', 'copperElectronsMmol'],
  ['阳极 Fe 失电子（mmol e⁻）', 'ironElectronsMmol'],
  ['阳极失电子合计（mmol e⁻）', 'electronsAnodeMmol'],
  ['阴极得电子（mmol e⁻）', 'electronsCathodeMmol'],
  ['Cu 账目余差（mmol）', 'copperResidualMmol'],
  ['Fe 账目余差（mmol）', 'ironResidualMmol'],
  ['Ag 账目余差（mmol）', 'silverResidualMmol'],
  ['电子余差（mmol e⁻）', 'electronResidualMmol'],
  ['跟踪水相电荷余差（mmol 单位电荷）', 'solutionTrackedChargeResidual'],
] as const

export function copperRefiningCsv(model: CopperRefiningModel, inputs: CopperRefiningInputs) {
  const fields = [
    '模型', '参考来源', '来源定位', '模型边界', '模型限制',
    ...copperInputKeys.map((key) => copperControls[key].label + '（' + copperControls[key].unit + '）'),
    '读图进度（%）', '电子通过量（mmol e⁻）', ...csvQuantities.map(([label]) => label),
  ]
  const metadata = [
    copperRefiningModelId, copperRefiningSources.map(({ url }) => url).join(' | '),
    copperRefiningSources.map(({ locator }) => locator).join(' | '), copperRefiningBoundary, copperRefiningLimit,
    ...copperInputKeys.map((key) => inputs[key]),
  ]
  const rows = Array.from({ length: 101 }, (_, index) => {
    const sample = model.at(index / 100)
    return [...metadata, index, sample.totalElectronMmol, ...csvQuantities.map(([, key]) => sample[key])]
  })
  return '\uFEFF' + [fields, ...rows].map((row) => row.map((cell) =>
    typeof cell === 'number' ? String(cell) : '"' + cell.replaceAll('"', '""') + '"',
  ).join(',')).join('\r\n')
}
