/**
 * UI.2 P1-A review/application foundation.
 *
 * Draft items and batches are isolated from project content. A batch is
 * applied only by an explicit call, is idempotent by batchId, and carries the
 * inverse mutations needed for a guarded undo of the latest applied batch.
 */

import {
  createPersistenceState, updateWorkingDigest, type PersistenceState,
} from '../lifecycle/projectState'

export type ReviewItemType = 'structureChange' | 'viewLayoutChange' | 'computedResult' | 'teachingNote'
export type ReviewItemState = 'pending' | 'applied' | 'rejected' | 'blocked' | 'superseded'
export type DraftStatus = 'building' | 'awaiting_review' | 'partially_applied' | 'fully_resolved' | 'abandoned' | 'stale' | 'orphaned' | 'archived'
export type ProjectCollection = 'structures' | 'views' | 'measurements' | 'teaching'

export interface DraftChange {
  collection: ProjectCollection
  id: string
  op: 'set' | 'remove'
  value?: unknown
}

export interface ReviewItem {
  id: string
  type: ReviewItemType
  state: ReviewItemState
  /** Other draft item ids that must be applied (or already applied) before this item. */
  dependsOn?: string[]
  changes: DraftChange[]
  /** Pending blocked reason, e.g. dependency not applied. */
  blockedReason?: string
}

export interface ReviewDraft {
  draftId: string
  taskId: string
  projectId: string
  revision: number
  status: DraftStatus
  baseWorkingVersion: number
  items: ReviewItem[]
  terminalAt?: string
}

export interface ProjectContent {
  structures: Record<string, unknown>
  views: Record<string, unknown>
  measurements: Record<string, unknown>
  teaching: Record<string, unknown>
}

export interface AppliedChange extends DraftChange {
  existed: boolean
  previous?: unknown
}

export interface ApplicationBatch {
  batchId: string
  draftId: string
  projectId: string
  itemIds: string[]
  itemTypes: ReviewItemType[]
  createdAt: string
  baseWorkingVersion: number
  appliedWorkingVersion: number
  changes: AppliedChange[]
}

export interface ProjectWorkState {
  projectId: string
  workingVersion: number
  content: ProjectContent
  contentDigest: string
  persistence: PersistenceState
  appliedBatches: ApplicationBatch[]
  lastMutation: 'baseline' | 'batch' | 'undo' | 'manual'
}

export class ReviewApplicationError extends Error {
  code: 'invalid-state' | 'missing-item' | 'dependency' | 'empty-selection' | 'not-pending' | 'stale' | 'conflict' | 'undo-blocked'
  constructor(code: ReviewApplicationError['code'], message: string) {
    super(message)
    this.name = 'ReviewApplicationError'
    this.code = code
  }
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue)
  if (value && typeof value === 'object') {
    const input = value as Record<string, unknown>
    return Object.fromEntries(Object.keys(input).sort().map((key) => [key, stableValue(input[key])]))
  }
  return value
}

export function canonicalContentJson(content: ProjectContent): string {
  return JSON.stringify(stableValue(content))
}

/** A small deterministic model digest; persistent file digests are SHA-256 in the filesystem layer. */
export function contentDigest(content: ProjectContent): string {
  const text = canonicalContentJson(content)
  let hash = 0xcbf29ce484222325n
  for (let index = 0; index < text.length; index += 1) {
    hash ^= BigInt(text.charCodeAt(index))
    hash = BigInt.asUintN(64, hash * 0x100000001b3n)
  }
  return hash.toString(16).padStart(16, '0')
}

export function emptyProjectContent(): ProjectContent {
  return { structures: {}, views: {}, measurements: {}, teaching: {} }
}

export function createProjectWorkState(input: {
  projectId: string
  content?: ProjectContent
  savedGeneration?: { generation: number; coreDigest: string; companionDigest: string } | null
}): ProjectWorkState {
  const content = cloneContent(input.content ?? emptyProjectContent())
  const digest = contentDigest(content)
  const persistence = createPersistenceState({ workingDigest: digest, savedGeneration: input.savedGeneration ?? null })
  return { projectId: input.projectId, workingVersion: 0, content, contentDigest: digest, persistence, appliedBatches: [], lastMutation: 'baseline' }
}

function cloneContent(content: ProjectContent): ProjectContent {
  return {
    structures: cloneRecord(content.structures),
    views: cloneRecord(content.views),
    measurements: cloneRecord(content.measurements),
    teaching: cloneRecord(content.teaching),
  }
}

function cloneValue<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => cloneValue(item)) as T
  if (value && typeof value === 'object') {
    const input = value as Record<string, unknown>
    return Object.fromEntries(Object.keys(input).map((key) => [key, cloneValue(input[key])])) as T
  }
  return value
}

function cloneRecord(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.keys(record).map((key) => [key, cloneValue(record[key])]))
}

/**
 * Apply a previously planned batch. Replaying the same batchId returns the
 * same state with `duplicate: true`; no object is created twice.
 */
