import { expect, it } from 'vitest'
import { displacementScenes } from '../data/metal-displacement-scenes'
import { createSimulationSampler, defaults } from './model'
import { displacementInventory, displacementPair } from './displacement'

for (const scene of displacementScenes) {
  it(scene.kind + ' conserves each metal, charge and electrons with either reagent limiting', () => {
    const pair = displacementPair(scene.kind)!
    const ratio = scene.kind === 'iron-copper-displacement' ? 1 : 2
    for (const first of [0, .25, 1, 4]) for (const second of [0, .6, 2, 4]) {
      const sample = createSimulationSampler(scene, { ...defaults, first, second })
      expect(sample(1).extent).toBeCloseTo(Math.min(first, second / ratio), 12)
      for (const t of [0, .15, .5, .85, 1]) {
        const frame = sample(t)
        const p = displacementInventory(pair, frame)
        expect(p.metal + p.released).toBeCloseTo(first, 12)
        expect(p.ion + p.deposit).toBeCloseTo(second, 12)
        expect(p.positive).toBeCloseTo(second * 2 / ratio, 12)
        expect(p.donated).toBeCloseTo(p.accepted, 12)
        expect(frame.electronMol).toBeCloseTo(p.accepted, 12)
        expect(p.cations).toBeCloseTo(second - (ratio - 1) * frame.extent, 12)
      }
    }
  })
}
