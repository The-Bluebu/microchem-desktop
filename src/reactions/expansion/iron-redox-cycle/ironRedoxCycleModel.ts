import { z } from 'zod'
import { parseFormula, prepareStoichiometry, type ReactionRecord } from '../../core'
import { reviewedElectrochemicalSeries } from '../../data/reviewed-electrochemical-series'
import { equationText } from '../../ui/equationText'

function reviewedReaction(id: string): ReactionRecord {
  const record = reviewedElectrochemicalSeries.find((item) => item.id === id)
  if (!record || record.reviewState?.evidence !== 'source-reviewed') throw new Error('铁离子转化的来源净式未登记。')
  return record
}

export const ironRedoxCycleId = 'ironRedoxCycle'
export const ironCycleOrders = ['oxidation-first', 'reduction-first'] as const
export const ironCycleOrderLabels = { 'oxidation-first': '先氧化，再还原', 'reduction-first': '先还原，再氧化' } as const
export const ironCycleControls = {
  ferrous: { title: '初始 Fe²⁺', min: 0, max: 12, step: .5 },
  ferric: { title: '初始 Fe³⁺', min: 0, max: 12, step: .5 },
  permanganate: { title: '氧化段 MnO₄⁻', min: 0, max: 3, step: .1 },
  proton: { title: '氧化段可用 H⁺ 当量', min: 0, max: 24, step: .4 },
  iodide: { title: '还原段 I⁻', min: 0, max: 12, step: .5 },
} as const
export const ironCycleControlKeys = ['ferrous', 'ferric', 'permanganate', 'proton', 'iodide'] as const

function quantity({ min, max }: { min: number; max: number }) {
  return z.number().finite().min(min).max(max)
}
export const ironRedoxCycleCheckpoint = z.strictObject({
  order: z.enum(ironCycleOrders),
  ferrous: quantity(ironCycleControls.ferrous),
  ferric: quantity(ironCycleControls.ferric),
  permanganate: quantity(ironCycleControls.permanganate),
  proton: quantity(ironCycleControls.proton),
  iodide: quantity(ironCycleControls.iodide),
})
export type IronCycleSettings = z.infer<typeof ironRedoxCycleCheckpoint>
type StageId = 'oxidation' | 'reduction'
type IronInventory = Pick<IronCycleSettings, 'ferrous' | 'ferric'>

export const defaultIronCycle: Readonly<IronCycleSettings> = {
  order: 'oxidation-first', ferrous: 6, ferric: 2, permanganate: 1, proton: 6.4, iodide: 3,
}

export const ironCycleBoundary = '两段分别按指定净式核算计量上限。中点只交接上一段的 Fe²⁺ 与 Fe³⁺ 数值；每段的其余物种保留在自身账内。' +
  '虚拟交接不代表可实验分离铁离子，也不描述试剂混合。H⁺ 为氧化净式的可用酸当量，不能由它推定 pH 或其他锰产物。' +
  '还原段按题设采用 I₂(aq)；碘的三碘离子平衡、铁的水解配位、活度、动力学及真实产率未建模。' +
  '总账覆盖两段明确列出的原子数和形式电荷；H₂O 仅计净生成量，省略溶剂背景和旁观离子。'

const stages = {
  oxidation: {
    title: '二价铁氧化',
    reaction: reviewedReaction('rx-reviewed-permanganate-iron-ii-acid'),
    supplies: ['permanganate', 'proton'],
    nonIron: ['permanganate', 'proton', 'manganese-ii-ion', 'water'],
    donor: ['ferrous', 1],
    acceptor: ['permanganate', 5],
  },
  reduction: {
    title: '三价铁还原',
    reaction: reviewedReaction('rx-reviewed-iron-iii-iodide-water'),
    supplies: ['iodide'],
    nonIron: ['iodide', 'iodine'],
    donor: ['iodide', 1],
    acceptor: ['ferric', 1],
  },
} as const
export const ironCycleStages = stages
const atoms = ['Fe', 'Mn', 'H', 'O', 'I'] as const
const nonIronIds = [...stages.oxidation.nonIron, ...stages.reduction.nonIron] as const
const terms = [...Object.values(stages).flatMap(({ reaction }) => [...reaction.reactants, ...reaction.products])]
export const ironCycleSpecies = Object.fromEntries(terms.map(({ speciesId, formula }) => [speciesId, formula]))
const inventory = [...new Set(terms.map(({ speciesId }) => speciesId))]
  .map((id) => ({ id, ...parseFormula(ironCycleSpecies[id]!) }))

function totals(amounts: Readonly<Record<string, number>>) {
  const composition = { Fe: 0, Mn: 0, H: 0, O: 0, I: 0 }
  let charge = 0
  for (const entry of inventory) {
    const amount = amounts[entry.id] ?? 0
    for (const atom of atoms) composition[atom] += (entry.atoms[atom] ?? 0) * amount
    charge += entry.charge * amount
  }
  return { composition, charge }
}

function cleanResidual(value: number) {
  return Math.abs(value) < 1e-10 ? 0 : value
}

