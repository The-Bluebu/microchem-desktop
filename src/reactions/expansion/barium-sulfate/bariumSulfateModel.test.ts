import { describe, expect, it } from 'vitest'
import { bariumKsp, createBariumScan, defaultBariumInputs, maxBariumDilution } from './bariumSulfateModel'

describe('硫酸钡溶解平衡', () => {
  it('uses the source convention at 25 °C and matches the analytical precipitation root', () => {
    expect(bariumKsp).toBeCloseTo(1.0715193052e-10, 19)
    const scan = createBariumScan(defaultBariumInputs, 'mixing')
    const beginning = scan(0)
    expect(beginning.qBefore).toBe(0)
    expect(beginning.solidMicromolarReference).toBe(0)
    const undersaturated = scan(.05)
    expect(undersaturated.solidMicromolarReference).toBe(0)
    expect(undersaturated.qAfter).toBeCloseTo(5e-11, 19)
    const end = scan(1)
    const rootMicromolar = (65 - Math.sqrt(15 ** 2 + 4 * bariumKsp * 1e12)) / 2
    expect(end.qBefore).toBeCloseTo(1e-9, 18)
    expect(end.qAfter / bariumKsp).toBeCloseTo(1, 11)
    expect(end.solidMicromolarReference).toBeCloseTo(rootMicromolar, 11)
    expect(end.solidChangeMicromolarReference).toBeCloseTo(rootMicromolar, 11)
  })

  it('dilutes an identical saturated starting suspension, partially dissolves and eventually uses up the solid', () => {
    const scan = createBariumScan(defaultBariumInputs, 'dilution')
    const beginning = scan(0)
    const partial = scan(1 / (maxBariumDilution - 1))
    const end = scan(1)
    expect(beginning.solidMicromolarReference).toBeGreaterThan(0)
    expect(beginning.solidChangeMicromolarReference).toBe(0)
    expect(partial.dilution).toBe(2)
    expect(partial.qBefore / bariumKsp).toBeCloseTo(.25, 11)
    expect(partial.qAfter / bariumKsp).toBeCloseTo(1, 11)
    expect(partial.solidMicromolarReference).toBeGreaterThan(0)
    expect(partial.solidChangeMicromolarReference).toBeLessThan(0)
    expect(end.solidMicromolarReference).toBe(0)
    expect(end.solidChangeMicromolarReference).toBeCloseTo(-beginning.solidMicromolarReference, 11)
    expect(end.qAfter / bariumKsp).toBeLessThan(1)
  })

  it('conserves both ion totals and charge across the complete control range, including missing components', () => {
    for (const barium of [0, 1, 25, 80, 100]) {
      for (const sulfate of [0, 1, 40, 100]) {
        for (const mode of ['mixing', 'dilution'] as const) {
          const scan = createBariumScan({ barium, sulfate }, mode)
          for (const progress of [0, .061, .1, .5, .7, 1]) {
            const point = scan(progress)
            const combinedBarium = point.aqueousBariumMicromolar * point.dilution + point.solidMicromolarReference
            const combinedSulfate = point.aqueousSulfateMicromolar * point.dilution + point.solidMicromolarReference
            expect(combinedBarium).toBeCloseTo(point.bariumTotalMicromolarReference, 10)
            expect(combinedSulfate).toBeCloseTo(point.sulfateTotalMicromolarReference, 10)
            expect(Math.abs(point.chargeResidualMolL)).toBeLessThan(1e-15)
            expect(Math.abs(point.bariumResidualMolReferenceL)).toBeLessThan(1e-15)
            expect(Math.abs(point.sulfateResidualMolReferenceL)).toBeLessThan(1e-15)
            expect(point.qAfter / bariumKsp).toBeLessThanOrEqual(1 + 1e-10)
          }
        }
      }
    }
  })

  it('rejects invalid ranges and treats dilution of an undersaturated solution as no solid change', () => {
    expect(() => createBariumScan({ barium: -1, sulfate: 40 }, 'mixing')).toThrow(RangeError)
    expect(() => createBariumScan({ barium: 1, sulfate: Infinity }, 'dilution')).toThrow(RangeError)
    const scan = createBariumScan({ barium: 1, sulfate: 1 }, 'dilution')
    expect(() => scan(1.001)).toThrow(RangeError)
    expect(() => scan(NaN)).toThrow(RangeError)
    expect(scan(.5).solidMicromolarReference).toBe(0)
    expect(scan(.5).solidChangeMicromolarReference).toBe(0)
  })
})
