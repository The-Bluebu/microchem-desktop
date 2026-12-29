import { describe, expect, it } from 'vitest'
import { defaultExtraction, distributionRatio, extractionCsv, extractionPoint, planExtraction } from './extractionModel'

describe('ideal liquid–liquid equilibria', () => {
  it('distinguishes neutral partition coefficient from total concentration distribution', () => {
    expect(distributionRatio(4, 5, 5)).toBe(2)
    expect(distributionRatio(4, 4, 5)).toBeGreaterThan(2)
    expect(distributionRatio(4, 6, 5)).toBeLessThan(2)
  })

  it('agrees with independent calculations for fixed solvent volume and back extraction', () => {
    const plan = planExtraction({ ...defaultExtraction, coefficient: 4, forwardPh: 5, backPh: 5, portions: 2 })
    expect(plan.single).toBeCloseTo(20 / 3, 12)
    expect(plan.beforeRecovery).toBe(7.5)
    expect(plan.end).toEqual({ aqueous: 2.5, organic: 5, recovered: 2.5 })
    expect(extractionPoint(plan, 2 / 3)).toMatchObject({ aqueous: 2.5, organic: 7.5, recovered: 0 })
    expect(extractionPoint(plan, 1)).toMatchObject(plan.end)
    const single = planExtraction({ ...plan.input, portions: 1 })
    expect(single.beforeRecovery).toBeCloseTo(single.single, 12)
    expect(planExtraction({ ...plan.input, backPh: 8 }).end.recovered).toBeGreaterThan(7.4)
  })

  it('conserves the same solute amount across every stage and reported sample', () => {
    const plan = planExtraction(defaultExtraction)
    for (let index = 0; index <= 100; index += 1) {
      const point = extractionPoint(plan, index / 100)
      expect(Math.abs(point.residual)).toBeLessThan(1e-12)
      expect(Math.min(point.aqueous, point.organic, point.recovered)).toBeGreaterThanOrEqual(0)
    }
    const lines = extractionCsv(plan).trimEnd().split('\n')
    expect(lines.slice(8)).toHaveLength(101)
    expect(lines.at(-1)).toMatch(/^合并有机相后反萃,1,/)
    expect(lines[1]).toContain('chem.libretexts.org')
  })

  it('handles zero inventory and rejects malformed virtual inputs', () => {
    expect(planExtraction({ ...defaultExtraction, amount: 0 }).end).toEqual({ aqueous: 0, organic: 0, recovered: 0 })
    expect(() => planExtraction({ ...defaultExtraction, portions: 1.5 })).toThrow(RangeError)
    expect(() => planExtraction({ ...defaultExtraction, water: 0 })).toThrow(RangeError)
    expect(() => extractionPoint(planExtraction(defaultExtraction), NaN)).toThrow(RangeError)
  })
})
