import {
  greatestCommonDivisor, MAX_REACTION_TERMS, MAX_STOICHIOMETRIC_INTEGER, parseEquation,
  parseFormula, termKey, validateReaction, type ParsedEquationTerm, type ReactionSides, type Term,
} from '../../core'

export const freeHalfLengthLimit = 320
const formulaLengthLimit = 140
const coefficientLimit = BigInt(MAX_STOICHIOMETRIC_INTEGER)
const electronId = 'formal-electron'
const leadingDigits = '₀₁₂₃₄₅₆₇₈₉'
const sides = ['reactants', 'products'] as const

type Medium = 'acidic' | 'basic' | 'unspecified'
type Field = 'first' | 'second'
type FailureCode = 'input' | 'direction' | 'phase' | 'electron' | 'unbalanced' | 'medium' | 'empty-net' | 'limit'

class HalfReactionError extends Error {
  constructor(readonly code: FailureCode, message: string) {
    super(message)
  }
}

interface HalfReaction {
  reaction: ReactionSides
  direction: 'oxidation' | 'reduction'
  electrons: number
  medium: Medium
}

export interface FreeHalfInputs {
  first: string
  second: string
}

export type FreeHalfResult =
  | { status: 'invalid'; code: FailureCode; message: string; field?: Field }
  | {
    status: 'balanced'
    first: HalfReaction
    second: HalfReaction
    medium: Medium
    firstFactor: number
    secondFactor: number
    electronCount: number
    scaledFirst: ReactionSides
    scaledSecond: ReactionSides
    canceledSpecies: Term[]
    combined: ReactionSides
    net: ReactionSides
    netDivisor: number
    atoms: { species: string; reactants: number; products: number }[]
    charge: { reactants: number; products: number }
  }

export const freeHalfReactionBoundary = '这里只核对元素（含已标明的同位素）、总电荷和形式电子数。配平不能判断实际反应、方向、机理或速率。介质核对只比较半反应中净消耗或净生成的 H⁺、H₃O⁺、OH⁻，不能推出 pH。请按题设先将酸碱半式改写到相容介质。'

function toTerm({ formula, phase, coefficient }: ParsedEquationTerm): Term {
  if (formula.length > formulaLengthLimit) throw new HalfReactionError('limit', '单个化学式超出长度上限。')
  const { atoms, charge } = parseFormula(formula)
  if (!Object.keys(atoms).length) {
    if (phase) throw new HalfReactionError('phase', '形式电子不填写物态。')
    return { formula: 'e⁻', speciesId: electronId, coefficient }
  }
  if (!phase) throw new HalfReactionError('phase', '请给每个化学物种写明物态，例如 (aq)、(s)、(l) 或 (g)。')

  // The core parser has already disambiguated every charge suffix. Match
  // only typographic variants, preserving the remaining formula spelling.
  const body = charge ? formula.replace(/(?:\^\d*|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)?[+\-−⁺⁻]$/u, '') : formula
  const name = body.replace(/[₀-₉]/gu, (digit) => String(leadingDigits.indexOf(digit))).replace(/[·∙⋅.]/gu, '·')
  return { formula, phase, coefficient, speciesId: `${name}:${charge}` }
}

function checkedMedium(reaction: ReactionSides): Medium {
  const mediumMarkers = new Map<string, number>()
  for (const side of sides) {
    for (const term of reaction[side]) {
      if (!['H:1', 'H3O:1', 'OH:-1', 'HO:-1'].includes(term.speciesId)) continue
      if (term.phase !== 'aq') throw new HalfReactionError('medium', '此工作台只接受水溶液中的 H⁺、H₃O⁺ 和 OH⁻ 作为介质标记。')
      const sign = side === 'products' ? 1 : -1
      mediumMarkers.set(term.speciesId, (mediumMarkers.get(term.speciesId) ?? 0) + sign * term.coefficient)
    }
  }
  const acidic = Boolean(mediumMarkers.get('H:1') || mediumMarkers.get('H3O:1'))
  const basic = Boolean(mediumMarkers.get('OH:-1') || mediumMarkers.get('HO:-1'))
  if (acidic && basic) throw new HalfReactionError('medium', '同一半反应含有酸、碱两种净介质标记。请先选定介质并改写半式。')
  return acidic ? 'acidic' : basic ? 'basic' : 'unspecified'
}

function readHalf(expression: string): HalfReaction {
  if (typeof expression !== 'string' || !expression.trim() || expression.length > freeHalfLengthLimit || /\p{C}/u.test(expression)) {
    throw new HalfReactionError('input', `请在一行内输入不超过 ${freeHalfLengthLimit} 字的已配平半反应。`)
  }
  let parsed: ReturnType<typeof parseEquation>
  try {
    parsed = parseEquation(expression)
  } catch (error) {
    if (error instanceof Error) throw new HalfReactionError('input', error.message)
    throw error
  }
  if (parsed.reversible) throw new HalfReactionError('direction', '请选择一个方向，用单向箭头 → 或 -> 书写半反应。')
  const reaction = { reactants: parsed.reactants.map(toTerm), products: parsed.products.map(toTerm) }
  const left = reaction.reactants.filter(({ speciesId }) => speciesId === electronId)
  const right = reaction.products.filter(({ speciesId }) => speciesId === electronId)
  if (left.length + right.length !== 1) throw new HalfReactionError('electron', '每条半反应只能在一侧写一个合计的电子项 e⁻。')
  const check = validateReaction(reaction)
  if (!check.valid) {
    const details = Object.entries(check.atoms).map(([atom, difference]) => `${atom} ${difference > 0 ? '+' : ''}${difference}`)
    if (check.charge) details.push(`电荷 ${check.charge > 0 ? '+' : ''}${check.charge}`)
    const difference = details.length ? ` 产物减反应物的差值为 ${details.join('、')}。` : ''
    throw new HalfReactionError('unbalanced', check.issues.map(({ message }) => message).join(' ') + difference)
  }
  return {
    reaction,
    direction: right.length ? 'oxidation' : 'reduction',
    electrons: (right[0] ?? left[0])!.coefficient,
    medium: checkedMedium(reaction),
  }
}

