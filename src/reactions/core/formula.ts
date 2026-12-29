/** Formula parsing establishes composition and charge, without claiming a structure or reaction pathway. */
export interface ParsedFormula {
  /** Unlabelled elements use their symbol. Explicit isotopes use keys such as 13C. */
  atoms: Record<string, number>
  charge: number
}

export class FormulaError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FormulaError'
  }
}

export const MAX_FORMULA_LENGTH = 512
export const MAX_STOICHIOMETRIC_INTEGER = 100_000

const maxAtoms = 10_000_000
const maxNesting = 24
const elements = new Set(
  ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn '
    + 'Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba '
    + 'La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi '
    + 'Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og')
    .split(' '),
)
const subscriptDigits = '₀₁₂₃₄₅₆₇₈₉'
const superscriptDigits = '⁰¹²³⁴⁵⁶⁷⁸⁹'

function asciiDigits(value: string, alphabet: string) {
  return Array.from(value, (digit) => String(alphabet.indexOf(digit))).join('')
}

function positiveInteger(value: string, maximum: number, description: string) {
  const number = Number(value)
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(number) || number > maximum) {
    throw new FormulaError('无效或超出限值的' + description + '（' + value + '）。')
  }
  return number
}

function extractCharge(text: string): [body: string, charge: number] {
  const asciiCaret = text.match(/\^([0-9]*)([+\-−])$/u)
  if (asciiCaret) {
    const magnitude = asciiCaret[1] ? positiveInteger(asciiCaret[1], MAX_STOICHIOMETRIC_INTEGER, '电荷') : 1
    return [text.slice(0, -asciiCaret[0].length), asciiCaret[2] === '+' ? magnitude : -magnitude]
  }

  const explicit = text.match(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)([⁺⁻+\-−])$|([⁺⁻])$/u)
  if (explicit) {
    const magnitude = explicit[1]
      ? positiveInteger(asciiDigits(explicit[1], superscriptDigits), MAX_STOICHIOMETRIC_INTEGER, '电荷')
      : 1
    const sign = explicit[2] || explicit[3]
    return [text.slice(0, -explicit[0].length), sign === '+' || sign === '⁺' ? magnitude : -magnitude]
  }

  const sign = text.at(-1)
  if (sign !== '+' && sign !== '-' && sign !== '−') return [text, 0]

  const body = text.slice(0, -1)
  // NH4+ is a common unambiguous monovalent convention. O2- and Fe3+ can
  // represent a subscript or charge magnitude, so require explicit notation.
  if (/^[A-Z][a-z]?\d+$/u.test(body) || /[\])]\d+$/u.test(body) || /\d{2,}$/u.test(body)) {
    throw new FormulaError('末尾数字可能是下标或电荷量。请用上标电荷，或明确写成 ^2-、^- 等形式。')
  }
  return [body, sign === '+' ? 1 : -1]
}

function accumulate(target: Map<string, number>, source: Map<string, number>, factor = 1) {
  for (const [key, value] of source) {
    const count = (target.get(key) ?? 0) + value * factor
    if (count > maxAtoms) throw new FormulaError('原子数超出解析限值。')
    target.set(key, count)
  }
}

class CompositionReader {
  private offset = 0

  constructor(private readonly text: string) {}

  read(partOfAdduct: boolean) {
    const multiplier = partOfAdduct ? this.readCount() : 1
    const group = this.readGroup(undefined, 0)
    if (multiplier === 1) return group
    const multiplied = new Map<string, number>()
    accumulate(multiplied, group, multiplier)
    return multiplied
  }

  private readCount() {
    const count = this.text.slice(this.offset).match(/^\d+/u)?.[0]
    if (!count) return 1
    this.offset += count.length
    return positiveInteger(count, MAX_STOICHIOMETRIC_INTEGER, '原子或基团数')
  }

