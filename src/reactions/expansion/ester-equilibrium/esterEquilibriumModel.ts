import type { ComputedChart } from '../../charts/chartData'

export const esterSpecies = [
  ['aceticAcid', '乙酸 CH₃COOH'], ['ethanol', '乙醇 CH₃CH₂OH'],
  ['ester', '乙酸乙酯 CH₃COOCH₂CH₃'], ['water', '水 H₂O'],
] as const
type Species = (typeof esterSpecies)[number][0]
type Inventory = Record<Species, number>
export type Perturbation = 'ethanol' | 'water'
export type EsterInput = Inventory & { logK: number; increase: number }

const amount = { min: 0.25, max: 12, step: 0.25 }
export const esterControls = {
  aceticAcid: { ...amount, initial: 3, label: '起始乙酸模型量' },
  ethanol: { ...amount, initial: 3, label: '起始乙醇模型量' },
  ester: { ...amount, initial: 1, label: '起始乙酸乙酯模型量' },
  water: { ...amount, initial: 1, label: '起始水模型量' },
  logK: { min: -2, max: 2, step: 0.1, initial: 0, label: '假设平衡常数 log₁₀ K' },
  increase: { min: 0, max: 8, step: 0.25, initial: 4, label: '加入的模型量' },
} satisfies Record<keyof EsterInput, { min: number; max: number; step: number; initial: number; label: string }>
export const esterInputs = Object.keys(esterControls) as Array<keyof EsterInput>
export const defaultEsterInput: EsterInput = { aceticAcid: 3, ethanol: 3, ester: 1, water: 1, logK: 0, increase: 4 }

export const esterEquation = 'CH₃COOH + CH₃CH₂OH ⇌ CH₃COOCH₂CH₃ + H₂O'
export const esterSource = {
  title: 'OpenStax Chemistry 2e §20.3',
  locator: 'Esters 小节，乙酸与乙醇生成乙酸乙酯的结构反应图',
  url: 'https://openstax.org/books/chemistry-2e/pages/20-3-aldehydes-ketones-carboxylic-acids-and-esters',
}
export const esterBoundary = '单一均相理想液体的可逆净式。活度取摩尔分数，反应前后分子计量总数相同，摩尔分数分母在 Q 中约去。K 是教学输入。相分离、非理想性、速率和催化机理均不进入计算。'

function advance(start: Inventory, extent: number): Inventory {
  return { aceticAcid: start.aceticAcid - extent, ethanol: start.ethanol - extent,
    ester: start.ester + extent, water: start.water + extent }
}

export function logReactionQuotient({ aceticAcid, ethanol, ester, water }: Inventory) {
  return Math.log10(ester) + Math.log10(water) - Math.log10(aceticAcid) - Math.log10(ethanol)
}

function elements({ aceticAcid, ethanol, ester, water }: Inventory) {
  return { carbon: 2 * aceticAcid + 2 * ethanol + 4 * ester,
    hydrogen: 4 * aceticAcid + 6 * ethanol + 8 * ester + 2 * water,
    oxygen: 2 * aceticAcid + ethanol + 2 * ester + water }
}

export function solveEsterEquilibrium(start: Inventory, logK: number) {
  let lower = -Math.min(start.ester, start.water)
  let upper = Math.min(start.aceticAcid, start.ethanol)
  // Inside the amount bounds log Q strictly increases as products increase and reactants decrease.
  for (let iteration = 0; iteration < 64; iteration++) {
    const midpoint = (lower + upper) / 2
    if (logReactionQuotient(advance(start, midpoint)) > logK) upper = midpoint
    else lower = midpoint
  }
  const extent = (lower + upper) / 2
  const amounts = advance(start, extent)
  const before = elements(start)
  const after = elements(amounts)
  return { extent, amounts, logResidual: logReactionQuotient(amounts) - logK,
    conservation: { carbon: after.carbon - before.carbon, hydrogen: after.hydrogen - before.hydrogen,
      oxygen: after.oxygen - before.oxygen } }
}

export function compareEsterEquilibrium(input: EsterInput, variable: Perturbation) {
  const { logK, increase, ...inventory } = input
  const baseline = solveEsterEquilibrium(inventory, logK)
  const mixed = { ...baseline.amounts, [variable]: baseline.amounts[variable] + increase }
  const shifted = solveEsterEquilibrium(mixed, logK)
  return { baseline, mixed, shifted, mixedLogRatio: logReactionQuotient(mixed) - logK }
}

export function makeEsterScan(input: EsterInput, variable: Perturbation) {
  const { logK, increase, ...inventory } = input
  const { max, step } = esterControls.increase
  const grid = Array.from({ length: max / step + 1 }, (_, index) => index * step)
  const additions = [...new Set([...grid, increase])].sort((first, second) => first - second)
  const baseline = solveEsterEquilibrium(inventory, logK)
  const points = additions.map((x) => {
    const mixed = { ...baseline.amounts, [variable]: baseline.amounts[variable] + x }
    const after = solveEsterEquilibrium(mixed, logK)
    return { x, values: [baseline.amounts.ester, after.amounts.ester],
      diagnostics: [logReactionQuotient(mixed) - logK, after.extent, after.logResidual,
        after.amounts.aceticAcid, after.amounts.ethanol, after.amounts.water,
        after.conservation.carbon, after.conservation.hydrogen, after.conservation.oxygen] }
  })
  return {
    points,
    preset: {
      title: '酯化平衡扰动扫描', version: 'ethyl-acetate-ideal-equilibrium-v1',
      x: { label: variable === 'ethanol' ? '加入乙醇的模型量' : '加入水的模型量' },
      y: { label: '乙酸乙酯平衡模型量' },
      series: [{ label: '扰动前的平衡' }, { label: '加入后重新达到平衡' }],
      diagnostics: [{ label: '混合即刻 log₁₀(Q/K)' }, { label: '扰动后正向反应进度' },
        { label: '新平衡 log₁₀(Q/K)' }, { label: '新平衡乙酸' }, { label: '新平衡乙醇' },
        { label: '新平衡水' }, { label: 'C 物料余差' }, { label: 'H 物料余差' }, { label: 'O 物料余差' }],
      assumptions: esterBoundary,
      parameters: esterInputs.map((id) => ({ id, ...esterControls[id] })),
      source: esterSource,
    },
    parameters: { ...inventory, logK, increase },
    yRange: [0, Math.max(...points.map(({ values }) => Math.max(...values))) * 1.1],
  } satisfies Pick<ComputedChart, 'parameters' | 'points' | 'preset' | 'yRange'>
}
