import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../../core'
import { defaultGasCompetition, gasCompetitionControls, methaneEquation, monoxideEquation, solveGasCompetition } from './gasCompetitionModel'

describe('ideal fixed-volume gas competition', () => {
  it('recovers two known extents from independently calculated equilibrium constants', () => {
    const carbon = 1.25
    const hydrogen = 4
    const volume = 1.5
    const ch4 = .2
    const co = .25
    const co2 = .8
    const h2 = 2.95
    const water = .65
    const logMethaneK = Math.log10((ch4 / volume) * (water / volume) ** 2 / ((co2 / volume) * (h2 / volume) ** 4))
    const logMonoxideK = Math.log10((co / volume) * (water / volume) / ((co2 / volume) * (h2 / volume)))
    const { amounts, conversion, methaneSelectivity } = solveGasCompetition({ carbon, hydrogen, volume, logMethaneK, logMonoxideK })
    expect(amounts).toEqual({
      carbon: expect.closeTo(co2, 10), hydrogen: expect.closeTo(h2, 10), methane: expect.closeTo(ch4, 10),
      monoxide: expect.closeTo(co, 10), water: expect.closeTo(water, 10),
    })
    expect(conversion).toBeCloseTo((ch4 + co) / carbon, 10)
    expect(methaneSelectivity).toBeCloseTo(ch4 / (ch4 + co), 10)
  })

  it('keeps positive amounts, both mass-action conditions and all three element inventories throughout the control extremes', () => {
    const params = Object.entries(gasCompetitionControls) as [keyof typeof gasCompetitionControls, { min: number; max: number }][]
    for (let index = 0; index < 2 ** params.length; index += 1) {
      const input = { ...defaultGasCompetition }
      params.forEach(([key, bounds], bit) => { input[key] = index & (1 << bit) ? bounds.max : bounds.min })
      const row = solveGasCompetition(input)
      expect(Object.values(row.amounts).every((amount) => amount > 0)).toBe(true)
      expect(row.conversion).toBeGreaterThan(0)
      expect(row.conversion).toBeLessThan(1)
      for (const residual of Object.values(row.conservation)) expect(Math.abs(residual)).toBeLessThan(1e-12)
      expect(Math.abs(row.methaneLogResidual)).toBeLessThan(1e-8)
      expect(Math.abs(row.monoxideLogResidual!)).toBeLessThan(1e-8)
    }
  })

  it('separates changing selectivity, changing conversion and removing a competing reaction', () => {
    const baseline = solveGasCompetition(defaultGasCompetition)
    const noCompetitor = solveGasCompetition(defaultGasCompetition, false)
    expect(noCompetitor.methaneSelectivity).toBe(1)
    expect(noCompetitor.amounts.monoxide).toBe(0)
    expect(noCompetitor.monoxideLogResidual).toBeNull()
    expect(noCompetitor.amounts.methane).toBeGreaterThan(baseline.amounts.methane)
    const expanded = solveGasCompetition({ ...defaultGasCompetition, volume: 4 })
    const strongerCompetingChannel = solveGasCompetition({ ...defaultGasCompetition, logMonoxideK: 2 })
    expect(expanded.amounts.methane).toBeLessThan(baseline.amounts.methane)
    expect(expanded.amounts.monoxide).toBeGreaterThan(baseline.amounts.monoxide)
    expect(strongerCompetingChannel.methaneSelectivity).toBeLessThan(baseline.methaneSelectivity)
  })

  it('rejects invalid model inputs and validates both written reactions independently', () => {
    expect(() => solveGasCompetition({ ...defaultGasCompetition, volume: 0 })).toThrow(RangeError)
    expect(() => solveGasCompetition({ ...defaultGasCompetition, logMethaneK: NaN })).toThrow(RangeError)
    for (const equation of [methaneEquation, monoxideEquation]) {
      const parsed = parseEquation(equation)
      const name = (term: typeof parsed.reactants[number]) => ({ ...term, speciesId: term.formula })
      expect(validateReaction({ reactants: parsed.reactants.map(name), products: parsed.products.map(name) }).valid).toBe(true)
    }
  })
})