export function applyBatchToProject(
  project: ProjectWorkState,
  batch: ApplicationBatch,
): { project: ProjectWorkState; duplicate: boolean } {
  if (batch.projectId !== project.projectId) throw new ReviewApplicationError('invalid-state', 'Batch and project do not match.')
  if (project.appliedBatches.some((entry) => entry.batchId === batch.batchId)) return { project, duplicate: true }
  if (project.persistence.status === 'saving') throw new ReviewApplicationError('conflict', 'A save is in progress; wait for its result.')
  if (project.workingVersion !== batch.baseWorkingVersion) {
    throw new ReviewApplicationError('stale', 'The draft was prepared against an older project working version.')
  }
  const storedBatch: ApplicationBatch = {
    ...batch,
    itemIds: [...batch.itemIds],
    itemTypes: [...batch.itemTypes],
    changes: batch.changes.map((change) => ({
      ...change,
      ...(change.op === 'set' ? { value: cloneValue(change.value) } : {}),
      ...(change.existed ? { previous: cloneValue(change.previous) } : {}),
    })),
  }
  const content = cloneContent(project.content)
  for (const change of batch.changes) {
    if (change.collection === 'structures' || change.collection === 'views' || change.collection === 'measurements' || change.collection === 'teaching') {
      if (typeof change.id !== 'string' || !change.id) throw new ReviewApplicationError('invalid-state', 'A change is missing its target id.')
    } else {
      throw new ReviewApplicationError('invalid-state', 'Unknown change collection.')
    }
  }
  for (const change of batch.changes) {
    const collection = content[change.collection]
    if (change.op === 'set') collection[change.id] = cloneValue(change.value)
    else if (change.op === 'remove') delete collection[change.id]
    else throw new ReviewApplicationError('invalid-state', 'Unknown change operation.')
  }
  const digest = contentDigest(content)
  const workingVersion = project.workingVersion + 1
  const persistence = updateWorkingDigest(project.persistence, digest)
  return {
    project: {
      ...project,
      workingVersion,
      content,
      contentDigest: digest,
      persistence,
      appliedBatches: [...project.appliedBatches, storedBatch],
      lastMutation: 'batch',
    },
    duplicate: false,
  }
}

/**
 * Apply teacher-selected pending items as one atomic batch. AI drafts do not
 * call this automatically; a trusted explicit action is represented by the
 * caller invoking this function with a concrete selection.
 */
export function applySelection(input: {
  project: ProjectWorkState
  draft: ReviewDraft
  selectedItemIds: string[]
  batchId: string
  createdAt: string
}): { project: ProjectWorkState; draft: ReviewDraft; batch: ApplicationBatch | null; duplicate: boolean } {
  const { project, draft, batchId } = input
  const prior = project.appliedBatches.find((entry) => entry.batchId === batchId)
  if (prior) return { project, draft, batch: prior, duplicate: true }
  if (draft.projectId !== project.projectId) throw new ReviewApplicationError('invalid-state', 'Draft and project do not match.')
  if (draft.status === 'building' || draft.status === 'abandoned' || draft.status === 'archived' || draft.status === 'stale' || draft.status === 'orphaned') {
    throw new ReviewApplicationError('invalid-state', 'This draft is not open for application.')
  }
  if (project.persistence.status === 'saving') throw new ReviewApplicationError('conflict', 'A save is in progress.')
  if (project.workingVersion !== draft.baseWorkingVersion) {
    throw new ReviewApplicationError('stale', 'The project changed since this draft was prepared; revalidate the draft first.')
  }
  const selected = [...new Set(input.selectedItemIds)]
  if (!selected.length) throw new ReviewApplicationError('empty-selection', 'Select at least one item to apply.')
  const byId = new Map(draft.items.map((item) => [item.id, item]))
  for (const id of selected) {
    const item = byId.get(id)
    if (!item) throw new ReviewApplicationError('missing-item', `Draft item ${id} does not exist.`)
    if (item.state !== 'pending') throw new ReviewApplicationError('not-pending', `Draft item ${id} is not pending.`)
  }
  for (const id of selected) {
    const item = byId.get(id)
    for (const dependencyId of item?.dependsOn ?? []) {
      const dependency = byId.get(dependencyId)
      if (!dependency) throw new ReviewApplicationError('dependency', `Dependency ${dependencyId} is missing.`)
      if (!selected.includes(dependencyId) && dependency.state !== 'applied') {
        throw new ReviewApplicationError('dependency', `Apply dependency ${dependencyId} before ${id}.`)
      }
    }
  }
  const items = selected.map((id) => byId.get(id)!)
  for (const item of items) {
    if (item.state !== 'pending') throw new ReviewApplicationError('not-pending', 'An item was applied by another batch.')
  }
  const contentBefore = project.content
  const changes: AppliedChange[] = []
  for (const item of items) {
    for (const change of item.changes) {
      const collection = contentBefore[change.collection]
      const existed = Object.prototype.hasOwnProperty.call(collection, change.id)
      changes.push({ ...change, existed, previous: existed ? collection[change.id] : undefined })
    }
  }
  const batch: ApplicationBatch = {
    batchId, draftId: draft.draftId, projectId: project.projectId,
    itemIds: selected, itemTypes: [...new Set(items.map((item) => item.type))],
    createdAt: input.createdAt, baseWorkingVersion: project.workingVersion,
    appliedWorkingVersion: project.workingVersion + 1,
    changes,
  }
  const applied = applyBatchToProject(project, batch)
  if (applied.duplicate) return { project: applied.project, draft, batch, duplicate: true }
  const storedBatch = applied.project.appliedBatches[applied.project.appliedBatches.length - 1] ?? batch
  const selectedSet = new Set(selected)
  const nextItems = draft.items.map((item) => selectedSet.has(item.id) ? { ...item, state: 'applied' as const, blockedReason: undefined } : { ...item })
  const remaining = nextItems.some((item) => item.state === 'pending' || item.state === 'blocked')
  return {
    project: applied.project,
    draft: {
      ...draft,
      revision: draft.revision + 1,
      status: remaining ? 'partially_applied' : 'fully_resolved',
      baseWorkingVersion: applied.project.workingVersion,
      items: nextItems,
    },
    batch: storedBatch,
    duplicate: false,
  }
}

