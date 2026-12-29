import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSceneDocument, decodeSceneDocument, encodeSceneDocument } from '../../scene/core'
import { NativeDraftSandbox } from '../draft-sandbox/tools'
import { playableScenes } from '../../reactions/data/playable-scenes'
import { assets } from '../lessons/catalog'
import { buildReactionEvidence, buildExperimentEvidence, buildStructureEvidence, buildMeasurementEvidence, emptyP4Companion } from '../evidence/ledger'
import type { P4Companion, P4TeachingNoteItem } from '../evidence/types'
import { isUi2P5Enabled, UI2_P5_ENABLED_KEY } from '../shell/featureFlag'
import { createP5ClassroomProjection } from './projection'

function fixture() {
  const base = createSceneDocument('课堂测试工程')
  const structure = {
    id: 'water', sourceId: 'h2o', kind: 'molecule' as const, title: '水分子', visible: true, revision: 1,
    sourceRevision: 'teacher-5.0:h2o', provenance: { origin: 'ideal' as const, limitations: ['理想教学结构'], reviewStatus: 'reviewed' as const },
  }
  const measurement = {
    id: 'water-angle', structureId: structure.id, structureRevision: structure.revision, kind: 'angle' as const,
    pointIds: ['H2', 'O1', 'H3'], coordinates: [[0.96, 0, 0], [0, 0, 0], [-0.24, 0.93, 0]] as [number, number, number][],
    value: 104.5, unit: '°' as const, coordinateMode: 'cartesian' as const, method: '本机原生几何计算',
  }
  const document = decodeSceneDocument(encodeSceneDocument({
    ...base,
    structures: [structure],
    views: [{ id: 'left', structureId: structure.id, selection: [], hidden: [] }],
    measurements: [measurement],
  }))
  const companion = emptyP4Companion(document.id)
  companion.layers.evidence.records.push(buildMeasurementEvidence({
    evidenceId: 'evidence-water-angle', measurement: document.measurements[0]!, structure: document.structures[0]!,
    projectId: document.id, scope: 'working', calculatedAt: '2026-12-22T00:00:00.000Z',
    reviewState: 'applied', batchId: 'batch-water', appliedAt: '2026-12-22T00:00:01.000Z',
  }))
  return { document, companion }
}

function teaching(overrides: Partial<P4TeachingNoteItem>): P4TeachingNoteItem {
  return {
    id: 'teaching-note', kind: 'note', title: '键角讲解', text: '比较空间构型。', origin: 'teacher-edited', revision: 1,
    linkedEvidenceIds: [], sourceStructureIds: ['water'], ...overrides,
  }
}

