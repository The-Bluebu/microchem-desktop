import { describe, expect, it } from 'vitest'
import { validateReaction } from '../core'
import { waterConservation } from '../data/water-conservation'
import { createSimulationSampler, defaults } from './model'

describe('hydrogen and oxygen stoichiometry classroom scene', () => {
  it('stores a charge- and atom-conserving reaction with all three phases designated', () => {
    expect(validateReaction(waterConservation.reaction)).toMatchObject({ valid: true, complete: true, charge: 0 })
  })

  it.each([[2, 1], [3, .75], [1.5, 2], [0, 1], [2, 0]])('keeps H and O amounts constant through the timeline (%s, %s)', (first, second) => {
    const sample = createSimulationSampler(waterConservation, { ...defaults, first, second })
    for (const progress of [0, .137, .25, .5, .75, .943, 1]) {
      const { amounts, endpoint } = sample(progress)
      expect(2 * amounts.hydrogen! + 2 * amounts.water!).toBeCloseTo(2 * first, 12)
      expect(2 * amounts.oxygen! + amounts.water!).toBeCloseTo(2 * second, 12)
      expect(endpoint).toBe(Math.min(first / 2, second))
    }
    const final = sample(1).amounts
    expect(final.water).toBe(Math.min(first, 2 * second))
    expect(final.hydrogen).toBe(first - final.water!)
    expect(final.oxygen).toBe(second - final.water! / 2)
  })
})
