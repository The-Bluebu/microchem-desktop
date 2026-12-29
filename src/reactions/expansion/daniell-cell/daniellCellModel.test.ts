import { describe, expect, it } from 'vitest'
import { parseEquation, termKey, validateReaction } from '../../core'
import { daniellCases, daniellCsv, daniellEquations, daniellPoint, defaultDaniellSettings } from './daniellCellModel'

function coefficients(expressions: string[]) {
  const net: Record<string, number> = {}
  for (const expression of expressions) {
    const { reactants, products } = parseEquation(expression)
    const identify = (terms: typeof reactants) => terms.map((term) => ({ ...term, speciesId: term.formula }))
    expect(validateReaction({ reactants: identify(reactants), products: identify(products) }).valid).toBe(true)
    for (const [direction, terms] of [[-1, reactants], [1, products]] as const) {
      for (const term of identify(terms)) {
        const key = termKey(term)
        net[key] = (net[key] ?? 0) + direction * term.coefficient
      }
    }
  }
  return Object.fromEntries(Object.entries(net).filter(([, coefficient]) => coefficient !== 0))
}

describe('finite zinc-copper Daniell cell', () => {
  it('cancels electrons when adding the atom- and charge-balanced half-reactions', () => {
    const { anode, cathode, net } = daniellEquations
    expect(coefficients([anode, cathode])).toEqual(coefficients([net]))
    expect(coefficients([net])).toEqual({ 'Zn@s': -1, 'Cu²⁺@aq': -1, 'Zn²⁺@aq': 1, 'Cu@s': 1 })
  })

  it('distinguishes inventory limits, including simultaneous depletion', () => {
    for (const { id, inventory } of daniellCases) {
      expect(daniellPoint({ ...defaultDaniellSettings, ...inventory }, 1).capacityLimits).toEqual([id])
    }
    expect(daniellPoint({ ...defaultDaniellSettings, zinc: 2, copper: 2, bridge: 4 }, 1))
      .toMatchObject({ capacityLimits: ['zinc', 'copper', 'bridge'], extent: 2 })
    expect(daniellPoint({ ...defaultDaniellSettings, bridge: 0 }, 1)).toMatchObject({
      capacityLimits: ['bridge'], extent: 0, electronReceived: 0, cathodePotassium: 0, anodeNitrate: 0,
    })
  })

  it('independently closes the external electron and internal ion paths', () => {
    for (const opening of [{ circuitClosed: false }, { bridgeConnected: false }]) {
      expect(daniellPoint({ ...defaultDaniellSettings, ...opening }, 1)).toMatchObject({
        theoreticalExtent: 4, conducting: false, maxExtent: 0, extent: 0, electronReceived: 0,
        cathodePotassium: 0, anodeNitrate: 0, zincRemaining: 5, zincIons: 2, copperIons: 4,
        copperAdded: 0, remainingNitrate: 12, remainingPotassium: 12,
      })
    }
  })

  it('maintains independently calculated elemental and compartment charge balances throughout playback', () => {
    const settings = { ...defaultDaniellSettings, bridge: 4 }
    const end = daniellPoint(settings, 1)
    expect(end).toMatchObject({ extent: 2, zincRemaining: 3, zincIons: 4, copperIons: 2, copperAdded: 2,
      electronReceived: 4, electronReleased: 4, cathodePotassium: 4, anodeNitrate: 4, remainingNitrate: 0, remainingPotassium: 0 })
    expect(end.circuitCharge).toBeCloseTo(385.941328493, 8)
    const cases = [settings, { ...defaultDaniellSettings, zinc: 11.77, copper: 12, bridge: 23.32 },
      { ...defaultDaniellSettings, zinc: 7.2, copper: 1.41 }]
    for (const sample of cases) {
      for (const progress of [0, .03, .115, .5, .9, 1]) {
        const point = daniellPoint(sample, progress)
        for (const residual of Object.values(point.residuals)) expect(residual).toBeCloseTo(0, 10)
        expect(point.anodeNitrate).toBeCloseTo(point.electronReleased, 10)
        expect(point.cathodePotassium).toBeCloseTo(point.electronReceived, 10)
      }
    }
    expect(() => daniellPoint({ ...settings, zinc: -1 }, .5)).toThrow(RangeError)
    expect(() => daniellPoint({ ...settings, bridge: 24.1 }, .5)).toThrow(RangeError)
    expect(() => daniellPoint({ ...settings, copper: Infinity }, .5)).toThrow(RangeError)
    expect(() => daniellPoint(settings, NaN)).toThrow(RangeError)
  })

  it('exports 101 samples with terminal ledgers and source citations', () => {
    const csv = daniellCsv({ ...defaultDaniellSettings, bridge: 4 })
    const samples = csv.split('\r\n').filter((row) => /^\d/.test(row))
    expect(samples).toHaveLength(101)
    expect(samples[0]!.split(',').map(Number)).toEqual([0, 0, 5, 2, 4, 0, 0, 0, 0, 0, 4, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(samples.at(-1)!.split(',').slice(0, 12).map(Number)).toEqual([100, 2, 3, 4, 2, 2, 4, 4, 4, 4, 0, 0])
    expect(csv).toContain('17-2-galvanic-cells')
    expect(csv).toContain('17-3-electrode-and-cell-potentials')
  })
})
