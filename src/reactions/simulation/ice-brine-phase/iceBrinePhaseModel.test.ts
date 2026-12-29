import { describe, expect, it } from 'vitest'
import { validateReaction } from '../../core'
import { iceBrineFreezingScene } from '../../data/ice-brine-freezing-scene'
import {
  brineIceLiquidusSaltMassPercent, createIceBrinePhaseSampler, iceBrineAtTemperature, iceBrineFreezingOnsetC,
  iceBrinePhase, iceBrineSpecies,
} from './iceBrinePhaseModel'

describe('ice and NaCl brine at equilibrium', () => {
  it('agrees with independently read Bodnar Table 1 values to their printed precision', () => {
    const tableRows = [[-1, 1.74], [-5, 7.86], [-10, 13.94], [-15, 18.63], [-20, 22.38]] as const
    for (const [temperatureC, publishedMassPercent] of tableRows) {
      expect(brineIceLiquidusSaltMassPercent(temperatureC)).toBeCloseTo(publishedMassPercent, 2)
    }
  })

  it('compares two initial salinities at the same temperature from the shared cursor', () => {
    const dilute = createIceBrinePhaseSampler(iceBrinePhase.defaultInput)(1)
    const concentrated = createIceBrinePhaseSampler(iceBrinePhase.comparisonInput)(1)
    expect(dilute.iceBrine).toMatchObject({ temperatureC: -10, phase: 'ice-and-liquid', dissolvedSaltGrams: 5 })
    expect(dilute.iceBrine.iceGrams).toBeCloseTo(100 - 5 / .13937, 10)
    expect(dilute.iceBrine.liquidSaltMassPercent).toBeCloseTo(13.937, 10)
    expect(concentrated.iceBrine).toMatchObject({
      temperatureC: -10, phase: 'liquid', liquidWaterGrams: 85, liquidSaltMassPercent: 15, iceGrams: 0,
    })
    expect(concentrated.endpoint).toBe(0)
  })

  it('finds the liquidus crossing on the correct side of the −10 °C checkpoint', () => {
    for (const initialSalt of [5, 15, 20]) {
      const onset = iceBrineFreezingOnsetC(initialSalt)
      expect(brineIceLiquidusSaltMassPercent(onset)).toBeCloseTo(initialSalt, 10)
      expect(iceBrineAtTemperature(initialSalt, onset + .01).phase).toBe('liquid')
      expect(iceBrineAtTemperature(initialSalt, onset - .01).phase).toBe('ice-and-liquid')
    }
    expect(iceBrineFreezingOnsetC(5)).toBeGreaterThan(-10)
    expect(iceBrineFreezingOnsetC(15)).toBeLessThan(-10)
  })

  it('conserves each component across 808 cursor samples and traverses the path reversibly', () => {
    for (const first of [0, .01, .4, 1, 1.4, 2, 3, 4]) {
      const sampler = createIceBrinePhaseSampler({ first, second: 4 })
      const initialWaterMol = sampler(0).amounts[iceBrineSpecies.liquidWater]!
      let previousIceGrams = 0
      for (let index = 0; index <= 100; index += 1) {
        const state = sampler(index / 100)
        const { iceGrams, liquidWaterGrams, dissolvedSaltGrams, liquidGrams, totalGrams } = state.iceBrine
        expect(iceGrams).toBeGreaterThanOrEqual(previousIceGrams)
        expect(iceGrams + liquidWaterGrams).toBeCloseTo(100 - first * 5, 11)
        expect(dissolvedSaltGrams).toBeCloseTo(first * 5, 11)
        expect(liquidWaterGrams + dissolvedSaltGrams).toBeCloseTo(liquidGrams, 11)
        expect(liquidGrams + iceGrams).toBeCloseTo(totalGrams, 11)
        expect(state.amounts[iceBrineSpecies.liquidWater]! + state.amounts[iceBrineSpecies.ice]!).toBeCloseTo(initialWaterMol, 11)
        previousIceGrams = iceGrams
      }

      expect(sampler(.3)).toEqual(sampler(.3))
      expect(sampler(0).iceBrine).toMatchObject({ phase: 'liquid', iceGrams: 0, temperatureC: 0 })
    }
  })

  it('covers the pure-water coexistence point, cold empty liquid and 0 °C limit', () => {
    expect(iceBrineAtTemperature(0, 0)).toMatchObject({ phase: 'liquid', iceGrams: 0, liquidGrams: 100, liquidSaltMassPercent: 0 })
    expect(iceBrineAtTemperature(0, -.01)).toMatchObject({ phase: 'ice', iceGrams: 100, liquidGrams: 0, liquidSaltMassPercent: null })
    const flat = createIceBrinePhaseSampler({ first: 4, second: 0 })(1)
    expect(flat.iceBrine.temperatureC).toBe(0)
    expect(flat.extent).toBe(0)
  })

  it('rejects values outside the verified phase region and distinguishes physical change in metadata', () => {
    expect(() => iceBrineAtTemperature(5, -21.2)).toThrow(RangeError)
    expect(() => iceBrineAtTemperature(25, -10)).toThrow(RangeError)
    expect(() => createIceBrinePhaseSampler({ first: Number.NaN, second: 2 })).toThrow(RangeError)
    expect(() => createIceBrinePhaseSampler({ first: 1, second: -1 })).toThrow(RangeError)
    expect(iceBrineFreezingScene.classification).toBe('physical-phase-transition')
    expect(validateReaction(iceBrineFreezingScene.reaction)).toMatchObject({ valid: true, complete: true, charge: 0 })
  })
})
