import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSceneDocument, encodeSceneDocument, executeSceneCommands, createSceneHistory, type SceneDocument } from '../../scene/core'
import { classroomSources, type SourceRecord } from '../../scene/ui/sources'
import { NativeDraftSandbox } from '../draft-sandbox/tools'
import type { P3Preview, P3TaskRecord } from '../orchestration/types'
import { stableDigest } from '../orchestration/engine'
import { sha256Text, docDigest, canonicalJson } from './hash'
import { buildExperimentEvidence, buildMeasurementEvidence, companionForSave, evidenceForWorkingDocument, normalizeCompanion, NOT_PROVIDED, revalidateEvidenceRecords, structureObjectFingerprint } from './ledger'
import { recomputeMeasurementEvidence } from './recompute'
import { appendRecomputeItem, applyP4Selection, automaticScienceSelection, buildP4Preview, createRecomputeDraft, defaultScienceSelection, deriveP4Review, editP4TeachingItem, evaluateP4Review, makeRecomputeItem, materializeP4Draft, matchesDraftBase, P4ReviewError, recordAppliedPresentationCamera, rejectP4Items, restoreP4RejectedItem, undoLatestP4Batch } from '../review/p4'
import type { P4ReviewDraft } from './types'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const crystalStructure = JSON.parse(fs.readFileSync(path.join(root, 'public', 'crystal-library', 'v1', 'structures', 'cod-9003308.json'), 'utf8'))
const sourceList: SourceRecord[] = [...classroomSources, {
  id: 'crystal-sodium-chloride-halite', kind: 'crystal', name: '氯化钠', formula: 'NaCl', search: ['NaCl', 'sodium chloride'],
  category: '实验坐标', source: 'COD', revision: 'fixture', limitation: 'fixture', review: '待教师审核', references: [{ label: 'COD fixture' }], candidate: { assetPath: 'fixture' },
} as unknown as SourceRecord]
const loadModel = async (record: SourceRecord) => record.kind === 'crystal'
  ? { kind: 'crystal' as const, structure: crystalStructure }
  : { kind: 'molecule' as const, data: fs.readFileSync(path.join(root, 'public', record.coordinates!.path), 'utf8'), format: record.coordinates!.format }

async function run(sandbox: NativeDraftSandbox, tool: string, nodeId: string, input: Record<string, unknown>) {
  const outcome = await sandbox.execute(tool as never, input, { taskId: 'p3-p4-a', nodeId, scopeId: 'lineage-test', projectId: 'project-test', signal: new AbortController().signal })
  sandbox.commit({ document: outcome.document ?? sandbox.snapshot.document, presentation: outcome.presentation ?? sandbox.snapshot.presentation })
  return outcome
}

