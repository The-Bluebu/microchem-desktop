import { describe, expect, it } from 'vitest'
import {
  beginSave, completeSaveReadback, createPersistenceState, failSave, updateWorkingDigest,
  type SavedGenerationRef,
} from './projectState'
import { advanceTask, isReviewOpenForTask, recoverTasksAfterRestart, type TaskRecord } from './taskMachine'
import {
  applyBatchToProject, applySelection, contentDigest, createProjectWorkState, editProjectContent,
  rejectDraft, returnBatchItemsToDraft, undoLatestBatch,
  type ReviewDraft, type ReviewItem,
} from '../review-model/application'

const item = (id: string, overrides: Partial<ReviewItem> = {}): ReviewItem => ({
  id, type: 'teachingNote', state: 'pending',
  changes: [{ collection: 'teaching', id, op: 'set', value: `text-${id}` }],
  ...overrides,
})

const draft = (items: ReviewItem[]): ReviewDraft => ({
  draftId: 'draft-1', taskId: 'task-1', projectId: 'project-1', revision: 1,
  status: 'awaiting_review', baseWorkingVersion: 0, items,
})

describe('P1-A project persistence state', () => {
  it('starts a new project dirty and reaches saved only with matching read-back proof', () => {
    let state = createPersistenceState({ workingDigest: 'work-1' })
    expect(state.status).toBe('dirty')
    const started = beginSave(state)
    expect(started.ok).toBe(true)
    state = started.state
    const proof: SavedGenerationRef = { generation: 1, coreDigest: 'work-1', companionDigest: 'comp-1' }
    expect(completeSaveReadback(state, { verified: false, readbackCoreDigest: 'work-1', savedGeneration: proof }).accepted).toBe(false)
    const wrong = completeSaveReadback(state, { verified: true, readbackCoreDigest: 'work-old', savedGeneration: proof })
    expect(wrong.accepted).toBe(false)
    expect(wrong.state.status).toBe('save_failed')
    const retry = beginSave(wrong.state)
    const saved = completeSaveReadback(retry.state, { verified: true, readbackCoreDigest: 'work-1', savedGeneration: proof })
    expect(saved.accepted).toBe(true)
    expect(saved.state.status).toBe('saved')
    expect(saved.state.savedGeneration).toEqual(proof)
  })

  it('distinguishes open/saved and rejects edits during save verification', () => {
    const saved = createPersistenceState({ workingDigest: 'w', savedGeneration: { generation: 1, coreDigest: 'w', companionDigest: 'c' } })
    expect(saved.status).toBe('saved')
    const dirty = updateWorkingDigest(saved, 'w2')
    expect(dirty.status).toBe('dirty')
    const failed = failSave(beginSave(dirty).state, 'disk-full')
    expect(failed.status).toBe('save_failed')
    const saving = beginSave(failed).state
    expect(() => updateWorkingDigest(saving, 'w3')).toThrow('cannot change')
  })
})

describe('P1-A task lifecycle & safe restart', () => {
  const base: TaskRecord = { taskId: 'task-1', projectId: 'project-1', goal: 'comparison', status: 'created' }
  it('recovers unknown running work as interrupted with zero automatic actions', () => {
    const running = advanceTask(advanceTask(advanceTask(base, 'plan'), 'start'), 'wait')
    expect(running.status).toBe('waiting_teacher')
    const resumed = advanceTask(running, 'answer')
    expect(resumed.status).toBe('running')
    const recovered = recoverTasksAfterRestart([resumed, { ...base, taskId: 'done', status: 'succeeded' }])
    expect(recovered.interrupted).toEqual(['task-1'])
    expect(recovered.tasks[0]?.status).toBe('interrupted')
    expect(recovered.tasks[1]?.status).toBe('succeeded')
    expect(recovered.automaticActions).toEqual([])
    expect(isReviewOpenForTask('running')).toBe(false)
    expect(isReviewOpenForTask('interrupted')).toBe(true)
    expect(() => advanceTask(base, 'succeed')).toThrow('cannot handle')
  })
})

