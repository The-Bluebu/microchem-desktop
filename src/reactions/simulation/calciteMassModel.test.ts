import { describe, expect, it } from 'vitest'
import { validateReaction } from '../core'
import { calciteMassScene } from '../data/calcite-mass'
import { calciteMassLedger } from './calciteMassModel'
import { createSimulationSampler, defaults } from './model'

describe('方解石共用播放器质量与原子账', () => {
  it('保留来源净式的身份、物态、元素守恒和教师状态', () => {
    const { reaction } = calciteMassScene
    expect(reaction.id).toBe('rx-reviewed-thermal-calcite-thermal-decomposition')
    expect(reaction.reactants.map(({ formula, phase }) => [formula, phase])).toEqual([['CaCO₃', 's']])
    expect(reaction.products.map(({ formula, phase }) => [formula, phase])).toEqual([['CaO', 's'], ['CO₂', 'g']])
    expect(validateReaction(reaction)).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
    expect(reaction.sources?.map(({ url }) => url)).toEqual([
      'https://doi.org/10.1016/j.apgeochem.2022.105465',
      'https://doi.org/10.1016/j.jpcs.2019.05.023',
    ])
    expect(reaction.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
  })

  it('独立复算 1 mol 的完全分解和半程产物', () => {
    const sample = createSimulationSampler(calciteMassScene, defaults)
    const start = calciteMassLedger(sample(0))
    const middle = calciteMassLedger(sample(.5))
    const end = calciteMassLedger(sample(1))
    expect(start.retainedMass).toBeCloseTo(100.086, 11)
    expect(start.mass).toEqual({ calcite: start.initialMass, lime: 0, gas: 0 })
    expect(middle.mass.calcite).toBeCloseTo(50.043, 11)
    expect(middle.mass.lime).toBeCloseTo(28.0385, 11)
    expect(middle.mass.gas).toBeCloseTo(22.0045, 11)
    expect(middle.retainedMass).toBeCloseTo(78.0815, 11)
    expect(end.mass.calcite).toBe(0)
    expect(end.retainedMass).toBeCloseTo(56.077, 11)
    expect(end.mass.gas).toBeCloseTo(44.009, 11)
    expect(end.atoms.map(({ initialMol, retainedMol, gasMol }) => [initialMol, retainedMol, gasMol]))
      .toEqual([[1, 1, 0], [1, 0, 1], [3, 1, 2]])
  })

  it('跨 606 个样点保持两相质量和每个元素的总量守恒', () => {
    for (const first of [0, .1, .6, 1, 2.7, 4]) {
      const sample = createSimulationSampler(calciteMassScene, { ...defaults, first })
      for (let index = 0; index <= 100; index += 1) {
        const state = sample(index / 100)
        const ledger = calciteMassLedger(state)
        expect(state.endpoint).toBe(first)
        expect(ledger.massResidual).toBeCloseTo(0, 10)
        expect(ledger.atoms.every(({ residualMol }) => Math.abs(residualMol) < 1e-12)).toBe(true)
        expect(ledger.atoms[0]?.gasMol).toBe(0)
        expect(ledger.atoms[1]?.gasMol).toBeCloseTo(state.extent, 10)
        expect(ledger.atoms[2]?.gasMol).toBeCloseTo(2 * state.extent, 10)
        expect(ledger.mass.calcite).toBeGreaterThanOrEqual(0)
        expect(ledger.mass.lime).toBeGreaterThanOrEqual(0)
        expect(ledger.mass.gas).toBeGreaterThanOrEqual(0)
        if (first === 0) {
          expect(ledger.retainedMass).toBe(0)
          expect(ledger.accountedMass).toBe(0)
        }
      }
    }
  })
})
