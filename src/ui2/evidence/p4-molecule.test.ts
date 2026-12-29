import { expect, it } from 'vitest'
import { createSceneDocument, createSceneHistory, encodeSceneDocument, executeSceneCommands } from '../../scene/core'
import type { P3Preview, P3TaskRecord } from '../orchestration/types'
import { defaultScienceSelection, deriveP4Review, evaluateP4Review, materializeP4Draft, applyP4Selection, rejectP4Items } from '../review/p4'
import { normalizeCompanion } from './ledger'

const sdf = [
  'Ethanol', '  Microchem review fixture', '', '  3  2  0  0  0  0            999 V2000',
  '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    1.5000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    2.1000    1.3000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0  0  0  0', '  2  3  1  0  0  0  0', 'M  END', '$$$$', '',
].join('\n')

it('keeps a created molecule in P4 itemized review before applying its embedded snapshot to the working project', () => {
  const base = createSceneDocument('teacher project')
  const structure = {
    id: 'created-ethanol', sourceId: 'local-agent:fixture', kind: 'molecule' as const,
    title: '乙醇候选', visible: true, revision: 0, sourceRevision: 'rdkit:test',
    snapshot: { format: 'sdf' as const, data: sdf, formula: 'C2H6O', normalizedSmiles: 'CCO' },
    provenance: { origin: 'computed' as const, citation: 'AI 提供结构输入；待审', method: 'RDKit · ETKDGv3', limitations: ['名称与结构身份待教师审核。'], reviewStatus: 'unreviewed' as const },
  }
  const draftDocument = executeSceneCommands(createSceneHistory(base), [
    { type: 'structure.add', structure }, { type: 'view.set', view: { id: 'left', structureId: structure.id } },
  ]).document
  const planNode = {
    id: 'create', title: '创建原生分子', tool: 'molecule.create_from_structure', dependsOn: [],
    input: { name: structure.title, structure: 'CCO', format: 'smiles' }, status: 'done', attempts: 1,
    idempotencyKey: 'task:create', completedAt: '2026-12-23T10:00:00.000Z',
    output: { structureId: structure.id, sourceId: structure.sourceId, title: structure.title, formula: 'C2H6O', slot: 'left', reused: false },
  }
  const task = {
    taskId: 'molecule-review-task', projectId: base.id, scopeId: 'molecule-review-scope', goal: '创建乙醇结构',
    status: 'succeeded', draftId: 'task-draft', execution: { startedAt: '2026-12-23T09:59:00.000Z', plan: [planNode] },
  } as unknown as P3TaskRecord
  const preview = {
    taskId: task.taskId, draftId: task.draftId, draftRevision: 1, sceneText: encodeSceneDocument(draftDocument),
    document: draftDocument, presentation: { labels: {} }, artifacts: [], items: [], pendingReview: true,
    reviewAccess: 'open_for_review', status: 'succeeded',
  } as unknown as P3Preview

  const derived = deriveP4Review(task, preview)
  expect(derived.items.map(item => item.type)).toEqual(['structureChange', 'viewLayoutChange'])
  expect(derived.items.every(item => item.state === 'pending')).toBe(true)
  expect(derived.evidence).toHaveLength(1)
  expect(derived.items[0]?.detail).toContain('AI 提供结构输入')

  const draft = materializeP4Draft({ task, preview, workingDocument: base })
  const selected = defaultScienceSelection(draft.items)
  expect(selected).toHaveLength(2)
  expect(evaluateP4Review(draft.items, selected, base, { draftEvidence: draft.evidence }).selectable).toEqual(selected)
  const result = applyP4Selection({ workingDocument: base, workingCompanion: normalizeCompanion(null, base.id).companion, draft, selectedIds: selected, batchId: 'molecule-review-batch' })
  expect(result.document.structures[0]?.snapshot?.normalizedSmiles).toBe('CCO')
  expect(result.companion.layers.evidence.records).toHaveLength(1)
})

it('can reject an unreviewed created molecule without changing the formal project', () => {
  const base = createSceneDocument('teacher project')
  const structure = {
    id: 'created-ethanol', sourceId: 'local-agent:fixture', kind: 'molecule' as const,
    title: '乙醇候选', visible: true, revision: 0, sourceRevision: 'rdkit:test',
    snapshot: { format: 'sdf' as const, data: sdf, formula: 'C2H6O', normalizedSmiles: 'CCO' },
    provenance: { origin: 'computed' as const, citation: 'AI 提供结构输入；待审', method: 'RDKit · ETKDGv3', limitations: ['名称与结构身份待教师审核。'], reviewStatus: 'unreviewed' as const },
  }
  const draftDocument = executeSceneCommands(createSceneHistory(base), [
    { type: 'structure.add', structure }, { type: 'view.set', view: { id: 'left', structureId: structure.id } },
  ]).document
  const task = {
    taskId: 'molecule-reject-task', projectId: base.id, scopeId: 'molecule-reject-scope', goal: '创建乙醇结构', status: 'succeeded', draftId: 'task-draft',
    execution: { startedAt: '2026-12-23T09:59:00.000Z', plan: [{
      id: 'create', title: '创建原生分子', tool: 'molecule.create_from_structure', dependsOn: [], input: { name: structure.title, structure: 'CCO', format: 'smiles' },
      status: 'done', attempts: 1, idempotencyKey: 'task:create', completedAt: '2026-12-23T10:00:00.000Z',
      output: { structureId: structure.id, sourceId: structure.sourceId, title: structure.title, formula: 'C2H6O', slot: 'left', reused: false },
    }] },
  } as unknown as P3TaskRecord
  const preview = {
    taskId: task.taskId, draftId: task.draftId, draftRevision: 1, sceneText: encodeSceneDocument(draftDocument), document: draftDocument,
    presentation: { labels: {} }, artifacts: [], items: [], pendingReview: true, reviewAccess: 'open_for_review', status: 'succeeded',
  } as unknown as P3Preview
  const draft = materializeP4Draft({ task, preview, workingDocument: base })
  const rejected = rejectP4Items(draft, draft.items.map(item => item.id), '2026-12-23T10:01:00.000Z')
  expect(rejected.items.every(item => item.state === 'rejected')).toBe(true)
  expect(base.structures).toHaveLength(0)
  expect(base.views).toHaveLength(0)
})
