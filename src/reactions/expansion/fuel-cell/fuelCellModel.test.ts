import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../../core'
import { fuelCellCases, fuelCellCsv, fuelCellEquations, fuelCellPoint } from './fuelCellModel'

function coefficients(expressions: readonly string[]) {
  const balance = new Map<string, number>()
  for (const expression of expressions) {
    const { reactants, products } = parseEquation(expression)
    const identify = (terms: typeof reactants) => terms.map((term) => ({ ...term, speciesId: term.formula }))
    expect(validateReaction({ reactants: identify(reactants), products: identify(products) }).valid, expression).toBe(true)
    for (const [direction, terms] of [[-1, reactants], [1, products]] as const) {
      for (const { formula, phase, coefficient } of terms) {
        const key = `${formula}:${phase ?? ''}`
        balance.set(key, (balance.get(key) ?? 0) + direction * coefficient)
      }
    }
  }
  return Object.fromEntries([...balance].filter(([, value]) => value !== 0))
}

describe('hydrogen fuel cell material and charge model', () => {
  it('individually balances the half-reactions and removes only intermediate carriers from the net', () => {
    const { anode, cathode, net } = fuelCellEquations
    expect(coefficients([anode, cathode])).toEqual(coefficients([net]))
    expect(coefficients([net])).toEqual({ 'H₂:g': -2, 'O₂:g': -1, 'H₂O:l': 2 })
  })

  it('yields the correct charge and residual inventories for each limiting regime', () => {
    for (const scenario of fuelCellCases) {
      const point = fuelCellPoint(scenario.inventory, 1)
      expect(point.limiting).toBe(scenario.id)
      expect(Math.min(point.hydrogenRemaining, point.oxygenRemaining)).toBe(0)
    }
    const point = fuelCellPoint({ hydrogen: 4, oxygen: 1 }, 1)
    expect(point).toMatchObject({ hydrogenRemaining: 2, oxygenRemaining: 0, waterProduced: 2,
      electronReleased: 4, electronReceived: 4, protonProduced: 4, protonConsumed: 4 })
    expect(point.circuitCharge).toBeCloseTo(385.941328493, 8)
    expect(fuelCellPoint({ hydrogen: 0, oxygen: 3 }, 1)).toMatchObject({ maxExtent: 0, oxygenRemaining: 3, circuitCharge: 0 })
  })

  it('keeps the intermediate and elemental balances throughout the complete progress range', () => {
    for (const inventory of [{ hydrogen: 12, oxygen: 8 }, { hydrogen: 3.17, oxygen: 6.25 }, { hydrogen: 7.2, oxygen: 1.41 }]) {
      for (const progress of [0, .03, .115, .5, .9, 1]) {
        const point = fuelCellPoint(inventory, progress)
        expect(point.waterProduced).toBeCloseTo(2 * point.oxygenConsumed, 10)
        expect(point.protonProduced).toBeCloseTo(point.electronReleased, 10)
        for (const residual of Object.values(point.residuals)) expect(residual).toBeCloseTo(0, 10)
      }
    }
    expect(() => fuelCellPoint({ hydrogen: -1, oxygen: 5 }, .5)).toThrow(RangeError)
    expect(() => fuelCellPoint({ hydrogen: 2, oxygen: Infinity }, .5)).toThrow(RangeError)
    expect(() => fuelCellPoint({ hydrogen: 2, oxygen: 1 }, NaN)).toThrow(RangeError)
  })

  it('exports independently inspectable 101-point data with source references', () => {
    const csv = fuelCellCsv({ hydrogen: 4, oxygen: 1 })
    const samples = csv.split('\r\n').filter((row) => /^\d/.test(row))
    expect(samples).toHaveLength(101)
    expect(samples[0]!.split(',').map(Number)).toEqual([0, 0, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(samples.at(-1)!.split(',').slice(0, 9).map(Number)).toEqual([100, 1, 2, 0, 2, 4, 4, 4, 4])
    expect(csv).toContain('https://www.energy.gov/eere/fuelcells/fuel-cells')
    expect(csv).toContain('图 17.14')
  })
})
