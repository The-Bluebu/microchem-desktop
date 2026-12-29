import { describe, expect, it } from 'vitest'
import { chartCsv } from '../../charts/chartData'
import {
  defaultSulfurAqueousSettings, sulfurAqueousCheckpointSchema, sulfurDistributionAt, sulfurDistributionChart, sulfurHalfReactionCheck,
  sulfurKa, sulfurOxidationAt, sulfurOxidationChart, sulfurPhSamples, sulfurPka,
} from './sulfurAqueousModel'

describe('source-based sulfur(IV) distribution', () => {
  it('recovers both table constants and their pairwise crossings', () => {
    expect(sulfurKa).toEqual([0.016, 0.000000064])
    const first = sulfurDistributionAt(sulfurPka[0])
    const second = sulfurDistributionAt(sulfurPka[1])
    expect(first.fractions[0]).toBeCloseTo(first.fractions[1]!, 13)
    expect(first.leadingForms).toEqual(['SO₂*', 'HSO₃⁻'])
    expect(second.fractions[1]).toBeCloseTo(second.fractions[2]!, 13)
    expect(second.leadingForms).toEqual(['HSO₃⁻', 'SO₃²⁻'])
    expect(sulfurDistributionAt(1).leadingForms).toEqual(['SO₂*'])
    expect(sulfurDistributionAt(4.5).leadingForms).toEqual(['HSO₃⁻'])
    expect(sulfurDistributionAt(10).leadingForms).toEqual(['SO₃²⁻'])
  })

  it('conserves sulfur and satisfies each mass-action ratio across all exported samples', () => {
    for (const pH of sulfurPhSamples) {
      const { fractions: [neutral, bisulfite, sulfite], sulfurResidual } = sulfurDistributionAt(pH)
      const hydrogen = 10 ** -pH
      expect(hydrogen * bisulfite! / neutral!).toBeCloseTo(sulfurKa[0], 14)
      expect(hydrogen * sulfite! / bisulfite!).toBeCloseTo(sulfurKa[1], 17)
      expect(sulfurResidual).toBeCloseTo(0, 14)
    }
    expect(sulfurDistributionChart.points).toHaveLength(sulfurPhSamples.length)
    expect(chartCsv(sulfurDistributionChart)).toContain('h-ionization-constants-of-weak-acids')
    expect(() => sulfurDistributionAt(NaN)).toThrow(RangeError)
  })
})

describe('symbolic sulfur oxidation', () => {
  it('balances the exact electron half reaction and leaves an unpaired slot', () => {
    expect(sulfurHalfReactionCheck).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
    expect(sulfurOxidationAt(6, 9, 6)).toEqual({
      requested: 6, capacity: 4, converted: 4, remaining: 2, electronCount: 8, protonCount: 8, unusedSlots: 1,
      sulfurResidual: 0, chargeResidual: 0,
    })
    expect(sulfurOxidationAt(6, 12, 6)).toMatchObject({ remaining: 0, unusedSlots: 0 })
    expect(sulfurOxidationAt(6, 0, 6)).toMatchObject({ converted: 0, electronCount: 0, remaining: 6 })
    expect(sulfurOxidationAt(6, 12, 2)).toMatchObject({ converted: 2, electronCount: 4, remaining: 4 })
  })

  it('preserves atoms and electron pair bounds over every allowed count and cursor', () => {
    for (let sulfur = 1; sulfur <= 12; sulfur++) for (let slots = 0; slots <= 24; slots++) {
      for (let requested = 0; requested <= sulfur; requested++) {
        const point = sulfurOxidationAt(sulfur, slots, requested)
        expect(point.converted).toBeLessThanOrEqual(requested)
        expect(point.electronCount).toBeLessThanOrEqual(slots)
        expect(point.electronCount).toEqual(2 * point.converted)
        expect(point.sulfurResidual).toBe(0)
        expect(point.chargeResidual).toBe(0)
      }
    }
    expect(chartCsv(sulfurOxidationChart(6, 9))).toContain('6,9,6,2,4,8,1,8,0,0')
    expect(() => sulfurOxidationAt(6, 9, 7)).toThrow(RangeError)
  })

  it('validates saved model settings including a revealed prediction', () => {
    expect(sulfurAqueousCheckpointSchema.parse(defaultSulfurAqueousSettings)).toEqual(defaultSulfurAqueousSettings)
    expect(sulfurAqueousCheckpointSchema.safeParse({ ...defaultSulfurAqueousSettings, revealed: true }).success).toBe(false)
    expect(sulfurAqueousCheckpointSchema.safeParse({ ...defaultSulfurAqueousSettings, mode: 'oxidation', slots: 1.5 }).success).toBe(false)
    expect(sulfurAqueousCheckpointSchema.safeParse({
      ...defaultSulfurAqueousSettings, mode: 'oxidation', predictedEnd: 'partial', revealed: true,
    }).success).toBe(true)
  })
})
