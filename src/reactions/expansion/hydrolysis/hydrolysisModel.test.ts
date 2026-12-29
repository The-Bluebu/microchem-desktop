import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../../core'
import { waterKw } from '../electrolytes/electrolyteModel'
import {
  acetateKb, ammoniumKa, hydrolysisCsv, hydrolysisCurve, hydrolysisPoint, saltState, salts,
} from './hydrolysisModel'

function concentration(state: ReturnType<typeof saltState>, formula: string) {
  return state.ions.find((ion) => ion.formula === formula)!.concentration
}

describe('salt hydrolysis with explicit spectators', () => {
  it('balances the classroom expressions and distinguishes hydrolysis from salt dissolution', () => {
    for (const { equation } of salts) {
      const { reactants, products } = parseEquation(equation)
      const identify = (terms: typeof reactants) => terms.map((term) => ({ ...term, speciesId: term.formula }))
      expect(validateReaction({ reactants: identify(reactants), products: identify(products) }).valid, equation).toBe(true)
    }
    const neutral = saltState('nacl', .01)
    expect(neutral.pH).toBeCloseTo(7, 12)
    expect(neutral.converted).toBeUndefined()
    expect(concentration(neutral, 'Na⁺')).toBe(.01)
    expect(concentration(neutral, 'Cl⁻')).toBe(.01)
  })

  it('matches the independent weak-acid and weak-base approximation at 0.01 mol/L', () => {
    const [neutral, base, acid] = hydrolysisPoint(0).states
    const c = .01
    const waterFreeEstimate = (constant: number) => (Math.sqrt(constant ** 2 + 4 * constant * c) - constant) / 2
    expect(acid!.pH).toBeCloseTo(-Math.log10(waterFreeEstimate(ammoniumKa)), 3)
    expect(base!.pH).toBeCloseTo(14 + Math.log10(waterFreeEstimate(acetateKb)), 3)
    expect(neutral!.pH).toBeGreaterThan(acid!.pH)
    expect(neutral!.pH).toBeLessThan(base!.pH)
  })

  it('solves mass action and conserves acid-family material, water and charge across the sweep', () => {
    for (const { concentration: total, states: [neutral, base, acid] } of hydrolysisCurve) {
      const b = base!
      const a = acid!
      expect(concentration(b, 'CH₃COO⁻') + concentration(b, 'CH₃COOH')).toBeCloseTo(total, 15)
      expect(concentration(a, 'NH₄⁺') + concentration(a, 'NH₃')).toBeCloseTo(total, 15)
      expect(concentration(b, 'CH₃COOH') * b.hydroxide / concentration(b, 'CH₃COO⁻') / acetateKb).toBeCloseTo(1, 11)
      expect(concentration(a, 'NH₃') * a.hydrogen / concentration(a, 'NH₄⁺') / ammoniumKa).toBeCloseTo(1, 11)
      expect(concentration(b, 'Na⁺')).toBe(total)
      expect(concentration(a, 'Cl⁻')).toBe(total)
      for (const state of [neutral!, b, a]) {
        expect(Math.abs(state.chargeResidual)).toBeLessThan(1e-13)
        expect(Math.abs(state.massResidual)).toBeLessThan(1e-13)
        expect(state.hydrogen * state.hydroxide / waterKw).toBeCloseTo(1, 12)
      }
    }
  })

  it('shows both weak-salt pH curves approaching neutrality, with a higher conversion fraction and less product per litre', () => {
    const start = hydrolysisPoint(0)
    const end = hydrolysisPoint(1)
    expect(end.concentration).toBe(1e-8)
    for (const i of [1, 2]) {
      const before = start.states[i]!
      const after = end.states[i]!
      expect(Math.abs(after.pH - 7)).toBeLessThan(.001)
      expect(Math.abs(after.pH - 7)).toBeLessThan(Math.abs(before.pH - 7))
      expect(after.converted!.fraction).toBeGreaterThan(before.converted!.fraction)
      expect(after.converted!.concentration).toBeLessThan(before.converted!.concentration)
    }
    expect(() => hydrolysisPoint(NaN)).toThrow()
    expect(() => saltState('naac', .1)).toThrow()
  })

  it('exports all three compositions, units, conservation checks and 121 complete sampled rows', () => {
    const lines = hydrolysisCsv().split('\r\n')
    const columns = lines.find((line) => line.startsWith('稀释扫描 %'))!
    const sampled = lines.filter((line) => /^\d/.test(line))
    expect(hydrolysisCsv()).toContain('https://openstax.org/books/chemistry-2e/pages/14-4-hydrolysis-of-salts')
    expect(columns).toContain('氯化铵 NH₄⁺ mol/L')
    expect(columns).toContain('乙酸钠 CH₃COO⁻ mol/L')
    expect(columns).toContain('氯化钠 电荷残差 mol/L')
    expect(sampled).toHaveLength(121)
    for (const row of sampled) expect(row.split(',')).toHaveLength(columns.split(',').length)
  })
})
