import { describe, expect, it } from 'vitest'
import { ammoniaFraction, createSilverAmmoniaSampler, silverAmmonia } from './silverAmmoniaModel'

const close = (actual: number, expected: number, tolerance: number) => Math.abs(actual - expected) <= tolerance

describe('silver chloride / ammonia complexation sampler', () => {
  it('keeps almost all silver chloride solid in pure water', () => {
    const end = createSilverAmmoniaSampler({ first: 4, second: 0 })(1)
    expect(end.silverAmmonia.endpointRegime).toBe('saturated')
    expect(end.amounts['silver-chloride']!).toBeGreaterThan(3.8e-6)
    // Pure-water solubility of AgCl is sqrt(Ksp) = 1.26×10⁻⁵ mol/L → 0.126 µmol in 10 mL.
    expect(end.silverAmmonia.dissolvedSilverChlorideMol).toBeCloseTo(1.265e-7, 8)
    expect(end.reactionQuotient / silverAmmonia.ksp).toBeCloseTo(1, 6)
  })

  it('dissolves the whole charge in concentrated ammonia at pH 10', () => {
    const end = createSilverAmmoniaSampler({ first: 4, second: 200 })(1)
    expect(end.silverAmmonia.endpointRegime).toBe('undersaturated')
    expect(close(end.amounts['silver-chloride']!, 0, 1e-15)).toBe(true)
    expect(close(end.silverAmmonia.dissolvedSilverChlorideMol, 4e-6, 1e-15)).toBe(true)
    expect(end.reactionQuotient).toBeLessThan(silverAmmonia.ksp)
    expect(end.silverAmmonia.complexMol).toBeGreaterThan(3.9e-6)
  })

  it('conserves silver, chloride and nitrogen at the endpoint', () => {
    const end = createSilverAmmoniaSampler({ first: 4, second: 60 })(1)
    expect(Math.abs(end.silverAmmonia.silverResidualMol)).toBeLessThan(1e-15)
    expect(Math.abs(end.silverAmmonia.chlorideResidualMol)).toBeLessThan(1e-15)
    expect(Math.abs(end.silverAmmonia.nitrogenResidualMol)).toBeLessThan(1e-15)
    // Dissolved chloride equals free silver plus complexed silver.
    expect(end.amounts['chloride']!).toBeCloseTo(end.silverAmmonia.freeSilverMol + end.silverAmmonia.complexMol, 12)
  })

  it('increases dissolved silver chloride monotonically with the ammonia dose', () => {
    const doses = [0, 5, 20, 60, 200]
    const dissolved = doses.map((dose) => createSilverAmmoniaSampler({ first: 4, second: dose })(1).silverAmmonia.dissolvedSilverChlorideMol)
    for (let index = 1; index < dissolved.length; index += 1) expect(dissolved[index]!).toBeGreaterThanOrEqual(dissolved[index - 1]!)
    // 60 µmol ammonia is still below the amount needed to dissolve all 4 µmol of solid.
    expect(createSilverAmmoniaSampler({ first: 4, second: 60 })(1).silverAmmonia.endpointRegime).toBe('saturated')
  })

  it('uses the free-ammonia fraction from the ammonium equilibrium and clamps progress', () => {
    expect(ammoniaFraction(10)).toBeCloseTo(silverAmmonia.ka / (1e-10 + silverAmmonia.ka), 12)
    expect(ammoniaFraction(7)).toBeLessThan(.01)
    const sample = createSilverAmmoniaSampler({ first: 4, second: 100 })
    expect(sample(Number.NaN).time).toBe(0)
    expect(sample(-2).time).toBe(0)
    expect(sample(3).time).toBe(1)
    expect(silverAmmonia.sources.map(({ locator }) => locator).join(' ')).toContain('AgCl')
  })

  it('keeps the instantaneous quotient and nitrogen pool consistent during playback', () => {
    const sample = createSilverAmmoniaSampler({ first: 4, second: 60 })
    const start = sample(0)
    expect(start.reactionQuotient).toBe(0)
    expect(start.silverAmmonia.freeAmmoniaMol + start.silverAmmonia.ammoniumMol)
      .toBeCloseTo(start.silverAmmonia.totalNitrogenMol, 15)

    const middle = sample(.5)
    const state = middle.silverAmmonia
    expect(state.dissolvedSilverChlorideMol).toBeCloseTo(middle.amounts.chloride!, 15)
    expect(state.dissolvedSilverChlorideMol).toBeLessThan(sample(1).silverAmmonia.dissolvedSilverChlorideMol)
    expect(middle.reactionQuotient).toBeLessThan(silverAmmonia.ksp)
    expect(middle.reactionQuotient).toBeCloseTo(
      (state.freeSilverMol / silverAmmonia.volumeL) * (middle.amounts.chloride! / silverAmmonia.volumeL), 18,
    )
    expect(state.freeAmmoniaMol + state.ammoniumMol + 2 * state.complexMol)
      .toBeCloseTo(state.totalNitrogenMol, 15)
    expect(middle.amounts.ammonia).toBeCloseTo(state.freeAmmoniaMol + state.ammoniumMol, 15)
    expect(Math.abs(state.nitrogenResidualMol)).toBeLessThan(1e-15)

    const noSolid = createSilverAmmoniaSampler({ first: 0, second: 60 })(1)
    expect(noSolid.silverAmmonia.freeAmmoniaMol + noSolid.silverAmmonia.ammoniumMol)
      .toBeCloseTo(60e-6, 15)
    expect(Math.abs(noSolid.silverAmmonia.nitrogenResidualMol)).toBeLessThan(1e-15)
  })
})
