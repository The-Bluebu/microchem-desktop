import { describe, expect, it } from 'vitest'
import { validateReaction } from '../../core'
import { defaultPeroxide, peroxideStages, planPeroxide } from './peroxideModel'

describe('two net reactions in the peroxide lesson', () => {
  it('retains the audited peroxide product before assigning any oxygen release', () => {
    expect(peroxideStages.every((record) => validateReaction(record).valid)).toBe(true)
    const model = planPeroxide(defaultPeroxide)
    expect(model.at(.5).amounts).toEqual({ 'sodium-peroxide': 0, 'hydrogen-peroxide': 4,
      'sodium-hydroxide': 8, water: 0, oxygen: 0 })
    expect(model.at(1).amounts).toEqual({ 'sodium-peroxide': 0, 'hydrogen-peroxide': 0,
      'sodium-hydroxide': 8, water: 4, oxygen: 2 })
    const retained = planPeroxide({ ...defaultPeroxide, decomposition: 25 }).at(1)
    expect(retained.amounts).toMatchObject({ 'hydrogen-peroxide': 3, oxygen: .5, water: 1 })
    expect(retained.electronsFromOxidation).toBe(1)
    expect(retained.electronsFromReduction).toBe(1)
  })

  it('conserves atoms along the schedule, including the water-limited region', () => {
    const model = planPeroxide({ sodium: 4, water: 3, decomposition: 65 })
    expect(model.limiting).toEqual(['water'])
    expect(model.limit).toBe(1.5)
    for (const progress of [0, .13, .49, .5, .74, .97, 1]) {
      const sample = model.at(progress)
      for (const value of Object.values(sample.atomResidual)) expect(Math.abs(value)).toBeLessThan(1e-12)
      expect(sample.electronsFromReduction).toBe(sample.electronsFromOxidation)
      for (const amount of Object.values(sample.amounts)) expect(amount).toBeGreaterThanOrEqual(0)
    }
    expect(planPeroxide({ ...defaultPeroxide, water: 0 }).at(1).amounts.oxygen).toBe(0)
    expect(() => planPeroxide({ ...defaultPeroxide, decomposition: 101 })).toThrow(RangeError)
    expect(() => model.at(NaN)).toThrow(RangeError)
  })
})
