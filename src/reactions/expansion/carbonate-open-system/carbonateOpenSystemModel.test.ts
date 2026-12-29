import { expect, it } from 'vitest'
import {
  carbonateOpenConstants, carbonateOpenSystemCheckpointSchema, carbonateOpenSystemCsv, carbonatePressureLogAxis,
  compareCarbonateBoundaries, defaultCarbonateOpenSettings, defaultCarbonatePressureIndex,
} from './carbonateOpenSystemModel'

it('recovers the USGS reference constants and matches an independent hydrogen-concentration solve', () => {
  expect(carbonateOpenConstants).toMatchObject({ pKa1: 16.681 - 10.329, pKa2: 10.329, pKsp: 8.48, logHenry: -1.468 })
  const { openAt } = compareCarbonateBoundaries(defaultCarbonateOpenSettings)
  const nearAir = openAt(-3.4)
  expect(nearAir.pH).toBeCloseTo(8.194333097389, 11)
  expect(1000 * nearAir.calcium).toBeCloseTo(.478998115973, 11)
  expect(1000 * nearAir.solid).toBeCloseTo(1.521001884027, 11)
  expect(1000 * nearAir.gasCarbonInput).toBeCloseTo(2.084079061291, 11)
  const highPressure = openAt(-1.3)
  expect(highPressure.pH).toBeCloseTo(6.721860299269, 11)
  expect(highPressure.solid).toBe(0)
  expect(highPressure.saturationRatio).toBeLessThan(1)
})

it('balances Ca, alkalinity and gas-corrected C while allowing the correct solid boundary', () => {
  for (const calcium of [.5, 2, 4]) for (const initialSolid of [0, .4, .5]) {
    for (const preloadedCarbon of [0, 2, 6, 20]) {
      const { openAt, closed, initialCarbonMmol } = compareCarbonateBoundaries({
        ...defaultCarbonateOpenSettings, calcium, initialSolid, preloadedCarbon,
      })
      expect(closed.carbonResidual).toBeCloseTo(0, 12)
      for (const logPressure of carbonatePressureLogAxis) {
        const point = openAt(logPressure)
        expect(point.solid).toBeGreaterThanOrEqual(0)
        expect(point.calcium + point.solid).toBeCloseTo(calcium / 1000, 12)
        expect(point.totalInternalCarbon - point.gasCarbonInput).toBeCloseTo(initialCarbonMmol / 1000, 12)
        expect(point.chargeResidual).toBeCloseTo(0, 12)
        expect(point.alkalinity + 2 * point.solid).toBeCloseTo(2 * calcium / 1000, 12)
        expect(point.neutral).toBeCloseTo(10 ** (-1.468 + logPressure), 14)
        if (point.solid > 0) expect(point.saturationRatio).toBeCloseTo(1, 12)
        else expect(point.saturationRatio).toBeLessThanOrEqual(1)
      }
    }
  }
})

it('gives the same equilibrium when the gas pressure is matched to the closed reference', () => {
  const withCarbon = compareCarbonateBoundaries({ ...defaultCarbonateOpenSettings, preloadedCarbon: 3 })
  const equivalentPressure = Math.log10(withCarbon.closed.neutral / carbonateOpenConstants.henryMolPerLAtm)
  const matched = withCarbon.openAt(equivalentPressure)
  expect(matched.pH).toBeCloseTo(withCarbon.closed.pH, 11)
  expect(matched.solid).toBeCloseTo(withCarbon.closed.solid, 12)
  expect(matched.gasCarbonInput).toBeCloseTo(0, 12)
  const { openAt, closed } = compareCarbonateBoundaries({ ...defaultCarbonateOpenSettings, preloadedCarbon: 12 })
  expect(openAt(-3.4).gasCarbonInput).toBeLessThan(0)
  expect(openAt(-1.3).pH).not.toBeCloseTo(closed.pH, 1)
})

it('preserves pressure selection in export and rejects invalid inputs', () => {
  const csv = carbonateOpenSystemCsv(defaultCarbonateOpenSettings, defaultCarbonatePressureIndex)
  expect(csv).toContain('"当前",-3.4')
  expect(csv).toContain('开放气库净输入')
  expect(csv).toContain('phqc_66.htm')
  expect(() => carbonateOpenSystemCheckpointSchema.parse({ ...defaultCarbonateOpenSettings, preloadedCarbon: -1 })).toThrow()
  const { openAt } = compareCarbonateBoundaries(defaultCarbonateOpenSettings)
  expect(() => openAt(-6.01)).toThrow()
  expect(() => openAt(Number.NaN)).toThrow()
})
