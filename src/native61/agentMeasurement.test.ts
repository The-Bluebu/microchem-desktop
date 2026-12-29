import { describe, expect, it } from 'vitest'
import type { StructureInstance } from '../scene/core'
import type { CrystalStructure } from '../crystals/schema'
import type { ViewerData } from '../scene/ui/SceneViewer'
import { claimAgentMeasurementDecision, createAgentMeasurementPreview, evaluateAgentMeasurementConfirmation, findEquivalentAgentMeasurement, parseAgentMeasurementIntent } from './agentMeasurement'

const crystal = {
  cell: { unit: 'angstrom', matrix: [[10, 0, 0], [0, 10, 0], [0, 0, 10]] },
} as unknown as CrystalStructure
const structure = { id: 'str-1', title: '氯化钠（岩盐）', revision: 3, kind: 'crystal' } as StructureInstance
const data: ViewerData = {
  structure: crystal,
  bonds: [],
  points: [
    { id: 'site:Na:0:0:0:0', element: 'Na', index: 0, position: [9.5, 0, 0], fractional: [0.95, 0, 0], siteId: 'Na', occupancy: 1 },
    { id: 'site:Cl:1:0:0:0', element: 'Cl', index: 22, position: [0.5, 0, 0], fractional: [0.05, 0, 0], siteId: 'Cl', occupancy: 1 },
  ],
}

