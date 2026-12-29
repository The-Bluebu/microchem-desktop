import { describe, expect, it } from 'vitest'
import { reviewedSolubility } from '../../data/reviewed-solubility'
import { createBariumScan } from '../../expansion/barium-sulfate/bariumSulfateModel'
import { bariumPhaseSpecies, bariumSulfatePhase, createBariumSulfatePhaseSampler } from './bariumSulfatePhaseModel'

const { barium, sulfate, solid } = bariumPhaseSpecies
const { volumeL, ksp, defaultInput } = bariumSulfatePhase
const micromolesPerMole = 1e6
const equilibriumAmountProduct = ksp * (volumeL * micromolesPerMole) ** 2
const saturationInput = Math.sqrt(equilibriumAmountProduct)

/** Independent, rationalized quadratic root in micromoles. */
function expectedSolidMicromoles(first: number, second: number) {
  const excess = first * second - equilibriumAmountProduct
  return excess > 0
    ? 2 * excess / (first + second + Math.sqrt((first - second) ** 2 + 4 * equilibriumAmountProduct))
    : 0
}

describe('BaSO₄ precipitation in the shared player', () => {
  it('uses the canonical reviewed ions and provenance of the selected solubility product', () => {
    const reaction = reviewedSolubility.find(({ id }) => id === 'rx-reviewed-sp-barium-sulfate')
    expect(reaction?.reactants).toEqual([expect.objectContaining({ speciesId: solid, phase: 's', coefficient: 1 })])
    expect(reaction?.products).toEqual([
      expect.objectContaining({ speciesId: barium, phase: 'aq', coefficient: 1 }),
      expect.objectContaining({ speciesId: sulfate, phase: 'aq', coefficient: 1 }),
    ])
    expect(bariumSulfatePhase.temperatureC).toBe(25)
    expect(bariumSulfatePhase.logKsp).toBe(-9.970)
    expect(ksp).toBeCloseTo(1.071519305237606e-10, 23)
    expect(bariumSulfatePhase.source.locator).toContain('Barite')
    expect(bariumSulfatePhase.source.url).toContain('usgs.gov')
  })

  it('matches an independent root and the existing standalone solver at the same fixed composition', () => {
    const sample = createBariumSulfatePhaseSampler(defaultInput)
    const start = sample(0)
    const mid = sample(.5)
    const end = sample(1)
    const predicted = expectedSolidMicromoles(defaultInput.first, defaultInput.second)
    const standalone = createBariumScan({ barium: 25, sulfate: 40 }, 'mixing')(1)
    expect(defaultInput).toEqual({ first: 1, second: 1.6 })
    expect(start.amounts[solid]).toBe(0)
    expect(start.bariumSulfate.currentSaturation).toBe('supersaturated')
    expect(start.reactionQuotient).toBeCloseTo(1e-9, 22)
    expect(mid.bariumSulfate.currentSaturation).toBe('supersaturated')
    expect(mid.calculatedAtEquilibrium).toBe(false)
    expect(mid.extent * micromolesPerMole).toBeCloseTo(predicted / 2, 13)
    expect(end.extent * micromolesPerMole).toBeCloseTo(predicted, 13)
    expect(end.extent * micromolesPerMole / volumeL).toBeCloseTo(standalone.solidMicromolarReference, 12)
    expect(end.amounts[barium]).toBeGreaterThan(0)
    expect(end.amounts[sulfate]).toBeGreaterThan(0)
    expect(end.bariumSulfate.solidPresent).toBe(true)
    expect(end.bariumSulfate.currentSaturation).toBe('saturated')
    expect(end.calculatedAtEquilibrium).toBe(true)
  })

  it('preserves no-solid equilibria below and at saturation, including an absent ion', () => {
    for (const first of [0, .2, saturationInput * (1 - 1e-7), saturationInput]) {
      const sample = createBariumSulfatePhaseSampler({ first, second: saturationInput })
      expect(sample(1).bariumSulfate.currentSaturation).toBe(first === saturationInput ? 'saturated' : 'undersaturated')
      expect(sample(1).bariumSulfate.solidPresent).toBe(false)
      expect(sample(1).calculatedAtEquilibrium).toBe(true)
      expect(sample(1).amounts).toEqual(sample(0).amounts)
    }
    const justAbove = saturationInput * (1 + 1e-7)
    const end = createBariumSulfatePhaseSampler({ first: justAbove, second: saturationInput })(1)
    expect(end.extent).toBeGreaterThan(0)
    expect(end.extent * micromolesPerMole).toBeCloseTo(expectedSolidMicromoles(justAbove, saturationInput), 15)
    expect(end.bariumSulfate.currentSaturation).toBe('saturated')
  })

  it('conserves both components and charge at every sampled playback position', () => {
    for (const first of [0, .01, .2, saturationInput, 1, 4]) {
      for (const second of [0, .01, .2, saturationInput, 1.6, 4]) {
        const sample = createBariumSulfatePhaseSampler({ first, second })
        for (let index = 0; index <= 50; index++) {
          const state = sample(index / 50)
          const n = state.amounts
          expect(Object.values(n).every((value) => value >= 0)).toBe(true)
          expect(Math.abs(state.bariumSulfate.bariumResidualMol)).toBeLessThan(2e-21)
          expect(Math.abs(state.bariumSulfate.sulfateResidualMol)).toBeLessThan(2e-21)
          expect(Math.abs(state.bariumSulfate.chargeResidualMol)).toBeLessThan(4e-21)
          expect(Math.abs(n[solid]! + n[barium]! - first / micromolesPerMole)).toBeLessThan(2e-21)
          expect(Math.abs(n[solid]! + n[sulfate]! - second / micromolesPerMole)).toBeLessThan(2e-21)
        }
        const end = sample(1)
        expect(end.extent * micromolesPerMole).toBeCloseTo(expectedSolidMicromoles(first, second), 13)
        expect(end.reactionQuotient! / ksp).toBeLessThanOrEqual(1 + 1e-14)
        if (end.bariumSulfate.solidPresent) expect(end.reactionQuotient! / ksp).toBeCloseTo(1, 13)
      }
    }
  })

  it('keeps controls inside the dilute model and clamps the playback cursor', () => {
    expect(() => createBariumSulfatePhaseSampler({ first: -.1, second: 2 })).toThrow(RangeError)
    expect(() => createBariumSulfatePhaseSampler({ first: 1, second: 4.01 })).toThrow(RangeError)
    expect(() => createBariumSulfatePhaseSampler({ first: Infinity, second: 1 })).toThrow(RangeError)
    const sample = createBariumSulfatePhaseSampler(defaultInput)
    expect(sample(-.1)).toEqual(sample(0))
    expect(sample(1.1)).toEqual(sample(1))
    expect(sample(NaN)).toEqual(sample(0))
  })
})
