import { FormulaError, MAX_STOICHIOMETRIC_INTEGER, parseFormula, type ParsedFormula } from './formula'

export type Phase = 's' | 'l' | 'g' | 'aq'
export type ReactionModelKind = 'stoichiometry' | 'particle_illustration' | 'bond_mapping'
  | 'electrochemical' | 'equilibrium' | 'kinetics' | 'verified_mechanism'
export type CurriculumScope = 'classroom_core' | 'jiangsu_context' | 'advanced_reference'

export interface Term {
  speciesId: string
  formula: string
  coefficient: number
  phase?: Phase
  displayFormula?: string
  nameZh?: string
  structureId?: string
}

export interface Species {
  id: string
  formula: string
  nameZh: string
  aliases?: readonly string[]
  structureId?: string
  defaultPhase?: Phase
}

export interface EvidenceRef {
  id: string
  title: string
  url?: string
  locator?: string
  kind?: 'curriculum' | 'textbook' | 'exam' | 'reference' | 'paper' | 'data' | 'authored'
}

export interface ReviewState {
  evidence: 'unreviewed' | 'source-reviewed' | 'disputed'
  teacher: 'unreviewed' | 'approved' | 'changes-requested'
}

export interface EquationVariant {
  id: string
  expression: string
  titleZh?: string
  conditions?: readonly string[]
  kind: 'molecular' | 'complete-ionic' | 'net-ionic' | 'half-reaction' | 'structural' | 'polymer' | 'reverse' | 'condition'
}

export interface ReactionRecord {
  id: string
  revision: number
  titleZh: string
  aliases?: readonly string[]
  reactants: readonly Term[]
  products: readonly Term[]
  conditions?: readonly string[]
  reversible?: boolean
  modelKind?: ReactionModelKind
  equationVariants?: readonly (string | EquationVariant)[]
  topics?: readonly string[]
  sources?: readonly EvidenceRef[]
  phenomenon?: string
  limitations?: readonly string[]
  reviewState?: ReviewState
  scope?: CurriculumScope
}

export type ReactionSides = Pick<ReactionRecord, 'reactants' | 'products'>
export type ReactionSide = keyof ReactionSides
export type ValidationIssueCode = 'invalid-side' | 'invalid-term' | 'invalid-coefficient' | 'invalid-formula'
  | 'invalid-phase' | 'inconsistent-species' | 'atom-imbalance' | 'charge-imbalance' | 'no-net-change'

export interface ValidationIssue {
  code: ValidationIssueCode
  message: string
  side?: ReactionSide
  index?: number
  speciesId?: string
}

export interface ReactionValidation {
  valid: boolean
  /** Nonzero atom differences, with products positive and reactants negative. */
  atoms: Record<string, number>
  /** Net charge difference with products positive and reactants negative. */
  charge: number
  /** A malformed term prevents reliable totals. Partial sums must not be interpreted. */
  complete: boolean
  issues: ValidationIssue[]
}

export const MAX_REACTION_TERMS = 32
const sides = ['reactants', 'products'] as const
const phases: readonly Phase[] = ['s', 'l', 'g', 'aq']

export function termKey(term: Pick<Term, 'speciesId' | 'phase'>) {
  return term.speciesId + (term.phase ? '@' + term.phase : '')
}

function sortedEntries(record: Record<string, number>) {
  return Object.entries(record).sort(([a], [b]) => a < b ? -1 : a === b ? 0 : 1)
}

function compositionKey(composition: ParsedFormula) {
  return JSON.stringify([sortedEntries(composition.atoms), composition.charge])
}

function isSpeciesId(value: unknown): value is string {
  return typeof value === 'string' && value === value.trim() && value.length > 0 && value.length <= 160 && !/[@\p{C}]/u.test(value)
}

function addSigned<T>(totals: Map<T, number>, key: T, delta: number) {
  totals.set(key, (totals.get(key) ?? 0) + delta)
}