describe('native Agent measurement protocol', () => {
  it('accepts one structured request and ignores no computed quantity because values are not allowed', () => {
    expect(parseAgentMeasurementIntent('测量请求：\n```json\n{"kind":"distance","points":["Na 1","Cl 23"],"minimumImage":true}\n```'))
      .toEqual({ kind: 'distance', points: ['Na 1', 'Cl 23'], minimumImage: true })
    expect(() => parseAgentMeasurementIntent('{"kind":"distance","points":["Na 1","Cl 23"],"minimumImage":true,"value":2.8}')).toThrow()
  })

  it('computes minimum-image distance from the active native crystal coordinates and does not save it', () => {
    const preview = createAgentMeasurementPreview({
      intent: { kind: 'distance', points: ['Na 1', 'Cl 23'], minimumImage: true },
      structure, data, expectedRevision: 5, currentRevision: 5, expectedStructureId: 'str-1',
    })
    expect(preview).toMatchObject({ structureTitle: '氯化钠（岩盐）', pointLabels: ['Na 1', 'Cl 23'] })
    expect(preview.measurement).toMatchObject({ kind: 'distance', unit: 'Å', coordinateMode: 'minimum-image', method: '非正交晶格最小镜像 · 精确整数搜索' })
    expect(preview.measurement.value).toBeCloseTo(1, 12)
    expect(preview.measurement.pointIds).toEqual(['site:Na:0:0:0:0', 'site:Cl:1:0:0:0'])
  })

  it('recognizes an identical saved distance in either point order without merging different science', () => {
    const candidate = createAgentMeasurementPreview({
      intent: { kind: 'distance', points: ['Na 1', 'Cl 23'], minimumImage: true },
      structure, data, expectedRevision: 5, currentRevision: 5, expectedStructureId: 'str-1',
    }).measurement
    const saved = { ...candidate, id: 'saved-measurement' }
    expect(findEquivalentAgentMeasurement([saved], candidate)).toEqual(saved)
    expect(findEquivalentAgentMeasurement([saved], { ...candidate, pointIds: [...candidate.pointIds].reverse() })).toEqual(saved)
    expect(findEquivalentAgentMeasurement([saved], { ...candidate, method: '笛卡尔两点距离' })).toBeUndefined()
    expect(findEquivalentAgentMeasurement([saved], { ...candidate, value: candidate.value + 0.01 })).toBeUndefined()
    expect(findEquivalentAgentMeasurement([saved], { ...candidate, structureRevision: candidate.structureRevision + 1 })).toBeUndefined()
  })

  it('recognizes swapped angle endpoints as the same measurement while preserving the vertex', () => {
    const molecule = { ...structure, id: 'mol-angle', title: '水', kind: 'molecule' } as StructureInstance
    const moleculeData: ViewerData = { bonds: [], points: [
      { id: 'atom:0', element: 'H', index: 0, position: [0.96, 0, 0] },
      { id: 'atom:1', element: 'O', index: 1, position: [0, 0, 0] },
      { id: 'atom:2', element: 'H', index: 2, position: [-0.24, 0.93, 0] },
    ] }
    const candidate = createAgentMeasurementPreview({
      intent: { kind: 'angle', points: ['H 1', 'O 2', 'H 3'], minimumImage: false },
      structure: molecule, data: moleculeData, expectedRevision: 5, currentRevision: 5, expectedStructureId: molecule.id,
    }).measurement
    const saved = { ...candidate, id: 'saved-angle' }
    expect(findEquivalentAgentMeasurement([saved], { ...candidate, pointIds: ['atom:2', 'atom:1', 'atom:0'] })).toEqual(saved)
    expect(findEquivalentAgentMeasurement([saved], { ...candidate, pointIds: ['atom:1', 'atom:0', 'atom:2'] })).toBeUndefined()
  })

  it('claims a teacher review decision once so repeated confirm or discard events are no-ops', () => {
    const decided = new Set<string>()
    expect(claimAgentMeasurementDecision('request-1', decided)).toBe(true)
    expect(claimAgentMeasurementDecision('request-1', decided)).toBe(false)
    expect(claimAgentMeasurementDecision('request-2', decided)).toBe(true)
  })

  it('rechecks revision, identity, and existing measurements at confirmation time', () => {
    const preview = createAgentMeasurementPreview({
      intent: { kind: 'distance', points: ['Na 1', 'Cl 23'], minimumImage: true },
      structure, data, expectedRevision: 5, currentRevision: 5, expectedStructureId: 'str-1',
    })
    const pending = { requestId: 'request-1', expectedRevision: 5, expectedStructureId: 'str-1', measurement: preview.measurement }
    const current = { revision: 5, structures: [structure], measurements: [] }
    const decisions = new Set<string>()
    expect(evaluateAgentMeasurementConfirmation(pending, current, decisions)).toEqual({ status: 'add' })
    expect(evaluateAgentMeasurementConfirmation(pending, current, decisions)).toEqual({ status: 'repeat' })

    const alreadySaved = { ...preview.measurement, id: 'saved-1' }
    expect(evaluateAgentMeasurementConfirmation(
      { ...pending, requestId: 'request-2' }, { ...current, measurements: [alreadySaved] }, new Set(),
    )).toEqual({ status: 'already-present', existing: alreadySaved })

    expect(evaluateAgentMeasurementConfirmation(
      { ...pending, requestId: 'request-3' }, { ...current, revision: 6 }, new Set(),
    )).toEqual({ status: 'stale' })
  })

  it('rejects stale document versions, switched active structures, missing and ambiguous point labels', () => {
    const intent = { kind: 'distance' as const, points: ['Na 1', 'Cl 23'], minimumImage: true }
    expect(() => createAgentMeasurementPreview({ intent, structure, data, expectedRevision: 4, currentRevision: 5, expectedStructureId: 'str-1' })).toThrow('画布已在模型处理期间改变')
    expect(() => createAgentMeasurementPreview({ intent, structure, data, expectedRevision: 5, currentRevision: 5, expectedStructureId: 'other' })).toThrow('活动结构已切换')
    expect(() => createAgentMeasurementPreview({ intent: { ...intent, points: ['Na 2', 'Cl 23'] }, structure, data, expectedRevision: 5, currentRevision: 5, expectedStructureId: 'str-1' })).toThrow('没有点')
    expect(() => createAgentMeasurementPreview({ intent, structure, data: { ...data, points: [...data.points, { ...data.points[1]!, id: 'duplicate', index: 22 }] }, expectedRevision: 5, currentRevision: 5, expectedStructureId: 'str-1' })).toThrow('不唯一')
  })

  it('uses the existing deterministic geometry engine for an angle', () => {
    const molecule = { ...structure, id: 'mol-1', title: '水', kind: 'molecule' } as StructureInstance
    const moleculeData: ViewerData = { bonds: [], points: [
      { id: 'atom:0', element: 'H', index: 0, position: [0.96, 0, 0] },
      { id: 'atom:1', element: 'O', index: 1, position: [0, 0, 0] },
      { id: 'atom:2', element: 'H', index: 2, position: [-0.24, 0.93, 0] },
    ] }
    const preview = createAgentMeasurementPreview({
      intent: { kind: 'angle', points: ['H 1', 'O 2', 'H 3'], minimumImage: false },
      structure: molecule, data: moleculeData, expectedRevision: 6, currentRevision: 6, expectedStructureId: 'mol-1',
    })
    expect(preview.measurement.unit).toBe('°')
    expect(preview.measurement.value).toBeCloseTo(104.47, 1)
  })
})
