import { MAX_FORMULA_LENGTH, MAX_STOICHIOMETRIC_INTEGER, parseFormula, type ParsedFormula } from './formula'
import { greatestCommonDivisor, MAX_REACTION_TERMS, type Phase } from './reaction'

export interface ParsedEquationTerm {
  formula: string
  coefficient: number
  phase?: Phase
}

export interface ParsedEquation {
  reactants: ParsedEquationTerm[]
  products: ParsedEquationTerm[]
  reversible: boolean
}

const reactionArrow = /<=>|<->|⇌|⇄|↔|->|=>|→/gu
const reversibleArrows = new Set(['<=>', '<->', '⇌', '⇄', '↔'])

function equationTerm(source: string): ParsedEquationTerm {
  const value = source.trim()
  const coefficientText = value.match(/^\d+/u)?.[0]
  const coefficient = Number(coefficientText ?? '1')
  if (coefficient < 1 || !Number.isSafeInteger(coefficient) || coefficient > MAX_STOICHIOMETRIC_INTEGER ||
    coefficientText?.startsWith('0')) {
    throw new Error('方程式系数须为限值内的正整数。')
  }
  const formulaWithPhase = value.slice(coefficientText?.length ?? 0).trim()
  const phaseTag = formulaWithPhase.match(/\s*\((aq|s|l|g)\)\s*([↑↓])?$|\s*([↑↓])$/u)
  const phase = phaseTag?.[1] as Phase | undefined
  const direction = phaseTag?.[2] || phaseTag?.[3]
  const implied = direction === '↑' ? 'g' : direction === '↓' ? 's' : undefined
  if (phase && implied && phase !== implied) throw new Error('相态与气体或沉淀标记矛盾。')
  const formula = phaseTag ? formulaWithPhase.slice(0, phaseTag.index).trim() : formulaWithPhase
  parseFormula(formula)
  return { formula, coefficient, phase: phase ?? implied }
}

/** Parses terms without assigning species identities from a formula or inventing structure mappings. */
export function parseEquation(expression: string): ParsedEquation {
  if (typeof expression !== 'string' || expression.length > 2 * MAX_REACTION_TERMS * (MAX_FORMULA_LENGTH + 16)) {
    throw new Error('请输入长度在限值内的方程式。')
  }
  const arrows = [...expression.matchAll(reactionArrow)]
  if (arrows.length !== 1) throw new Error('方程式须有一个反应箭头，例如 → 或 ⇌。')
  const [arrow] = arrows
  const offset = arrow!.index!
  const token = arrow![0]
  const terms = (side: string) => {
    const values = side.trim().split(/\s+[+＋]\s+/u)
    if (values.length > MAX_REACTION_TERMS) throw new Error('方程式物种数超出限值。')
    return values.map(equationTerm)
  }
  return {
    reactants: terms(expression.slice(0, offset)),
    products: terms(expression.slice(offset + token.length)),
    reversible: reversibleArrows.has(token),
  }
}

type BalanceTerm = string | { formula: string }
export interface BalanceEquationInput {
  reactants: readonly BalanceTerm[]
  products: readonly BalanceTerm[]
}

export type BalanceEquationResult =
  | { status: 'balanced'; reactants: number[]; products: number[] }
  | { status: 'invalid' | 'ambiguous' | 'impossible'; reason: string }

interface Rational {
  numerator: bigint
  denominator: bigint
}

const zero: Rational = { numerator: 0n, denominator: 1n }
const one: Rational = { numerator: 1n, denominator: 1n }
const maxAtomLabels = 192

function rational(numerator: bigint, denominator: bigint): Rational {
  if (numerator === 0n) return zero
  const sign = denominator < 0n ? -1n : 1n
  const divisor = greatestCommonDivisor(numerator, denominator)
  return { numerator: sign * numerator / divisor, denominator: sign * denominator / divisor }
}

function divide(a: Rational, b: Rational) {
  return rational(a.numerator * b.denominator, a.denominator * b.numerator)
}

function subtractMultiple(a: Rational, b: Rational, multiplier: Rational) {
  const denominator = b.denominator * multiplier.denominator
  return rational(a.numerator * denominator - b.numerator * multiplier.numerator * a.denominator, a.denominator * denominator)
}

