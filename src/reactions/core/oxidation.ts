import { parseFormula } from './formula'
import { greatestCommonDivisor } from './reaction'

export interface OxidationRatio {
  numerator: number
  denominator: number
}

export interface DeclaredOxidationState {
  element: string
  value: number | OxidationRatio
  /** Provenance for why the assignment applies to this species. */
  evidenceId: string
  appliesTo: 'equivalent-atoms' | 'mean'
}

export interface OxidationState {
  element: string
  atomCount: number
  value: OxidationRatio
  kind: 'elemental' | 'monatomic' | 'declared' | 'derived' | 'mean'
  evidenceId?: string
}

export interface OxidationResult {
  status: 'resolved' | 'unknown' | 'inconsistent'
  states: OxidationState[]
  unresolved: string[]
  reason?: string
}

interface BigRatio {
  numerator: bigint
  denominator: bigint
}

const bound = 32

function normalize(numerator: bigint, denominator: bigint): BigRatio {
  const divisor = greatestCommonDivisor(numerator, denominator)
  return { numerator: numerator / divisor, denominator: denominator / divisor }
}

function asOutput(value: BigRatio): OxidationRatio {
  if (value.denominator > BigInt(Number.MAX_SAFE_INTEGER) ||
    value.numerator > BigInt(Number.MAX_SAFE_INTEGER) ||
    value.numerator < -BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('氧化数的精确分数超出表达限值。')
  }
  return { numerator: Number(value.numerator), denominator: Number(value.denominator) }
}

function assertEvidence(id: string) {
  if (typeof id !== 'string' || !id.trim() || id.length > 200) throw new Error('请提供赋值的证据定位。')
}

function toRatio(value: DeclaredOxidationState['value']) {
  const numerator = typeof value === 'number' ? value : value.numerator
  const denominator = typeof value === 'number' ? 1 : value.denominator
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator < 1 || denominator > bound ||
    Math.abs(numerator) > bound * denominator) {
    throw new Error('形式氧化数须用限值内的整数或明确分数表示。')
  }
  return normalize(BigInt(numerator), BigInt(denominator))
}

function subtract(amount: BigRatio, perAtom: BigRatio, count: number) {
  return normalize(
    amount.numerator * perAtom.denominator - perAtom.numerator * amount.denominator * BigInt(count),
    amount.denominator * perAtom.denominator,
  )
}

/**
 * The net charge is a constraint on the weighted sum of oxidation states.
 * Only elemental and monatomic cases have an unambiguous default. For
 * polyatomic species rely on explicit assignments that apply to the structure;
 * even a uniquely determined elemental average cannot identify mixed-valence sites.
 */
export function solveOxidationNumbers(formula: string, declared: readonly DeclaredOxidationState[] = []): OxidationResult {
  const parsed = parseFormula(formula)
  const atoms = new Map<string, number>()
  for (const [label, count] of Object.entries(parsed.atoms)) {
    const element = label.replace(/^\d+/u, '')
    atoms.set(element, (atoms.get(element) ?? 0) + count)
  }
  if (!atoms.size) return { status: 'unknown', states: [], unresolved: [], reason: '电子本身没有元素氧化数。' }
  if (Math.abs(parsed.charge) > bound) {
    return { status: 'unknown', states: [], unresolved: [...atoms.keys()], reason: '物种的总电荷超出此模型的适用范围。' }
  }

  if (!Array.isArray(declared) || declared.length > atoms.size) throw new Error('已声明氧化数的元素超出式中元素。')
  const states: OxidationState[] = []
  const deductions = new Set<string>()
  let remaining: BigRatio = { numerator: BigInt(parsed.charge), denominator: 1n }
  for (const item of declared as readonly DeclaredOxidationState[]) {
    const count = atoms.get(item.element)
    if (!count || deductions.has(item.element)) throw new Error('氧化数声明包含未知或重复元素。')
    assertEvidence(item.evidenceId)
    if (item.appliesTo !== 'equivalent-atoms' && item.appliesTo !== 'mean') throw new Error('须区分等价原子赋值与元素平均值。')
    const value = toRatio(item.value)
    if (count === 1 && value.denominator !== 1n) {
      return { status: 'inconsistent', states: [], unresolved: [item.element], reason: '单原子位点的分数值需要适用的独立平均模型。' }
    }
    remaining = subtract(remaining, value, count)
    states.push({
      element: item.element,
      atomCount: count,
      value: asOutput(value),
      kind: count > 1 && (item.appliesTo === 'mean' || value.denominator > 1n) ? 'mean' : 'declared',
      evidenceId: item.evidenceId,
    })
    deductions.add(item.element)
  }

  const unresolved = [...atoms.keys()].filter((element) => !deductions.has(element))
  if (unresolved.length === 0) return remaining.numerator === 0n
    ? { status: 'resolved', states, unresolved }
    : { status: 'inconsistent', states, unresolved, reason: '各元素计量加权后的氧化数与物种总电荷不一致。' }

  if (unresolved.length > 1) {
    return { status: 'unknown', states, unresolved, reason: '电荷守恒不足以唯一赋值。请核对结构和适用规则。' }
  }

  const element = unresolved[0]!
  const count = atoms.get(element)!
  const value = normalize(remaining.numerator, remaining.denominator * BigInt(count))
  if (count === 1 && value.denominator !== 1n) {
    return { status: 'inconsistent', states, unresolved, reason: '声明条件推出单原子位点的分数值，需复核。' }
  }
  if (value.numerator < -BigInt(bound) * value.denominator || value.numerator > BigInt(bound) * value.denominator) {
    return { status: 'inconsistent', states, unresolved, reason: '计算得到的形式氧化数超出模型范围，请核对赋值。' }
  }
  const elemental = !declared.length && parsed.charge === 0
  states.push({
    element, atomCount: count, value: asOutput(value),
    kind: elemental ? 'elemental' : count > 1 ? 'mean' : !declared.length ? 'monatomic' : 'derived',
  })
  return { status: 'resolved', states, unresolved: [] }
}

export interface CoordinationLigandCharge {
  count: number
  charge: number
  evidenceId: string
}

/**
 * Computes the formal central-site average from declared ligand charges.
 * Connectivity, actual ligand identity, redox-active ligands and site
 * assignments require independent structural evidence.
 */
export function solveCoordinationOxidation(
  complexCharge: number,
  centerCount: number,
  ligands: readonly CoordinationLigandCharge[],
) {
  if (!Number.isInteger(complexCharge) || Math.abs(complexCharge) > bound ||
    !Number.isInteger(centerCount) || centerCount < 1 || centerCount > bound ||
    !Array.isArray(ligands) || ligands.length < 1 || ligands.length > bound) {
    throw new Error('请提供限值内的配合物电荷、中心数和配体列表。')
  }
  let remaining = complexCharge
  const evidenceIds = new Set<string>()
  for (const ligand of ligands as readonly CoordinationLigandCharge[]) {
    if (!Number.isInteger(ligand.count) || ligand.count < 1 || ligand.count > bound ||
      !Number.isInteger(ligand.charge) || Math.abs(ligand.charge) > bound) {
      throw new Error('配体化学计量与电荷须为限值内的整数。')
    }
    assertEvidence(ligand.evidenceId)
    evidenceIds.add(ligand.evidenceId)
    remaining -= ligand.count * ligand.charge
  }
  return {
    value: asOutput(normalize(BigInt(remaining), BigInt(centerCount))),
    kind: centerCount === 1 ? 'derived' as const : 'mean' as const,
    evidenceIds: [...evidenceIds],
  }
}