function boundedCoefficient(coefficient: bigint) {
  if (coefficient > coefficientLimit) {
    throw new HalfReactionError('limit', `倍乘或合并后的系数超过 ${MAX_STOICHIOMETRIC_INTEGER}。请先约简输入半式。`)
  }
  return Number(coefficient)
}

function scale(reaction: ReactionSides, factor: bigint): ReactionSides {
  const apply = (term: Term) => ({ ...term, coefficient: boundedCoefficient(BigInt(term.coefficient) * factor) })
  return { reactants: reaction.reactants.map(apply), products: reaction.products.map(apply) }
}

function collectNet(first: ReactionSides, second: ReactionSides, electrons: bigint) {
  const amounts = new Map<string, { term: Term; reactants: bigint; products: bigint }>()
  for (const side of sides) {
    for (const term of [...first[side], ...second[side]]) {
      const key = termKey(term)
      const amount = amounts.get(key) ?? { term, reactants: 0n, products: 0n }
      amount[side] += BigInt(term.coefficient)
      amounts.set(key, amount)
    }
  }
  const electronAmount = amounts.get(electronId)
  if (electronAmount?.reactants !== electrons || electronAmount.products !== electrons) {
    throw new Error('形式电子账未闭合。')
  }
  amounts.delete(electronId)

  const canceledSpecies: Term[] = []
  const combined = { reactants: [] as Term[], products: [] as Term[] }
  for (const { term, reactants, products } of amounts.values()) {
    const canceled = reactants < products ? reactants : products
    if (canceled) canceledSpecies.push({ ...term, coefficient: Number(canceled) })
    if (reactants > products) combined.reactants.push({ ...term, coefficient: boundedCoefficient(reactants - products) })
    if (products > reactants) combined.products.push({ ...term, coefficient: boundedCoefficient(products - reactants) })
  }
  if (!combined.reactants.length && !combined.products.length) {
    throw new HalfReactionError('empty-net', '相消后没有净变化。请换用一对会留下净计量变化的半反应。')
  }
  if (sides.some((side) => combined[side].length > MAX_REACTION_TERMS)) {
    throw new HalfReactionError('limit', `净式单侧最多支持 ${MAX_REACTION_TERMS} 种保留物种。`)
  }
  if (!validateReaction(combined).valid) throw new Error('合并半式未保持元素和总电荷守恒。')
  return { combined, canceledSpecies }
}

function conservation(reaction: ReactionSides) {
  const atomCounts = new Map<string, { species: string; reactants: number; products: number }>()
  const charge = { reactants: 0, products: 0 }
  for (const side of sides) {
    for (const term of reaction[side]) {
      const composition = parseFormula(term.formula)
      charge[side] += composition.charge * term.coefficient
      for (const [species, count] of Object.entries(composition.atoms)) {
        const atom = atomCounts.get(species) ?? { species, reactants: 0, products: 0 }
        atom[side] += count * term.coefficient
        atomCounts.set(species, atom)
      }
    }
  }
  return { atoms: [...atomCounts.values()], charge }
}

export function combineFreeHalfReactions(input: FreeHalfInputs): FreeHalfResult {
  let field: Field | undefined = 'first'
  try {
    const first = readHalf(input.first)
    field = 'second'
    const second = readHalf(input.second)
    field = undefined
    if (first.direction === second.direction) {
      throw new HalfReactionError('direction', '两条半反应的电子在同一侧。需要一条失电子的氧化半反应和一条得电子的还原半反应。')
    }
    if (first.medium !== 'unspecified' && second.medium !== 'unspecified' && first.medium !== second.medium) {
      throw new HalfReactionError('medium', '两条半反应的净介质标记一酸一碱。请先把它们改写到同一种介质。')
    }
    const medium = first.medium === 'unspecified' ? second.medium : first.medium
    const left = BigInt(first.electrons)
    const right = BigInt(second.electrons)
    const divisor = greatestCommonDivisor(left, right)
    const firstFactor = right / divisor
    const secondFactor = left / divisor
    const electronCount = left * firstFactor
    const scaledFirst = scale(first.reaction, firstFactor)
    const scaledSecond = scale(second.reaction, secondFactor)
    const { combined, canceledSpecies } = collectNet(scaledFirst, scaledSecond, electronCount)
    const netDivisor = [...combined.reactants, ...combined.products]
      .reduce((common, term) => greatestCommonDivisor(common, BigInt(term.coefficient)), 0n)
    const net = scaleToPrimitive(combined, Number(netDivisor))
    return {
      status: 'balanced', first, second, medium, firstFactor: Number(firstFactor), secondFactor: Number(secondFactor),
      electronCount: boundedCoefficient(electronCount), scaledFirst, scaledSecond, canceledSpecies,
      combined, net, netDivisor: Number(netDivisor), ...conservation(net),
    }
  } catch (error) {
    if (!(error instanceof HalfReactionError)) throw error
    return { status: 'invalid', field, code: error.code, message: error.message }
  }
}

function scaleToPrimitive(reaction: ReactionSides, divisor: number): ReactionSides {
  const simplify = (term: Term) => ({ ...term, coefficient: term.coefficient / divisor })
  return { reactants: reaction.reactants.map(simplify), products: reaction.products.map(simplify) }
}
