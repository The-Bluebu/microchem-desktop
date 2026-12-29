import { describe, expect, it } from 'vitest'
import { aceticAcidDilutionScene } from '../data/acetic-acid-dilution-scene'
import { referenceReactions } from '../data/library'
import { reviewedAcidDissociations } from '../data/reviewed-acid-dissociations'
import { createAceticAcidDilutionSampler } from './aceticAcidDilution'

const at = (acid: number, salt: number, volume = 5) =>
  createAceticAcidDilutionSampler({ first: acid, second: salt, volume, equilibriumK: 10 })

describe('acetic acid dilution and the common ion', () => {
  it('uses the original source record, only counted through the player', () => {
    const record = aceticAcidDilutionScene.reaction
    const source = reviewedAcidDissociations.find((row) => row.id === record.id)!
    expect(record.sources).toEqual(source.sources)
    expect(record.reviewState).toEqual(source.reviewState)
    expect(referenceReactions.some((row) => row.id === record.id)).toBe(false)
  })

  it('raises the acetate fraction while lowering its concentration during acid-only dilution', () => {
    const sample = at(4, 0)
    expect(sample(1).aceticDilution.acetateConcentration).toBeLessThan(sample(0).aceticDilution.acetateConcentration)
    expect(sample(1).aceticDilution.acetateFraction).toBeGreaterThan(sample(0).aceticDilution.acetateFraction!)
    expect(sample(1).aceticDilution.pH).toBeCloseTo(4.5229, 4)
  })

  it('counts salt separately, closes balances and solves equilibrium across the whole volume sweep', () => {
    expect(at(4, 4)(1).aceticDilution.netAcetateMol).toBeLessThan(at(4, 0)(1).aceticDilution.netAcetateMol)
    for (const progress of [0, .25, .5, .75, 1]) {
      const sample = at(4, 4)(progress)
      expect(Math.abs(sample.aceticDilution.chargeResidual)).toBeLessThan(1e-12)
      expect(sample.amounts['acetic-acid']! + sample.amounts.acetate!).toBeCloseTo(8e-6, 14)
      expect(sample.amounts.sodium).toBeCloseTo(4e-6, 14)
      expect(sample.reactionQuotient).toBeCloseTo(1.8e-5, 12)
    }
  })

  it('keeps pure water neutral and reports undefined fraction in the absence of an acid family', () => {
    const water = at(0, 0)(.5)
    expect(water.aceticDilution.pH).toBeCloseTo(7, 10)
    expect(water.aceticDilution.acetateFraction).toBeNull()
    expect(water.reactionQuotient).toBeUndefined()
    expect(at(0, 4)(1).aceticDilution.netAcetateMol).toBeLessThan(0)
    expect(at(4, 0, 1)(1).aceticDilution.volumeL).toBe(.01)
  })
})
