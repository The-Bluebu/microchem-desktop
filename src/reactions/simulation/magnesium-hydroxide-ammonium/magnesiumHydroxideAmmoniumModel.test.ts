import { describe, expect, it } from 'vitest'
import {
  ammoniumFraction, createMagnesiumHydroxideAmmoniumSampler, magnesiumHydroxideAmmonium,
} from './magnesiumHydroxideAmmoniumModel'

const sample = (first: number, second: number, progress = 1) =>
  createMagnesiumHydroxideAmmoniumSampler({ first, second })(progress)

describe('magnesium hydroxide dissolution in ammonium chloride', () => {
  it('stays saturated in pure water and matches Ksp at the endpoint', () => {
    const state = sample(4, 0)
    expect(state.endpoint).toBeGreaterThan(1.2e-6)
    expect(state.endpoint).toBeLessThan(1.4e-6)
    expect(state.magnesiumHydroxideAmmonium.endpointRegime).toBe('saturated')
    expect(state.magnesiumHydroxideAmmonium.ph).toBeGreaterThan(10.2)
    expect(state.magnesiumHydroxideAmmonium.ph).toBeLessThan(10.6)
    expect(state.reactionQuotient / magnesiumHydroxideAmmonium.ksp).toBeCloseTo(1, 6)
    expect(state.amounts['magnesium-hydroxide']).toBeGreaterThan(0)
  })

  it('dissolves the whole solid in excess ammonium chloride and stays undersaturated', () => {
    const state = sample(4, 200)
    expect(state.extent).toBeCloseTo(4e-6, 10)
    expect(state.magnesiumHydroxideAmmonium.endpointRegime).toBe('undersaturated')
    expect(state.magnesiumHydroxideAmmonium.ph).toBeGreaterThan(7.6)
    expect(state.magnesiumHydroxideAmmonium.ph).toBeLessThan(8.1)
    expect(state.reactionQuotient / magnesiumHydroxideAmmonium.ksp).toBeLessThan(1e-3)
    expect(state.amounts['magnesium-hydroxide']).toBe(0)
  })

  it('increases dissolved magnesium monotonically with the ammonium chloride dose', () => {
    const doses = [0, 10, 30, 60, 100, 200].map((second) => sample(4, second).extent)
    for (let index = 1; index < doses.length; index += 1) {
      expect(doses[index]).toBeGreaterThanOrEqual(doses[index - 1]! - 1e-15)
    }
    expect(doses.at(-1)).toBeGreaterThan(doses[0]! * 2)
  })

  it('closes magnesium, nitrogen, chloride and charge balances at every frame', () => {
    for (const dose of [0, 40, 200]) {
      for (const progress of [0, .25, .5, .75, 1]) {
        const state = sample(4, dose, progress)
        const detail = state.magnesiumHydroxideAmmonium
        expect(Math.abs(detail.magnesiumResidual)).toBeLessThan(1e-15)
        expect(Math.abs(detail.nitrogenResidual)).toBeLessThan(1e-15)
        expect(Math.abs(detail.chargeResidual)).toBeLessThan(1e-9)
        expect(detail.chlorideMol).toBeCloseTo(dose * 1e-6, 15)
        expect(state.amounts['chloride']).toBeCloseTo(dose * 1e-6, 15)
        expect(state.amounts['magnesium-ion']! + state.amounts['magnesium-hydroxide']!).toBeCloseTo(4e-6, 15)
      }
    }
  })

  it('keeps intermediate frames below saturation until the endpoint', () => {
    const half = sample(4, 200, .5)
    expect(half.extent).toBeCloseTo(2e-6, 10)
    expect(half.reactionQuotient / magnesiumHydroxideAmmonium.ksp).toBeLessThan(1)
    expect(half.magnesiumHydroxideAmmonium.ph).toBeLessThan(sample(4, 200).magnesiumHydroxideAmmonium.ph)
    expect(ammoniumFraction(half.magnesiumHydroxideAmmonium.ph)).toBeLessThan(1)
  })
})