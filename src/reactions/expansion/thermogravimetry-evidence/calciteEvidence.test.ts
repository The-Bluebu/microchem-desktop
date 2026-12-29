import { describe, expect, it } from 'vitest'
import {
  calciteEvidenceCheckpoint, calciteEvidenceCsv, calciteEvidencePoints, calciteEvidenceSource, calciteProgramTime,
} from './calciteEvidence'

describe('Kemp 2022 calcite figure reading', () => {
  it('preserves the source heating ramps and distinguishes the held baseline from heating time', () => {
    expect(calciteProgramTime(30)).toBe(5)
    expect(calciteProgramTime(100)).toBeCloseTo(11.4)
    expect(calciteProgramTime(500)).toBeCloseTo(19.4)
    expect(calciteProgramTime(600)).toBeCloseTo(29.4)
    expect(calciteProgramTime(1000)).toBeCloseTo(69.4)
    expect(() => calciteProgramTime(29)).toThrow(RangeError)
    expect(() => calciteProgramTime(NaN)).toThrow(RangeError)
  })

  it('rereads the visually distinct plateaus and falling region without substituting the reported endpoints', () => {
    expect(calciteEvidencePoints).toHaveLength(34)
    expect(calciteEvidencePoints[0]).toMatchObject({ temperatureC: 30, retainedPercent: 100 })
    expect(calciteEvidencePoints.at(-1)).toMatchObject({ temperatureC: 1000, retainedPercent: 56 })
    expect(calciteEvidencePoints.find(({ temperatureC }) => temperatureC === 805)).toMatchObject({
      retainedPercent: 67.5, programTimeMinutes: 49.9,
    })
    expect(calciteEvidencePoints.find(({ temperatureC }) => temperatureC === 850)?.retainedPercent).toBe(56.1)
    expect(calciteEvidenceSource.reportedLossPercent).toBe(43.97)
    expect(calciteEvidencePoints.every((point, index) => index === 0 ||
      point.temperatureC > calciteEvidencePoints[index - 1]!.temperatureC &&
      point.retainedPercent <= calciteEvidencePoints[index - 1]!.retainedPercent)).toBe(true)
  })

  it('exports figure-read values and reported article quantities with distinct provenance', () => {
    const csv = calciteEvidenceCsv()
    expect(csv).toContain('"论文报告","全程失重（%）","43.97"')
    expect(csv).toContain('"论文报告","CO₂ 释放信号峰温（°C）","805"')
    expect(csv).toContain('"曲线数字化","805","67.5","49.90"')
    expect(csv).toContain('10.1016/j.apgeochem.2022.105465')
    expect(csv).toContain('CC BY 4.0')
    expect(csv).toContain('称样约 75 mg')
    expect(calciteEvidenceCheckpoint.safeParse({ sample: 'kemp-calcite-2022', unknown: true }).success).toBe(false)
  })
})
