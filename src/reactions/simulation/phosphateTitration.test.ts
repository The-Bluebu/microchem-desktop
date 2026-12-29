import { describe, expect, it } from 'vitest'
import { validateReaction } from '../core'
import { phosphateTitrationScene } from '../data/phosphate-titration-scene'
import { phosphatePka } from '../expansion/phosphate-equilibrium/phosphateModel'
import { createSimulationSampler, defaults } from './model'
import { isPhosphateTitrationState } from './phosphateTitration'

function titration(first: number, second: number) {
  const sampler = createSimulationSampler(phosphateTitrationScene, { ...defaults, first, second })
  return (time: number) => {
    const sample = sampler(time)
    if (!isPhosphateTitrationState(sample)) throw new Error('Invalid phosphate sampler state')
    return sample
  }
}

describe('shared phosphate titration player', () => {
  it('keeps the existing source-reviewed first dissociation record and uses the data for all three steps', () => {
    const { reaction } = phosphateTitrationScene
    expect(reaction.id).toBe('rx-reviewed-proton-transfer-phosphoric-acid')
    expect(validateReaction(reaction)).toMatchObject({ valid: true, complete: true })
    expect(reaction.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
    expect(reaction.sources?.some(({ locator }) => locator?.includes('phosphoric 三行'))).toBe(true)
  })

  it('tracks sodium input, phosphate inventory and charge through dilution at each frame', () => {
    const sample = titration(4, 3)
    for (const progress of [0, .1, 1 / 3, .5, 2 / 3, .9, 1]) {
      const { amounts, phosphateTitration: point } = sample(progress)
      expect(point.baseVolume).toBeCloseTo(progress * 75, 11)
      expect(point.countercharge * point.mixedVolumeMl / 1000).toBeCloseTo(progress * 300e-6, 13)
      expect(Object.values(amounts).reduce((sum, amount) => sum + amount, 0)).toBeCloseTo(100e-6, 13)
      expect(Math.abs(point.chargeResidual)).toBeLessThan(1e-12)
      expect(Math.abs(point.phosphateResidual)).toBeLessThan(1e-12)
    }
  })

  it('predicts appreciable hydrogen phosphate at the third point and responds to acid dilution', () => {
    const atThird = titration(4, 3)(1).phosphateTitration
    expect(atThird.fractions[2]).toBeGreaterThan(.5)
    expect(atThird.pH).toBeLessThan(phosphatePka[2]!)
    const dilute = titration(2, 3)(1).phosphateTitration
    expect(dilute.baseVolume).toBeCloseTo(37.5, 12)
    expect(dilute.pH).toBeLessThan(atThird.pH)
  })

  it('keeps a neutral blank at zero phosphate and clips unsupported timeline values', () => {
    const blank = titration(0, 3)(1)
    expect(blank.phosphateTitration).toMatchObject({ total: 0, equivalents: 0, baseVolume: 0 })
    expect(blank.phosphateTitration.pH).toBeCloseTo(7, 11)
    expect(Object.values(blank.amounts)).toEqual([0, 0, 0, 0])
    const nonzero = titration(4, 3.6)
    expect(nonzero(Number.NaN)).toEqual(nonzero(0))
    expect(nonzero(1.1)).toEqual(nonzero(1))
  })
})
