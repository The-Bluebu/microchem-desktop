import { describe, expect, it } from 'vitest'
import { computeChart, defaultChartParameters } from '../charts/chartData'
import { validateReaction } from '../core'
import { weakAcidTitrationScene } from '../data/weak-acid-titration-scene'
import { createSimulationSampler, defaults } from './model'
import { isWeakAcidTitrationState } from './weakAcidTitration'

function titration(first = 2.5, second = 2) {
  const sample = createSimulationSampler(weakAcidTitrationScene, { ...defaults, first, second })
  return (progress: number) => {
    const state = sample(progress)
    if (!isWeakAcidTitrationState(state)) throw new Error('Invalid weak acid titration sampler state')
    return state.weakAcidTitration
  }
}

describe('shared acetic acid titration player', () => {
  it('retains the existing source-reviewed neutralization with its verified phases', () => {
    const { reaction } = weakAcidTitrationScene
    expect(reaction.id).toBe('rx-reviewed-acetic-acid-hydroxide-titration')
    expect(validateReaction(reaction)).toMatchObject({ valid: true, complete: true })
    expect(reaction.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
  })

  it('matches the independently parameterized chart at four teaching points', () => {
    const chart = computeChart('weak-titration', defaultChartParameters('weak-titration'))
    const sample = titration()
    for (const volume of [0, 12.5, 25, 50]) {
      const point = sample(volume / 50)
      expect(point.addedMl).toBeCloseTo(volume, 12)
      expect(point.pH).toBeCloseTo(chart.points.find(({ x }) => x === volume)!.values[0]!, 3)
    }
    expect(sample(.5).freeHydroxideMolarity).toBeGreaterThan(1e-7)
  })

  it('conserves total acid family and charge with variable initial acid, including a blank', () => {
    for (const first of [0, .1, 2.5, 4]) {
      const sample = titration(first)
      for (const progress of [0, .25, .5, .777, 1]) {
        const point = sample(progress)
        expect(point.acidMmol + point.acetateMmol).toBeCloseTo(first, 11)
        expect(point.chargeResidual).toBeCloseTo(0, 11)
        expect(point.acidFamilyResidualMmol).toBeCloseTo(0, 11)
      }
    }
    const blank = titration(0)(1)
    expect(blank.addedMl).toBe(0)
    expect(blank.pH).toBeCloseTo(7, 10)
  })
})
