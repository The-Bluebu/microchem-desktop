import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../../core'
import {
  aluminumAllocation, amphotericCsv, amphotericPoint, amphotericSeries, defaultAmphoteric, equations, waypoints,
} from './amphotericModel'

describe('ideal aluminum hydroxide two-sided stoichiometry', () => {
  it('balances both aqueous ends, the formal aluminate representation, and both restoration examples', () => {
    for (const expression of Object.values(equations)) {
      const parsed = parseEquation(expression)
      const terms = (side: typeof parsed.reactants) => side.map((term) => ({ ...term, speciesId: term.formula }))
      const result = validateReaction({ reactants: terms(parsed.reactants), products: terms(parsed.products) })
      expect(result.valid, expression).toBe(true)
    }
    expect(parseEquation(equations.formal).products.map(({ formula }) => formula)).toContain('AlO₂⁻')
    expect(parseEquation(equations.base).products.map(({ formula }) => formula)).toContain('[Al(OH)₄]⁻')
  })

  it('obeys the independent three-acid / one-base thresholds and excess budgets', () => {
    expect(aluminumAllocation(1, 1.5, 0)).toMatchObject({ solidAluminum: .5, acidAluminum: .5, region: 'acid-limited' })
    expect(aluminumAllocation(1, 3, 0)).toMatchObject({ solidAluminum: 0, acidAluminum: 1, region: 'acid-equivalent' })
    expect(aluminumAllocation(1, 4, 0)).toMatchObject({ acidRetained: 1, baseRetained: 0, region: 'acid-excess' })
    expect(aluminumAllocation(1, 0, .5)).toMatchObject({ solidAluminum: .5, alkalineAluminum: .5, region: 'base-limited' })
    expect(aluminumAllocation(1, 0, 1)).toMatchObject({ alkalineAluminum: 1, region: 'base-equivalent' })
    expect(aluminumAllocation(1, 0, 2)).toMatchObject({ baseRetained: 1, acidRetained: 0, region: 'base-excess' })
  })

  it('tracks reverse neutralization, restored solid, and opposite dissolved species', () => {
    const params = defaultAmphoteric
    expect(amphotericPoint(params, .5)).toMatchObject({ acidAluminum: 1, acidRetained: 1 })
    const midway = amphotericPoint(params, .75)
    expect(midway.region).toBe('acid-limited')
    expect(midway.solidAluminum).toBeCloseTo(2 / 3, 13)
    const restore = waypoints(params).find(({ label }) => label === '回到固相基准')!
    expect(amphotericPoint(params, restore.progress).solidAluminum).toBeCloseTo(1, 13)
    expect(amphotericPoint(params, 1)).toMatchObject({ alkalineAluminum: 1, baseRetained: 1 })

    const opposite = { ...params, first: 'base' as const, firstEquivalents: 2 }
    expect(amphotericPoint(opposite, .5)).toMatchObject({ alkalineAluminum: 1, baseRetained: 1 })
    expect(amphotericPoint(opposite, 1)).toMatchObject({ acidAluminum: 1, acidRetained: 1 })
  })

  it('closes all aluminum, positive charge and negative charge along either path', () => {
    for (const first of ['acid', 'base'] as const) {
      for (const concentration of [.5, 1, 3, 10]) {
        const series = amphotericSeries({ ...defaultAmphoteric, first, aluminumMmol: concentration })
        for (const state of series) {
          expect(state.solidAluminum + state.acidAluminum + state.alkalineAluminum).toBeCloseTo(concentration, 13)
          expect(state.acidAnion).toBe(state.acidMmol)
          expect(state.baseCation).toBe(state.baseMmol)
          expect(Math.abs(state.aluminumResidual)).toBeLessThan(1e-12)
          expect(Math.abs(state.chargeResidual)).toBeLessThan(1e-12)
        }
      }
    }
  })

  it('exports sampled charge and aluminum data, including a direct single-stage path', () => {
    const direct = { ...defaultAmphoteric, oppositeEquivalents: 0 }
    expect(amphotericPoint(direct, 1)).toMatchObject({ baseMmol: 0, acidMmol: 4, acidAluminum: 1 })
    expect(waypoints(direct).some(({ label }) => label === '回到固相基准')).toBe(false)
    const samples = amphotericCsv(defaultAmphoteric).split('\r\n').filter((line) => /^\d/.test(line))
    expect(samples.length).toBeGreaterThanOrEqual(121)
    expect(amphotericCsv(defaultAmphoteric)).toContain('15-3-coupled-equilibria')
    expect(amphotericCsv(defaultAmphoteric)).toContain('电荷残差 mmol')
    expect(() => amphotericPoint(defaultAmphoteric, NaN)).toThrow()
    expect(() => aluminumAllocation(0, 0, 0)).toThrow()
  })
})