/**
 * P1 base undo is deliberately narrow: only the latest applied batch can be
 * undone while it is still the latest mutation. Later manual edits or another
 * batch require conflict handling rather than silent rollback.
 */
export function undoLatestBatch(project: ProjectWorkState): { project: ProjectWorkState; batch: ApplicationBatch } {
  const batch = project.appliedBatches[project.appliedBatches.length - 1]
  if (!batch) throw new ReviewApplicationError('undo-blocked', 'There is no applied batch to undo.')
  if (project.lastMutation !== 'batch' || project.workingVersion !== batch.appliedWorkingVersion) {
    throw new ReviewApplicationError('undo-blocked', 'Later project changes depend on this batch; review the conflict before undoing.')
  }
  if (project.persistence.status === 'saving') throw new ReviewApplicationError('conflict', 'A save is in progress.')
  const content = cloneContent(project.content)
  for (const change of [...batch.changes].reverse()) {
    const collection = content[change.collection]
    if (change.existed) collection[change.id] = cloneValue(change.previous)
    else delete collection[change.id]
  }
  const digest = contentDigest(content)
  return {
    project: {
      ...project,
      workingVersion: project.workingVersion + 1,
      content,
      contentDigest: digest,
      persistence: updateWorkingDigest(project.persistence, digest),
      appliedBatches: project.appliedBatches.filter((entry) => entry.batchId !== batch.batchId),
      lastMutation: 'undo',
    },
    batch,
  }
}

/** Return undone items to a still-retained draft; without a draft, only project changes revert. */
export function returnBatchItemsToDraft(
  draft: ReviewDraft,
  batch: ApplicationBatch,
  projectWorkingVersion = batch.appliedWorkingVersion + 1,
): ReviewDraft {
  const ids = new Set(batch.itemIds)
  const items = draft.items.map((item) => ids.has(item.id) && item.state === 'applied' ? { ...item, state: 'pending' as const } : { ...item })
  const hasApplied = items.some((item) => item.state === 'applied')
  return {
    ...draft,
    revision: draft.revision + 1,
    status: hasApplied ? 'partially_applied' : 'awaiting_review',
    baseWorkingVersion: projectWorkingVersion,
    items,
  }
}

/** Rejecting a draft never deletes already applied items or project content. */
export function rejectDraft(draft: ReviewDraft, reason = 'teacher-rejected'): ReviewDraft {
  const items = draft.items.map((item) => item.state === 'pending' || item.state === 'blocked'
    ? { ...item, state: 'rejected' as const, blockedReason: reason }
    : { ...item })
  return { ...draft, revision: draft.revision + 1, status: 'abandoned', items }
}

/** A pure teacher edit invalidates the narrow immediate-undo basis. */
export function editProjectContent(
  project: ProjectWorkState,
  change: DraftChange,
): ProjectWorkState {
  if (project.persistence.status === 'saving') throw new ReviewApplicationError('conflict', 'A save is in progress.')
  if (!['structures', 'views', 'measurements', 'teaching'].includes(change.collection)) throw new ReviewApplicationError('invalid-state', 'Unknown change collection.')
  const content = cloneContent(project.content)
  const collection = content[change.collection]
  if (change.op === 'set') collection[change.id] = cloneValue(change.value)
  else delete collection[change.id]
  const digest = contentDigest(content)
  return {
    ...project,
    workingVersion: project.workingVersion + 1,
    content,
    contentDigest: digest,
    persistence: updateWorkingDigest(project.persistence, digest),
    lastMutation: 'manual',
  }
}
