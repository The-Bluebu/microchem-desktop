/**
 * UI.2 P1-B draft retention defaults. These are named, overridable policy
 * inputs; storage code must not scatter magic day counts.
 */

import type { ReviewDraft } from '../review-model/application'

export interface DraftPolicy {
  /** Keep at most this many verified snapshot revisions per draft. */
  draftHistoryLimit: number
  /** Terminal, fully processed content is eligible for cleanup after this many days. */
  terminalContentRetentionDays: number
  /** Minimal audit metadata is kept at least this many days. */
  auditRetentionDays: number
  /** Orphaned drafts become a reminder after this many days; they are never auto-deleted for being orphaned. */
  orphanReminderDays: number
  /** Keep the current committed generation and at least this many older complete generations. */
  keepOldGenerations: number
}

export const DEFAULT_DRAFT_POLICY: Readonly<DraftPolicy> = Object.freeze({
  draftHistoryLimit: 20,
  terminalContentRetentionDays: 7,
  auditRetentionDays: 30,
  orphanReminderDays: 14,
  keepOldGenerations: 2,
})

export const DEFAULT_EDIT_DEBOUNCE_MS = 500

export function resolveDraftPolicy(overrides: Partial<DraftPolicy> = {}): DraftPolicy {
  const merged = { ...DEFAULT_DRAFT_POLICY, ...overrides }
  for (const [key, value] of Object.entries(merged)) {
    if (!Number.isInteger(value) || value < 1) throw new Error(`Draft policy ${key} must be a positive integer.`)
  }
  return merged
}

/** Pending/partial/waiting work is never auto-cleaned regardless of age or orphan state. */
export function hasUnprocessedWork(draft: Pick<ReviewDraft, 'status' | 'items'>): boolean {
  if (['building', 'awaiting_review', 'partially_applied', 'stale', 'orphaned'].includes(draft.status)) return true
  return draft.items.some((item) => item.state === 'pending' || item.state === 'blocked')
}

export function isTerminalProcessedDraft(draft: Pick<ReviewDraft, 'status' | 'items'>): boolean {
  if (draft.status !== 'fully_resolved' && draft.status !== 'abandoned') return false
  return !hasUnprocessedWork(draft)
}

export interface CleanupEligibility {
  contentPurgeEligible: boolean
  orphanReminderDue: boolean
  reason: string
}

export function draftCleanupEligibility(
  draft: Pick<ReviewDraft, 'status' | 'items' | 'terminalAt'>,
  nowMs: number,
  policy: DraftPolicy = DEFAULT_DRAFT_POLICY,
): CleanupEligibility {
  if (draft.status === 'orphaned') {
    const since = Date.parse(draft.terminalAt ?? '')
    const due = Number.isFinite(since) && nowMs - since >= policy.orphanReminderDays * 86_400_000
    return { contentPurgeEligible: false, orphanReminderDue: due, reason: due ? 'orphan-reminder-only-never-auto-delete' : 'orphaned-awaiting-teacher' }
  }
  if (hasUnprocessedWork(draft)) return { contentPurgeEligible: false, orphanReminderDue: false, reason: 'unprocessed-work-is-protected' }
  if (!isTerminalProcessedDraft(draft)) return { contentPurgeEligible: false, orphanReminderDue: false, reason: 'not-terminal-processed' }
  const terminal = Date.parse(draft.terminalAt ?? '')
  const eligible = Number.isFinite(terminal) && nowMs - terminal >= policy.terminalContentRetentionDays * 86_400_000
  return { contentPurgeEligible: eligible, orphanReminderDue: false, reason: eligible ? 'terminal-content-retention-elapsed' : 'retention-not-elapsed' }
}