function readTerms(reaction: ReactionSides) {
  const issues: ValidationIssue[] = []
  const atoms = new Map<string, number>()
  const atomsById = new Map<string, string>()
  const net = new Map<string, { term: Term; coefficient: number }>()
  let charge = 0

  for (const side of sides) {
    const terms = reaction?.[side]
    if (!Array.isArray(terms) || !terms.length || terms.length > MAX_REACTION_TERMS) {
      issues.push({ code: 'invalid-side', side, message: '方程式两侧各需 1 至 ' + MAX_REACTION_TERMS + ' 个物种。' })
      continue
    }

    for (const [index, term] of (terms as readonly Term[]).entries()) {
      const speciesId = term?.speciesId
      const context = { side, index, speciesId }
      if (!isSpeciesId(speciesId)) {
        issues.push({ ...context, code: 'invalid-term', message: '物种须有有效的稳定 ID。' })
        continue
      }
      if (!Number.isSafeInteger(term.coefficient) || term.coefficient <= 0 || term.coefficient > MAX_STOICHIOMETRIC_INTEGER) {
        issues.push({ ...context, code: 'invalid-coefficient', message: '计量系数须为限值内的正整数。' })
        continue
      }
      if (term.phase !== undefined && !phases.includes(term.phase)) {
        issues.push({ ...context, code: 'invalid-phase', message: '未知相态。' })
        continue
      }

      let composition: ParsedFormula
      try {
        composition = parseFormula(term.formula)
      } catch (error) {
        if (!(error instanceof FormulaError)) throw error
        issues.push({ ...context, code: 'invalid-formula', message: error.message })
        continue
      }

      const signature = compositionKey(composition)
      const previousComposition = atomsById.get(speciesId)
      if (previousComposition && previousComposition !== signature) {
        issues.push({ ...context, code: 'inconsistent-species', message: '同一物种 ID 的组成或电荷不一致。' })
        continue
      }
      atomsById.set(speciesId, signature)

      const signed = side === 'products' ? term.coefficient : -term.coefficient
      for (const [atom, number] of Object.entries(composition.atoms)) addSigned(atoms, atom, number * signed)
      charge += composition.charge * signed

      const key = termKey(term)
      const previous = net.get(key)
      net.set(key, { term: previous?.term ?? term, coefficient: (previous?.coefficient ?? 0) + signed })
    }
  }

  return {
    net,
    atoms: Object.fromEntries([...atoms].filter(([, difference]) => difference !== 0)),
    charge,
    issues,
  }
}

function analyzeReaction(reaction: ReactionSides): ReactionValidation & { net: ReturnType<typeof readTerms>['net'] } {
  const { atoms, charge, net, issues } = readTerms(reaction)
  const complete = issues.length === 0
  if (complete) {
    if (Object.keys(atoms).length) issues.push({ code: 'atom-imbalance', message: '反应前后原子数不守恒。' })
    if (charge) issues.push({ code: 'charge-imbalance', message: '反应前后总电荷不守恒。' })
    if ([...net.values()].every(({ coefficient }) => coefficient === 0)) {
      issues.push({ code: 'no-net-change', message: '方程式没有净变化。' })
    }
  }
  return { valid: issues.length === 0, complete, atoms, charge, issues, net }
}

/** Compares exact integer atom and charge totals. A balanced equation does not establish feasibility or mechanism. */
export function validateReaction(reaction: ReactionSides): ReactionValidation {
  const { valid, complete, atoms, charge, issues } = analyzeReaction(reaction)
  return { valid, complete, atoms, charge, issues }
}

export function greatestCommonDivisor(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left
  let b = right < 0n ? -right : right
  while (b) [a, b] = [b, a % b]
  return a
}

/**
 * Identity of the net reaction. Side order, common scaling, inert species,
 * and direction do not affect the default signature. Distinct species IDs and
 * phases remain distinct. Authored IDs link different equation representations.
 */
export function reactionSignature(reaction: ReactionSides, direction: 'either' | 'ordered' = 'either') {
  const { net, valid, issues } = analyzeReaction(reaction)
  if (!valid) throw new Error(issues.map(({ message }) => message).join(' '))
  const entries = sortedEntries(Object.fromEntries(
    [...net].flatMap(([key, { coefficient }]): [string, number][] => coefficient ? [[key, coefficient]] : []),
  ))
  const divisor = Number(entries.reduce((soFar, [, value]) => greatestCommonDivisor(soFar, BigInt(value)), 0n))
  const orientation = direction === 'either' && entries[0]![1] < 0 ? -1 : 1
  return JSON.stringify(entries.map(([key, value]) => [key, orientation * value / divisor]))
}

