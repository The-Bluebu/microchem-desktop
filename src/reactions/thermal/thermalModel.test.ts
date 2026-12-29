import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../core'
import { catalysisSample, hessSample, makeCatalysisModel, makeHessModel } from './thermalModel'

describe('盖斯定律路径', () => {
  it('uses the tabulated CO and CO₂ values and cancels the intermediate, with oxygen conserved', () => {
    const model = makeHessModel(1, false)
    expect(model.direct.text).toBe('C(s, 石墨) + O₂(g) → CO₂(g)')
    expect(model.steps[0]!.text).toBe('C(s, 石墨) + ½ O₂(g) → CO(g)')
    expect(model.steps[1]!.text).toBe('½ O₂(g) + CO(g) → CO₂(g)')
    expect(model.steps[0]!.delta).toBeCloseTo(-110.53, 10)
    expect(model.steps[1]!.delta).toBeCloseTo(-282.98, 10)
    expect(model.direct.delta).toBeCloseTo(-393.51, 10)
    expect(model.steps.reduce((sum, step) => sum + step.delta, 0)).toBeCloseTo(model.direct.delta, 10)
    expect(model.states[1]!.label).toBe('½ O₂(g) + CO(g)')

    const doubled = makeHessModel(2, false)
    for (const { text } of [doubled.direct, ...doubled.steps]) {
      const { reactants, products } = parseEquation(text.replaceAll('(s, 石墨)', '(s)'))
      const withIdentity = <T extends { formula: string }>(terms: T[]) =>
        terms.map((term) => ({ ...term, speciesId: term.formula }))
      expect(validateReaction({ reactants: withIdentity(reactants), products: withIdentity(products) }).valid).toBe(true)
    }
  })

  it('changes signs and reverses step order while holding physical states fixed', () => {
    const forward = makeHessModel(1, false)
    const reverse = makeHessModel(.5, true)
    expect(reverse.direct.delta).toBeCloseTo(-forward.direct.delta / 2, 10)
    expect(reverse.steps[0]!.delta).toBeCloseTo(-forward.steps[1]!.delta / 2, 10)
    expect(reverse.steps[1]!.delta).toBeCloseTo(-forward.steps[0]!.delta / 2, 10)
    expect(reverse.steps[0]!.text).toBe('½ CO₂(g) → ¼ O₂(g) + ½ CO(g)')
    expect(hessSample(reverse, 'direct', 0).energy).toBe(0)
    expect(hessSample(reverse, 'staged', .5).energy).toBeCloseTo(reverse.steps[0]!.delta, 10)
    expect(hessSample(reverse, 'staged', 1).energy).toBeCloseTo(reverse.direct.delta, 10)
    expect(hessSample(reverse, 'direct', 1).energy).toBeCloseTo(reverse.direct.delta, 10)
  })
})

describe('催化与活化能', () => {
  it.each([-80, 0, 80])('keeps both path endpoints equal at ΔH = %i', (delta) => {
    const model = makeCatalysisModel(delta, 35)
    for (const path of ['uncatalyzed', 'catalyzed'] as const) {
      expect(catalysisSample(model, path, 0).energy).toBe(0)
      expect(catalysisSample(model, path, 1).energy).toBe(delta)
      expect(catalysisSample(model, path, .5).energy).toBe(model.barriers[path].forward)
      expect(model.barriers[path].forward - model.barriers[path].reverse).toBe(delta)
      expect(model.barriers[path].reverse).toBeGreaterThan(0)
    }
    expect(model.barriers.uncatalyzed.forward - model.barriers.catalyzed.forward).toBe(50)
    expect(model.barriers.uncatalyzed.reverse - model.barriers.catalyzed.reverse).toBe(50)
  })

  it('sweeps the sampled path monotonically upward and downward around the peak, and rejects invalid parameters', () => {
    const model = makeCatalysisModel(20, 50)
    const phases = Array.from({ length: 101 }, (_, index) => catalysisSample(model, 'catalyzed', index / 100))
    for (let index = 1; index < phases.length; index += 1) {
      const before = phases[index - 1]!.energy
      const after = phases[index]!.energy
      expect(index <= 50 ? after > before : after < before).toBe(true)
    }
    expect(() => makeCatalysisModel(20, 90)).toThrow(RangeError)
    expect(() => makeCatalysisModel(Infinity, 45)).toThrow(RangeError)
  })
})
