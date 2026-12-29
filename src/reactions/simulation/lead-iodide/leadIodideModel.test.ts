import { describe, expect, it } from 'vitest'
import { createLeadIodideSampler, leadIodide, leadIodideIds } from './leadIodideModel'

const close = (actual: number, expected: number, tolerance: number) => Math.abs(actual - expected) <= tolerance

describe('lead(II) iodide dissolution sampler', () => {
  it('dissolves the whole small solid charge when no common iodide is present', () => {
    const sample = createLeadIodideSampler({ first: 4, second: 0 })
    const end = sample(1)
    expect(end.leadIodide.endpointRegime).toBe('undersaturated')
    expect(close(end.amounts[leadIodideIds.solid]!, 0, 1e-12)).toBe(true)
    expect(close(end.amounts[leadIodideIds.lead]!, 4e-6, 1e-12)).toBe(true)
    expect(close(end.amounts[leadIodideIds.iodide]!, 8e-6, 1e-12)).toBe(true)
    expect(end.reactionQuotient).toBeLessThan(leadIodide.ksp)
    expect(Math.abs(end.leadIodide.chargeResidualMol)).toBeLessThan(1e-15)
  })

  it('reaches saturation and leaves solid when common iodide is in excess', () => {
    const sample = createLeadIodideSampler({ first: 4, second: 200 })
    const end = sample(1)
    expect(end.leadIodide.endpointRegime).toBe('saturated')
    expect(end.reactionQuotient / leadIodide.ksp).toBeCloseTo(1, 6)
    expect(end.amounts[leadIodideIds.solid]!).toBeGreaterThan(3e-6)
    expect(end.amounts[leadIodideIds.lead]!).toBeGreaterThan(0)
    expect(end.amounts[leadIodideIds.lead]!).toBeLessThan(4e-6)
    expect(end.amounts[leadIodideIds.lead]!).toBeLessThan(0.5e-6)
    // PbI2 mass balance: solid left + dissolved lead equals the initial solid charge.
    expect(close(end.amounts[leadIodideIds.solid]! + end.amounts[leadIodideIds.lead]!, 4e-6, 1e-15)).toBe(true)
    // Iodide balance: common iodide plus twice the dissolved lead.
    expect(close(end.amounts[leadIodideIds.iodide]!, 200e-6 + 2 * end.amounts[leadIodideIds.lead]!, 1e-15)).toBe(true)
    expect(Math.abs(end.leadIodide.chargeResidualMol)).toBeLessThan(1e-15)
  })

  it('is monotonic and reports the same endpoint at every progress value', () => {
    const sample = createLeadIodideSampler({ first: 4, second: 120 })
    const atStart = sample(0)
    const atMiddle = sample(.5)
    const atEnd = sample(1)
    expect(atStart.extent).toBe(0)
    expect(atMiddle.extent).toBeGreaterThan(0)
    expect(atMiddle.extent).toBeLessThanOrEqual(atEnd.extent)
    expect(atMiddle.endpoint).toBe(atEnd.endpoint)
    expect(close(atStart.amounts[leadIodideIds.solid]!, 4e-6, 1e-15)).toBe(true)
  })

  it('clamps out-of-range progress and exposes the Ksp source', () => {
    const sample = createLeadIodideSampler({ first: 1, second: 0 })
    expect(sample(Number.NaN).time).toBe(0)
    expect(sample(-1).time).toBe(0)
    expect(sample(2).time).toBe(1)
    expect(leadIodide.ksp).toBe(1.4e-8)
    expect(leadIodide.source.locator).toContain('PbI₂')
    expect(leadIodide.source.url).toContain('openstax.org')
  })
})