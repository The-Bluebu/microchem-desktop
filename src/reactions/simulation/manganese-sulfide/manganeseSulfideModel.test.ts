import { describe, expect, it } from 'vitest'
import { createManganeseSulfideSampler, manganeseSulfide, sulfideAlpha2 } from './manganeseSulfideModel'

const close = (actual: number, expected: number, tolerance: number) => Math.abs(actual - expected) <= tolerance

describe('manganese(II) sulfide dissolution sampler', () => {
  it('dissolves all solid in acidic solution and saturates in basic solution', () => {
    const acidic = createManganeseSulfideSampler({ first: 4, second: 7 })(1)
    expect(acidic.manganeseSulfide.endpointRegime).toBe('undersaturated')
    expect(close(acidic.amounts['manganese-ii-ion']!, 4e-6, 1e-12)).toBe(true)
    expect(acidic.reactionQuotient).toBeLessThan(manganeseSulfide.ksp)

    const basic = createManganeseSulfideSampler({ first: 4, second: 8 })(1)
    expect(basic.manganeseSulfide.endpointRegime).toBe('saturated')
    expect(basic.reactionQuotient / manganeseSulfide.ksp).toBeCloseTo(1, 6)
    expect(basic.amounts['manganese-ii-ion']!).toBeLessThan(4e-6)
    expect(basic.amounts['manganese-ii-sulfide']!).toBeGreaterThan(0)
  })

  it('decreases solubility by roughly one decade per pH unit above the sulfide pKa2 region', () => {
    const atEight = createManganeseSulfideSampler({ first: 4, second: 8 })(1).amounts['manganese-ii-ion']!
    const atNine = createManganeseSulfideSampler({ first: 4, second: 9 })(1).amounts['manganese-ii-ion']!
    expect(atNine).toBeLessThan(atEight)
    expect(atEight / atNine).toBeGreaterThan(2)
    expect(atEight / atNine).toBeLessThan(5)
  })

  it('keeps Mn and total sulfide balanced and reports free sulfide via the alpha2 fraction', () => {
    const sample = createManganeseSulfideSampler({ first: 4, second: 9 })(1)
    const { manganeseSulfide: diagnostics } = sample
    expect(close(sample.amounts['manganese-ii-sulfide']! + diagnostics.dissolvedManganeseMol, 4e-6, 1e-15)).toBe(true)
    expect(close(diagnostics.totalSulfideMol, diagnostics.dissolvedManganeseMol, 1e-15)).toBe(true)
    expect(close(diagnostics.freeSulfideMol, diagnostics.totalSulfideMol * diagnostics.alpha2, 1e-24)).toBe(true)
    expect(diagnostics.alpha2).toBeCloseTo(sulfideAlpha2(9), 15)
  })

  it('clamps pH and progress and uses the cited constants', () => {
    const sample = createManganeseSulfideSampler({ first: 1, second: 20 })
    expect(sample(1).manganeseSulfide.ph).toBe(14)
    expect(createManganeseSulfideSampler({ first: 1, second: -3 })(0).manganeseSulfide.ph).toBe(0)
    expect(sample(Number.NaN).time).toBe(0)
    expect(manganeseSulfide.ksp).toBe(2.3e-13)
    expect(manganeseSulfide.sources[0]!.locator).toContain('MnS')
    expect(manganeseSulfide.sources[1]!.locator).toContain('HS-')
  })
})