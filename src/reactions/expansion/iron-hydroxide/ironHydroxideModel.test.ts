import { describe, expect, it } from 'vitest'
import { parseEquation, reactionSignature, validateReaction, type Term } from '../../core'
import {
  createIronHydroxideModel, defaultIronInputs, ironHydroxideHalfEquations, ironHydroxideReaction,
} from './ironHydroxideModel'

describe('氢氧化亚铁氧化计量', () => {
  it('balances the phases, keeps the aqueous oxygen identity, and combines the formal half equations', () => {
    expect(validateReaction(ironHydroxideReaction)).toMatchObject({ valid: true, charge: 0, atoms: {} })
    expect(ironHydroxideReaction.reactants.find(({ speciesId }) => speciesId === 'oxygen')?.phase).toBe('aq')
    const [oxidation, reduction] = ironHydroxideHalfEquations.map(parseEquation)
    const identify = (terms: Readonly<ReturnType<typeof parseEquation>['reactants']>, factor: number): Term[] => terms
      .map((term) => ({ ...term, coefficient: term.coefficient * factor, speciesId: term.formula }))
    for (const half of [oxidation!, reduction!]) {
      expect(validateReaction({ reactants: identify(half.reactants, 1), products: identify(half.products, 1) }).valid).toBe(true)
    }
    const combined = {
      reactants: [...identify(oxidation!.reactants, 4), ...identify(reduction!.reactants, 1)],
      products: [...identify(oxidation!.products, 4), ...identify(reduction!.products, 1)],
    }
    const net = {
      reactants: identify(ironHydroxideReaction.reactants, 1),
      products: identify(ironHydroxideReaction.products, 1),
    }
    expect(reactionSignature(combined)).toBe(reactionSignature(net))
  })

  it('matches the oxygen-limited default and independent 4:1:2:4 ratios', () => {
    const model = createIronHydroxideModel(defaultIronInputs)
    expect(model.extentMaxMmol).toBe(.75)
    expect(model.limitingSpecies).toEqual(['oxygen'])
    expect(model.at(1)).toMatchObject({
      extentMmol: .75, ferrousMmol: 1, oxygenMmol: 0, ferricMmol: 3, waterConsumedMmol: 1.5,
      ferricFraction: .75, electronsLostMmol: 3, electronsGainedMmol: 3,
    })
    const excessOxygen = createIronHydroxideModel({ ferrousMmol: 2, oxygenMmol: 1.5 })
    expect(excessOxygen.limitingSpecies).toEqual(['iron-ii-hydroxide'])
    expect(excessOxygen.at(1)).toMatchObject({ ferrousMmol: 0, oxygenMmol: 1, ferricMmol: 2 })
    expect(createIronHydroxideModel({ ferrousMmol: 4, oxygenMmol: 1 }).limitingSpecies)
      .toEqual(expect.arrayContaining(['iron-ii-hydroxide', 'oxygen']))
  })

  it('conserves Fe, H, O and electron bookkeeping at arbitrary progress and amount bounds', () => {
    for (const ferrousMmol of [0, 1.75, 4, 8]) {
      for (const oxygenMmol of [0, .25, .75, 3]) {
        const model = createIronHydroxideModel({ ferrousMmol, oxygenMmol })
        for (const progress of [0, .123, .25, .5, .913, 1]) {
          const point = model.at(progress)
          expect(point.extentMmol).toBeCloseTo(progress * Math.min(ferrousMmol / 4, oxygenMmol), 12)
          expect(point.ferrousMmol + point.ferricMmol).toBeCloseTo(ferrousMmol, 12)
          expect(point.electronsLostMmol).toBeCloseTo(point.electronsGainedMmol, 12)
          expect(point.waterMmol).toBeGreaterThan(0)
          expect(Object.values(point.atomResiduals).every((residual) => Math.abs(residual) < 1e-12)).toBe(true)
        }
      }
    }
  })

  it('rejects invalid initial readings and positions and gives a zero extent without either reactant', () => {
    expect(() => createIronHydroxideModel({ ferrousMmol: -1, oxygenMmol: 1 })).toThrow(RangeError)
    expect(() => createIronHydroxideModel({ ferrousMmol: 0, oxygenMmol: Infinity })).toThrow(RangeError)
    const noOxygen = createIronHydroxideModel({ ferrousMmol: 4, oxygenMmol: 0 })
    expect(() => noOxygen.at(1.01)).toThrow(RangeError)
    expect(noOxygen.at(1)).toMatchObject({ ferrousMmol: 4, ferricMmol: 0, electronsGainedMmol: 0 })
    const noIron = createIronHydroxideModel({ ferrousMmol: 0, oxygenMmol: 1 })
    expect(noIron.at(.9)).toMatchObject({ oxygenMmol: 1, ferricMmol: 0, electronsLostMmol: 0 })
  })
})