async function fixtureA(): Promise<{ task: P3TaskRecord; preview: P3Preview; base: SceneDocument }> {
  const base = createSceneDocument('教师起始')
  const sandbox = new NativeDraftSandbox({ initialDocument: base, sources: async () => sourceList, loadModel })
  const nodes: Array<{ id: string; title: string; tool: string; dependsOn: string[]; input: Record<string, unknown> }> = [
    { id: 'find_nh3', title: '检索氨', tool: 'resource.search', dependsOn: [], input: { query: 'NH3' } },
    { id: 'find_ch4', title: '检索甲烷', tool: 'resource.search', dependsOn: [], input: { query: 'CH4' } },
  ]
  const search1 = await run(sandbox, 'resource.search', 'find_nh3', { query: 'NH3' })
  const search2 = await run(sandbox, 'resource.search', 'find_ch4', { query: 'CH4' })
  const nh3Source = String((search1.output.results as unknown as Array<{ sourceId: string }>)[0]!.sourceId)
  const ch4Source = String((search2.output.results as unknown as Array<{ sourceId: string }>)[0]!.sourceId)
  const addNh3 = await run(sandbox, 'scene.add_structure', 'add_nh3', { sourceId: nh3Source, slot: 'left' })
  const addCh4 = await run(sandbox, 'scene.add_structure', 'add_ch4', { sourceId: ch4Source, slot: 'right' })
  nodes.push(
    { id: 'add_nh3', title: '加入氨', tool: 'scene.add_structure', dependsOn: ['find_nh3'], input: { sourceId: nh3Source, slot: 'left' } },
    { id: 'add_ch4', title: '加入甲烷', tool: 'scene.add_structure', dependsOn: ['find_ch4'], input: { sourceId: ch4Source, slot: 'right' } },
  )
  const angleNh3 = await run(sandbox, 'measurement.angle', 'angle_nh3', { structureId: addNh3.output.structureId, points: ['H 2', 'N 1', 'H 3'] })
  const angleCh4 = await run(sandbox, 'measurement.angle', 'angle_ch4', { structureId: addCh4.output.structureId, points: ['H 2', 'C 1', 'H 3'] })
  nodes.push(
    { id: 'angle_nh3', title: '测氨', tool: 'measurement.angle', dependsOn: ['add_nh3'], input: { structureId: addNh3.output.structureId, points: ['H 2', 'N 1', 'H 3'] } },
    { id: 'angle_ch4', title: '测甲烷', tool: 'measurement.angle', dependsOn: ['add_ch4'], input: { structureId: addCh4.output.structureId, points: ['H 2', 'C 1', 'H 3'] } },
  )
  const explain = await run(sandbox, 'teaching.explain', 'explain', { title: '键角对比讲解草稿', text: '氨和甲烷的键角来自本机坐标计算，请对照来源与适用范围。', structureRefs: [addNh3.output.structureId, addCh4.output.structureId] })
  nodes.push({ id: 'explain', title: '讲解', tool: 'teaching.explain', dependsOn: ['angle_nh3', 'angle_ch4'], input: { title: '键角对比讲解草稿', text: '氨和甲烷的键角来自本机坐标计算，请对照来源与适用范围。' } })
  const outputs: Record<string, { output: Record<string, unknown>; at: string }> = {
    find_nh3: { output: search1.output, at: '2026-12-22T07:00:01.000Z' }, find_ch4: { output: search2.output, at: '2026-12-22T07:00:02.000Z' },
    add_nh3: { output: addNh3.output, at: '2026-12-22T07:00:03.000Z' }, add_ch4: { output: addCh4.output, at: '2026-12-22T07:00:04.000Z' },
    angle_nh3: { output: angleNh3.output, at: '2026-12-22T07:00:05.000Z' }, angle_ch4: { output: angleCh4.output, at: '2026-12-22T07:00:06.000Z' },
    explain: { output: explain.output, at: '2026-12-22T07:00:07.000Z' },
  }
  const plan = nodes.map(node => ({ ...node, status: 'done' as const, attempts: 1, idempotencyKey: `p3-p4-a:${node.id}`, output: outputs[node.id]!.output as never, completedAt: outputs[node.id]!.at }))
  const document = sandbox.snapshot.document
  const sceneText = encodeSceneDocument(document)
  const task = {
    taskId: 'p3-p4-a', projectId: 'project-test', scopeId: 'lineage-test', goal: '并排展示氨和甲烷并测键角、准备讲解', status: 'succeeded', draftId: 'task-p3-p4-a',
    execution: { version: 1, taskId: 'p3-p4-a', goal: '并排展示氨和甲烷并测键角、准备讲解', projectId: 'project-test', scopeId: 'lineage-test', draftId: 'task-p3-p4-a', baseWorkingRevision: base.revision, baseWorkingDigest: stableDigest(encodeSceneDocument(base)), plan, attempts: [], completedNodeIds: plan.map(node => node.id), modelTurns: 3, toolCalls: 7, startedAt: '2026-12-22T07:00:00.000Z', artifacts: [], presentation: { labels: {} } },
  } as unknown as P3TaskRecord
  const preview = { taskId: task.taskId, draftId: task.draftId, draftRevision: 8, sceneText, document, presentation: sandbox.snapshot.presentation, artifacts: [], items: [], pendingReview: true, reviewAccess: 'open_for_review', status: 'succeeded' } as unknown as P3Preview
  return { task, preview, base }
}

