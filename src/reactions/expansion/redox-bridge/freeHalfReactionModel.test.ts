import { describe, expect, it } from 'vitest'
import { parseFormula, validateReaction } from '../../core'
import { combineFreeHalfReactions, freeHalfLengthLimit, type FreeHalfInputs } from './freeHalfReactionModel'
import { bridgeEquation } from './redoxBridgeModel'

const zinc = 'Zn(s) → Zn^2+(aq) + 2 e^-'
const copper = 'Cu²⁺(aq) + 2 e⁻ → Cu(s)'
const iron = 'Fe²⁺(aq) → Fe³⁺(aq) + e⁻'
const permanganate = 'MnO4^-(aq) + 8 H+(aq) + 5 e- → Mn^2+(aq) + 4 H2O(l)'
const basicZinc = 'Zn(s) + 4 OH^-(aq) → Zn(OH)4^2-(aq) + 2 e^-'
const basicOxygen = 'O₂(g) + 2 H₂O(l) + 4 e⁻ → 4 OH⁻(aq)'

function solve(first: string, second: string) {
  const result = combineFreeHalfReactions({ first, second })
  expect(result.status, result.status === 'invalid' ? result.message : '').toBe('balanced')
  if (result.status !== 'balanced') throw new Error(result.message)
  return result
}

