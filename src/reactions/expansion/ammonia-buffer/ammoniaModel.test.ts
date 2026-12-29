import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../../core'
import {
  ammoniaBufferCsv, ammoniaGasCsv, ammoniumPka, bufferEquation, bufferPoint, gasConstant, gasEquation,
  henryHcp, partitionPoint, samplePositions, targetAt, temperatureK,
} from './ammoniaModel'

const aqueousParameters = { totalMmol: 5, initialAmmoniumFraction: .5 }
const coupledParameters = { totalMmol: 5, gasToLiquidVolume: 100 }

describe('ammonia/pH equilibrium and gas allocation', () => {
  it('preserves H, N, O and total charge in both independent equations', () => {
    for (const expression of [bufferEquation, gasEquation]) {
      const parsed = parseEquation(expression)
      const terms = (side: typeof parsed.reactants) => side.map((term) => ({ ...term, speciesId: term.formula }))
      expect(validateReaction({ reactants: terms(parsed.reactants), products: terms(parsed.products) }).valid).toBe(true)
    }
    expect(ammoniumPka).toBeCloseTo(9.25527, 5)
    expect(temperatureK).toBe(298.15)
    expect(henryHcp).toBe(.59)
  })

  it('uses actual mass and charge balance while resisting a small acid/base disturbance', () => {
    const original = bufferPoint(aqueousParameters, 0)
    const acidified = bufferPoint(aqueousParameters, .1)
    const basified = bufferPoint(aqueousParameters, -.1)
    expect(original.bufferPH).toBeCloseTo(original.initialPH, 12)
    expect(original.waterPH).toBe(7)
    expect(acidified.acidMmol).toBeCloseTo(.5, 12)
    expect(acidified.waterPH).toBeCloseTo(-Math.log10(.0005), 5)
    expect(acidified.ammoniumMmol).toBeGreaterThan(original.ammoniumMmol)
    expect(basified.ammoniaMmol).toBeGreaterThan(original.ammoniaMmol)
    expect(Math.abs(acidified.bufferDeltaPH)).toBeLessThan(.2)
    expect(Math.abs(acidified.waterDeltaPH)).toBeGreaterThan(3)
    for (const row of [original, acidified, basified]) {
      expect(row.ammoniaMmol + row.ammoniumMmol).toBeCloseTo(5, 13)
      expect(Math.abs(row.chargeResidualMmol)).toBeLessThan(1e-12)
    }
  })

  it('has equal dissolved forms at pKa and independently closes pV/(RT) in explicit SI units', () => {
    const result = partitionPoint(coupledParameters, ammoniumPka)
    expect(result.solvedPH).toBeCloseTo(ammoniumPka, 10)
    expect(result.ammoniaMmol).toBeCloseTo(result.ammoniumMmol, 11)
    const liquidVolumeM3 = 1e-3
    const gasVolumeM3 = .1
    const concentrationMolM3 = (result.ammoniaMmol / 1000) / liquidVolumeM3
    const partialPa = concentrationMolM3 / .59
    const independentGasMmol = (partialPa * gasVolumeM3 / (8.31446261815324 * 298.15)) * 1000
    expect(result.gasMmol).toBeCloseTo(independentGasMmol, 12)
    expect(result.gasToAqueousNeutral).toBeCloseTo(100 / (henryHcp * gasConstant * temperatureK), 13)
    expect(Math.abs(result.massResidualMmol)).toBeLessThan(1e-12)
  })

  it('conserves the fixed total across all pH points and responds to pH and volume separately', () => {
    for (const ratio of [0, 1, 30, 100, 300]) {
      let lastGas = 0
      for (const progress of samplePositions) {
        const pH = targetAt(progress)
        const result = partitionPoint({ ...coupledParameters, gasToLiquidVolume: ratio }, pH)
        expect(result.solvedPH).toBeCloseTo(pH, 10)
        expect(result.ammoniaMmol + result.ammoniumMmol + result.gasMmol).toBeCloseTo(5, 12)
        expect(Math.abs(result.chargeResidualMmol)).toBeLessThan(1e-12)
        expect(result.gasMmol).toBeGreaterThanOrEqual(lastGas)
        lastGas = result.gasMmol
      }
    }
    const low = partitionPoint(coupledParameters, 8)
    const high = partitionPoint(coupledParameters, 11)
    expect(high.gasMmol).toBeGreaterThan(8 * low.gasMmol)
    expect(partitionPoint({ ...coupledParameters, gasToLiquidVolume: 300 }, 11).gasMmol).toBeGreaterThan(high.gasMmol)
    expect(partitionPoint({ ...coupledParameters, gasToLiquidVolume: 0 }, 11).gasMmol).toBe(0)
  })

  it('exports measured-model fields, source URLs, and 121 samples per view', () => {
    const gas = ammoniaGasCsv(coupledParameters)
    const buffer = ammoniaBufferCsv(aqueousParameters)
    expect(gas).toContain('Hscp mol/(m³·Pa),0.59')
    expect(gas).toContain('NH₃(g) mmol')
    expect(gas).toContain('henrys-law.org/henry/casrn/7664-41-7')
    expect(buffer).toContain('缓冲 ΔpH,纯水 ΔpH')
    expect(gas.split('\r\n').filter((line) => /^\d/.test(line))).toHaveLength(121)
    expect(buffer.split('\r\n').filter((line) => /^-?\d/.test(line))).toHaveLength(121)
    expect(() => partitionPoint(coupledParameters, 6)).toThrow()
    expect(() => bufferPoint(aqueousParameters, NaN)).toThrow()
  })
})
