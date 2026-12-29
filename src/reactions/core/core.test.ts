import { describe, expect, it } from 'vitest'
import {
  balanceEquation, computeStoichiometry, FormulaError, parseEquation, parseFormula,
  prepareStoichiometry, reactionSignature, termKey, validateReaction,
  type ReactionSides, type Term,
} from '.'

const term = (speciesId: string, formula: string, coefficient = 1, phase?: Term['phase']): Term =>
  ({ speciesId, formula, coefficient, phase })
const hydrogen = term('hydrogen', 'H₂', 2, 'g')
const oxygen = term('oxygen', 'O₂', 1, 'g')
const water = term('water', 'H₂O', 2, 'l')
const waterFormation: ReactionSides = { reactants: [hydrogen, oxygen], products: [water] }
const ironRedox: ReactionSides = {
  reactants: [term('permanganate', 'MnO₄⁻'), term('iron-ii', 'Fe²⁺', 5), term('proton', 'H⁺', 8)],
  products: [term('manganese', 'Mn²⁺'), term('iron-iii', 'Fe³⁺', 5), term('water', 'H₂O', 4)],
}

describe('formula grammar', () => {
  it('counts nested polyatomic groups and water of crystallization', () => {
    expect(parseFormula('K₄[Fe(CN)₆]·3H₂O')).toEqual({ atoms: { K: 4, Fe: 1, C: 6, N: 6, H: 6, O: 3 }, charge: 0 })
    expect(parseFormula('CuSO4.5H2O')).toEqual({ atoms: { Cu: 1, S: 1, O: 9, H: 10 }, charge: 0 })
    expect(parseFormula('CH₃COOH')).toEqual({ atoms: { C: 2, H: 4, O: 2 }, charge: 0 })
  })

  it('preserves isotope identity and separates isotope prefixes from terminal charge', () => {
    expect(parseFormula('[13C]¹⁸O^16O')).toEqual({ atoms: { '13C': 1, '18O': 1, '16O': 1 }, charge: 0 })
    expect(parseFormula('¹³CH₄⁺')).toEqual({ atoms: { '13C': 1, H: 4 }, charge: 1 })
    expect(parseFormula('D₂T⁺')).toEqual({ atoms: { '2H': 2, '3H': 1 }, charge: 1 })
  })

  it('parses radicals only to the extent that composition is explicit and treats electrons as charge only', () => {
    expect(parseFormula('MnO₄⁻')).toEqual({ atoms: { Mn: 1, O: 4 }, charge: -1 })
    expect(parseFormula('O₂⁻')).toEqual({ atoms: { O: 2 }, charge: -1 })
    expect(parseFormula('Fe^3+')).toEqual({ atoms: { Fe: 1 }, charge: 3 })
    expect(parseFormula('[Fe(CN)6]^4-')).toEqual({ atoms: { Fe: 1, C: 6, N: 6 }, charge: -4 })
    expect(parseFormula('NH4+')).toEqual({ atoms: { N: 1, H: 4 }, charge: 1 })
    expect(parseFormula('e−')).toEqual({ atoms: {}, charge: -1 })
  })

  it.each(['', 'Xx2', 'Fe3+', 'O2-', 'SO42-', '[Al(OH)4]2-', 'Na Cl', 'H0', 'H01', 'H100001',
    'Ca(OH]₂', 'Mg()2', 'Na1.5Cl', 'CuSO4·', 'CuSO4·0H2O', '2H₂O', 'CH₂=CH₂', '(C₆H₁₀O₅)ₙ', 'CH₃CH(NH₃⁺)COOH',
    'e⁺', 'H^0+', 'H⁰⁺', '[0C]', '((Ca100000)100000)'])('rejects an ambiguous or unsupported formula %s', (formula) => {
    expect(() => parseFormula(formula)).toThrow(FormulaError)
  })
})

describe('equation grammar and integer balancing', () => {
  it('parses coefficients, charges, phases, and reversible arrows without supplying identities', () => {
    expect(parseEquation('AgCl(s) + I⁻ (aq) ⇌ AgI↓ + Cl⁻(aq)')).toEqual({
      reversible: true,
      reactants: [{ formula: 'AgCl', coefficient: 1, phase: 's' }, { formula: 'I⁻', coefficient: 1, phase: 'aq' }],
      products: [{ formula: 'AgI', coefficient: 1, phase: 's' }, { formula: 'Cl⁻', coefficient: 1, phase: 'aq' }],
    })
    const half = parseEquation('Cu^2+ + 2 e− → Cu(s)')
    expect(half.reactants).toEqual([{ coefficient: 1, formula: 'Cu^2+' }, { coefficient: 2, formula: 'e−' }])
    expect(() => parseEquation('Ag⁺ + Cl⁻ → AgCl(aq)↓')).toThrow(/矛盾/)
  })

  it('finds the exact minimal integer ratios of a reduction and a half equation', () => {
    expect(balanceEquation(ironRedox)).toEqual({ status: 'balanced', reactants: [1, 5, 8], products: [1, 5, 4] })
    expect(balanceEquation({ reactants: ['Fe^3+', 'e⁻'], products: ['Fe^2+'] }))
      .toEqual({ status: 'balanced', reactants: [1, 1], products: [1] })
    expect(balanceEquation({ reactants: ['C2H6', 'O2'], products: ['CO2', 'H2O'] }))
      .toEqual({ status: 'balanced', reactants: [2, 7], products: [4, 6] })
  })

  it('requires one strictly positive ratio instead of silently dropping supplied species', () => {
    expect(balanceEquation({ reactants: ['C', 'O₂'], products: ['CO', 'CO₂'] }).status).toBe('ambiguous')
    expect(balanceEquation({ reactants: ['H₂', 'O₂'], products: ['H₂O', 'N₂'] }).status).toBe('impossible')
    expect(balanceEquation({ reactants: ['H₂O', 'H₂'], products: ['O₂'] }).status).toBe('impossible')
    expect(balanceEquation({ reactants: ['Xx'], products: ['H₂'] }).status).toBe('invalid')
  })
})

