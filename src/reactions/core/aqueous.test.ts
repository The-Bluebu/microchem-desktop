import { describe, expect, it } from 'vitest'
import { solveAqueousAcidBase, solveBinarySaltEquilibrium } from './aqueous'

const roomKw = 1e-14 // Ideal illustrative input, not a temperature lookup.
const sodium = (concentration: number) => ({ id: 'sodium', concentration, charge: 1 })
const chloride = (concentration: number) => ({ id: 'chloride', concentration, charge: -1 })

describe('ideal aqueous acid–base solver', () => {
  it('accounts for water and for an independently specified temperature-dependent Kw', () => {
    const water = solveAqueousAcidBase({ kw: roomKw, families: [], spectators: [] })
    expect(water.pH).toBeCloseTo(7, 13)
    expect(water.hydrogen * water.hydroxide).toBeCloseTo(roomKw, 26)
    expect(water.chargeResidual).toBeCloseTo(0, 20)
    expect(solveAqueousAcidBase({ kw: 1e-12, families: [], spectators: [] }).pH).toBeCloseTo(6, 13)
  })

  it('covers strong acid, stoichiometric neutralization and strong base excess after mixing', () => {
    const acid = solveAqueousAcidBase({ kw: roomKw, families: [], spectators: [chloride(.01)] })
    expect(acid.pH).toBeCloseTo(2, 9)
    const endpoint = solveAqueousAcidBase({ kw: roomKw, families: [], spectators: [chloride(.01), sodium(.01)] })
    expect(endpoint.pH).toBeCloseTo(7, 13)
    const excessBase = solveAqueousAcidBase({ kw: roomKw, families: [], spectators: [chloride(.01), sodium(.02)] })
    expect(excessBase.pH).toBeCloseTo(12, 9)
    expect(excessBase.chargeResidual).toBeCloseTo(0, 16)
  })

  it('matches independent weak-acid estimates and enforces the specified mass-action ratio', () => {
    const species = { id: 'ha', total: .1, fullyProtonatedCharge: 0, ka: [1e-5] }
    const result = solveAqueousAcidBase({ kw: roomKw, families: [species], spectators: [] })
    const denominator = result.distributions[0]!.states[0]!.concentration
    const numerator = result.distributions[0]!.states[1]!.concentration
    const approximate = (-1e-5 + Math.sqrt(1e-10 + 4e-5 * .1)) / 2
    expect(result.hydrogen).toBeCloseTo(approximate, 9)
    expect(result.hydrogen * numerator / denominator).toBeCloseTo(1e-5, 17)
    expect(result.distributions[0]!.massResidual).toBeCloseTo(0, 16)
    expect(result.chargeResidual).toBeCloseTo(0, 16)
  })

  it('tracks successive mass-action steps through the diprotic midpoint', () => {
    const compensatingCharge = .1 * 3000 / 2001
    const result = solveAqueousAcidBase({
      kw: roomKw, families: [{ id: 'polyprotic', total: .1, fullyProtonatedCharge: 0, ka: [1e-4, 1e-7] }],
      spectators: [sodium(compensatingCharge)],
    })
    const [neutral, mono, di] = result.distributions[0]!.states
    expect(result.pH).toBeCloseTo(7, 12)
    expect(neutral!.fraction).toBeCloseTo(1 / 2001, 14)
    expect(mono!.concentration).toBeCloseTo(di!.concentration, 14)
    expect(result.hydrogen * mono!.concentration / neutral!.concentration).toBeCloseTo(1e-4, 15)
    expect(result.hydrogen * di!.concentration / mono!.concentration).toBeCloseTo(1e-7, 18)
    expect(Math.abs(result.distributions[0]!.massResidual)).toBeLessThan(1e-15)
    expect(Math.abs(result.chargeResidual)).toBeLessThan(1e-15)
  })

  it('handles a charged fully protonated weak acid and rejects malformed numerical identities', () => {
    const result = solveAqueousAcidBase({
      kw: roomKw, families: [{ id: 'bh-plus', total: .1, fullyProtonatedCharge: 1, ka: [1e-9] }],
      spectators: [chloride(.1)],
    })
    expect(result.pH).toBeCloseTo(5, 3)
    expect(result.distributions[0]!.states.map((state) => state.charge)).toEqual([1, 0])
    expect(() => solveAqueousAcidBase({ kw: NaN, families: [], spectators: [] })).toThrow(/常数/)
    expect(() => solveAqueousAcidBase({ kw: roomKw, families: [], spectators: [sodium(1), sodium(2)] })).toThrow(/不同/)
  })
})

