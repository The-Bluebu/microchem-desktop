import { describe, expect, it } from 'vitest'
import { validateReaction } from '../core'
import { silverExchangeScene } from '../data/silver-exchange-scene'
import { createSimulationSampler, defaults } from './model'
import { silverExchangeInventory } from './silverExchangeInventory'

describe('silver halide shared player', () => {
  it('tracks the actual sources and computes both ideal limiting cases', () => {
    expect(validateReaction(silverExchangeScene.reaction)).toMatchObject({ valid: true, complete: true, charge: 0 })
    const dilutedIodide = createSimulationSampler(silverExchangeScene, { ...defaults, first: 1, second: .6 })
    expect(silverExchangeInventory(dilutedIodide(1))).toMatchObject({
      solids: { agCl: .4, agI: .6 }, aqueous: { chloride: .6, iodide: 0 }, endpoint: .6,
    })
    expect(dilutedIodide(1)).toMatchObject({ calculatedAtEquilibrium: false, limitingSpecies: ['iodide'] })
    const excessIodide = createSimulationSampler(silverExchangeScene, { ...defaults, first: 1, second: 1.5 })
    expect(silverExchangeInventory(excessIodide(1))).toMatchObject({
      solids: { agCl: 0, agI: 1 }, aqueous: { chloride: 1, iodide: .5 }, endpoint: 1,
    })
    expect(excessIodide(1).limitingSpecies).toEqual(['silver-chloride'])
  })

  it('conserves each element and both net anion moles throughout the sampled playback', () => {
    for (const first of [0, .125, 1, 4]) for (const second of [0, .6, 1, 4]) {
      const sample = createSimulationSampler(silverExchangeScene, { ...defaults, first, second })
      for (let index = 0; index <= 100; index++) {
        const state = sample(index / 100)
        const ledger = silverExchangeInventory(state)
        for (const { residualMol } of ledger.elements) expect(Math.abs(residualMol)).toBeLessThan(1e-12)
        expect(Math.abs(ledger.aqueous.chloride + ledger.aqueous.iodide - second)).toBeLessThan(1e-12)
        expect(Object.values(state.amounts).every((value) => value >= 0)).toBe(true)
      }
      expect(sample(1).extent).toBe(Math.min(first, second))
    }
  })
})