describe('reaction validation and deduplication', () => {
  it('checks atom and charge deltas independently, including the specified incorrect fifth-coefficient example', () => {
    expect(validateReaction(ironRedox)).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
    const edited = { ...ironRedox, reactants: ironRedox.reactants.map((entry, index) => index === 1 ? { ...entry, coefficient: 4 } : entry) }
    expect(validateReaction(edited)).toMatchObject({ valid: false, complete: true, atoms: { Fe: 1 }, charge: 2 })
    const unbalancedCharge = { reactants: [term('reduced', 'Fe²⁺')], products: [term('oxidized', 'Fe³⁺')] }
    expect(validateReaction(unbalancedCharge)).toMatchObject({ valid: false, atoms: {}, charge: 1 })
  })

  it('conserves explicit labels independently of unlabelled atoms and rejects inconsistent species IDs', () => {
    const isotopeMismatch = { reactants: [term('labelled', '¹³CO₂')], products: [term('unlabelled', 'CO₂')] }
    expect(validateReaction(isotopeMismatch)).toMatchObject({ valid: false, atoms: { '13C': -1, C: 1 }, charge: 0 })
    const mixedIds = { reactants: [term('same-id', 'O₂')], products: [term('same-id', 'N₂')] }
    expect(validateReaction(mixedIds)).toMatchObject({ valid: false, complete: false, issues: [{ code: 'inconsistent-species' }] })
  })

  it('normalizes scale, sorting, direction, and unchanged species without merging distinct phases or isomers', () => {
    const spectator = term('sodium', 'Na⁺', 3, 'aq')
    const scaled = { reactants: [{ ...oxygen, coefficient: 2 }, spectator, { ...hydrogen, coefficient: 4 }], products: [spectator, { ...water, coefficient: 4 }] }
    expect(reactionSignature(waterFormation)).toBe(reactionSignature(scaled))
    const backwards = { reactants: waterFormation.products, products: waterFormation.reactants }
    expect(reactionSignature(waterFormation)).toBe(reactionSignature(backwards))
    expect(reactionSignature(waterFormation, 'ordered')).not.toBe(reactionSignature(backwards, 'ordered'))
    expect(reactionSignature(waterFormation)).not.toBe(reactionSignature({ ...waterFormation, products: [{ ...water, phase: 'g' }] }))

    const ethanol = term('ethanol', 'CH₃CH₂OH')
    const dme = term('dimethyl-ether', 'CH₃OCH₃')
    const identity = { reactants: [ethanol], products: [ethanol] }
    expect(validateReaction(identity).issues.map(({ code }) => code)).toContain('no-net-change')
    expect(validateReaction({ reactants: [ethanol], products: [dme] }).valid).toBe(true)
  })
})

describe('stoichiometric inventory', () => {
  it('computes remaining inventories, simultaneous limiting reactants, and deterministic seek', () => {
    const model = prepareStoichiometry(waterFormation, { hydrogen: 4, oxygen: 2, water: 1 })
    expect(model).toMatchObject({ maxExtent: 2, minExtent: 0, limitingSpecies: ['hydrogen', 'oxygen'] })
    expect(model.sample(1)).toMatchObject({ amounts: { hydrogen: 2, oxygen: 1, water: 3 } })
    expect(model.sample(2)).toMatchObject({ amounts: { hydrogen: 0, oxygen: 0, water: 5 } })
    expect(model.sample(1)).toEqual(model.sample(1))
    expect(() => model.sample(2.1)).toThrow(/范围/)
  })

  it('keeps phase-specific quantities separate and only permits a reverse extent for a reversible record', () => {
    const liquid = term('water', 'H₂O', 1, 'l')
    const vapor = term('water', 'H₂O', 1, 'g')
    const formula = { reactants: [liquid], products: [vapor] }
    const initial = { [termKey(liquid)]: 3, [termKey(vapor)]: 1 }
    expect(computeStoichiometry({ ...formula, reversible: true }, initial, -0.5)).toMatchObject({
      minExtent: -1, maxExtent: 3, amounts: { 'water@l': 3.5, 'water@g': 0.5 },
    })
    expect(() => computeStoichiometry(formula, initial, -0.5)).toThrow(/范围/)
    expect(() => computeStoichiometry(formula, { water: 4 }, 0)).toThrow(/相态/)
  })

  it('rejects unknown or duplicate inventory keys and nonfinite values', () => {
    expect(() => computeStoichiometry(waterFormation, { extra: 1 }, 0)).toThrow(/未知物种/)
    expect(() => computeStoichiometry(waterFormation, { hydrogen: 2, 'hydrogen@g': 3 }, 0)).toThrow(/重复/)
    expect(() => computeStoichiometry(waterFormation, { hydrogen: Infinity }, 0)).toThrow(/有限/)
    expect(() => computeStoichiometry(waterFormation, { oxygen: -1 }, 0)).toThrow(/非负/)
  })
})
