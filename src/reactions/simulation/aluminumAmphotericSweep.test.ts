import { describe, expect, it } from 'vitest'
import { validateReaction } from '../core'
import { aluminumAmphotericSweepScene } from '../data/aluminum-amphoteric-sweep-scene'
import { isAluminumAmphotericSweepState } from './aluminumAmphotericSweep'
import { createSimulationSampler, defaults } from './model'

function sweep(first: number, second: number) {
  const sample = createSimulationSampler(aluminumAmphotericSweepScene, { ...defaults, first, second })
  return (progress: number) => {
    const frame = sample(progress)
    if (!isAluminumAmphotericSweepState(frame)) throw new Error('Aluminum inventory missing')
    return frame
  }
}

describe('shared aluminum amphoteric player', () => {
  it('retains the source-reviewed basic net equation and both source locations', () => {
    const { reaction } = aluminumAmphotericSweepScene
    expect(reaction.id).toBe('rx-reviewed-aluminium-hydroxide-basic-dissolution')
    expect(validateReaction(reaction)).toMatchObject({ valid: true, complete: true })
    expect(reaction.sources?.map(({ id }) => id)).toContain('os153-aluminium-acid-net')
    expect(reaction.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
  })

  it('dissolves, reprecipitates and redissolves without treating the endpoints as measured equilibrium', () => {
    const sample = sweep(4, 8)
    expect(sample(.5).aluminumAmphoteric).toMatchObject({ acidAluminum: 1, solidAluminum: 0, acidRetained: 1 })
    expect(sample(.75).aluminumAmphoteric).toMatchObject({ acidAluminum: 0, alkalineAluminum: 0, solidAluminum: 1 })
    expect(sample(1).aluminumAmphoteric).toMatchObject({ alkalineAluminum: 1, solidAluminum: 0, baseRetained: 3 })
    expect(sample(1).calculatedAtEquilibrium).toBe(false)
  })

  it('keeps aluminum and charge conserved for either dose, including simultaneous zero settings', () => {
    for (const [first, second] of [[0, 0], [0, 4], [2, 0], [4, 8], [4, 10]] as const) {
      const sample = sweep(first, second)
      for (const progress of [0, .13, .5, .75, 1]) {
        const { aluminumResidual, chargeResidual } = sample(progress).aluminumAmphoteric
        expect(aluminumResidual).toBeCloseTo(0, 12)
        expect(chargeResidual).toBeCloseTo(0, 12)
      }
    }
    expect(sweep(0, 4)(.25).aluminumAmphoteric).toMatchObject({ acidMmol: 0, baseMmol: 1, alkalineAluminum: 1 })
    expect(sweep(0, 0)(1).aluminumAmphoteric.solidAluminum).toBe(1)
  })
})
