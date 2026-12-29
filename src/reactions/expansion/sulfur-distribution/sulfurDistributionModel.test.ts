import { describe, expect, it } from 'vitest'
import { chartCsv } from '../../charts/chartData'
import {
  defaultSulfurDistributionSettings, sulfurDistributionCheckpointSchema, sulfurPartitionAt, sulfurPartitionChart,
  sulfurPartitionConstants, sulfurPartitionPHAt,
} from './sulfurDistributionModel'

describe('closed sulfur(IV) phase partition', () => {
  it('matches direct ideal-gas and molality inventories at a specified pH', () => {
    const state = sulfurPartitionAt(2, 100)
    const neutral = 1.23
    const gaseous = 100 / (0.08314462618 * 298.15)
    const bisulfite = neutral * .0139 / .01
    const sulfite = bisulfite * 6.72e-8 / .01
    const total = neutral + gaseous + bisulfite + sulfite
    expect(state.gas).toBeCloseTo(gaseous / total, 8)
    expect(state.neutral).toBeCloseTo(neutral / total, 8)
    expect(state.hydrogenSulfite).toBeCloseTo(bisulfite / total, 8)
    expect(state.sulfite).toBeCloseTo(sulfite / total, 10)
    expect(state.gasWithoutDissociation).toBeGreaterThan(state.gas)
    expect(state.dominantPhase).toBe('gas')
  })

  it('conserves nonnegative fractions across the full scan and has a finite no-gas limit', () => {
    for (let index = 0; index <= 120; index++) {
      const pH = sulfurPartitionPHAt(index)
      for (const ratio of [0, 1, 50, 100]) {
        const state = sulfurPartitionAt(pH, ratio)
        expect(Math.abs(state.massResidual)).toBeLessThan(1e-14)
        expect([state.gas, state.neutral, state.hydrogenSulfite, state.sulfite]
          .every((fraction) => fraction >= 0 && fraction <= 1)).toBe(true)
      }
      const absent = sulfurPartitionAt(pH, 0)
      expect(absent.gas).toBe(0)
      expect(absent.aqueous).toBeCloseTo(1, 12)
    }
    expect(sulfurPartitionAt(8, 100).dominantPhase).toBe('water')
    expect(sulfurPartitionConstants.henryMolPerKgBar).toBe(1.23)
  })

  it('keeps prediction settings and numerical-source context in export', () => {
    expect(sulfurDistributionCheckpointSchema.safeParse({ ...defaultSulfurDistributionSettings, revealed: true }).success).toBe(false)
    expect(sulfurDistributionCheckpointSchema.safeParse({
      ...defaultSulfurDistributionSettings, prediction: 'gas', revealed: true, answerIndex: 0, gasRatio: 0,
    }).success).toBe(true)
    const chart = sulfurPartitionChart(100)
    expect(chart.points).toHaveLength(121)
    expect(chartCsv(chart)).toContain('PMC6658418')
    expect(chartCsv(chart)).toContain('总硫比例余差')
  })
})
