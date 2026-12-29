import { describe, expect, it } from 'vitest'
import {
  defaultFlowSettings, flowElements, flowPositions, flowStreams, industrialFlowCsv, prepareIndustrialFlow,
} from './industrialMaterialFlowModel'

describe('岩盐提纯工艺模型', () => {
  it('keeps filtrate, filter-cake retention and newly recovered crystals separate', () => {
    const model = prepareIndustrialFlow(defaultFlowSettings)
    const dissolved = model.sample(flowPositions[1])
    const filtered = model.sample(flowPositions[2])
    const end = model.sample(1)
    expect(dissolved.dissolverSalt).toBe(12)
    expect(filtered.streams.reject.saltG).toBeCloseTo(1.2, 12)
    expect(filtered.streams.reject.sandG).toBeCloseTo(2.85, 12)
    expect(filtered.streams.reject.waterG).toBeCloseTo(5, 12)
    expect(filtered.streams.liquid).toEqual({ saltG: 10.8, sandG: 0, waterG: 45 })
    expect(end.streams.liquid.saltG).toBeCloseTo(4.86, 12)
    expect(end.streams.solids.sandG).toBeCloseTo(.15, 12)
    expect(end.crystalsG).toBeCloseTo(5.94, 12)
    expect(end.recoveryPercent).toBeCloseTo(49.5, 12)
    expect(end.purityPercent).toBeCloseTo(100 * 5.94 / 6.09, 12)
  })

  it('shows how bypassing separation preserves more salt while carrying quartz into the solids', () => {
    const standard = prepareIndustrialFlow(defaultFlowSettings).sample(1)
    const bypass = prepareIndustrialFlow({ ...defaultFlowSettings, bypass: true }).sample(1)
    expect(bypass.streams.reject).toEqual({ saltG: 0, sandG: 0, waterG: 0 })
    expect(bypass.streams.solids.sandG).toBe(3)
    expect(bypass.streams.solids.saltG).toBeCloseTo(6.6, 12)
    expect(bypass.recoveryPercent).toBeCloseTo(55, 12)
    expect(bypass.purityPercent).toBeCloseTo(68.75, 12)
    expect(bypass.recoveryPercent).toBeGreaterThan(standard.recoveryPercent!)
    expect(bypass.purityPercent).toBeLessThan(standard.purityPercent!)
  })

  it('accounts for undissolved sodium chloride and no-crystals endpoints at their limits', () => {
    const concentrated = { ...defaultFlowSettings, saltG: 30, waterG: 10, brinePercent: 100, evaporationPercent: 100 }
    const dissolved = prepareIndustrialFlow(concentrated).sample(flowPositions[1])
    const filtered = prepareIndustrialFlow(concentrated).sample(1)
    const bypass = prepareIndustrialFlow({ ...concentrated, bypass: true }).sample(1)
    expect(dissolved.dissolverSalt).toBeCloseTo(3.6, 12)
    expect(filtered.streams.reject.saltG).toBeCloseTo(26.4, 12)
    expect(filtered.streams.solids.saltG).toBeCloseTo(3.6, 12)
    expect(bypass.crystalsG).toBeCloseTo(3.6, 12)
    expect(bypass.streams.solids.saltG).toBeCloseTo(30, 12)
    const vacant = prepareIndustrialFlow({ ...defaultFlowSettings, saltG: 0, sandG: 0 }).sample(1)
    expect(vacant.purityPercent).toBeNull()
    expect(vacant.recoveryPercent).toBeNull()
  })

  it('balances every element through all stages, levels of retention and both routes', () => {
    for (const saltG of [0, 5, 30]) for (const waterG of [10, 45, 100]) {
      for (const evaporationPercent of [0, 70, 100]) for (const bypass of [true, false]) {
        const model = prepareIndustrialFlow({ ...defaultFlowSettings, saltG, waterG, evaporationPercent, bypass })
        for (const progress of [0, .12, 1 / 3, .49, 2 / 3, .82, 1]) {
          const result = model.sample(progress)
          for (const element of flowElements) {
            expect(result.residual[element]).toBeCloseTo(0, 8)
            expect(flowStreams.every((key) => result.elementByStream[key][element] >= 0)).toBe(true)
          }
          expect(result.elementByStream.removed.Na).toBe(0)
          expect(result.elementByStream.removed.Cl).toBe(0)
          expect(result.elementByStream.removed.Si).toBe(0)
        }
      }
    }
    expect(() => prepareIndustrialFlow({ ...defaultFlowSettings, waterG: 0 })).toThrow()
    expect(() => prepareIndustrialFlow(defaultFlowSettings).sample(1.01)).toThrow()
  })

  it('exports run assumptions, sources and all five stream-level elemental ledgers', () => {
    const csv = industrialFlowCsv(defaultFlowSettings)
    expect(csv.charCodeAt(0)).toBe(0xFEFF)
    expect(csv).toContain('separating-sand-and-salt-by-filtering-and-evaporation/386.article')
    expect(csv).toContain('saltassociation.co.uk/education/make-salt/')
    expect(csv).toContain('移出的水 O (mmol 原子)')
    expect(csv).toContain('100,移水结晶,0,0,0,1.2,2.85,5,4.86,0,13.5,5.94,0.15,0,0,0,31.5')
  })
})