  private readGroup(closing: ')' | ']' | undefined, depth: number): Map<string, number> {
    if (depth > maxNesting) throw new FormulaError('化学式括号嵌套超出限值。')
    const atoms = new Map<string, number>()
    while (this.offset < this.text.length) {
      const current = this.text[this.offset]
      if (current === ')' || current === ']') {
        if (current !== closing) throw new FormulaError('化学式括号不匹配。')
        break
      }

      const isotope = this.text.slice(this.offset).match(/^(?:\[(\d+)([A-Z][a-z]?)\]|\^(\d+)([A-Z][a-z]?)|([⁰¹²³⁴⁵⁶⁷⁸⁹]+)([A-Z][a-z]?))/u)
      if (!isotope && (current === '(' || current === '[')) {
        this.offset += 1
        const group = this.readGroup(current === '(' ? ')' : ']', depth + 1)
        this.offset += 1
        accumulate(atoms, group, this.readCount())
        continue
      }

      const token = isotope ?? this.text.slice(this.offset).match(/^([A-Z][a-z]?)/u)
      const symbol = isotope ? isotope[2] || isotope[4] || isotope[6] : token?.[1]
      if (!token || !symbol) throw new FormulaError('不支持的化学式记号（位置 ' + (this.offset + 1) + '）。')
      this.offset += token[0].length
      const mass = isotope && (isotope[1] || isotope[3] || asciiDigits(isotope[5] ?? '', superscriptDigits))
      const atom = this.atomKey(symbol, mass || undefined)
      const count = (atoms.get(atom) ?? 0) + this.readCount()
      if (count > maxAtoms) throw new FormulaError('原子数超出解析限值。')
      atoms.set(atom, count)
    }
    if (closing && this.text[this.offset] !== closing) throw new FormulaError('化学式缺少右括号。')
    if (!atoms.size) throw new FormulaError('化学式或括号组不能为空。')
    return atoms
  }

  private atomKey(symbol: string, mass?: string) {
    if (!mass && (symbol === 'D' || symbol === 'T')) return symbol === 'D' ? '2H' : '3H'
    if (!elements.has(symbol)) throw new FormulaError('未知元素符号（' + symbol + '）。')
    if (!mass) return symbol
    return positiveInteger(mass, 999, '同位素质量数') + symbol
  }
}

/**
 * Accepts nested groups, hydrate/adduct notation, explicit isotopes and charges.
 * An electron has no atoms and charge -1. Bond notation and variable polymer
 * formulae belong to a separately specified representation.
 */
export function parseFormula(formula: string): ParsedFormula {
  if (typeof formula !== 'string' || formula.length > MAX_FORMULA_LENGTH) {
    throw new FormulaError('请提供长度在限值内的化学式。')
  }
  const text = formula.trim()
  if (!text || /\s/u.test(text)) throw new FormulaError('化学式不能为空或含有空格。')
  const [chargedBody, charge] = extractCharge(text)
  if (chargedBody === 'e' && charge === -1) return { atoms: {}, charge }
  if (/[=≡→⇌↑↓]/u.test(chargedBody)) {
    throw new FormulaError('请为计量提供分子式，结构键、方向和相态需独立记录。')
  }
  const body = chargedBody.replace(/[₀-₉]/gu, (digit) => asciiDigits(digit, subscriptDigits))
  if (/(?:^|[\d\])])(?:n|m)(?=$|[A-Z\])])/u.test(body)) {
    throw new FormulaError('含变量重复单元的式子需要单独指定聚合计量模型。')
  }
  const composition = new Map<string, number>()
  const components = body.split(/([·∙⋅.])/u)
  for (let index = 0; index < components.length; index += 2) {
    const component = components[index]!
    // A decimal point can denote fractional occupancy. Accept the common
    // ASCII (.5H2O) form only for a crystallization-water component.
    if (components[index - 1] === '.' && !/^(?:[1-9]\d*)?H2O$/u.test(component)) {
      throw new FormulaError('一般加合物请用居中点 ·。当前式子可能含非整数占位。')
    }
    accumulate(composition, new CompositionReader(component).read(index !== 0))
  }
  return { atoms: Object.fromEntries(composition), charge }
}
