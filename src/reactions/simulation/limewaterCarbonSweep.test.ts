import { describe, expect, it } from 'vitest'
import { validateReaction } from '../core'
import { limewaterCarbonSweepScene } from '../data/limewater-carbon-sweep-scene'
import { limewaterConstants } from '../expansion/limewater/limewaterModel'
import { isLimewaterCarbonSweepState } from './limewaterCarbonSweep'
import { createSimulationSampler, defaults } from './model'

function sweep(first = 2, second = 12) {
  const sample = createSimulationSampler(limewaterCarbonSweepScene, { ...defaults, first, second })
  return (fraction: number) => {
    const frame = sample(fraction)
    if (!isLimewaterCarbonSweepState(frame)) throw new Error('Limewater carbon inventory missing')
    return frame.limewaterCarbonSweep
  }
}

describe('shared limewater carbon sweep', () => {
  it('uses the existing reviewed dissolution reaction and identifies the constants source', () => {
    const { reaction } = limewaterCarbonSweepScene
    expect(reaction.id).toBe('rx-reviewed-calcium-carbonate-carbon-dioxide-water')
    expect(validateReaction(reaction)).toMatchObject({ valid: true, complete: true })
    expect(reaction.sources?.some(({ locator }) => locator?.includes('F19 表 6'))).toBe(true)
    expect(reaction.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
  })

  it('has a solid-bearing intermediate and returns calcium to the liquid at high carbon', () => {
    const sample = sweep()
    expect(sample(0).solid).toBe(0)
    const middle = sample(1 / 6)
    expect(middle.solid * 1000).toBeGreaterThan(1.5)
    expect(middle.calcium * middle.carbonate / limewaterConstants.ksp).toBeCloseTo(1, 10)
    const end = sample(1)
    expect(end.solid).toBe(0)
    expect(end.calcium).toBeCloseTo(.002, 12)
    expect(end.saturationRatio).toBeLessThan(1)
    expect(end.bicarbonate).toBeGreaterThan(middle.bicarbonate)
  })

  it('balances calcium, carbon, charge and alkalinity across both adjustable inputs and blank controls', () => {
    for (const first of [0, .5, 2, 4]) {
      for (const second of [0, 1, 12, 26]) {
        const sample = sweep(first, second)
        for (const progress of [0, .11, .2, .4, .8, 1]) {
          const p = sample(progress)
          expect(p.carbonMmolPerL).toBeCloseTo(progress * second, 10)
          expect((p.calcium + p.solid) * 1000).toBeCloseTo(first, 10)
          for (const residual of [p.carbonResidual, p.calciumResidual, p.charge, p.alkalinityResidual])
            expect(residual).toBeCloseTo(0, 11)
        }
      }
    }
    expect(sweep(0, 0)(1).pH).toBeCloseTo(7, 10)
    expect(sweep(0, 12)(1).solid).toBe(0)
  })
})
