import { describe, expect, it } from 'vitest'
import { createFluoriteSampler, fluorite, fluoriteIds } from './fluoriteModel'

describe('fluorite at fixed volume', () => {
  it('matches the cubic pure-water result and the independently solved common-ion case', () => {
    const pure = createFluoriteSampler({ first: 4, second: 0 })(1)
    const common = createFluoriteSampler({ first: 4, second: 4 })(1)
    expect(pure.endpoint).toBeCloseTo(Math.cbrt(fluorite.ksp / 4) * fluorite.volumeL, 13)
    expect(pure.endpoint * 1e6).toBeCloseTo(1.8449304673, 9)
    expect(common.endpoint * 1e6).toBeCloseTo(.8006261014, 9)
    expect(common.reactionQuotient / fluorite.ksp).toBeCloseTo(1, 10)
  })

  it('leaves an undersaturated endpoint when the solid inventory is exhausted', () => {
    const end = createFluoriteSampler({ first: .5, second: 0 })(1)
    expect(end.amounts[fluoriteIds.solid]).toBeCloseTo(0, 14)
    expect(end.fluorite.endpointRegime).toBe('undersaturated')
    expect(end.reactionQuotient / fluorite.ksp).toBeCloseTo(.0199053585, 9)
    expect(createFluoriteSampler({ first: 0, second: 4 })(1).extent).toBe(0)
  })

  it('conserves salt inventories and charge throughout the teaching interpolation', () => {
    for (const first of [0, .01, .5, 2, 4]) for (const second of [0, .1, 1, 4]) {
      const sample = createFluoriteSampler({ first, second })
      let previous = 0
      for (let index = 0; index <= 100; index++) {
        const frame = sample(index / 100)
        expect(frame.reactionQuotient + 1e-22).toBeGreaterThanOrEqual(previous)
        expect(Object.values(frame.amounts).every((value) => value >= 0)).toBe(true)
        expect(Math.abs(frame.fluorite.calciumResidualMol)).toBeLessThan(1e-18)
        expect(Math.abs(frame.fluorite.fluorideResidualMol)).toBeLessThan(1e-18)
        expect(Math.abs(frame.fluorite.chargeResidualMol)).toBeLessThan(1e-18)
        previous = frame.reactionQuotient
      }
    }
  })
})
