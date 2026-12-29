import { describe, expect, it } from 'vitest'
import { chartCsv } from '../../charts/chartData'
import { validateReaction } from '../../core'
import { reviewedAcidDissociations } from '../../data/reviewed-acid-dissociations'
import {
  defaultHypochlorousAcidSettings, hypochlorousAcidCheckpointSchema, hypochlorousAt,
  hypochlorousBalance, hypochlorousChart, hypochlorousKa, hypochlorousPka, hypochlorousSamples, hypochlorousSource,
} from './hypochlorousAcidModel'

describe('hypochlorous acid and its conjugate base', () => {
  it('agrees with the source-reviewed reaction and conserves atoms and net charge', () => {
    const record = reviewedAcidDissociations.find(({ id }) => id === 'rx-reviewed-proton-transfer-hypochlorous-acid')!
    expect(record.conditions).toEqual(['表 H1 在 25 °C 给出对应步骤的 Kₐ = 2.9×10⁻⁸。'])
    expect(record.sources?.[0]?.url).toBe(hypochlorousSource.url)
    expect(hypochlorousKa).toBe(2.9e-8)
    expect(hypochlorousBalance).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
    expect(validateReaction(record)).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
  })

  it('reproduces the independently evaluated crossing and three non-crossing sample values', () => {
    expect(hypochlorousPka).toBeCloseTo(7.537602002101, 12)
    expect(hypochlorousAt(hypochlorousPka)).toEqual({ acid: .5, base: .5, leading: 'equal', familyResidual: 0 })
    expect(hypochlorousAt(6.5).acid).toBeCloseTo(.91599748671842, 13)
    expect(hypochlorousAt(7).base).toBeCloseTo(.22480620155039, 13)
    expect(hypochlorousAt(8.5).base).toBeCloseTo(.90167743424202, 13)
    expect(hypochlorousAt(6).leading).toBe('acid')
    expect(hypochlorousAt(10).leading).toBe('base')
  })

  it('satisfies mass action after normalization and uses monotone fractions across all exported points', () => {
    expect(hypochlorousSamples).toHaveLength(82)
    let previousAcid = 1
    for (const pH of hypochlorousSamples) {
      const { acid, base, familyResidual } = hypochlorousAt(pH)
      expect(acid).toBeLessThan(previousAcid)
      expect(base).toBeGreaterThan(0)
      expect(Math.abs(familyResidual)).toBeLessThan(3e-16)
      expect((10 ** -pH) * base / acid / hypochlorousKa).toBeCloseTo(1, 13)
      previousAcid = acid
    }
    expect(() => hypochlorousAt(5.9)).toThrow(RangeError)
    expect(() => hypochlorousAt(10.1)).toThrow(RangeError)
    expect(() => hypochlorousAt(Number.NaN)).toThrow(RangeError)

    const csv = chartCsv(hypochlorousChart)
    expect(csv.split('\r\n').filter(Boolean)).toHaveLength(83)
    expect(csv.split('\r\n')[0]).toContain(',"模型指定 pH","HClO（%）","ClO⁻（%）","两形态分数和减 1"')
    expect(csv).toContain(hypochlorousSource.url)
    expect(csv).toContain(',' + hypochlorousPka + ',50,50,0')
  })

  it('rejects incomplete revealed observations and out-of-range sample identifiers', () => {
    expect(hypochlorousAcidCheckpointSchema.parse(defaultHypochlorousAcidSettings)).toEqual(defaultHypochlorousAcidSettings)
    expect(hypochlorousAcidCheckpointSchema.safeParse({ ...defaultHypochlorousAcidSettings, revealed: true }).success).toBe(false)
    expect(hypochlorousAcidCheckpointSchema.safeParse({ ...defaultHypochlorousAcidSettings, predictionIndex: 82 }).success).toBe(false)
    expect(hypochlorousAcidCheckpointSchema.safeParse({ ...defaultHypochlorousAcidSettings, predictedForm: '次氯酸' }).success).toBe(false)
  })
})
