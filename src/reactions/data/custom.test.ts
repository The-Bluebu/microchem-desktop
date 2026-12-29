import { describe, expect, it } from 'vitest'
import { authoredScene } from './custom'
import { equationText } from '../ui/equationText'
import { createSimulationSampler, defaults } from '../simulation/model'
import { playableScenes } from './playable-scenes'

describe('authored net animation', () => {
  it('uses native stoichiometry for a third feed and preserves canonical identity', () => {
    expect(() => authoredScene('MnO4^-(aq) + H2O2(aq) + H^+(aq) -> Mn^2+(aq) + O2(g) + H2O(l)', '酸性条件')).toThrow(/不能唯一/)
    const scene = authoredScene('2 MnO4^-(aq) + 5 H2O2(aq) + 6 H^+(aq) -> 2 Mn^2+(aq) + 5 O2(g) + 8 H2O(l)', '酸性条件')
    expect(scene.template).toContain('输入配比')
    expect(equationText(scene.reaction)).toBe('2 MnO4^-(aq) + 5 H2O2(aq) + 6 H^+(aq) → 2 Mn^2+(aq) + 5 O2(g) + 8 H2O(l)')
    const sample = createSimulationSampler(scene, { ...defaults, first: 1, second: 2.5 })
    expect(sample(0).initial['term-3']).toBe(3)
    expect(sample(.5).amounts['term-5']).toBeCloseTo(1.25)
    expect(sample(1).amounts['term-6']).toBeCloseTo(4)
    expect(sample(1).amounts['term-3']).toBeCloseTo(0)
    expect(authoredScene(equationText(scene.reaction), '改名', scene.reaction.id).reaction.id).toBe(scene.reaction.id)
    expect(() => authoredScene('2 H2 + O2 -> 2 H2O', '替换', scene.reaction.id)).toThrow()
    expect(playableScenes.some(s => s.reaction.id === scene.reaction.id)).toBe(false)
  })
  it('keeps the initial state for a missing feed, even at the end of playback', () => {
    const scene = authoredScene('CaCO3(s) + H^+(aq) -> Ca^2+(aq) + CO2(g) + H2O(l)', '计量')
    const end = createSimulationSampler(scene, { ...defaults, second: 0 })(1)
    expect(end.endpoint).toBe(0)
    expect(end.amounts['term-4']).toBe(0)
    expect(end.amounts['term-1']).toBe(1)
  })
})
