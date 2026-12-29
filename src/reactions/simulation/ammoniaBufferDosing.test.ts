import { describe, expect, it } from 'vitest'
import { validateReaction } from '../core'
import { ammoniaBufferDosingScene } from '../data/ammonia-buffer-dosing-scene'
import { createSimulationSampler, defaults } from './model'
import { isAmmoniaBufferDosingState } from './ammoniaBufferDosing'

function buffer(first: number, second: number) {
  const sample = createSimulationSampler(ammoniaBufferDosingScene, { ...defaults, first, second })
  return (progress: number) => {
    const state = sample(progress)
    if (!isAmmoniaBufferDosingState(state)) throw new Error('Invalid ammonia buffer sampler state')
    return state.ammoniaBufferDosing
  }
}

describe('shared ammonia buffer player', () => {
  it('uses the existing conserved ammonium record with teacher review pending', () => {
    const { reaction } = ammoniaBufferDosingScene
    expect(reaction.id).toBe('rx-reviewed-ammonium-hydrolysis')
    expect(validateReaction(reaction)).toMatchObject({ valid: true, complete: true })
    expect(reaction.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
  })

  it('resists small acid and base doses and shows exhaustion at larger doses', () => {
    const acid = buffer(.5, 0)(1)
    const base = buffer(0, .5)(1)
    expect(acid.bufferDeltaPH).toBeGreaterThan(-.2)
    expect(acid.bufferDeltaPH).toBeLessThan(0)
    expect(acid.waterPH).toBeCloseTo(-Math.log10(.0005), 5)
    expect(base.bufferDeltaPH).toBeGreaterThan(0)
    expect(base.bufferDeltaPH).toBeLessThan(.2)
    expect(base.waterPH).toBeCloseTo(14 + Math.log10(.0005), 5)
    expect(buffer(4, 0)(1).bufferPH).toBeCloseTo(-Math.log10(.0015), 4)
    const excessBase = buffer(0, 4)(1)
    expect(excessBase.bufferPH).toBeGreaterThan(11)
    expect(excessBase.ammoniumMmol).toBeLessThan(.1)
  })

  it('balances total nitrogen and aqueous charge over both additions', () => {
    const mixed = buffer(3, 1)
    for (const progress of [0, .11, .5, .73, 1]) {
      const point = mixed(progress)
      expect(point.acidMmol).toBeCloseTo(3 * progress, 12)
      expect(point.baseMmol).toBeCloseTo(progress, 12)
      expect(point.ammoniaMmol + point.ammoniumMmol).toBeCloseTo(5, 12)
      expect(point.massResidualMmol).toBeCloseTo(0, 12)
      expect(point.chargeResidualMmol).toBeCloseTo(0, 12)
    }
    const neutral = buffer(4, 4)(1)
    expect(neutral.waterPH).toBeCloseTo(7, 10)
    expect(neutral.bufferDeltaPH).toBeCloseTo(0, 10)
  })
})
