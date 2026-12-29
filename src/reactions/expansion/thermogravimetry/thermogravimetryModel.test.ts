import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../../core'
import { createThermogravimetryModel, molarMasses, pureCalciteLossFraction } from './thermogravimetryModel'

describe('方解石热重理想模型', () => {
  it('conserves the atoms and molar mass of the phased reaction', () => {
    const { reactants, products } = parseEquation('CaCO₃(s) → CaO(s) + CO₂(g)')
    const identify = <T extends { formula: string }>(terms: T[]) => terms.map((term) => ({ ...term, speciesId: term.formula }))
    expect(validateReaction({ reactants: identify(reactants), products: identify(products) }).valid).toBe(true)
    expect(molarMasses.calcite).toBeCloseTo(100.086, 11)
    expect(molarMasses.lime).toBeCloseTo(56.077, 11)
    expect(molarMasses.gas).toBeCloseTo(44.009, 11)
    expect(molarMasses.lime + molarMasses.gas).toBeCloseTo(molarMasses.calcite, 11)
  })

  it('starts with all calcite and shows the ideal mass loss of a pure sample', () => {
    const model = createThermogravimetryModel({ sampleMassMg: 50, inertPercent: 0 })
    expect(model.at(0).remainingCalciteMassMg).toBe(50)
    expect(model.at(0).limeMassMg).toBe(0)
    expect(model.at(0).gasMassMg).toBe(0)
    expect(model.at(1).remainingCalciteMassMg).toBe(0)
    expect(model.at(1).gasMassMg).toBeCloseTo(50 * 44.009 / 100.086, 11)
    expect(model.at(1).solidMassMg).toBeCloseTo(50 * 56.077 / 100.086, 11)
    expect(model.at(1).lostFraction).toBeCloseTo(pureCalciteLossFraction, 13)
    expect(model.at(1).lostFraction * 100).toBeCloseTo(43.97, 2)
  })

  it('conserves the whole sample plus escaped gas at intermediate progress and with inert mass', () => {
    for (const mass of [5, 50, 100]) {
      for (const inertPercent of [0, 25, 99, 100]) {
        const model = createThermogravimetryModel({ sampleMassMg: mass, inertPercent })
        for (const progress of [0, .25, .5, .75, 1]) {
          const point = model.at(progress)
          expect(point.inertMassMg).toBeCloseTo(mass * inertPercent / 100, 11)
          expect(point.solidMassMg + point.gasMassMg).toBeCloseTo(mass, 11)
          expect(point.extentMmol).toBeLessThanOrEqual(model.initialCalciteMmol)
          expect(Math.abs(point.massBalanceResidualMg)).toBeLessThan(1e-11)
        }
        expect(model.at(1).lostFraction / pureCalciteLossFraction).toBeCloseTo(1 - inertPercent / 100, 11)
      }
    }
  })

  it('keeps a completely inert sample flat over the entire progress range', () => {
    const model = createThermogravimetryModel({ sampleMassMg: 25, inertPercent: 100 })
    expect(model.initialCalciteMmol).toBe(0)
    expect(model.at(.5).solidMassMg).toBe(25)
    expect(model.at(1).gasMassMg).toBe(0)
    expect(model.at(1).lostFraction).toBe(0)
  })

  it('rejects nonfinite and out-of-range sample conditions and progress', () => {
    expect(() => createThermogravimetryModel({ sampleMassMg: 0, inertPercent: 0 })).toThrow(RangeError)
    expect(() => createThermogravimetryModel({ sampleMassMg: Infinity, inertPercent: 0 })).toThrow(RangeError)
    expect(() => createThermogravimetryModel({ sampleMassMg: 100, inertPercent: -1 })).toThrow(RangeError)
    const model = createThermogravimetryModel({ sampleMassMg: 100, inertPercent: 10 })
    expect(() => model.at(-.1)).toThrow(RangeError)
    expect(() => model.at(1.01)).toThrow(RangeError)
    expect(() => model.at(NaN)).toThrow(RangeError)
  })
})
