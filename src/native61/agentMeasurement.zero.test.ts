import { describe, expect, it } from 'vitest'
import type { StructureInstance } from '../scene/core'
import type { CrystalStructure } from '../crystals/schema'
import type { ViewerData } from '../scene/ui/SceneViewer'
import {
  createAgentMeasurementPreview,
  evaluateAgentMeasurementConfirmation,
} from './agentMeasurement'

const crystal = {
  cell: { unit: 'angstrom', matrix: [[10, 0, 0], [0, 10, 0], [0, 0, 10]] },
} as unknown as CrystalStructure

const structure = {
  id: 'str-zero',
  title: 'Na 周期结构',
  revision: 2,
  kind: 'crystal',
} as StructureInstance

const viewerData: ViewerData = {
  structure: crystal,
  bonds: [],
  points: [
    {
      id: 'site:Na:0',
      element: 'Na',
      index: 0,
      position: [0, 0, 0],
      fractional: [0, 0, 0],
      siteId: 'Na',
      occupancy: 1,
    },
    {
      id: 'site:Na:image',
      element: 'Na',
      index: 1,
      position: [10, 0, 0],
      fractional: [1, 0, 0],
      siteId: 'Na',
      occupancy: 1,
    },
    {
      id: 'site:Cl:0',
      element: 'Cl',
      index: 2,
      position: [2.5, 0, 0],
      fractional: [0.25, 0, 0],
      siteId: 'Cl',
      occupancy: 1,
    },
  ],
}

describe('agent measurement zero-distance confirmation invariant', () => {
  it('rejects a degenerate periodic distance and does not claim its request id', () => {
    const preview = createAgentMeasurementPreview({
      intent: { kind: 'distance', points: ['Na 1', 'Na 2'], minimumImage: true },
      structure,
      data: viewerData,
      expectedRevision: 4,
      currentRevision: 4,
      expectedStructureId: 'str-zero',
    })
    expect(preview.measurement.coordinateMode).toBe('minimum-image')
    expect(preview.measurement.value).toBeCloseTo(0, 12)

    const decided = new Set<string>()
    const decision = evaluateAgentMeasurementConfirmation(
      {
        requestId: 'request-zero',
        expectedRevision: 4,
        expectedStructureId: 'str-zero',
        measurement: preview.measurement,
      },
      { revision: 4, structures: [structure], measurements: [] },
      decided,
    )
    expect(decision).toEqual({ status: 'degenerate-periodic-distance' })
    expect(decided.has('request-zero')).toBe(false)
  })

  it('keeps a positive Na-Cl minimum-image pair addable exactly once', () => {
    const preview = createAgentMeasurementPreview({
      intent: { kind: 'distance', points: ['Na 1', 'Cl 3'], minimumImage: true },
      structure,
      data: viewerData,
      expectedRevision: 4,
      currentRevision: 4,
      expectedStructureId: 'str-zero',
    })
    expect(preview.measurement.value).toBeCloseTo(2.5, 12)

    const decided = new Set<string>()
    const pending = {
      requestId: 'request-valid',
      expectedRevision: 4,
      expectedStructureId: 'str-zero',
      measurement: preview.measurement,
    }
    const current = { revision: 4, structures: [structure], measurements: [] }

    expect(evaluateAgentMeasurementConfirmation(pending, current, decided)).toEqual({ status: 'add' })
    expect(evaluateAgentMeasurementConfirmation(pending, current, decided)).toEqual({ status: 'repeat' })
  })
})
