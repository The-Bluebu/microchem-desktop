import { describe, expect, it } from 'vitest'
import { phosphateAtPh, phosphateKa, phosphatePka, titratePhosphate } from './phosphateModel'

describe('triprotic phosphate model', () => {
  it('uses all three stepwise equilibria and equal adjacent forms at each pKa', () => {
    phosphatePka.forEach((pH, index) => {
      const point = phosphateAtPh(.01, pH)
      expect(point.pH).toBeCloseTo(pH, 11)
      expect(point.fractions[index]).toBeCloseTo(point.fractions[index + 1]!, 12)
      expect(Math.abs(point.chargeResidual)).toBeLessThan(1e-12)
    })
    expect(phosphateAtPh(.01, 0).fractions[0]).toBeGreaterThan(.99)
    expect(phosphateAtPh(.01, 14).fractions[3]).toBeGreaterThan(.97)
    const atEight = phosphateAtPh(.02, 8)
    expect(atEight.fractions[2]! / atEight.fractions[1]!).toBeCloseTo(phosphateKa[1] / 1e-8, 11)
  })

  it('keeps the correct inventories as volume changes without fixing pH', () => {
    const results = [0, 1, 2, 3].map((equivalents) => titratePhosphate(.01, 25, .01, equivalents))
    expect(results.map(({ baseVolume }) => baseVolume)).toEqual([0, 25, 50, 75])
    for (const [index, result] of results.entries()) {
      expect(result.total * (25 + result.baseVolume)).toBeCloseTo(.25, 12)
      expect(result.fractions.reduce((total, fraction) => total + fraction, 0)).toBeCloseTo(1, 12)
      expect(Math.abs(result.phosphateResidual)).toBeLessThan(1e-12)
      expect(Math.abs(result.chargeResidual)).toBeLessThan(1e-12)
      if (index > 0) expect(result.pH).toBeGreaterThan(results[index - 1]!.pH)
    }
    const third = results[3]!
    // The third stoichiometric point contains appreciable hydrolysed hydrogen phosphate.
    expect(third.fractions[2]).toBeGreaterThan(.5)
    expect(third.pH).toBeLessThan(phosphatePka[2]!)
  })

  it('rejects out-of-range virtual inputs', () => {
    expect(() => phosphateAtPh(.01, 14.1)).toThrow(RangeError)
    expect(() => titratePhosphate(.01, 0, .01, 1)).toThrow(RangeError)
    expect(() => titratePhosphate(.01, 25, 0, 1)).toThrow(RangeError)
    expect(() => titratePhosphate(.01, 25, .01, 4)).toThrow(RangeError)
  })
})
