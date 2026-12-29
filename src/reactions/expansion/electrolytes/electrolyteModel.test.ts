import { describe, expect, it } from 'vitest'
import { acetateKa, compareElectrolytes, defaultParameters, dilutionCsv, dilutionCurve, waterKw } from './electrolyteModel'

describe('equal-analytical-concentration electrolyte dilution', () => {
  it('matches an independent strong-acid charge-balance root including water', () => {
    for (const progress of [0, .25, .5, .75, 1]) {
      const { analytical, strong } = compareElectrolytes({ initial: .0001, decades: 6 }, progress)
      const expected = (analytical + Math.sqrt(analytical ** 2 + 4 * waterKw)) / 2
      expect(strong.hydrogen / expected).toBeCloseTo(1, 12)
      expect(strong.chloride).toBe(analytical)
      expect(strong.fraction).toBe(1)
    }
  })

  it('satisfies acetate mass action, electroneutrality and acid material balance', () => {
    for (const { analytical, weak } of dilutionCurve(defaultParameters)) {
      expect(weak.acid + weak.acetate).toBeCloseTo(analytical, 14)
      expect(weak.fraction).toBeCloseTo(weak.acetate / analytical, 12)
      expect(weak.hydrogen * weak.acetate / weak.acid).toBeCloseTo(acetateKa, 12)
      expect(weak.hydrogen * weak.hydroxide).toBeCloseTo(waterKw, 24)
      expect(Math.abs(weak.chargeResidual)).toBeLessThan(1e-14)
    }
    const first = compareElectrolytes(defaultParameters, 0)
    expect(first.strong.pH).toBeCloseTo(2, 6)
    const approximation = (Math.sqrt(acetateKa ** 2 + 4 * acetateKa * first.analytical) - acetateKa) / 2
    expect(first.weak.pH).toBeCloseTo(-Math.log10(approximation), 6)
    expect(first.strong.chargedSpecies).toBeGreaterThan(first.weak.chargedSpecies)
  })

  it('distinguishes a rising ionised fraction from a falling absolute ionic concentration', () => {
    const points = dilutionCurve({ initial: .0001, decades: 6 })
    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1]!.weak
      const current = points[index]!.weak
      expect(current.fraction).toBeGreaterThan(previous.fraction)
      expect(current.acetate).toBeLessThan(previous.acetate)
      expect(current.pH).toBeGreaterThan(previous.pH)
    }
    const mostDilute = points.at(-1)!.weak
    expect(mostDilute.pH).toBeCloseTo(7, 3)
    expect(mostDilute.fraction).toBeLessThan(acetateKa / (acetateKa + Math.sqrt(waterKw)))
    expect(mostDilute.hydrogen).toBeGreaterThan(500 * mostDilute.acetate)
  })

  it('exports the traceable sampled curve and rejects invalid input', () => {
    const curve = dilutionCurve({ initial: .01, decades: 3 })
    const csv = dilutionCsv(curve)
    expect(csv).toContain('OpenStax Chemistry 2e §14.3')
    expect(csv).toContain('盐酸 H₃O⁺ mol/L')
    expect(csv).toContain('乙酸 CH₃COO⁻ mol/L')
    expect(curve[50]?.analytical).toBeCloseTo(.01 / Math.sqrt(1000))
    expect(curve.at(-1)?.dilution).toBe(1000)
    expect(csv.split('\r\n').filter((row) => /^\d/.test(row))).toHaveLength(101)
    expect(() => compareElectrolytes({ initial: .01, decades: 7 }, 0)).toThrow()
    expect(() => compareElectrolytes(defaultParameters, NaN)).toThrow()
  })
})
