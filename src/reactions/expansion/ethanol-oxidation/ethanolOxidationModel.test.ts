import { describe, expect, it } from 'vitest'
import { validateReaction } from '../../core'
import { describeCarbon, oxidationReactions, oxidationRoutes, planOxidation } from './ethanolOxidationModel'

describe('two successive formal ethanol oxidation ledgers', () => {
  it('validates both atom- and charge-balanced accounting equations', () => {
    for (const reaction of oxidationReactions) {
      expect(validateReaction(reaction)).toMatchObject({ valid: true, charge: 0, atoms: {} })
    }
  })

  it('shares the aldehyde endpoint, then allocates residual oxygen equivalents only to the acid branch', () => {
    const inventory = { ethanol: 4, oxygen: 3 }
    const stop = planOxidation(inventory, 'aldehyde')
    const continueToAcid = planOxidation(inventory, 'acid')
    expect(stop.at(1)).toEqual(continueToAcid.at(.5))
    expect(stop.at(1).amounts).toEqual({ ethanol: 0, ethanal: 4, acid: 0, oxygen: 1, water: 4 })
    expect(continueToAcid.at(1)).toMatchObject({
      amounts: { ethanol: 0, ethanal: 2, acid: 2, oxygen: 0, water: 4 },
      lostElectrons: 12, gainedElectrons: 12,
    })
  })

  it('blocks both transformations without equivalents and recognizes first-stage oxygen limitation', () => {
    expect(planOxidation({ ethanol: 4, oxygen: 0 }, 'acid').at(1).amounts)
      .toEqual({ ethanol: 4, ethanal: 0, acid: 0, oxygen: 0, water: 0 })
    expect(planOxidation({ ethanol: 4, oxygen: 1 }, 'acid').at(1).amounts)
      .toEqual({ ethanol: 2, ethanal: 2, acid: 0, oxygen: 0, water: 2 })
    expect(planOxidation({ ethanol: 4, oxygen: 6 }, 'acid').at(1).amounts)
      .toEqual({ ethanol: 0, ethanal: 0, acid: 4, oxygen: 2, water: 4 })
  })

  it('conserves atoms and electron equivalents across intermediate points, zero quantities and asymmetric inventories', () => {
    for (const route of oxidationRoutes) {
      for (const ethanol of [0, .25, 3.7, 12]) {
        for (const oxygen of [0, .25, 1.9, 12]) {
          const plan = planOxidation({ ethanol, oxygen }, route)
          for (const progress of [0, .27, .5, .71, 1]) {
            const point = plan.at(progress)
            expect(Object.values(point.amounts).every((value) => value >= 0)).toBe(true)
            expect(Object.values(point.residual).every((value) => Math.abs(value) < 1e-10)).toBe(true)
            expect(point.lostElectrons).toBeCloseTo(point.gainedElectrons, 10)
          }
        }
      }
    }
  })

  it('tracks two unchanged carbon labels and computes local oxidation numbers from bond orders', () => {
    const structures = ['ethanol', 'ethanal', 'acid'] as const
    expect(structures.map((id) => describeCarbon(id, 'C1').oxidation)).toEqual([-3, -3, -3])
    expect(structures.map((id) => describeCarbon(id, 'C2').oxidation)).toEqual([-1, 1, 3])
    expect(structures.map((id) => describeCarbon(id, 'C2').oxygenBondOrder)).toEqual([1, 2, 3])
  })

  it('rejects nonfinite inventory and out-of-range progress', () => {
    expect(() => planOxidation({ ethanol: NaN, oxygen: 2 }, 'acid')).toThrow('超出模型范围')
    expect(() => planOxidation({ ethanol: 2, oxygen: 13 }, 'acid')).toThrow('超出模型范围')
    expect(() => planOxidation({ ethanol: 2, oxygen: 2 }, 'acid').at(-0.1)).toThrow('模型进度')
  })
})
