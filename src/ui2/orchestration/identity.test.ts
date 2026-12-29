import { describe, expect, it } from 'vitest'
import { editorDraftId, editorTaskId, isSameProjectDifferentLineage, isValidScopeId, newUnsavedScopeId, scopeIdFromLineage, scopeIdFromResult, taskDraftId } from './identity'

describe('P3 project identity scope', () => {
  it('prefers lineageId for same-projectId copies and keeps every durable key distinct', () => {
    const original = { projectId: 'project-same', lineageId: 'lineage-original', scopeId: undefined }
    const copy = { projectId: 'project-same', lineageId: 'lineage-copy', scopeId: undefined }
    const a = scopeIdFromResult(original)
    const b = scopeIdFromResult(copy)
    expect(a).toBe('lineage-lineage-original'); expect(b).toBe('lineage-lineage-copy')
    expect(isSameProjectDifferentLineage({ projectId: 'project-same', scopeId: a }, { projectId: 'project-same', scopeId: b })).toBe(true)
    expect(editorDraftId(a)).not.toBe(editorDraftId(b)); expect(editorTaskId(a)).not.toBe(editorTaskId(b))
    expect(isValidScopeId(a)).toBe(true); expect(isValidScopeId(b)).toBe(true)
  })
  it('supports stable new-unsaved scope and hands over to lineage scope without reusing old identity', () => {
    const unsaved = newUnsavedScopeId()
    expect(unsaved.startsWith('unsaved-')).toBe(true); expect(isValidScopeId(unsaved)).toBe(true)
    expect(scopeIdFromResult({ scopeId: 'legacy-1234567890abcdef', lineageId: null, projectId: 'p' })).toBe('legacy-1234567890abcdef')
    expect(scopeIdFromResult({ scopeId: 'copy-1234567890abcdef', lineageId: 'source-lineage', projectId: 'p' })).toBe('copy-1234567890abcdef')
    const next = scopeIdFromResult({ scopeId: 'lineage-new-lineage', lineageId: 'new-lineage', projectId: 'p' })
    expect(next).not.toBe(unsaved)
    expect(editorDraftId(unsaved)).not.toBe(editorDraftId(next))
    expect(scopeIdFromLineage('new-lineage')).toBe('lineage-new-lineage')
  })
  it('keeps task draft IDs task-scoped so concurrent tasks never overwrite each other', () => {
    expect(taskDraftId('p3-a')).toBe('task-p3-a'); expect(taskDraftId('p3-b')).toBe('task-p3-b')
    expect(taskDraftId('p3-a')).not.toBe(editorDraftId('lineage-a'))
  })
})
