import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../../core'
import { electrolysisPoint, faradayConstant, halfReactions, waterElectrolysisCsv } from './waterElectrolysisModel'

function signedTerms(equations: readonly string[]) {
  const net = new Map<string, number>()
  for (const equation of equations) {
    const { reactants, products } = parseEquation(equation)
    for (const [sign, terms] of [[-1, reactants], [1, products]] as const) {
      for (const { formula, coefficient, phase } of terms) {
        const key = [formula, phase].filter(Boolean).join('@')
        net.set(key, (net.get(key) ?? 0) + sign * coefficient)
      }
    }
  }
  return Object.fromEntries([...net].filter(([, coefficient]) => coefficient !== 0))
}

describe('virtual water electrolysis charge bookkeeping', () => {
  it('balances both half-reactions individually and obtains the correct net expression', () => {
    for (const expression of Object.values(halfReactions)) {
      const parsed = parseEquation(expression)
      const withIdentity = (terms: typeof parsed.reactants) => terms.map((term) => ({ ...term, speciesId: term.formula }))
      const checks = validateReaction({ reactants: withIdentity(parsed.reactants), products: withIdentity(parsed.products) })
      expect(checks.valid, expression).toBe(true)
    }
    const sum = signedTerms([halfReactions.anode, halfReactions.cathode])
    expect(sum).toEqual(signedTerms([halfReactions.net]))
    expect(Object.keys(sum)).toHaveLength(3)
  })

  it('maps 4 mmol electrons to 2 mmol H₂, 1 mmol O₂ and expected model charge', () => {
    expect(faradayConstant).toBeCloseTo(96485.33212331, 6)
    const point = electrolysisPoint(4)
    expect(point.modelCharge).toBeCloseTo(385.941328493, 8)
    expect(point.hydrogenMmol).toBe(2)
    expect(point.oxygenMmol).toBe(1)
    expect(point.consumedWaterMmol).toBe(2)
  })

  it('retains atom/electron conservation and ratios for every nonzero sample', () => {
    for (const amount of [.001, .2, .625, 1, 2.849, 4]) {
      const point = electrolysisPoint(amount)
      expect(point.releasedElectronMmol).toBeCloseTo(amount, 13)
      expect(point.receivedElectronMmol).toBeCloseTo(amount, 13)
      expect(point.electronResidualMmol).toBeCloseTo(0, 14)
      expect(point.hydrogenResidualMmol).toBeCloseTo(0, 14)
      expect(point.oxygenResidualMmol).toBeCloseTo(0, 14)
      expect(point.ratio).toBeCloseTo(2, 14)
    }
    expect(electrolysisPoint(0).ratio).toBeUndefined()
    expect(() => electrolysisPoint(NaN)).toThrow()
    expect(() => electrolysisPoint(-1)).toThrow()
    expect(() => electrolysisPoint(4.01)).toThrow()
  })

  it('exports sourced 101-point data with nonzero ratios and an empty ratio at zero', () => {
    const csv = waterElectrolysisCsv()
    const samples = csv.split('\r\n').filter((row) => /^\d/.test(row))
    expect(samples).toHaveLength(101)
    expect(samples[0]!.split(',').at(-1)).toBe('')
    expect(Number(samples.at(-1)!.split(',').at(-1))).toBe(2)
    expect(csv).toContain('https://physics.nist.gov/cgi-bin/cuu/Value?f')
  })
})