describe('free half-reaction bookkeeping', () => {
  it('identifies directions from the electron positions regardless of input order', () => {
    const result = solve(permanganate, iron)
    expect(result).toMatchObject({ firstFactor: 1, secondFactor: 5, electronCount: 5, medium: 'acidic' })
    expect(result.first.direction).toBe('reduction')
    expect(result.second.direction).toBe('oxidation')
    expect(bridgeEquation(result.net)).toBe('MnO4^-(aq) + 8 H+(aq) + 5 Fe²⁺(aq) → Mn^2+(aq) + 4 H2O(l) + 5 Fe³⁺(aq)')
    expect(result.charge).toEqual({ reactants: 17, products: 17 })
    expect(result.atoms).toEqual([
      { species: 'Mn', reactants: 1, products: 1 }, { species: 'O', reactants: 4, products: 4 },
      { species: 'H', reactants: 8, products: 8 }, { species: 'Fe', reactants: 5, products: 5 },
    ])
  })

  it('normalizes charge spellings while canceling only matching species and phases', () => {
    const result = solve(basicZinc, basicOxygen)
    expect(result).toMatchObject({ medium: 'basic', firstFactor: 2, secondFactor: 1, electronCount: 4 })
    expect(result.canceledSpecies).toMatchObject([{ formula: 'OH^-', phase: 'aq', coefficient: 4 }])
    expect(bridgeEquation(result.net)).toBe('2 Zn(s) + 4 OH^-(aq) + O₂(g) + 2 H₂O(l) → 2 Zn(OH)4^2-(aq)')
    const phases = solve('H2(g) + H2O(l) → 2 H⁺(aq) + 2 e⁻ + H₂O(g)', copper)
    expect(phases.canceledSpecies).toEqual([])
    expect(bridgeEquation(phases.net)).toContain('H2O(l)')
    expect(bridgeEquation(phases.net)).toContain('H₂O(g)')

    const structures = solve('Zn(s) + CH3CH2OH(l) → Zn²⁺(aq) + CH3OCH3(l) + 2 e⁻', copper)
    expect(structures.canceledSpecies).toEqual([])
    expect(bridgeEquation(structures.net)).toBe('Zn(s) + CH3CH2OH(l) + Cu²⁺(aq) → Zn²⁺(aq) + CH3OCH3(l) + Cu(s)')
  })

  it('distinguishes the input electron ledger from the final coefficient reduction', () => {
    const result = solve('2 Zn(s) → 2 Zn²⁺(aq) + 4 e⁻', '3 Cu^2+(aq) + 6 e^- → 3 Cu(s)')
    expect(result).toMatchObject({ firstFactor: 3, secondFactor: 2, electronCount: 12, netDivisor: 6, medium: 'unspecified' })
    expect(bridgeEquation(result.combined)).toBe('6 Zn(s) + 6 Cu^2+(aq) → 6 Zn²⁺(aq) + 6 Cu(s)')
    expect(bridgeEquation(result.net)).toBe('Zn(s) + Cu^2+(aq) → Zn²⁺(aq) + Cu(s)')
  })

  it('checks only net medium markers in each half and preserves exact hydronium cancellation in the net', () => {
    const basicWithAcidSpectator = basicZinc.replace(' → ', ' + H^+(aq) → H⁺(aq) + ')
    expect(solve(basicWithAcidSpectator, basicOxygen).medium).toBe('basic')
    const hydroniumSource = 'H2(g) + 2 H2O(l) → 2 H3O+(aq) + 2 e⁻'
    const hydroniumSink = 'O2(g) + 4 H₃O⁺(aq) + 4 e^- → 6 H₂O(l)'
    const acid = solve(hydroniumSource, hydroniumSink)
    expect(acid.medium).toBe('acidic')
    expect(acid.canceledSpecies).toMatchObject([
      { formula: 'H2O', phase: 'l', coefficient: 4 },
      { formula: 'H₃O⁺', phase: 'aq', coefficient: 4 },
    ])
    expect(bridgeEquation(acid.net)).toBe('2 H2(g) + O2(g) → 2 H2O(l)')
    expect(combineFreeHalfReactions({ first: hydroniumSource, second: basicOxygen })).toMatchObject({ status: 'invalid', code: 'medium' })
  })

  it('keeps explicitly labelled isotopes separate from unlabeled element counts', () => {
    const result = solve('¹³CO(g) + H2O(l) → ¹³CO2(g) + 2 H⁺(aq) + 2 e⁻', copper)
    expect(result.atoms.find(({ species }) => species === '13C')).toEqual({ species: '13C', reactants: 1, products: 1 })
    expect(result.atoms.some(({ species }) => species === 'C')).toBe(false)
    expect(combineFreeHalfReactions({ first: '¹³CO(g) + H2O(l) → CO2(g) + 2 H⁺(aq) + 2 e⁻', second: copper }))
      .toMatchObject({ status: 'invalid', code: 'unbalanced', field: 'first', message: expect.stringMatching(/13C -1/u) })
  })

  it.each<[string, FreeHalfInputs, string, string?]>([
    ['empty', { first: '', second: copper }, 'input', 'first'],
    ['control characters', { first: zinc, second: `${copper}\n` }, 'input', 'second'],
    ['overlength', { first: `${' '.repeat(freeHalfLengthLimit)}${zinc}`, second: copper }, 'input', 'first'],
    ['missing electron', { first: 'Zn(s) → Zn²⁺(aq)', second: copper }, 'electron', 'first'],
    ['electron on both sides', { first: 'Zn(s) + e⁻ → Zn²⁺(aq) + 3 e⁻', second: copper }, 'electron', 'first'],
    ['duplicate electrons on one side', { first: 'Zn(s) → Zn²⁺(aq) + e⁻ + e⁻', second: copper }, 'electron', 'first'],
    ['electron with phase', { first: 'Zn(s) → Zn²⁺(aq) + 2 e⁻(aq)', second: copper }, 'phase', 'first'],
    ['electron as only product', { first: 'Zn(s) → 2 e⁻', second: copper }, 'unbalanced', 'first'],
    ['missing phase', { first: 'Zn → Zn²⁺(aq) + 2 e⁻', second: copper }, 'phase', 'first'],
    ['fractional coefficient', { first: zinc, second: `0.5 ${copper}` }, 'input', 'second'],
    ['zero coefficient', { first: `0 ${zinc}`, second: copper }, 'input', 'first'],
    ['arbitrary formula', { first: 'Mystery(s) → Zn²⁺(aq) + 2 e⁻', second: copper }, 'input', 'first'],
    ['unsigned multivalent number', { first: 'Zn(s) → Zn2+(aq) + 2 e⁻', second: copper }, 'input', 'first'],
    ['atom imbalance', { first: '2 Zn(s) → Zn²⁺(aq) + 2 e⁻', second: copper }, 'unbalanced', 'first'],
    ['charge imbalance', { first: 'Zn(s) → Zn²⁺(aq) + 3 e⁻', second: copper }, 'unbalanced', 'first'],
    ['reversible half', { first: zinc.replace('→', '⇌'), second: copper }, 'direction', 'first'],
    ['two oxidation halves', { first: zinc, second: iron }, 'direction'],
    ['two reduction halves', { first: copper, second: permanganate }, 'direction'],
    ['mixed media across halves', { first: basicZinc, second: permanganate }, 'medium'],
    ['mixed media within one half', { first: 'Zn(s) + H⁺(aq) + OH⁻(aq) → Zn²⁺(aq) + H₂O(l) + 2 e⁻', second: copper }, 'medium', 'first'],
    ['non-aqueous marker domain', { first: 'H₂(g) → 2 H⁺(g) + 2 e⁻', second: copper }, 'medium', 'first'],
    ['inverse halves', { first: zinc, second: 'Zn²⁺(aq) + 2 e⁻ → Zn(s)' }, 'empty-net'],
    ['coefficient overflow after scaling', { first: '49999 Zn(s) → 49999 Zn²⁺(aq) + 99998 e⁻', second: '33333 Fe³⁺(aq) + 33333 e⁻ → 33333 Fe²⁺(aq)' }, 'limit'],
  ])('rejects %s without emitting a net equation', (_name, input, code, field) => {
    const result = combineFreeHalfReactions(input)
    expect(result).toMatchObject({ status: 'invalid', code, field })
    expect(result).not.toHaveProperty('net')
  })

  it('matches brute-force minimal electron totals and independent atom and charge totals in 169 integer scenarios', () => {
    for (let a = 1; a <= 13; a += 1) {
      for (let b = 1; b <= 13; b += 1) {
        const result = solve(`${a} Zn(s) → ${a} Zn²⁺(aq) + ${2 * a} e⁻`, `${b} Fe³⁺(aq) + ${b} e⁻ → ${b} Fe²⁺(aq)`)
        let expected = 2 * a
        while (expected % b) expected += 2 * a
        expect(result.electronCount).toBe(expected)
        expect(result.firstFactor * 2 * a).toBe(expected)
        expect(result.secondFactor * b).toBe(expected)
        expect(validateReaction(result.combined).valid).toBe(true)
        expect(validateReaction(result.net)).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
        expect([...result.net.reactants, ...result.net.products].every(({ formula }) => Object.keys(parseFormula(formula).atoms).length)).toBe(true)
        expect(result.atoms).toEqual([{ species: 'Zn', reactants: 1, products: 1 }, { species: 'Fe', reactants: 2, products: 2 }])
        expect(result.charge).toEqual({ reactants: 6, products: 6 })
      }
    }
  })
})