describe('UI2 P5 classroom projection', () => {
  it('isolates unreviewed prose, invalidated measurements, foreign evidence and changed structures in sequences', async () => {
    const { document, companion } = fixture()
    const context = {taskId:'sequence', nodeId:'lesson', projectId:document.id, scopeId:'scope', signal:new AbortController().signal}
    const box = new NativeDraftSandbox({initialDocument:document})
    const doc = (await box.execute('lesson.compose',{parts:[
      {assetId:assets.find(a => a.kind === 'exercise')!.assetId, structureIds:['water']},
    ]},context)).document!
    doc.steps[0]!.description = 'UNREVIEWED-PRIVATE-NOTE'
    const ev = buildStructureEvidence({evidenceId:'s1', structure:document.structures[0]!,projectId:document.id,
      scope:'working',calculatedAt:new Date().toISOString(),reviewState:'applied'})
    companion.layers.evidence.records.push(ev)
    const project = () => createP5ClassroomProjection(encodeSceneDocument(doc),companion)
    expect(project().frames.map(f=>f.kind)).toEqual(['builtin','objects'])
    expect(JSON.stringify(project().frames)).not.toContain('UNREVIEWED')
    expect(project().validMeasurements).toHaveLength(1)
    companion.layers.evidence.records[0]!.validity.state = 'invalidated'
    expect(project().validMeasurements).toHaveLength(0)
    doc.structures[0]!.revision++
    expect(project().frames.map(f=>f.kind)).toEqual(['builtin'])
    expect(project().excludedSteps).toBe(1)
    doc.structures[0]!.revision--
    ev.projectRef.projectId = 'different'
    expect(project().frames.map(f=>f.kind)).toEqual(['builtin'])
    doc.steps[0]!.id = doc.steps[0]!.id.replace(/\.[a-f0-9]{32}\.none$/,'.'+'0'.repeat(32)+'.none')
    expect(project().frames).toHaveLength(0)
  })

  it.each([false,true])('only presents applied clips with valid evidence and matching parameters (authored %s)', async authored => {
    let doc = createSceneDocument('片段核验')
    const ctx = {taskId:'clip',nodeId:'play',projectId:doc.id,scopeId:'scope',signal:new AbortController().signal}
    doc = (await new NativeDraftSandbox({initialDocument:doc}).execute('reaction.play',
      authored ? {equation:'H2(g) + Cl2(g) -> HCl(g)',title:'未审核文字'} : {reactionId:playableScenes[0]!.reaction.id},ctx)).document!
    // Serve the same packaged XYZ assets that Electron reads over microchem://.
    const files = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => {
      const file = String(url)
      if (!/^\/structures\/[a-zA-Z0-9._-]+$/.test(file)) throw Error(file)
      const data = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public', file.slice(1)))
      return new Response(Uint8Array.from(data))
    })
    try {
      doc = (await new NativeDraftSandbox({initialDocument:doc}).execute('experiment.run',
        {modelId:'molecularShapes',parameters:{}},{...ctx,nodeId:'run'})).document!
    } finally { files.mockRestore() }
    const reaction = doc.reactionClips![0]!
    const experiment = doc.experimentClips![0]!
    doc = (await new NativeDraftSandbox({initialDocument:doc}).execute('lesson.compose',
      {parts:[{clipId:reaction.id},{clipId:experiment.id}]},{...ctx,nodeId:'link'})).document!
    const companion = emptyP4Companion(doc.id)
    const input = {projectId:doc.id,calculatedAt:new Date().toISOString()}
    const r = buildReactionEvidence({...input,clip:reaction,evidenceId:'r'})
    const e = buildExperimentEvidence({...input,clip:experiment,evidenceId:'e'})
    companion.layers.evidence.records.push(r,e)
    const project = () => createP5ClassroomProjection(encodeSceneDocument(doc), companion)
    expect(project().canPresent).toBe(false)
    r.review.state = e.review.state = 'applied'
    expect(project().frames.map(f=>f.kind)).toEqual(['reaction','experiment'])
    if (authored) expect(JSON.stringify(project().frames)).not.toContain('未审核文字')
    expect(Object.isFrozen(project().frames[1])).toBe(true)
    doc.experimentClips![0]!.modelRevision++
    doc.reactionClips![0]!.progress = reaction.progress === 0 ? .5 : 0
    expect(project().frames).toHaveLength(0)
    expect(project().canPresent).toBe(false)
  })

  it('defaults off and remains an isolated opt-in flag', () => {
    const storage = { getItem: (key: string) => key === UI2_P5_ENABLED_KEY ? '1' : null }
    expect(isUi2P5Enabled('', undefined)).toBe(false)
    expect(isUi2P5Enabled('', storage)).toBe(true)
    expect(isUi2P5Enabled('?p5=0', storage)).toBe(false)
    expect(isUi2P5Enabled('?p5=1', undefined)).toBe(true)
  })

  it('projects only applied and currently valid measurements and freezes the applied document snapshot', () => {
    const { document, companion } = fixture()
    const projection = createP5ClassroomProjection(encodeSceneDocument(document), companion)
    expect(projection.canPresent).toBe(true)
    expect(projection.validMeasurements).toMatchObject([{ id: 'water-angle', value: 104.5, unit: '°', modelNature: '理想教学模型' }])
    expect(projection.excludedMeasurements).toEqual([])
    expect(projection.sceneText).toBe(encodeSceneDocument(document))
    expect(Object.isFrozen(projection)).toBe(true)
    expect(Object.isFrozen(projection.validMeasurements)).toBe(true)
  })

  it('excludes stale, legacy, missing and pending evidence instead of displaying their values', () => {
    const { document, companion } = fixture()
    const staleDocument = decodeSceneDocument(encodeSceneDocument({ ...document, measurements: [{ ...document.measurements[0]!, value: 111 }] }))
    const projection = createP5ClassroomProjection(encodeSceneDocument(staleDocument), companion)
    expect(projection.validMeasurements).toHaveLength(0)
    expect(projection.excludedMeasurements).toMatchObject([{ id: 'water-angle' }])
    expect(projection.canPresent).toBe(true)

    const pending = { ...companion, layers: { ...companion.layers, evidence: { ...companion.layers.evidence, records: companion.layers.evidence.records.map(record => ({ ...record, review: { state: 'pending_teacher' as const, actor: 'system' as const } })) } } } as P4Companion
    expect(createP5ClassroomProjection(encodeSceneDocument(document), pending).validMeasurements).toHaveLength(0)

    const missing = emptyP4Companion(document.id)
    expect(createP5ClassroomProjection(encodeSceneDocument(document), missing).excludedMeasurements[0]?.reason).toContain('缺少')
  })

  it('shows confirmed teaching only when its linked evidence also remains valid', () => {
    const { document, companion } = fixture()
    const withNotes: P4Companion = structuredClone(companion)
    withNotes.layers.teaching.notes.push(
      teaching({ id: 'confirmed', confirmedAt: '2026-12-22T00:00:02.000Z', linkedEvidenceIds: ['evidence-water-angle'] }),
      teaching({ id: 'pending', confirmedAt: undefined }),
      teaching({ id: 'unknown-link', confirmedAt: '2026-12-22T00:00:03.000Z', linkedEvidenceIds: ['not-present'] }),
      teaching({ id: 'hidden-source', confirmedAt: '2026-12-22T00:00:04.000Z', sourceStructureIds: ['not-visible'] }),
    )
    const projection = createP5ClassroomProjection(encodeSceneDocument(document), withNotes)
    expect(projection.confirmedTeaching.map(item => item.id)).toEqual(['confirmed'])
    expect(projection.excludedTeachingCount).toBe(3)
  })

  it('does not project a valid measurement when its structure is not assigned to a classroom view', () => {
    const { document, companion } = fixture()
    const outside = {
      id: 'methane', sourceId: 'ch4', kind: 'molecule' as const, title: '甲烷', visible: true, revision: 1,
      sourceRevision: 'teacher-5.0:ch4', provenance: { origin: 'ideal' as const, limitations: ['理想教学结构'], reviewStatus: 'reviewed' as const },
    }
    const otherMeasure = {
      ...document.measurements[0]!, id: 'methane-angle', structureId: outside.id, value: 109.47,
      pointIds: ['H1', 'C1', 'H2'],
    }
    const withOutside = decodeSceneDocument(encodeSceneDocument({ ...document, structures: [...document.structures, outside], measurements: [...document.measurements, otherMeasure] }))
    companion.layers.evidence.records.push(buildMeasurementEvidence({
      evidenceId: 'evidence-methane-angle', measurement: withOutside.measurements[1]!, structure: withOutside.structures[1]!,
      projectId: withOutside.id, scope: 'working', calculatedAt: '2026-12-22T00:00:02.000Z',
      reviewState: 'applied', batchId: 'batch-methane', appliedAt: '2026-12-22T00:00:03.000Z',
    }))
    const projection = createP5ClassroomProjection(encodeSceneDocument(withOutside), companion)
    expect(projection.validMeasurements.map(item => item.id)).toEqual(['water-angle'])
    expect(projection.unpresentedMeasurements).toBe(1)
    expect(projection.excludedMeasurements).toEqual([])
  })

  it('does not allow entry when the applied project has no presentable content', () => {
    const document = createSceneDocument('空白工程')
    const projection = createP5ClassroomProjection(encodeSceneDocument(document), emptyP4Companion(document.id))
    expect(projection.canPresent).toBe(false)
  })

  it('does not treat structures in hidden groups as classroom content', () => {
    const { document, companion } = fixture()
    const hidden = decodeSceneDocument(encodeSceneDocument({
      ...document,
      groups: [{ id: 'hidden-group', title: '隐藏组', visible: false }],
      structures: document.structures.map(structure => ({ ...structure, groupId: 'hidden-group' })),
    }))
    const projection = createP5ClassroomProjection(encodeSceneDocument(hidden), companion)
    expect(projection.structures[0]?.visible).toBe(false)
    expect(projection.unpresentedMeasurements).toBe(1)
    expect(projection.canPresent).toBe(false)
  })
})
