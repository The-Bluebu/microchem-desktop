import { describe, expect, it } from 'vitest'
import { validateReaction } from '../core'
import { ammoniaEquilibriumScene } from '../data/ammonia-equilibrium'
import { ammoniaEquilibrium, ammoniaQuotient, createSimulationSampler, defaults } from './model'

describe('ammonia ideal concentration equilibrium', () => {
  it('matches an independent closed-form quotient at a known extent and obeys the volume exponent', () => {
    expect(validateReaction(ammoniaEquilibriumScene.reaction)).toMatchObject({ valid: true, complete: true, charge: 0 })
    expect(ammoniaQuotient(1, 3, .5, 1)).toBeCloseTo(16 / 27, 12)
    expect(ammoniaQuotient(1, 3, .5, .5)).toBeCloseTo(4 / 27, 12)
    expect(ammoniaEquilibrium(1, 3, 16 / 27, 1)).toBeCloseTo(.5, 12)
  })

  it.each([[1, 3, .3, .2], [3, 2, 95, 4], [.02, 4, .01, 5]])('maintains inventory and solves Q = K at %s, %s mol; K=%s and V=%s L', (first, second, equilibriumK, volume) => {
    const sample = createSimulationSampler(ammoniaEquilibriumScene, { first, second, equilibriumK, volume })
    for (const progress of [0, .137, .25, .5, .75, .883, 1]) {
      const result = sample(progress)
      const { nitrogen, hydrogen, ammonia } = result.amounts
      expect(2 * nitrogen! + ammonia!).toBeCloseTo(2 * first, 12)
      expect(2 * hydrogen! + 3 * ammonia!).toBeCloseTo(2 * second, 12)
      expect(result.extent).toBeLessThan(Math.min(first, second / 3))
    }
    const final = sample(1)
    expect(final.calculatedAtEquilibrium).toBe(true)
    expect(final.reactionQuotient).toBeCloseTo(equilibriumK, 8)
  })

  it('uses one K for different volumes and defines the zero-inventory boundary', () => {
    expect(ammoniaEquilibrium(1, 3, 1, .5)).toBeGreaterThan(ammoniaEquilibrium(1, 3, 1, 2))
    for (const [first, second] of [[0, 1], [3, 0], [0, 0]] as const) {
      const end = createSimulationSampler(ammoniaEquilibriumScene, { ...defaults, first, second })(1)
      expect(end).toMatchObject({ extent: 0, reactionQuotient: undefined, calculatedAtEquilibrium: false })
      expect(end.amounts.ammonia).toBe(0)
    }
  })
})