function reduceMatrix(matrix: Rational[][], columns: number) {
  const pivots: number[] = []
  for (let column = 0; column < columns && pivots.length < matrix.length; column += 1) {
    const rowIndex = pivots.length
    const candidate = matrix.findIndex((row, index) => index >= rowIndex && row[column]!.numerator !== 0n)
    if (candidate < 0) continue
    const row = matrix[candidate]!
    matrix[candidate] = matrix[rowIndex]!
    const leading = row[column]!
    const normalized = row.map((value) => divide(value, leading))
    matrix[rowIndex] = normalized
    pivots.push(column)

    for (const [index, existing] of matrix.entries()) {
      const multiplier = existing[column]!
      if (index === rowIndex || multiplier.numerator === 0n) continue
      matrix[index] = existing.map((value, col) => subtractMultiple(value, normalized[col]!, multiplier))
    }
  }
  return pivots
}

function equationMatrix(species: ParsedFormula[], reactants: number) {
  const atomLabels = new Set(species.flatMap(({ atoms }) => Object.keys(atoms)))
  if (atomLabels.size > maxAtomLabels) throw new Error('同位素和元素种类超出配平限值。')
  const matrix: Rational[][] = [...atomLabels].map((atom) => species.map(({ atoms }, index) => ({
    numerator: BigInt(atoms[atom] ?? 0) * (index < reactants ? 1n : -1n),
    denominator: 1n,
  })))
  if (species.some(({ charge }) => charge !== 0)) {
    matrix.push(species.map(({ charge }, index) => ({
      numerator: BigInt(charge) * (index < reactants ? 1n : -1n),
      denominator: 1n,
    })))
  }
  return matrix
}

/**
 * Finds the exact smallest strictly positive integer ratio when a single one
 * exists for the supplied left and right species. Conservation alone cannot
 * choose a particular solution from an underdetermined family.
 */
export function balanceEquation(input: BalanceEquationInput): BalanceEquationResult {
  const { reactants, products } = input
  if (!Array.isArray(reactants) || !Array.isArray(products) || reactants.length < 1 || products.length < 1 ||
    reactants.length > MAX_REACTION_TERMS || products.length > MAX_REACTION_TERMS) {
    return { status: 'invalid', reason: '两侧均需提供限值内的物种。' }
  }
  const terms = [...reactants, ...products]
  let matrix: Rational[][]
  try {
    const species = terms.map((term) => parseFormula(typeof term === 'string' ? term : term?.formula))
    matrix = equationMatrix(species, reactants.length)
  } catch (error) {
    return { status: 'invalid', reason: error instanceof Error ? error.message : '无法读取化学式。' }
  }
  const pivots = reduceMatrix(matrix, terms.length)
  const free = terms.map((_, index) => index).filter((index) => !pivots.includes(index))
  if (free.length === 0) return { status: 'impossible', reason: '所给物种没有非零守恒解。' }
  if (free.length > 1) return { status: 'ambiguous', reason: '守恒不能确定唯一系数。请核对物种，移除旁观项或补充反应限制。' }

  const freeColumn = free[0]!
  const ratios = terms.map(() => zero)
  ratios[freeColumn] = one
  for (const [row, pivot] of pivots.entries()) {
    const { numerator, denominator } = matrix[row]![freeColumn]!
    ratios[pivot] = { numerator: -numerator, denominator }
  }
  if (ratios.some(({ numerator }) => numerator <= 0n)) {
    return { status: 'impossible', reason: '所给物种和方向没有全为正的系数解。' }
  }

  const denominator = ratios.reduce((lcm, value) => lcm * value.denominator / greatestCommonDivisor(lcm, value.denominator), 1n)
  const integers = ratios.map((value) => value.numerator * (denominator / value.denominator))
  const divisor = integers.reduce(greatestCommonDivisor, 0n)
  const coefficients = integers.map((value) => value / divisor)
  if (coefficients.some((value) => value > BigInt(MAX_STOICHIOMETRIC_INTEGER))) {
    return { status: 'invalid', reason: '最简整数系数超出限值。' }
  }
  const numbers = coefficients.map(Number)
  return { status: 'balanced', reactants: numbers.slice(0, reactants.length), products: numbers.slice(reactants.length) }
}
