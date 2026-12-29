import { parseFormula, prepareStoichiometry, type EvidenceRef } from '../../core'
import { reviewedOrganicStructure, type OrganicStructureTerm } from '../../data/reviewed-organic-structure'

const directions = {
  hydration: ['ethene-ethanol-hydration', false],
  dehydration: ['ethene-ethanol-hydration', true],
  esterification: ['ethyl-acetate-fischer', false],
  hydrolysis: ['ethyl-acetate-fischer', true],
  claisen: ['ethyl-acetate-claisen', false],
  bromination: ['ethene-dibromination', false],
} as const
type StepId = keyof typeof directions

export const routeSteps = {
  hydration: { title: '烯烃水合', from: 'ethene', to: 'ethanol', changes: 'C=C 降为单键，新添 C–O 键，得到羟基。' },
  dehydration: { title: '醇分子内脱水', from: 'ethanol', to: 'ethene', changes: '移去羟基和邻碳上的 H，重新建立 C=C。' },
  esterification: { title: '醇与羧酸酯化', from: 'ethanol', to: 'ethyl-acetate', changes: '羟基氧与另一物种的酰基碳建立 C–O 单键，得到酯基。' },
  hydrolysis: { title: '酯的酸性水解', from: 'ethyl-acetate', to: 'ethanol', changes: '酰基碳与乙氧基氧间的净连接解除，乙氧基片段得到羟基。' },
  claisen: { title: '酯的克莱森缩合', from: 'ethyl-acetate', to: 'ethyl-acetoacetate', changes: '两个酯的碳骨架形成新的 C–C 键，得到兼有酮基与酯基的结构。' },
  bromination: { title: '烯烃溴加成', from: 'ethene', to: '1-2-dibromoethane', changes: 'C=C 降为单键，两个相邻碳各增加一个 C–Br 键。' },
} as const satisfies Record<StepId, { title: string; from: string; to: string; changes: string }>

export const organicRouteOptions = ['acetoacetate', 'dibromoethane'] as const
export type OrganicRouteId = (typeof organicRouteOptions)[number]
export const routeAmountLimits = { min: .5, max: 20, step: .5 } as const
export const routeOptions = {
  acetoacetate: {
    label: '乙烯 → 乙酰乙酸乙酯', steps: ['hydration', 'esterification', 'claisen'],
    options: ['claisen', 'esterification', 'hydration'],
    feed: 'ethene', supplement: 'acetic-acid', target: 'ethyl-acetoacetate',
  },
  dibromoethane: {
    label: '乙酸乙酯 → 1,2-二溴乙烷', steps: ['hydrolysis', 'dehydration', 'bromination'],
    options: ['bromination', 'dehydration', 'hydrolysis'],
    feed: 'ethyl-acetate', supplement: 'bromine', target: '1-2-dibromoethane',
  },
} as const satisfies Record<OrganicRouteId, {
  label: string; steps: readonly StepId[]; options: readonly StepId[]; feed: string; supplement: string; target: string
}>

export const routeScope = '按分步净式计算理论物料上限。每一步视为单独完成的课堂计量关卡，只有该步库存允许的上限进入下一步。酸碱背景、分离和传质条件另由来源核对，未模拟平衡、动力学、实际收率或一锅可行性。'
type Inventory = Record<string, number>
export interface RouteSettings { route: OrganicRouteId; feed: number; supplement: number; stages: number }