describe('single binary salt equilibrium', () => {
  it('dissolves a 1:2 salt up to the analytically expected extent while preserving charge', () => {
    const result = solveBinarySaltEquilibrium({
      ksp: 4e-12, cation: { coefficient: 1, charge: 2, initial: 0 },
      anion: { coefficient: 2, charge: -1, initial: 0 }, initialSolid: .001, spectators: [],
    })
    expect(result).toMatchObject({ direction: 'dissolution', regime: 'saturated' })
    expect(result.extent).toBeCloseTo(1e-4, 14)
    expect(result.anionConcentration).toBeCloseTo(2e-4, 14)
    expect(result.ionProduct).toBeCloseTo(4e-12, 24)
    expect(result.chargeResidual).toBeCloseTo(0, 20)
    expect(result.cationMassResidual).toBeCloseTo(0, 18)
    expect(result.anionMassResidual).toBeCloseTo(0, 18)
  })

  it('can exhaust a finite solid and remain undersaturated', () => {
    const result = solveBinarySaltEquilibrium({
      ksp: 1e-7, cation: { coefficient: 1, charge: 1, initial: 0 },
      anion: { coefficient: 1, charge: -1, initial: 0 }, initialSolid: 1e-6, spectators: [],
    })
    expect(result).toMatchObject({ direction: 'dissolution', regime: 'undersaturated', solidConcentration: 0 })
    expect(result.ionProduct).toBeLessThan(1e-7)
  })

  it('precipitates from an initially supersaturated mixture and conserves inventories', () => {
    const result = solveBinarySaltEquilibrium({
      ksp: 1e-8, cation: { coefficient: 1, charge: 1, initial: .01 },
      anion: { coefficient: 1, charge: -1, initial: .01 }, initialSolid: 0, spectators: [],
    })
    expect(result).toMatchObject({ direction: 'precipitation', regime: 'saturated' })
    expect(result.solidConcentration).toBeCloseTo(.0099, 12)
    expect(result.cationConcentration).toBeCloseTo(.0001, 13)
    expect(result.ionProduct).toBeCloseTo(1e-8, 19)
    expect(result.anionMassResidual).toBeCloseTo(0, 18)
  })

  it('models a common ion with an explicit spectator and rejects unbalanced or unresolved inputs', () => {
    const setup = {
      ksp: 4e-12, cation: { coefficient: 1, charge: 2, initial: 0 },
      anion: { coefficient: 2, charge: -1, initial: .002 }, initialSolid: .001, spectators: [sodium(.002)],
    }
    const result = solveBinarySaltEquilibrium(setup)
    expect(result.extent).toBeLessThan(1e-4)
    expect(result.chargeResidual).toBeCloseTo(0, 16)
    expect(() => solveBinarySaltEquilibrium({ ...setup, spectators: [] })).toThrow(/总电荷/)
    expect(() => solveBinarySaltEquilibrium({ ...setup, anion: { ...setup.anion, coefficient: 1 } })).toThrow(/固体式单位/)
    expect(() => solveBinarySaltEquilibrium({
      ksp: 1e-100, cation: { coefficient: 1, charge: 1, initial: .01 },
      anion: { coefficient: 1, charge: -1, initial: .01 }, initialSolid: 0, spectators: [],
    })).toThrow(/数值分辨率/)
  })
})
