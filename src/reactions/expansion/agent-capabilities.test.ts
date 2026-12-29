import { describe, expect, it } from 'vitest'
import { inventory } from '../../native61/labs5'
import { experimentCapabilityList, inspectNativeExperiment, nativeExperimentRunIds, runNativeExperiment } from './agent-capabilities'

describe('Agent experiment capability contract', () => {
  it('maps the 50 native registry entries without treating open/checkpoint support as run support', () => {
    const items = experimentCapabilityList()
    expect(items).toHaveLength(50)
    expect(new Set(items.map(item => item.id)).size).toBe(50)
    expect(items.filter(item => item.mode === 'direct')).toHaveLength(6)
    expect(items.filter(item => item.mode === 'guided')).toHaveLength(44)
    expect(items.every(item => item.discoverable && item.nativeWorkbenchOpen && item.checkpointSchema && item.snapshotSaveRestore)).toBe(true)
    expect(items.filter(item => item.agentRun)).toHaveLength(50)
    expect(items.filter(item => item.manualOperationRequired)).toHaveLength(0)
    expect(items.filter(item => item.agentPauseResume)).toHaveLength(44)
    expect(items.filter(item => item.agentStepSeekReset)).toHaveLength(47)
    expect(inspectNativeExperiment('electroplatingLab')?.fields).toContainEqual(expect.objectContaining({ id: 'charge', min: 10, max: 400, step: 10, unit: 'C' }))
    expect(inventory).toHaveLength(50)
    expect(inspectNativeExperiment('molecularShapes')).toMatchObject({ agentRun: true, manualOperationRequired: false, checkpointParameterFields: ['active', 'left', 'right'] })
  })

  it('executes representative existing local scientific model functions with their recorded boundaries', async () => {
    const limewater = await runNativeExperiment('limewater', { calciumMmolPerL: 2, alkalinityOffsetMmolPerL: 0, carbonMaximumMmolPerL: 12, plotMode: 'calciums' }, .5)
    expect(limewater.sample.method).toContain('limewaterState')
    expect(limewater.sample.sources[0]?.title).toContain('USGS')
    expect(limewater.sample.values.pH).toBeGreaterThan(0)
    expect(Number(limewater.sample.checks?.calciumResidualMolL)).toBeLessThan(1e-8)

    const dimer = await runNativeExperiment('nitrogenDimer', { nitrogenMmol: 30, kelvin: 298.15, volume: 3, prediction: 'none', revealed: false }, .75)
    expect(dimer.sample.values.no2Mmol).toBeGreaterThan(0)
    expect(Number(dimer.sample.checks?.nitrogenResidualMmol)).toBeCloseTo(0, 10)

    const fuel = await runNativeExperiment('fuelCell', { hydrogen: 4, oxygen: 1, showLimit: true }, 1)
    expect(fuel.sample.values.waterProducedMmol).toBe(2)
    expect(fuel.sample.assumptions).toContain('省略')
  })

  it('rejects invalid native parameters and refuses to claim unsupported experiments ran', async () => {
    await expect(runNativeExperiment('limewater', { calciumMmolPerL: 22, alkalinityOffsetMmolPerL: 0, carbonMaximumMmolPerL: 12, plotMode: 'calciums' }, .5)).rejects.toThrow(/checkpoint/)
    await expect(runNativeExperiment('unregistered', {}, .5)).rejects.toThrow(/尚无 Agent 可调用/)
    await expect(runNativeExperiment('limewater', { calciumMmolPerL: 2, alkalinityOffsetMmolPerL: 0, carbonMaximumMmolPerL: 12, plotMode: 'calciums' }, 1.1)).rejects.toThrow(/0–1/)
    expect(nativeExperimentRunIds).toHaveLength(50)
  })
})
