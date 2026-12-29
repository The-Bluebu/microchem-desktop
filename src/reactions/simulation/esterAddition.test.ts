import { describe, expect, it } from 'vitest'
import { validateReaction } from '../core'
import { esterAdditionScene } from '../data/ester-addition-scene'
import { createSimulationSampler, defaults } from './model'
import { isEsterAdditionState } from './esterAddition'

function sampler(first: number, second: number) {
  const sample = createSimulationSampler(esterAdditionScene, { ...defaults, first, second })
  return (progress: number) => {
    const state = sample(progress)
    if (!isEsterAdditionState(state)) throw new Error('Invalid ester sampler state')
    return state.esterAddition
  }
}

describe('shared ester equilibrium player', () => {
  it('retains a conserved existing source record with teacher review pending', () => {
    const { reaction } = esterAdditionScene
    expect(reaction.id).toBe('rx-reviewed-ethyl-acetate-fischer')
    expect(validateReaction(reaction).valid).toBe(true)
    expect(reaction.reversible).toBe(true)
    expect(reaction.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
  })

  it('distinguishes an ethanol addition, a water addition and equal additions', () => {
    const ethanol = sampler(4, 0)(1)
    expect(10 ** ethanol.mixedLogRatio).toBeCloseTo(1 / 3, 12)
    expect(ethanol.amounts.ester).toBeCloseTo(8 / 3, 12)
    const water = sampler(0, 4)(1)
    expect(10 ** water.mixedLogRatio).toBeCloseTo(3, 12)
    expect(water.amounts.ester).toBeCloseTo(4 / 3, 12)
    const equal = sampler(4, 4)(1)
    expect(equal.extent).toBeCloseTo(0, 12)
    expect(equal.amounts.ester).toBeCloseTo(2, 12)
  })

  it('conserves the post-mixing inventory and restores Q/K=1 independently on each frame', () => {
    const sample = sampler(3, 1)
    for (const progress of [0, .05, .25, .5, .93, 1]) {
      const point = sample(progress)
      expect(point.addedEthanol).toBeCloseTo(progress * 3, 12)
      expect(point.addedWater).toBeCloseTo(progress, 12)
      expect(point.logResidual).toBeCloseTo(0, 12)
      for (const residual of Object.values(point.conservation)) expect(residual).toBeCloseTo(0, 12)
      expect(Object.values(point.amounts).reduce((sum, units) => sum + units, 0)).toBeCloseTo(8 + 4 * progress, 12)
    }
  })
})