function readStage(id: StageId, settings: IronCycleSettings, iron: IronInventory) {
  const stage = stages[id]
  const initial: Record<string, number> = { ...iron, ...Object.fromEntries(stage.supplies.map((key) => [key, settings[key]])) }
  const counter = prepareStoichiometry(stage.reaction, initial)
  return {
    limiting: counter.limitingSpecies,
    maxExtent: counter.maxExtent,
    sample(progress: number) {
      const { amounts, extent } = counter.sample(counter.maxExtent * progress)
      function electronAmount([species, coefficient]: readonly [string, number]) {
        return coefficient * ((initial[species] ?? 0) - (amounts[species] ?? 0))
      }
      const donated = electronAmount(stage.donor)
      const accepted = electronAmount(stage.acceptor)
      return {
        id, progress, extent, amounts, donated, accepted, electronResidual: cleanResidual(donated - accepted),
        iron: { ferrous: amounts.ferrous!, ferric: amounts.ferric! },
      }
    },
  }
}

export function prepareIronCycle(input: IronCycleSettings) {
  const settings = ironRedoxCycleCheckpoint.parse(input)
  const first = settings.order === 'oxidation-first' ? 'oxidation' : 'reduction'
  const second = first === 'oxidation' ? 'reduction' : 'oxidation'
  const stageOne = readStage(first, settings, { ferrous: settings.ferrous, ferric: settings.ferric })
  const stageTwo = readStage(second, settings, stageOne.sample(1).iron)
  const initialTotals = totals(Object.fromEntries(ironCycleControlKeys.map((key) => [key, settings[key]])))
  return {
    order: [first, second] as const,
    limits: {
      [first]: { limiting: stageOne.limiting, extent: stageOne.maxExtent },
      [second]: { limiting: stageTwo.limiting, extent: stageTwo.maxExtent },
    } as Record<StageId, { limiting: readonly string[]; extent: number }>,
    sample(progress: number) {
      if (!(progress >= 0 && progress <= 1)) throw new RangeError('全程图示进度须在 0–1 之间。')
      const a = stageOne.sample(Math.min(1, 2 * progress))
      const b = stageTwo.sample(Math.max(0, 2 * progress - 1))
      const active = progress <= .5 ? a : b
      const nonIron = Object.fromEntries(nonIronIds.map((id) => [id, a.amounts[id] ?? b.amounts[id] ?? 0])) as Record<(typeof nonIronIds)[number], number>
      const stagePoints = { [first]: a, [second]: b } as Record<StageId, typeof a>
      const stock = { ...active.iron, ...nonIron }
      const current = totals(stock)
      return {
        activeStage: active.id, stock, iron: active.iron, stagePoints,
        atomResiduals: atoms.map((atom) => cleanResidual(current.composition[atom] - initialTotals.composition[atom])),
        chargeResidual: cleanResidual(current.charge - initialTotals.charge),
        trackedCharge: current.charge,
      }
    },
  }
}

type IronCycleModel = ReturnType<typeof prepareIronCycle>

export function ironCycleCsv(settings: IronCycleSettings, model: IronCycleModel) {
  const rows: Array<Array<string | number>> = [
    ['顺序', ironCycleOrderLabels[settings.order]],
    ['适用范围', ironCycleBoundary],
    ...ironCycleControlKeys.map((id) => [ironCycleControls[id].title, settings[id], 'mmol']),
    ...model.order.flatMap((stage) => {
      const { reaction, title } = stages[stage]
      const limit = model.limits[stage]
      return [
        [title, equationText(reaction)],
        [title + '计量进度上限（mmol）', limit.extent, limit.limiting.map((id) => ironCycleSpecies[id]).join('、')],
        ...reaction.sources!.map(({ title: source, locator, url }) => [source, locator ?? '', url ?? '']),
      ]
    }),
    ['全程图示进度（%）', '当前阶段', 'Fe²⁺（mmol）', 'Fe³⁺（mmol）',
      ...nonIronIds.map((id) => ironCycleSpecies[id] + '（mmol）'),
      '氧化段电子供出（mmol）', '氧化段电子接受（mmol）', '还原段电子供出（mmol）', '还原段电子接受（mmol）',
      ...atoms.map((atom) => atom + ' 元素账差（mmol）'), '电荷账差（mmol 单位电荷）'],
  ]
  for (let percent = 0; percent <= 100; percent++) {
    const point = model.sample(percent / 100)
    const { oxidation, reduction } = point.stagePoints
    rows.push([percent, stages[point.activeStage].title, point.iron.ferrous, point.iron.ferric,
      ...nonIronIds.map((id) => point.stock[id]!),
      oxidation.donated, oxidation.accepted, reduction.donated, reduction.accepted,
      ...point.atomResiduals, point.chargeResidual])
  }
  return '\uFEFF' + rows.map((row) => row.map((value) => {
    if (typeof value === 'number') return String(Number(value.toPrecision(11)))
    return '"' + value.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n') + '\r\n'
}