const organicTextbook = 'https://openstax.org/books/organic-chemistry/pages/'
const reverseEvidence: Partial<Record<StepId, { conditions: string; limit: string; source: EvidenceRef }>> = {
  dehydration: {
    conditions: '教材采用酸催化醇分子内消去，乙醇形成乙烯及水。',
    limit: '路线选用分子内消去支路。未模拟分子间脱水竞争，也未预测平衡比例。',
    source: { id: 'os-organic-6-1-ethanol-dehydration', title: 'OpenStax Organic Chemistry §6.1',
      url: organicTextbook + '6-1-kinds-of-organic-reactions',
      locator: 'Elimination reactions 的乙醇脱水结构图，酸催化生成乙烯和水', kind: 'textbook' },
  },
  hydrolysis: {
    conditions: '教材采用酸性水相中的酯水解。乙酸乙酯的产物按乙酸和乙醇计量。',
    limit: '图 21.9 给出一般酸催化酯水解与 Fischer 酯化的逆向关系。具体乙酸乙酯结构由 Chemistry 2e §20.3 对照。',
    source: { id: 'os-organic-21-6-acid-ester-hydrolysis', title: 'OpenStax Organic Chemistry §21.6',
      url: organicTextbook + '21-6-chemistry-of-esters#fig-00008',
      locator: '图 21.9，酸催化水解与 Fischer 酯化的反向关系', kind: 'textbook' },
  },
}
const reactions = new Map(reviewedOrganicStructure.map((record) => [record.id, record]))
export function routeReaction(id: StepId) {
  const [identity, reverse] = directions[id]
  const record = reactions.get('rx-reviewed-' + identity)
  if (!record || (reverse && !record.reversible)) throw new Error('合成路线步骤没有可用的来源净式。')
  const reactants = reverse ? record.products : record.reactants
  const products = reverse ? record.reactants : record.products
  const { from, to } = routeSteps[id]
  if (!reactants.some(({ speciesId }) => speciesId === from) || !products.some(({ speciesId }) => speciesId === to)) {
    throw new Error('选定的官能团变化与来源净式未对齐。')
  }
  const evidence = reverseEvidence[id]
  return {
    ...record, reactants, products, reversible: false, phenomenon: routeSteps[id].changes,
    ...(evidence ? { conditions: [evidence.conditions], limitations: [evidence.limit],
      sources: id === 'hydrolysis' ? [evidence.source, ...(record.sources ?? [])] : [evidence.source] } : {}),
  }
}

function makeSpecies(recordIds: readonly StepId[]) {
  const species = new Map<string, OrganicStructureTerm>()
  recordIds.forEach((id) => {
    const { reactants, products } = routeReaction(id)
    for (const term of [...reactants, ...products]) {
      const existing = species.get(term.speciesId)
      if (existing && (existing.smiles !== term.smiles || existing.phase !== term.phase)) {
        throw new Error('合成路线没有连接同一物种和物态。')
      }
      species.set(term.speciesId, term)
    }
  })
  return species
}

export function routePlan({ route, feed, supplement, stages }: RouteSettings) {
  const { steps, options, feed: startingMaterial, supplement: reagent, target } = routeOptions[route]
  const { min, max } = routeAmountLimits
  if (![feed, supplement].every((value) => Number.isFinite(value) && value >= min && value <= max) ||
    !Number.isInteger(stages) || stages < 0 || stages > steps.length) {
    throw new Error('合成路线库存或已完成步骤超出模型范围。')
  }
  if (routeSteps[steps[0]].from !== startingMaterial || routeSteps[steps[steps.length - 1]!].to !== target ||
    !steps.slice(1).every((id, index) => routeSteps[steps[index]!].to === routeSteps[id].from)) {
    throw new Error('合成路线的中间体不能首尾衔接。')
  }
  const species = makeSpecies(options)
  const initial: Inventory = Object.fromEntries([...species.keys()].map((id) => [id, 0]))
  Object.assign(initial, { [startingMaterial]: feed, water: feed * 1.5, [reagent]: supplement })
  function prepare(id: StepId, stock: Inventory) {
    const reaction = routeReaction(id)
    const participants = [...reaction.reactants, ...reaction.products]
    const model = prepareStoichiometry(reaction, Object.fromEntries(participants.map(({ speciesId }) => [speciesId, stock[speciesId]!])))
    return {
      model,
      sample(progress: number) {
        const result = model.sample(model.maxExtent * progress)
        return { ...stock, ...result.amounts }
      },
    }
  }
  const stepsDone = steps.slice(0, stages)
  const stock = stepsDone.reduce((current, id) => prepare(id, current).sample(1), initial)
  return {
    species, initial, stock, target, steps, source: startingMaterial, reagent,
    current: steps[stages],
    inspect(id: StepId) {
      if (!(options as readonly StepId[]).includes(id)) throw new Error('所选步骤没有纳入这条路线。')
      return prepare(id, stock)
    },
  }
}

export function routeLedger(species: ReadonlyMap<string, OrganicStructureTerm>, before: Inventory, after: Inventory) {
  const elements = new Map<string, number>()
  let charge = 0
  for (const [id, term] of species) {
    const delta = (after[id] ?? 0) - (before[id] ?? 0)
    const formula = parseFormula(term.formula)
    for (const [element, count] of Object.entries(formula.atoms)) {
      elements.set(element, (elements.get(element) ?? 0) + count * delta)
    }
    charge += formula.charge * delta
  }
  return { elements, charge }
}
