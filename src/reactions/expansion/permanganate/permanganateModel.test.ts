import { describe, expect, it } from 'vitest'
import { parseEquation, reactionSignature, validateReaction, type Term } from '../../core'
import {
  acidLimitedInputs, createPermanganateModel, defaultPermanganateInputs,
  permanganateHalves, permanganateReaction, permanganateSources,
} from './permanganateModel'

describe('酸性高锰酸根与亚铁离子的计量通道', () => {
  it('uses the same source-reviewed equation, balances both halves, and rejects the four-iron error', () => {
    expect(permanganateSources).toHaveLength(2)
    expect(permanganateSources.every((source) => source.url && source.locator)).toBe(true)
    expect(validateReaction(permanganateReaction)).toMatchObject({ valid: true, atoms: {}, charge: 0 })
    const unbalanced = {
      ...permanganateReaction,
      reactants: permanganateReaction.reactants.map((term) => term.speciesId === 'ferrous' ? { ...term, coefficient: 4 } : term),
    }
    expect(validateReaction(unbalanced)).toMatchObject({ valid: false, atoms: { Fe: 1 }, charge: 2 })

    const name = (terms: Readonly<ReturnType<typeof parseEquation>['reactants']>, factor = 1): Term[] => terms.map((term) =>
      ({ ...term, coefficient: term.coefficient * factor, speciesId: term.formula }))
    const [iron, manganese] = permanganateHalves.map(parseEquation)
    expect(iron?.reactants[0]?.formula).toBe('Fe²⁺')
    expect(manganese?.reactants[0]?.formula).toBe('MnO₄⁻')
    for (const half of [iron!, manganese!]) {
      expect(validateReaction({ reactants: name(half.reactants), products: name(half.products) }).valid).toBe(true)
    }
    const combined = {
      reactants: [...name(iron!.reactants, 5), ...name(manganese!.reactants)],
      products: [...name(iron!.products, 5), ...name(manganese!.products)],
    }
    expect(reactionSignature(combined)).toBe(reactionSignature({
      reactants: name(permanganateReaction.reactants),
      products: name(permanganateReaction.products),
    }))
  })

  it('uses independent 1:5:8 stoichiometric limits and differentiates acid exhaustion', () => {
    const defaultCase = createPermanganateModel(defaultPermanganateInputs)
    expect(defaultCase.extentMaxMmol).toBe(1)
    expect(defaultCase.limiting).toEqual(expect.arrayContaining(['permanganate', 'ferrous']))
    expect(defaultCase.acidLimited).toBe(false)
    expect(defaultCase.initialTrackedChargeMmol).toBe(21)
    expect(defaultCase.at(1)).toMatchObject({
      amounts: { permanganate: 0, ferrous: 0, proton: 4, 'manganese-ii-ion': 1, ferric: 5, water: 4 },
      electronsDonatedMmol: 5, electronsReceivedMmol: 5, trackedChargeMmol: 21, chargeResidualMmol: 0,
    })
    const limited = createPermanganateModel(acidLimitedInputs)
    expect(limited.extentMaxMmol).toBe(.5)
    expect(limited.limiting).toEqual(['proton'])
    expect(limited.acidLimited).toBe(true)
    expect(limited.at(1)).toMatchObject({
      amounts: { permanganate: .5, ferrous: 2.5, proton: 0, 'manganese-ii-ion': .5, ferric: 2.5, water: 2 },
      electronsDonatedMmol: 2.5, electronsReceivedMmol: 2.5, trackedChargeMmol: 13, chargeResidualMmol: 0,
    })
    const tied = createPermanganateModel({ permanganate: 1, ferrous: 5, proton: 8 })
    expect(tied.limiting).toHaveLength(3)
    expect(tied.acidLimited).toBe(true)
    expect(createPermanganateModel({ ...defaultPermanganateInputs, ferrous: 2 }).limiting).toEqual(['ferrous'])
    expect(createPermanganateModel({ ...defaultPermanganateInputs, permanganate: .3 }).limiting).toEqual(['permanganate'])
  })

  it('conserves all atoms, charge and formal electrons throughout the supported progression', () => {
    for (const permanganate of [0, .7, 2, 4]) {
      for (const ferrous of [0, 2.25, 8, 20]) {
        for (const proton of [0, 6.5, 12, 36]) {
          const scan = createPermanganateModel({ permanganate, ferrous, proton })
          for (const progress of [0, .092, .25, .5, .758, 1]) {
            const point = scan.at(progress)
            expect(point.extentMmol).toBeCloseTo(progress * Math.min(permanganate, ferrous / 5, proton / 8), 12)
            expect(point.electronsDonatedMmol).toBeCloseTo(5 * point.extentMmol, 12)
            expect(point.electronsReceivedMmol).toBeCloseTo(5 * point.extentMmol, 12)
            expect(Math.abs(point.chargeResidualMmol)).toBeLessThan(1e-11)
            expect(Math.abs(point.electronResidualMmol)).toBeLessThan(1e-11)
            expect(Object.values(point.atomResiduals).every((residual) => Math.abs(residual) < 1e-11)).toBe(true)
          }
        }
      }
    }
  })

  it('rejects invalid inventories and progress, and yields zero extent when an essential term is absent', () => {
    expect(() => createPermanganateModel({ ...defaultPermanganateInputs, ferrous: -1 })).toThrow(RangeError)
    expect(() => createPermanganateModel({ ...defaultPermanganateInputs, proton: Infinity })).toThrow(RangeError)
    const noAcid = createPermanganateModel({ ...defaultPermanganateInputs, proton: 0 })
    expect(() => noAcid.at(NaN)).toThrow(RangeError)
    expect(() => noAcid.at(1.05)).toThrow(RangeError)
    expect(noAcid.at(1)).toMatchObject({ extentMmol: 0, electronsDonatedMmol: 0, electronsReceivedMmol: 0 })
  })
})
