import type { Ui2P1ProjectResult } from '../shell/p1Bridge'

/** Stable, P1-safe IDs (<=128 chars, [A-Za-z0-9._-]) for every project scope. */
export type ProjectScopeKind = 'lineage' | 'unsaved' | 'legacy' | 'copy' | 'project'

export function newUnsavedScopeId(): string {
  return `unsaved-${globalThis.crypto.randomUUID()}`
}

export function isValidScopeId(value: unknown): value is string {
  return typeof value === 'string' && /^(?:lineage|unsaved|legacy|copy|project)-[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(value)
}

export function scopeKind(scopeId: string): ProjectScopeKind {
  const prefix = scopeId.slice(0, scopeId.indexOf('-'))
  return prefix === 'lineage' || prefix === 'unsaved' || prefix === 'legacy' || prefix === 'copy' ? prefix : 'project'
}

/** Prefer lineage identity; legacy/copy results receive an opaque main-process path scope. */
export function scopeIdFromResult(result: Pick<Ui2P1ProjectResult, 'scopeId' | 'lineageId' | 'projectId'>): string {
  if (isValidScopeId(result.scopeId)) return result.scopeId
  if (result.lineageId) return `lineage-${result.lineageId}`
  if (result.projectId) return `project-${result.projectId}`
  throw new Error('工程结果缺少可用的项目作用域。')
}

export function scopeIdFromLineage(lineageId: string): string { return `lineage-${lineageId}` }

/**
 * Editor autosave identity is lineage-based. A same-projectId copy with a
 * different lineage therefore never reads or writes the original's draft.
 */
export function editorDraftId(scopeId: string): string { return `editor-${scopeId}` }
export function editorTaskId(scopeId: string): string { return `workspace-${scopeId}` }

/** AI task draft identity is per task (never reused across tasks or scopes). */
export function taskDraftId(taskId: string): string { return `task-${taskId}` }

export function isSameProjectDifferentLineage(
  left: { projectId: string; scopeId: string }, right: { projectId: string; scopeId: string },
): boolean { return left.projectId === right.projectId && left.scopeId !== right.scopeId }

export const UNSAVED_SCOPE_PREFIX = 'unsaved-'
export const LINEAGE_SCOPE_PREFIX = 'lineage-'
