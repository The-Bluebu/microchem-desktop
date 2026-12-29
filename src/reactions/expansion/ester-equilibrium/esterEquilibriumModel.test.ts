import { describe, expect, it } from 'vitest'
import { compareEsterEquilibrium, defaultEsterInput, makeEsterScan, solveEsterEquilibrium } from './esterEquilibriumModel'

describe('ideal reversible esterification', () => {
  it('solves the equal quotient case analytically and keeps K dimensionless', () => {
    const reference = solveEsterEquilibrium(defaultEsterInput, 0)
    expect(reference.amounts).toEqual({ aceticAcid: 2, ethanol: 2, ester: 2, water: 2 })
    expect(reference.logResidual).toBeCloseTo(0, 12)
  })

  it('perturbs the same baseline, with ethanol driving esterification and water driving hydrolysis', () => {
    const ethanol = compareEsterEquilibrium(defaultEsterInput, 'ethanol')
    const water = compareEsterEquilibrium(defaultEsterInput, 'water')
    expect(ethanol.baseline).toEqual(water.baseline)
    expect(ethanol.mixed.ester).toBe(2)
    expect(water.mixed.ester).toBe(2)
    expect(ethanol.mixedLogRatio).toBeLessThan(0)
    expect(ethanol.shifted.extent).toBeCloseTo(2 / 3, 12)
    expect(water.mixedLogRatio).toBeGreaterThan(0)
    expect(water.shifted.extent).toBeCloseTo(-2 / 3, 12)
  })

  it('balances supported edge cases before and after addition and returns to Q = K', () => {
    for (const [aceticAcid, ethanol, ester, water] of [[0.25, 12, 0.25, 12], [12, 0.25, 12, 0.25]] as const) {
      for (const logK of [-2, 0, 2]) {
        for (const variable of ['ethanol', 'water'] as const) {
          const result = compareEsterEquilibrium({ aceticAcid, ethanol, ester, water, logK, increase: 8 }, variable)
          for (const equilibrium of [result.baseline, result.shifted]) {
            expect(Object.values(equilibrium.amounts).every((amount) => amount > 0)).toBe(true)
            expect(equilibrium.logResidual).toBeCloseTo(0, 10)
            expect(Math.max(...Object.values(equilibrium.conservation).map(Math.abs))).toBeLessThan(1e-10)
          }
        }
      }
    }
  })

  it('generates consecutive equilibrium calculations rather than a time series', () => {
    const increase = makeEsterScan(defaultEsterInput, 'ethanol').points
    const decrease = makeEsterScan(defaultEsterInput, 'water').points
    expect(increase[0]!.values).toEqual([2, 2])
    expect(decrease[0]!.values).toEqual([2, 2])
    expect(increase.every((point, index) => index === 0 || point.values[1]! > increase[index - 1]!.values[1]!)).toBe(true)
    expect(decrease.every((point, index) => index === 0 || point.values[1]! < decrease[index - 1]!.values[1]!)).toBe(true)
  })
})
