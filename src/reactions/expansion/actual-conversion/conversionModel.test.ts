import { expect, it } from 'vitest'
import { conversionCsv, conversionData, conversionDatasetIds, conversionPoint, conversionSeries, conversionTimeLimit } from './conversionModel'

it('retains the original Table 10 readings and keeps the equilibrium row outside elapsed time', () => {
  const published = [
    ['alpha-cold', 17, 2.70, 50.67, 1352.1, 26.50, 23.74],
    ['alpha-room', 16, 1.59, 50.33, 169.19, 26.31, 23.94],
    ['beta-cold', 14, 3.02, 8.45, 1366.3, 22.09, 23.66],
    ['beta-room', 12, 1.48, 8.86, 183.95, 22.93, 23.98],
  ] as const
  for (const [id, count, firstAt, first, lastAt, last, equilibrium] of published) {
    const { measured } = conversionSeries(id, 'rotation')
    expect(measured).toHaveLength(count)
    expect(measured[0]).toEqual({ minutes: firstAt, value: first })
    expect(measured.at(-1)).toEqual({ minutes: lastAt, value: last })
    expect(conversionPoint(id, lastAt).equilibriumInstrument).toBe(equilibrium)
    const csv = conversionCsv(id)
    expect(csv).toContain('表 10 平衡行,∞,' + equilibrium)
    expect(csv).toContain('nistpubs/jres/18/jresv18n2p141_A1b.pdf#page=39')
  }
})

it('makes conversion an inference and never supplies an observation at an unrecorded time', () => {
  for (const id of conversionDatasetIds) {
    const data = conversionData[id]
    const initial = conversionPoint(id, 0)
    expect(initial.modeledConversion).toBeCloseTo(0, 12)
    expect(initial.observedInstrument).toBeNull()
    expect(conversionPoint(id, 1).observedConversion).toBeNull()
    const [firstAt] = data.observations[0]
    const [lastAt] = data.observations.at(-1)!
    const first = conversionPoint(id, firstAt)
    const last = conversionPoint(id, lastAt)
    expect(last.observedConversion).toBeGreaterThan(first.observedConversion!)
    expect(last.equilibriumConversion).toBeGreaterThan(last.observedConversion!)
    expect(first.observedConversion).not.toBeCloseTo(first.modeledConversion, 5)
    expect(() => conversionPoint(id, conversionTimeLimit(id) + 1)).toThrow(RangeError)
  }
  const warm = conversionPoint('alpha-room', 25.51)
  expect(warm.observedInstrument).toBe(42.53)
  expect(warm.equilibriumConversion).toBeCloseTo(63.62281422, 7)
  expect(warm.observedConversion).toBeCloseTo(19.83354668, 7)
})
