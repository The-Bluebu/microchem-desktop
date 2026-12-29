import { describe, expect, it } from 'vitest'
import { validateReaction } from '../../core'
import { corrosionChart, corrosionCsv, corrosionPoint, corrosionRecords, defaultCorrosionSettings } from './ironCorrosionModel'

describe('iron corrosion and protection accounting', () => {
  it('adds two balanced metal net equations with evidence distinct from actual rust formation', () => {
    for (const record of corrosionRecords) {
      expect(validateReaction(record)).toMatchObject({ valid: true, complete: true, charge: 0 })
      expect(record.sources?.length).toBeGreaterThanOrEqual(2)
      expect(record.equationVariants).toHaveLength(2)
    }
  })

  it('uses available zinc first and then consumes iron at fixed oxygen inventory', () => {
    const mark = 1 / 3
    const transition = corrosionPoint(defaultCorrosionSettings, mark)
    expect(transition.zincDepletionProgress).toBeCloseTo(mark, 12)
    expect(transition.protected).toMatchObject({ zincUsed: 2, ironUsed: 0, oxygenUsed: 1 })
    const end = corrosionPoint(defaultCorrosionSettings, 1)
    expect(end.exposed.ironUsed).toBe(6)
    expect(end.protected).toMatchObject({ zincUsed: 2, ironUsed: 4, electronsReleased: 12, electronsReceived: 12 })
    expect(end.ironPreserved).toBe(2)
  })

  it('represents complete barrier and inactive protection without consuming extra reactants', () => {
    const barrier = { ...defaultCorrosionSettings, protection: 'barrier' as const }
    const protectedPoint = corrosionPoint(barrier, 1)
    expect(protectedPoint.protected).toMatchObject({ ironUsed: 0, zincUsed: 0, oxygenLeft: 3 })
    const broken = corrosionPoint({ ...barrier, protectionEnabled: false }, 1)
    expect(broken.protected).toEqual(broken.exposed)
    const disconnected = corrosionPoint({ ...defaultCorrosionSettings, protectionEnabled: false }, 1)
    expect(disconnected.protected).toEqual(disconnected.exposed)
  })

  it('conserves material, charge and electrons for both groups at sampled settings', () => {
    for (const protection of ['zinc', 'barrier'] as const) {
      for (const protectionEnabled of [true, false]) {
        for (const oxygenMmol of [0, 2.75, 6]) {
          for (const ironMmol of [0, 4.25, 12]) {
            for (const zincMmol of [0, 1.25, 12]) {
              for (const progress of [0, .25, .6, 1]) {
                const result = corrosionPoint({ protection, protectionEnabled, oxygenMmol, ironMmol, zincMmol }, progress)
                for (const group of [result.exposed, result.protected]) {
                  expect(Math.max(...Object.values(group.residuals).map(Math.abs))).toBeLessThan(1e-10)
                  expect(group.oxygenLeft).toBeGreaterThanOrEqual(-1e-10)
                  expect(group.waterLeft).toBeGreaterThan(0)
                }
              }
            }
          }
        }
      }
    }
  })

  it('includes the actual zinc transition, quantities and source in the output', () => {
    const chart = corrosionChart(defaultCorrosionSettings)
    expect(chart.marker?.x).toBeCloseTo(100 / 3, 12)
    expect(chart.points.some((point) => point.x === chart.marker?.x)).toBe(true)
    const csv = corrosionCsv(defaultCorrosionSettings)
    expect(csv).toContain('100,6,4,2,2,0,12,12,12,0,0,0,0,0,0')
    expect(csv).toContain('17-6-corrosion')
  })
})