export interface StoichiometryResult {
  extent: number
  minExtent: number
  maxExtent: number
  amounts: Record<string, number>
  /** Species that limit the maximum forward extent, independently of the displayed extent. */
  limitingSpecies: string[]
}

function inventoryKeys(net: ReturnType<typeof readTerms>['net']) {
  const speciesCounts = new Map<string, number>()
  for (const { term } of net.values()) {
    addSigned(speciesCounts, term.speciesId, 1)
  }

  return [...net].map(([key, { term, coefficient }]) => ({
    key: speciesCounts.get(term.speciesId) === 1 ? term.speciesId : key,
    phaseKey: key,
    coefficient,
  }))
}

type StoichiometricReaction = ReactionSides & Pick<ReactionRecord, 'reversible'>

export interface StoichiometricModel {
  minExtent: number
  maxExtent: number
  limitingSpecies: readonly string[]
  sample(extent: number): StoichiometryResult
}

/**
 * Prepares n_i = n_i0 + nu_i * extent for repeated sampling with unchanged input.
 * Initial quantities may use a species ID when its phase is unique, otherwise
 * termKey(term) is required. The interval describes stoichiometric feasibility;
 * equilibrium and kinetics require additional evidence and models.
 */
export function prepareStoichiometry(
  reaction: StoichiometricReaction,
  initial: Readonly<Record<string, number>>,
): StoichiometricModel {
  const { net, valid, issues } = analyzeReaction(reaction)
  if (!valid) throw new Error(issues.map(({ message }) => message).join(' '))
  const entries = inventoryKeys(net)
  const initialValues = new Map(Object.entries(initial))
  for (const [key, value] of initialValues) {
    if (!entries.some((entry) => entry.key === key || entry.phaseKey === key)) {
      throw new Error('未知物种或相态不明确（' + key + '）。')
    }
    if (!Number.isFinite(value) || value < 0) throw new Error('初始物质的量须为有限非负数。')
  }

  const inventory = entries.map((entry) => {
    if (entry.phaseKey !== entry.key && initialValues.has(entry.key) && initialValues.has(entry.phaseKey)) {
      throw new Error('同一物种的初始量重复赋值（' + entry.key + '）。')
    }
    return {
      ...entry,
      amount: initialValues.get(entry.key) ?? initialValues.get(entry.phaseKey) ?? 0,
    }
  })
  const consumed = inventory.filter(({ coefficient }) => coefficient < 0)
  const formed = inventory.filter(({ coefficient }) => coefficient > 0)
  const maxExtent = Math.min(...consumed.map(({ coefficient, amount }) => amount / -coefficient))
  const minExtent = reaction.reversible
    ? -Math.min(...formed.map(({ coefficient, amount }) => amount / coefficient)) || 0
    : 0
  const toleranceAt = (limit: number) => 16 * Number.EPSILON * Math.max(Math.abs(limit), Number.MIN_VALUE)

  const limitingSpecies = consumed
    .filter(({ coefficient, amount }) => Math.abs(amount / -coefficient - maxExtent) <= toleranceAt(maxExtent))
    .map(({ key }) => key)

  function sample(extent: number): StoichiometryResult {
    if (!Number.isFinite(extent) || extent < minExtent - toleranceAt(minExtent) || extent > maxExtent + toleranceAt(maxExtent)) {
      throw new Error('反应进度超出当前初始量允许的范围。')
    }
    const current = Math.max(minExtent, Math.min(maxExtent, extent)) || 0
    const amounts = Object.fromEntries(inventory.map(({ key, amount, coefficient }) => {
      const result = Math.max(0, amount + coefficient * current)
      if (!Number.isFinite(result)) throw new Error('计算得到的物质的量超出数值限值。')
      return [key, result]
    }))
    return { extent: current, minExtent, maxExtent, amounts, limitingSpecies: [...limitingSpecies] }
  }

  return { minExtent, maxExtent, limitingSpecies: Object.freeze(limitingSpecies), sample }
}

export function computeStoichiometry(
  reaction: StoichiometricReaction,
  initial: Readonly<Record<string, number>>,
  extent: number,
): StoichiometryResult {
  return prepareStoichiometry(reaction, initial).sample(extent)
}