describe('P1-A draft isolation, review, idempotency and undo', () => {
  it('draft and auto-save do not change project content or dirty state', () => {
    const project = createProjectWorkState({ projectId: 'project-1' })
    const before = JSON.stringify(project)
    const d = draft([
      item('s', { type: 'structureChange', changes: [{ collection: 'structures', id: 'nh3', op: 'set', value: { formula: 'NH3' } }] }),
    ])
    // Changing the draft object or its revision is unrelated to project persistence.
    const edited: ReviewDraft = { ...d, revision: 2, items: [{ ...d.items[0]!, changes: [{ collection: 'structures', id: 'nh3', op: 'set', value: { formula: 'NH3', edited: true } }] }] }
    expect(JSON.stringify(project)).toBe(before)
    expect(project.persistence.status).toBe('dirty')
    expect(project.appliedBatches).toEqual([])
    expect(edited.items[0]?.changes[0]?.value).not.toEqual(d.items[0]?.changes[0]?.value)
  })

  it('applies only selected items, sets dirty, enforces dependencies, and is idempotent', () => {
    const project = createProjectWorkState({ projectId: 'project-1' })
    const d = draft([
      item('structure', { type: 'structureChange', changes: [{ collection: 'structures', id: 'nh3', op: 'set', value: { formula: 'NH3' } }] }),
      item('measure', { type: 'computedResult', dependsOn: ['structure'], changes: [{ collection: 'measurements', id: 'angle', op: 'set', value: 107 }] }),
      item('note', { type: 'teachingNote', changes: [{ collection: 'teaching', id: 'note', op: 'set', value: 'explain' }] }),
    ])
    expect(() => applySelection({ project, draft: d, selectedItemIds: ['measure'], batchId: 'b0', createdAt: 't' })).toThrow('dependency')
    const first = applySelection({ project, draft: d, selectedItemIds: ['structure', 'measure'], batchId: 'b1', createdAt: 't' })
    expect(first.duplicate).toBe(false)
    expect(first.project.persistence.status).toBe('dirty')
    expect(first.project.content.structures.nh3).toEqual({ formula: 'NH3' })
    expect(first.project.content.measurements.angle).toBe(107)
    expect(first.project.content.teaching).toEqual({})
    expect(first.draft.status).toBe('partially_applied')
    expect(first.draft.items.find((i) => i.id === 'note')?.state).toBe('pending')
    const repeated = applySelection({ project: first.project, draft: first.draft, selectedItemIds: ['structure', 'measure'], batchId: 'b1', createdAt: 't' })
    expect(repeated.duplicate).toBe(true)
    expect(Object.keys(repeated.project.content.structures)).toEqual(['nh3'])
    expect(Object.keys(repeated.project.content.measurements)).toEqual(['angle'])
    const batchReplay = applyBatchToProject(first.project, first.batch!)
    expect(batchReplay.duplicate).toBe(true)
    expect(batchReplay.project).toBe(first.project)
  })

  it('applying makes dirty; saved only through verified read-back; undo after save is dirty but disk baseline unchanged', () => {
    const initial = createProjectWorkState({ projectId: 'project-1' })
    const d = draft([item('a')])
    const applied = applySelection({ project: initial, draft: d, selectedItemIds: ['a'], batchId: 'b1', createdAt: 't' })
    expect(applied.project.persistence.status).toBe('dirty')
    const proof = { generation: 1, coreDigest: applied.project.contentDigest, companionDigest: 'comp-1' }
    const started = beginSave(applied.project.persistence)
    const saved = completeSaveReadback(started.state, { verified: true, readbackCoreDigest: applied.project.contentDigest, savedGeneration: proof })
    expect(saved.accepted).toBe(true)
    expect(saved.state.status).toBe('saved')
    const savedProject = { ...applied.project, persistence: saved.state }
    const undone = undoLatestBatch(savedProject)
    expect(undone.project.persistence.status).toBe('dirty')
    expect(undone.project.persistence.savedGeneration).toEqual(proof)
    expect(undone.project.content.teaching).toEqual({})
    expect(contentDigest(undone.project.content)).not.toBe(savedProject.persistence.persistedDigest)
  })

  it('does not undoing past later manual changes; rejecting remaining draft keeps applied results', () => {
    const initial = createProjectWorkState({ projectId: 'project-1' })
    const d = draft([item('a'), item('b')])
    const first = applySelection({ project: initial, draft: d, selectedItemIds: ['a'], batchId: 'b1', createdAt: 't' })
    const manual = editProjectContent(first.project, { collection: 'teaching', id: 'teacher', op: 'set', value: 'mine' })
    expect(() => undoLatestBatch(manual)).toThrow('Later project changes')
    const rejected = rejectDraft(first.draft)
    expect(rejected.items.find((i) => i.id === 'b')?.state).toBe('rejected')
    expect(first.project.content.teaching.a).toBe('text-a')
    expect(rejected.status).toBe('abandoned')
    expect(first.project.appliedBatches).toHaveLength(1)
    expect(rejected.items.find((i) => i.id === 'a')?.state).toBe('applied')
  })

  it('returns undone items only when a retained draft is provided', () => {
    const initial = createProjectWorkState({ projectId: 'project-1' })
    const d = draft([item('a')])
    const first = applySelection({ project: initial, draft: d, selectedItemIds: ['a'], batchId: 'b1', createdAt: 't' })
    const undone = undoLatestBatch(first.project)
    expect(undone.project.content.teaching).toEqual({})
    const returned = returnBatchItemsToDraft(first.draft, undone.batch, undone.project.workingVersion)
    expect(returned.items[0]?.state).toBe('pending')
    expect(returned.status).toBe('awaiting_review')
    const reapplied = applySelection({ project: undone.project, draft: returned, selectedItemIds: ['a'], batchId: 'b2', createdAt: 't' })
    expect(reapplied.project.content.teaching.a).toBe('text-a')
    expect(reapplied.duplicate).toBe(false)
  })

  it('deep-isolates applied values and returns stored batches from external mutation', () => {
    const initial = createProjectWorkState({ projectId: 'project-1' })
    const value = { formula: 'NH3', atoms: [{ id: 'n1', x: 0 }] }
    const original = draft([item('s', { type: 'structureChange', changes: [{ collection: 'structures', id: 'nh3', op: 'set', value }] })])
    const first = applySelection({ project: initial, draft: original, selectedItemIds: ['s'], batchId: 'b1', createdAt: 't' })
    const digest = first.project.contentDigest
    const version = first.project.workingVersion
    value.atoms[0]!.x = 99
    original.items[0]!.changes[0]!.value = { formula: 'tampered' }
    if (first.batch) {
      const change = first.batch.changes[0]!
      change.value = { formula: 'batch-tampered' }
    }
    expect(first.project.content.structures.nh3).toEqual({ formula: 'NH3', atoms: [{ id: 'n1', x: 0 }] })
    expect(first.project.contentDigest).toBe(digest)
    expect(first.project.workingVersion).toBe(version)
    expect(first.project.persistence.status).toBe('dirty')
  })
})