describe('P4 evidence hash / ledger primitives', () => {
  it('uses standard SHA-256, canonical JSON and deterministic fingerprints', () => {
    expect(sha256Text('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(sha256Text('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(canonicalJson({ b: 1, a: { d: 2, c: 1 } })).toBe('{"a":{"c":1,"d":2},"b":1}')
    const structure = { id: 's', sourceId: 'nh3', kind: 'molecule', title: '氨', visible: true, revision: 0, provenance: { origin: 'ideal', reviewStatus: 'unreviewed', limitations: [] } } as const
    const a = structureObjectFingerprint(structure as never)
    expect(structureObjectFingerprint({ ...structure, title: '改名', visible: false } as never)).toBe(a)
    expect(structureObjectFingerprint({ ...structure, sourceRevision: 'rev2' } as never)).not.toBe(a)
  })
})

describe('P4 itemized review, partial application, undo and companion', () => {
  it('keeps a model-proposed molecular identity out of automatic application until its source match is verified', async () => {
    const { task, preview, base } = await fixtureA()
    const execution = task.execution!
    const candidateTask = {
      ...task,
      execution: {
        ...execution,
        plan: execution.plan.map(node => node.tool === 'scene.add_structure' ? {
          ...node, tool: 'molecule.create_from_structure' as never,
          output: { ...node.output, identityVerified: false, sourceRecordResolved: false, requestedNameAliasVerified: false },
        } : node),
      },
    } as P3TaskRecord
    const candidate = materializeP4Draft({ task: candidateTask, preview, workingDocument: base })
    const structures = candidate.items.filter(item => item.category === 'structure' && item.tool === 'molecule.create_from_structure')
    expect(structures.length).toBeGreaterThan(0)
    expect(structures.every(item => item.automaticApplyBlockedReason?.includes('身份对应'))).toBe(true)
    const automatic = automaticScienceSelection(candidate.items, base, candidate.evidence)
    expect(automatic).not.toEqual(expect.arrayContaining(structures.map(item => item.id)))
    expect(automatic.some(id => candidate.items.find(item => item.id === id)?.category === 'view')).toBe(false)
  })

  it('allows a source-identified molecular result into the reversible automatic science batch', async () => {
    const { task, preview, base } = await fixtureA()
    const candidateTask = {
      ...task,
      execution: {
        ...task.execution!,
        plan: task.execution!.plan.map(node => node.tool === 'scene.add_structure' ? {
          ...node, tool: 'molecule.create_from_pubchem' as never,
          output: { ...node.output, identityVerified: true, identityVerificationBasis: 'PubChem CID 精确匹配', sourceRecordResolved: true, requestedNameAliasVerified: false },
        } : node),
      },
    } as P3TaskRecord
    const candidate = materializeP4Draft({ task: candidateTask, preview, workingDocument: base })
    const structures = candidate.items.filter(item => item.category === 'structure' && item.tool === 'molecule.create_from_pubchem')
    expect(structures.length).toBeGreaterThan(0)
    expect(structures.every(item => item.automaticApplyBlockedReason === undefined)).toBe(true)
    const automatic = automaticScienceSelection(candidate.items, base, candidate.evidence)
    expect(automatic).toEqual(expect.arrayContaining(structures.map(item => item.id)))
    expect(automatic.some(id => candidate.items.find(item => item.id === id)?.category === 'view')).toBe(true)
  })

  it('derives four categories from a real P3 draft; science default excludes AI teaching; applies selected only, no duplicates, undo restores and reapply is stable', async () => {
    const { task, preview, base } = await fixtureA()
    const derived = deriveP4Review(task, preview)
    expect(derived.items.map(item => item.category)).toEqual(['structure', 'structure', 'view', 'view', 'measurement', 'measurement', 'teaching'])
    expect(derived.evidence).toHaveLength(4)
    expect(derived.items.filter(item => item.category === 'teaching')[0]?.teaching?.text).toContain('本机坐标计算')
    const draft0 = materializeP4Draft({ task, preview, workingDocument: base, now: '2026-12-22T07:10:00.000Z' })
    expect(matchesDraftBase(draft0, base)).toBe(true)
    expect(defaultScienceSelection(draft0.items)).toHaveLength(6)
    expect(defaultScienceSelection(draft0.items)).not.toContain(draft0.items.find(item => item.category === 'teaching')!.id)
    const companion0 = normalizeCompanion(null, 'project-test').companion
    const ids = defaultScienceSelection(draft0.items)
    expect(automaticScienceSelection(draft0.items, base, draft0.evidence)).toEqual(ids)
    const evaluation = evaluateP4Review(draft0.items, ids, base, { draftEvidence: draft0.evidence })
    expect(evaluation.selectable).toEqual(expect.arrayContaining(ids))
    const applied = applyP4Selection({ workingDocument: base, workingCompanion: companion0, draft: draft0, selectedIds: ids, batchId: 'batch-1', now: '2026-12-22T07:11:00.000Z', scopeId: 'lineage-test', actor: 'system' })
    expect(applied.duplicate).toBe(false)
    expect(applied.document.structures.map(item => item.title).sort()).toEqual(['氨', '甲烷'])
    expect(applied.document.measurements.map(item => Number(item.value.toFixed(4))).sort()).toEqual([106.7042, 109.4712])
    expect(applied.document.notes).toHaveLength(0)
    expect(applied.document.annotations).toHaveLength(0)
    expect(applied.companion.layers.teaching.notes).toHaveLength(0)
    expect(applied.companion.layers.evidence.records.filter(record => record.review.state === 'applied')).toHaveLength(4)
    expect(applied.companion.layers.evidence.records.filter(record => record.review.state === 'applied').every(record => record.review.actor === 'system')).toBe(true)
    expect(applied.draft.items.filter(item => item.state === 'applied')).toHaveLength(6)
    expect(applied.draft.items.find(item => item.category === 'teaching')?.state).toBe('pending')
    expect(applied.draft.status).toBe('partially_applied')
    expect(applied.batch.itemIds).toEqual(ids)
    expect(applied.companion.layers.review.batches).toHaveLength(1)
    expect(evidenceForWorkingDocument(applied.companion, applied.document).every(record => record.validity.state === 'valid')).toBe(true)
    // Same batch id is idempotent: duplicate delivery returns the existing batch without another structure/measurement/evidence.
    const duplicate = applyP4Selection({ workingDocument: applied.document, workingCompanion: applied.companion, draft: applied.draft, selectedIds: ids, batchId: 'batch-1' })
    expect(duplicate.duplicate).toBe(true)
    expect(duplicate.document.structures).toHaveLength(2); expect(duplicate.document.measurements).toHaveLength(2)
    expect(duplicate.companion.layers.review.batches).toHaveLength(1); expect(duplicate.companion.layers.evidence.records).toHaveLength(4)
    // Repeating the same application must not create duplicate structures/measurements or a second batch.
    expect(() => applyP4Selection({ workingDocument: applied.document, workingCompanion: applied.companion, draft: applied.draft, selectedIds: ids, batchId: 'batch-1b' })).toThrow(P4ReviewError)
    expect(applied.companion.layers.review.batches).toHaveLength(1)
    // Undo only the latest batch; pending teaching remains pending in the draft.
    const undone = undoLatestP4Batch({ workingDocument: applied.document, workingCompanion: applied.companion, draft: applied.draft, now: '2026-12-22T07:12:00.000Z' })
    expect(undone.document.structures).toHaveLength(0); expect(undone.document.measurements).toHaveLength(0)
    expect(undone.companion.layers.evidence.records).toHaveLength(0)
    expect(undone.draft.items.filter(item => item.state === 'pending')).toHaveLength(7)
    expect(undone.companion.layers.review.batches[0]?.status).toBe('undone')
    expect(undone.document.revision).toBeGreaterThan(applied.document.revision)
    // Re-apply after undo uses the same structure/measurement ids and does not duplicate.
    const reapplied = applyP4Selection({ workingDocument: undone.document, workingCompanion: undone.companion, draft: undone.draft, selectedIds: ids, batchId: 'batch-2', now: '2026-12-22T07:13:00.000Z', scopeId: 'lineage-test' })
    expect(reapplied.document.structures.map(item => item.id).sort()).toEqual(applied.document.structures.map(item => item.id).sort())
    expect(reapplied.document.measurements.map(item => item.id).sort()).toEqual(applied.document.measurements.map(item => item.id).sort())
    expect(reapplied.companion.layers.review.batches.filter(batch => batch.status === 'applied')).toHaveLength(1)
  })

  it('keeps applied camera intent for one real-view execution and saves that native camera pose in the working copy', async () => {
    const base = createSceneDocument('camera task')
    const view = { id: 'left', structureId: 'structure-test', selection: [], hidden: [] }
    const working: SceneDocument = { ...base, id: 'project-test', structures: [{ id: 'structure-test', sourceId: 'fixture', kind: 'molecule', title: '测试分子', visible: true, revision: 0 } as never], views: [view] }
    const task = {
      taskId: 'camera-task', projectId: 'project-test', scopeId: 'lineage-test', goal: '把分子转到俯视', status: 'succeeded', draftId: 'camera-draft',
      execution: { taskId: 'camera-task', goal: '把分子转到俯视', projectId: 'project-test', scopeId: 'lineage-test', plan: [{ id: 'camera-node', title: '俯视', tool: 'view.update', input: { viewRef: 'left', cameraAction: 'top' }, output: { changed: ['left 视角操作=top'] }, status: 'done', attempts: 1, idempotencyKey: 'camera-task:camera-node', completedAt: '2026-12-22T08:00:00.000Z' }] },
    } as unknown as P3TaskRecord
    const preview = { taskId: 'camera-task', draftId: 'camera-draft', draftRevision: 1, document: working, sceneText: encodeSceneDocument(working), presentation: { labels: {}, cameraActions: [{ id: 'camera-task:camera-node:left', viewId: 'left', action: 'top' }] }, artifacts: [], items: [], pendingReview: true, reviewAccess: 'open_for_review', status: 'succeeded' } as unknown as P3Preview
    const draft = materializeP4Draft({ task, preview, workingDocument: working })
    const cameraItem = draft.items.find(item => item.category === 'view')!
    const pending = buildP4Preview({ workingDocument: working, workingCompanion: normalizeCompanion(null, 'project-test').companion, draft, selectedIds: [cameraItem.id] })
    expect(pending.cameraActions).toEqual([{ id: 'camera-task:camera-node:left', taskId: 'camera-task', viewId: 'left', action: 'top' }])
    const applied = applyP4Selection({ workingDocument: working, workingCompanion: normalizeCompanion(null, 'project-test').companion, draft, selectedIds: [cameraItem.id], actor: 'system' })
    const afterApply = buildP4Preview({ workingDocument: applied.document, workingCompanion: applied.companion, draft: applied.draft, selectedIds: [] })
    expect(afterApply.cameraActions).toEqual([{ id: 'camera-task:camera-node:left', taskId: 'camera-task', viewId: 'left', action: 'top', persist: true }])
    const nextDocument = executeSceneCommands(createSceneHistory(applied.document), [{ type: 'view.set', view: { ...applied.document.views[0]!, camera: [0, 0, 0, 1, 0, 0, 0, 1] } }]).document
    const cameraRecorded = recordAppliedPresentationCamera({
      workingDocument: nextDocument, previousDocument: applied.document, workingCompanion: applied.companion,
      taskId: 'camera-task', actionId: 'camera-task:camera-node:left',
    })
    expect(cameraRecorded.layers.teaching.presentation.cameraActionIds).toContain('camera-task:camera-node:left')
    expect(cameraRecorded.layers.review.batches[0]?.appliedWorkingDigest).toBe(docDigest(nextDocument))
    const reopenedCompanion = normalizeCompanion(JSON.parse(JSON.stringify(cameraRecorded)), 'project-test').companion
    const afterReopen = buildP4Preview({ workingDocument: nextDocument, workingCompanion: reopenedCompanion, draft: applied.draft, selectedIds: [] })
    expect(afterReopen.cameraActions).toEqual([])
    const undone = undoLatestP4Batch({ workingDocument: nextDocument, workingCompanion: reopenedCompanion, draft: applied.draft })
    expect(undone.document.views[0]?.camera).toBeUndefined()
    expect(undone.companion.layers.teaching.presentation.cameraActionIds).toEqual([])
  })

  it('rejecting a parent structure blocks dependent view/measurement without dangling references; independent results still apply; AI teaching can be edited and applied separately', async () => {
    const { task, preview, base } = await fixtureA()
    const draft = materializeP4Draft({ task, preview, workingDocument: base, now: '2026-12-22T07:20:00.000Z' })
    const companion = normalizeCompanion(null, 'project-test').companion
    const ch4Structure = draft.items.find(item => item.category === 'structure' && item.title.includes('甲烷'))!
    const ch4View = draft.items.find(item => item.category === 'view' && item.title.includes('甲烷'))!
    const ch4Measurement = draft.items.find(item => item.category === 'measurement' && item.title.includes('甲烷'))!
    const nh3Items = draft.items.filter(item => ['structure', 'view', 'measurement'].includes(item.category) && item.title.includes('氨'))
    const rejected = rejectP4Items(draft, [ch4Structure.id], '2026-12-22T07:21:00.000Z')
    expect(rejected.items.find(item => item.id === ch4Structure.id)?.state).toBe('rejected')
    const selected = [...nh3Items.map(item => item.id), ch4Measurement.id, ch4View.id]
    const evaluation = evaluateP4Review(rejected.items, selected, base, { draftEvidence: rejected.evidence })
    expect(evaluation.blocked[ch4Measurement.id]).toContain('已拒绝')
    expect(evaluation.blocked[ch4View.id]).toContain('已拒绝')
    expect(evaluation.selectable).toEqual(expect.arrayContaining(nh3Items.map(item => item.id)))
    const applicable = selected.filter(id => !evaluation.blocked[id])
    const result = applyP4Selection({ workingDocument: base, workingCompanion: companion, draft: rejected, selectedIds: applicable, now: '2026-12-22T07:22:00.000Z' })
    expect(result.document.structures.map(item => item.title)).toEqual(['氨'])
    expect(result.document.views).toHaveLength(1)
    expect(result.document.measurements).toHaveLength(1)
    expect(result.document.measurements[0]?.structureId).toBe(result.document.structures[0]?.id)
    expect(result.draft.items.find(item => item.id === ch4Structure.id)?.state).toBe('rejected')
    expect(result.draft.items.find(item => item.id === ch4Measurement.id)?.state).toBe('pending')
    expect(result.draft.items.find(item => item.id === ch4View.id)?.state).toBe('pending')
    expect(result.draft.items.find(item => item.id === ch4Measurement.id)?.state).not.toBe('applied')
    // Restore the rejected item and then edit the independent AI teaching note; it stays unselected/default off until explicitly applied.
    const restored = restoreP4RejectedItem(result.draft, ch4Structure.id)
    const teaching = restored.items.find(item => item.category === 'teaching')!
    expect(teaching.state).toBe('pending')
    const edited = editP4TeachingItem(restored, teaching.id, '教师核对后修订：键角均由本机坐标计算，请结合模型来源阅读。', '2026-12-22T07:23:00.000Z')
    const editedTeaching = edited.items.find(item => item.id === teaching.id)!
    expect(editedTeaching.teaching).toMatchObject({ origin: 'teacher-edited', revision: 1 })
    expect(editedTeaching.teaching?.linkedEvidenceIds.length).toBe(2)
    expect(defaultScienceSelection(edited.items)).not.toContain(teaching.id)
    expect(() => editP4TeachingItem(edited, teaching.id, '   ')).toThrow(P4ReviewError)
    // Apply only the edited teaching note: project science document stays byte-identical, companion teaching layer changes.
    const appliedTeaching = applyP4Selection({ workingDocument: result.document, workingCompanion: result.companion, draft: edited, selectedIds: [teaching.id], now: '2026-12-22T07:24:00.000Z' })
    expect(docDigest(appliedTeaching.document)).toBe(docDigest(result.document))
    expect(appliedTeaching.companion.layers.teaching.notes).toHaveLength(1)
    expect(appliedTeaching.companion.layers.teaching.notes[0]).toMatchObject({ origin: 'teacher-edited', revision: 1 })
    expect(appliedTeaching.companion.layers.teaching.notes[0]?.text).toContain('教师核对后修订')
    expect(appliedTeaching.document.measurements).toHaveLength(1)
    expect(appliedTeaching.companion.layers.evidence.records).toHaveLength(result.companion.layers.evidence.records.length)
  })

  it('blocks stale drafts and post-batch manual edits from being silently applied or undone; failed command batch leaves input untouched', async () => {
    const { task, preview, base } = await fixtureA()
    const draft = materializeP4Draft({ task, preview, workingDocument: base })
    const companion = normalizeCompanion(null, 'project-test').companion
    const selected = defaultScienceSelection(draft.items)
    const changed = executeSceneCommands(createSceneHistory(base), [{ type: 'scene.rename', title: '教师后来改名' }]).document
    expect(matchesDraftBase(draft, changed)).toBe(false)
    const before = JSON.stringify(draft)
    expect(() => applyP4Selection({ workingDocument: changed, workingCompanion: companion, draft, selectedIds: selected })).toThrow(/旧版本/)
    expect(JSON.stringify(draft)).toBe(before) // pure failure: draft untouched
    const applied = applyP4Selection({ workingDocument: base, workingCompanion: companion, draft, selectedIds: selected, now: '2026-12-22T07:30:00.000Z' })
    const manual = executeSceneCommands(createSceneHistory(applied.document), [{ type: 'scene.rename', title: '应用后教师手改' }]).document
    expect(() => undoLatestP4Batch({ workingDocument: manual, workingCompanion: applied.companion, draft: applied.draft })).toThrow(/已有其他修改/)
    // Broken command payload: no partial writes, inputs intact.
    const broken: P4ReviewDraft = JSON.parse(JSON.stringify(draft)) as P4ReviewDraft
    const structureItem = broken.items.find(item => item.category === 'structure')!
    const structureValue = (structureItem.changes[0]!.value as Record<string, unknown>)
    structureItem.changes = [{ collection: 'structures', id: 'broken', op: 'set', value: { ...structureValue, id: 'broken', kind: 'not-a-kind' } }]
    structureItem.id = 'broken-item'
    const brokenIds = [structureItem.id]
    const immutable = JSON.stringify(base)
    expect(() => applyP4Selection({ workingDocument: base, workingCompanion: companion, draft: broken, selectedIds: brokenIds })).toThrow(P4ReviewError)
    expect(JSON.stringify(base)).toBe(immutable)
  })
})

describe('P4 evidence invalidation, recomputation, supersedes and companion round-trip', () => {
  it('preserves experiment run provenance and invalidates its calculation evidence when the saved checkpoint changes', () => {
    const parameters = { calciumMmolPerL: 2, alkalinityOffsetMmolPerL: 0, carbonMaximumMmolPerL: 12, plotMode: 'calciums' }
    const clip = { id: 'lime-run', title: '石灰水对照', modelId: 'limewater', modelRevision: 1, progress: .5, parameters } as const
    const nativeResult = { progressLabel: '6.000 mmol/L 总投碳', values: { pH: 10.2, solidCalciteMolL: .001 }, checks: { carbonResidualMolL: 0 }, method: 'limewaterState · 本机模型', assumptions: '25 °C 理想模型', sources: [{ title: 'USGS' }] }
    const record = buildExperimentEvidence({ evidenceId: 'ev-lime-run', clip, projectId: 'project-test', calculatedAt: '2026-12-22T08:00:00.000Z', nativeResult })
    const doc = { ...createSceneDocument('lime'), experimentClips: [clip] }
    expect(record.resultKind).toBe('experiment.run')
    expect(record.modelNature.origin).toBe('computed')
    expect(revalidateEvidenceRecords([record], doc)[0]?.validity.state).toBe('valid')
    const changed = { ...doc, experimentClips: [{ ...clip, progress: .75 }] }
    expect(revalidateEvidenceRecords([record], changed)[0]?.validity.state).toBe('invalidated')
    const prepared = buildExperimentEvidence({ evidenceId: 'ev-lime-prepare', clip, projectId: 'project-test', calculatedAt: '2026-12-22T08:01:00.000Z' })
    expect(prepared.resultKind).toBe('experiment.prepare')
    expect(revalidateEvidenceRecords([prepared], doc)[0]?.validity.state).toBe('valid')
  })

  it('display-only changes keep evidence valid; scientific changes invalidate only affected evidence; restore can revive; recompute creates new evidence and supersedes old', async () => {
    const { task, preview, base } = await fixtureA()
    const draft = materializeP4Draft({ task, preview, workingDocument: base })
    const companion = normalizeCompanion(null, 'project-test').companion
    const applied = applyP4Selection({ workingDocument: base, workingCompanion: companion, draft, selectedIds: defaultScienceSelection(draft.items), now: '2026-12-22T07:40:00.000Z' })
    const measurement = applied.document.measurements.find(item => Math.abs(item.value - 106.7042) < 1e-3)!
    const nh3 = applied.document.structures.find(item => item.id === measurement.structureId)!
    const ch4Measurement = applied.document.measurements.find(item => item.id !== measurement.id)!
    const valid = revalidateEvidenceRecords(applied.companion.layers.evidence.records, applied.document)
    expect(valid.every(record => record.validity.state === 'valid')).toBe(true)
    // Pure display/background/hidden/label change does not invalidate.
    const displayOnly: SceneDocument = {
      ...applied.document, views: applied.document.views.map(view => ({ ...view, display: 'space-filling', background: 'dark', hidden: [view.structureId] })), annotations: [...applied.document.annotations, { id: 'teacher-ann', text: '教师展示标注', origin: 'user', structureId: measurement.structureId }],
    }
    expect(revalidateEvidenceRecords(applied.companion.layers.evidence.records, displayOnly).every(record => record.validity.state === 'valid')).toBe(true)
    // Replace the NH3 source (a scientific input change) while leaving CH4 untouched.
    const changedDoc: SceneDocument = { ...applied.document, structures: applied.document.structures.map(structure => structure.id === nh3.id ? { ...structure, sourceId: 'h2o', title: '水（替换的科学输入）' } : structure) }
    const revalidated = revalidateEvidenceRecords(applied.companion.layers.evidence.records, changedDoc)
    const bad = revalidated.filter(record => record.validity.state === 'invalidated')
    expect(bad.length).toBeGreaterThanOrEqual(2) // NH3 structure evidence + NH3 measurement evidence; dependent only
    expect(bad.some(record => record.targetId === measurement.id)).toBe(true)
    expect(revalidated.find(record => record.targetId === ch4Measurement.id)?.validity.state).toBe('valid')
    expect(revalidated.find(record => record.targetId === ch4Measurement.structureId)?.validity.state).toBe('valid')
    // Changing only a view supercell invalidates the periodic measurement, not ordinary angle records.
    const periodicDraftFixture = await (async () => {
      const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('crystal base'), sources: async () => sourceList, loadModel })
      const add = await run(sandbox, 'scene.add_structure', 'add_nacl', { sourceId: 'crystal-sodium-chloride-halite', slot: 'left' })
      const measured = await run(sandbox, 'measurement.distance', 'nacl_distance', { structureId: add.output.structureId, points: ['Na 1', 'Cl 15'], periodic: true })
      return { document: sandbox.snapshot.document, output: measured.output, structureId: String(add.output.structureId) }
    })()
    const periodic = periodicDraftFixture.document
    const periodicMeasurement = periodic.measurements[0]!
    const periodicStructure = periodic.structures[0]!
    const pEv = buildMeasurementEvidence({ evidenceId: 'ev-nacl', measurement: periodicMeasurement, structure: periodicStructure, projectId: 'project-test', scope: 'working', calculatedAt: '2026-12-22T07:41:00.000Z', periodic: true, supercell: [1, 1, 1], reviewState: 'applied' })
    expect(pEv.value).toBeCloseTo(2.82005, 5)
    const supercellChanged: SceneDocument = { ...periodic, views: periodic.views.map(view => ({ ...view, crystalSupercell: [2, 2, 2] as [number, number, number] })) }
    expect(revalidateEvidenceRecords([pEv], supercellChanged)[0]?.validity.state).toBe('invalidated')
    expect(revalidateEvidenceRecords([pEv], periodic)[0]?.validity.state).toBe('valid')
    // Restore the original scientific input; old evidence can become valid again by fingerprint match, without rewriting history.
    const revived = revalidateEvidenceRecords(applied.companion.layers.evidence.records, applied.document)
    expect(revived.every(record => record.validity.state === 'valid')).toBe(true)
    // Recompute the NH3 measurement against the changed current structure using real local XYZ loaders and native engines.
    const recalculated = await recomputeMeasurementEvidence({ record: bad.find(record => record.targetId === measurement.id)!, document: changedDoc, projectId: 'project-test', now: '2026-12-22T07:42:00.000Z', evidenceId: 'ev-recomputed-nh3', loaders: { sources: async () => sourceList, loadModel } })
    expect(recalculated.ok).toBe(true)
    if (!recalculated.ok) throw new Error('expected recompute')
    expect(recalculated.evidence.evidenceId).toBe('ev-recomputed-nh3'); expect(recalculated.evidence.supersedes).toBe(bad.find(record => record.targetId === measurement.id)!.evidenceId)
    expect(recalculated.evidence.calculatedAt).toBe('2026-12-22T07:42:00.000Z'); expect(recalculated.evidence.review.state).toBe('pending_teacher')
    expect(recalculated.evidence.value).not.toBeCloseTo(measurement.value, 3)
    expect(recalculated.evidence.validity.state).toBe('valid')
    const recomputeTaskId = 'recompute:p4-test'
    const recomputeDraft = createRecomputeDraft({ taskId: recomputeTaskId, projectId: 'project-test', scopeId: 'lineage-test', workingDocument: changedDoc, now: '2026-12-22T07:42:00.000Z' })
    const recomputeItem = makeRecomputeItem({ record: bad.find(record => record.targetId === measurement.id)!, newEvidence: recalculated.evidence, measurement: recalculated.measurement, taskId: recomputeTaskId, now: '2026-12-22T07:42:00.000Z' })
    const withRecompute = appendRecomputeItem(recomputeDraft, recomputeItem, recalculated.evidence, changedDoc)
    // Working companion after the earlier batch belongs to old doc; first revalidate and set base? A stale draft should block until explicitly rebased.
    const draftForChanged: P4ReviewDraft = { ...withRecompute, baseWorkingDigest: docDigest(changedDoc), p4Review: { ...withRecompute.p4Review!, baseWorkingDigest: docDigest(changedDoc), baseWorkingRevision: changedDoc.revision } }
    // Rebind the companion ledger base only conceptually: apply uses working companion's records (old NH3 evidence already invalidated).
    const recomputeApplied = applyP4Selection({ workingDocument: changedDoc, workingCompanion: applied.companion, draft: draftForChanged, selectedIds: [recomputeItem.id], now: '2026-12-22T07:43:00.000Z', scopeId: 'lineage-test' })
    expect(recomputeApplied.document.measurements.find(item => item.id === measurement.id)?.value).toBeCloseTo(recalculated.measurement.value, 9)
    expect(recomputeApplied.companion.layers.evidence.records.find(record => record.evidenceId === 'ev-recomputed-nh3')?.review.state).toBe('applied')
    const superseded = recomputeApplied.companion.layers.evidence.records.find(record => record.evidenceId === bad.find(entry => entry.targetId === measurement.id)!.evidenceId)
    expect(superseded?.review.state).toBe('superseded'); expect(superseded?.validity.state).toBe('invalidated')
    expect(recomputeApplied.draft.status).toBe('fully_resolved')
    // Undo recompute: old measurement value/evidence restored; new evidence removed; old record no longer superseded.
    const undoRecompute = undoLatestP4Batch({ workingDocument: recomputeApplied.document, workingCompanion: recomputeApplied.companion, draft: recomputeApplied.draft, now: '2026-12-22T07:44:00.000Z' })
    expect(undoRecompute.document.measurements.find(item => item.id === measurement.id)?.value).toBeCloseTo(measurement.value, 9)
    expect(undoRecompute.companion.layers.evidence.records.some(record => record.evidenceId === 'ev-recomputed-nh3')).toBe(false)
    const restoredOld = undoRecompute.companion.layers.evidence.records.find(record => record.evidenceId === bad.find(entry => entry.targetId === measurement.id)!.evidenceId)
    expect(restoredOld?.review.state).toBe('applied')
    expect(undoRecompute.draft.items.find(item => item.id === recomputeItem.id)?.state).toBe('pending')
  })

  it('records zero-distance recomputation as error evidence, never a valid zero reading; companion round-trip and legacy handling are safe', async () => {
    const { task, preview, base } = await fixtureA()
    const draft = materializeP4Draft({ task, preview, workingDocument: base })
    const companion = normalizeCompanion(null, 'project-test').companion
    const applied = applyP4Selection({ workingDocument: base, workingCompanion: companion, draft, selectedIds: defaultScienceSelection(draft.items), now: '2026-12-22T07:50:00.000Z' })
    const measureRecord = applied.companion.layers.evidence.records.find(record => record.resultKind === 'measurement.angle')!
    const snapshot = measureRecord.inputSnapshot as Record<string, unknown>
    const zeroRecord = { ...measureRecord, targetId: applied.document.measurements[0]!.id, inputSnapshot: { ...snapshot, kind: 'distance', pointIds: ['atom:0', 'atom:0'], unit: 'Å', coordinateMode: 'cartesian', periodic: false, supercell: undefined } } as never
    const zero = await recomputeMeasurementEvidence({ record: zeroRecord, document: applied.document, projectId: 'project-test', now: '2026-12-22T07:51:00.000Z', evidenceId: 'ev-zero', loaders: { sources: async () => sourceList, loadModel } })
    expect(zero.ok).toBe(false)
    expect(zero.evidence.validity.state).toBe('error'); expect(zero.evidence.value).toBeUndefined(); expect(zero.evidence.validity.reasons.join(' ')).toContain('零距离')
    // Companion save strips undo snapshots; normalize validates again and keeps applied evidence/teaching/labels.
    const appliedTeaching = applyP4Selection({ workingDocument: applied.document, workingCompanion: applied.companion, draft: editP4TeachingItem(applied.draft, applied.draft.items.find(item => item.category === 'teaching')!.id, '教师修订讲解。', '2026-12-22T07:52:00.000Z'), selectedIds: [applied.draft.items.find(item => item.category === 'teaching')!.id], now: '2026-12-22T07:52:00.000Z' })
    const savedCompanion = companionForSave(appliedTeaching.companion, appliedTeaching.document)
    expect(savedCompanion.layers.review.batches[0]).not.toHaveProperty('previousDocument')
    expect(savedCompanion.layers.teaching.notes).toHaveLength(1)
    expect(savedCompanion.layers.evidence.records.every(record => record.review.state === 'applied' || record.review.state === 'superseded')).toBe(true)
    const normalized = normalizeCompanion(JSON.parse(JSON.stringify(savedCompanion)), 'project-test')
    expect(normalized.existed).toBe(true); expect(normalized.warning).toBeUndefined()
    expect(normalized.companion.layers.teaching.notes[0]?.text).toBe('教师修订讲解。')
    expect(normalized.companion.layers.evidence.records).toHaveLength(4)
    // Corrupt/mismatched companion is isolated (never throws, never fabricates applied layer).
    const corrupt = normalizeCompanion({ ...savedCompanion, schemaVersion: 99 }, 'project-test')
    expect(corrupt.companion.layers.evidence.records).toHaveLength(0); expect(corrupt.legacyIncomplete).toBe(true); expect(corrupt.warning).toContain('不匹配')
    // Legacy core measurements produce read-only incomplete cards, explicitly marked legacyIncomplete.
    const legacy = evidenceForWorkingDocument(normalizeCompanion(null, 'project-test').companion, applied.document)
    expect(legacy.length).toBeGreaterThanOrEqual(2); expect(legacy.every(record => record.legacyIncomplete === true && record.calculatedAt === NOT_PROVIDED && record.validity.reasons.includes('legacy-ledger-incomplete'))).toBe(true)
    expect(legacy[0]?.method.version).toBe(NOT_PROVIDED)
  })
})
