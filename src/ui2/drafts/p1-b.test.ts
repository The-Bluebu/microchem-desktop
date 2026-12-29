import { afterEach, describe, expect, it, vi } from 'vitest'
import { DraftAutosaveController, type AutosavePersistence } from './autosave'
import {
  DEFAULT_DRAFT_POLICY, DEFAULT_EDIT_DEBOUNCE_MS, draftCleanupEligibility, hasUnprocessedWork,
  resolveDraftPolicy,
} from './policy'
import type { ReviewDraft } from '../review-model/application'

const snapshot = (revision: number, text = `draft-${revision}`): ReviewDraft => ({
  draftId: 'd1', taskId: 't1', projectId: 'p1', revision, status: 'building', baseWorkingVersion: 0,
  items: [{ id: 'note', type: 'teachingNote', state: 'pending', changes: [{ collection: 'teaching', id: 'note', op: 'set', value: text }] }],
})

afterEach(() => { vi.useRealTimers() })

describe('P1-B debounced draft auto-save', () => {
  it('uses 500 ms, coalesces edits, and writes only the latest snapshot', async () => {
    vi.useFakeTimers()
    expect(DEFAULT_EDIT_DEBOUNCE_MS).toBe(500)
    const calls: Array<{ text: unknown; expectedRevision: number; reason: string }> = []
    const persist: AutosavePersistence = vi.fn(async (draft, context) => {
      calls.push({ text: draft.items[0]?.changes[0]?.value, expectedRevision: context.expectedRevision, reason: context.reason })
      return { revision: context.expectedRevision + 1 }
    })
    const ctrl = new DraftAutosaveController({ persist, initialRevision: 3 })
    ctrl.scheduleTextEdit(snapshot(3, 'a'))
    await vi.advanceTimersByTimeAsync(300)
    ctrl.scheduleTextEdit(snapshot(3, 'ab'))
    await vi.advanceTimersByTimeAsync(300)
    expect(persist).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    await ctrl.flush()
    expect(calls).toEqual([{ text: 'ab', expectedRevision: 3, reason: 'edit-debounce' }])
    expect(ctrl.state).toMatchObject({ status: 'persisted', persistedRevision: 4, pending: false })
  })

  it('checkpoints structural steps immediately and flushes on blur/apply/close', async () => {
    vi.useFakeTimers()
    const persist = vi.fn<AutosavePersistence>(async (_draft, context) => ({ revision: context.expectedRevision + 1 }))
    const ctrl = new DraftAutosaveController({ persist, initialRevision: 0 })
    ctrl.scheduleImmediate(snapshot(0, 'step'))
    await ctrl.flush()
    expect(persist).toHaveBeenCalledTimes(1)
    ctrl.scheduleTextEdit(snapshot(1, 'typed'))
    await ctrl.flushOnBlur()
    expect(persist).toHaveBeenCalledTimes(2)
    ctrl.scheduleTextEdit(snapshot(2, 'typed2'))
    await ctrl.flushBeforeApply()
    expect(persist).toHaveBeenCalledTimes(3)
    ctrl.scheduleTextEdit(snapshot(3, 'typed3'))
    await ctrl.flushBeforeClose()
    expect(persist).toHaveBeenCalledTimes(4)
    await vi.advanceTimersByTimeAsync(1000)
    expect(persist).toHaveBeenCalledTimes(4)
    expect(ctrl.state).toMatchObject({ status: 'persisted', persistedRevision: 4, pending: false })
  })

  it('serializes saves and never loses a newer snapshot queued during a write', async () => {
    vi.useFakeTimers()
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const order: string[] = []
    const persist: AutosavePersistence = async (draft, context) => {
      if (draft.revision !== context.expectedRevision) throw new Error('draft-conflict')
      order.push(String(draft.items[0]?.changes[0]?.value))
      if (order.length === 1) await gate
      return { revision: context.expectedRevision + 1 }
    }
    const ctrl = new DraftAutosaveController({ persist, initialRevision: 0 })
    ctrl.scheduleImmediate(snapshot(0, 'one'))
    ctrl.scheduleImmediate(snapshot(0, 'two'))
    await Promise.resolve()
    release()
    await ctrl.flush()
    expect(order).toEqual(['one', 'two'])
    expect(ctrl.state).toMatchObject({ status: 'persisted', persistedRevision: 2, pending: false })
  })

  it('keeps the failed snapshot pending, preserves the last revision, and retries only explicitly', async () => {
    vi.useFakeTimers()
    let shouldFail = true
    const persist = vi.fn<AutosavePersistence>(async (_draft, context) => {
      if (shouldFail) throw new Error('磁盘不足')
      return { revision: context.expectedRevision + 1 }
    })
    const ctrl = new DraftAutosaveController({ persist, initialRevision: 5 })
    ctrl.scheduleTextEdit(snapshot(5, 'unsaved'))
    await vi.advanceTimersByTimeAsync(500)
    expect(ctrl.state).toMatchObject({ status: 'failed', persistedRevision: 5, pending: true, lastError: '磁盘不足' })
    await vi.advanceTimersByTimeAsync(5000)
    expect(persist).toHaveBeenCalledTimes(1)
    shouldFail = false
    expect(await ctrl.flush('retry')).toBe(true)
    expect(ctrl.state).toMatchObject({ status: 'persisted', persistedRevision: 6, pending: false })
    expect(persist).toHaveBeenCalledTimes(2)
  })
})

describe('P1-B retention policy never silently deletes pending work', () => {
  const now = Date.parse('2026-12-22T00:00:00Z')
  const day = 86_400_000
  it('has the approved configurable defaults', () => {
    expect(DEFAULT_DRAFT_POLICY).toEqual({
      draftHistoryLimit: 20, terminalContentRetentionDays: 7, auditRetentionDays: 30,
      orphanReminderDays: 14, keepOldGenerations: 2,
    })
    expect(resolveDraftPolicy({ draftHistoryLimit: 3 }).draftHistoryLimit).toBe(3)
    expect(() => resolveDraftPolicy({ draftHistoryLimit: 0 })).toThrow('positive integer')
  })
  it('never auto-purges pending, partial, stale or orphaned work at any age', () => {
    const old = { status: 'orphaned' as const, terminalAt: new Date(now - 1000 * day).toISOString(), items: [{ id: 'x' }] } as unknown as Pick<ReviewDraft, 'status' | 'items' | 'terminalAt'>
    expect(hasUnprocessedWork(old)).toBe(true)
    const orphanResult = draftCleanupEligibility(old, now)
    expect(orphanResult.contentPurgeEligible).toBe(false)
    expect(orphanResult.orphanReminderDue).toBe(true)
    expect(orphanResult.reason).toContain('never-auto-delete')
    const pendingOld = { status: 'partially_applied' as const, terminalAt: new Date(now - 1000 * day).toISOString(), items: [{ id: 'x', state: 'pending' }] } as unknown as Pick<ReviewDraft, 'status' | 'items' | 'terminalAt'>
    expect(draftCleanupEligibility(pendingOld, now).contentPurgeEligible).toBe(false)
  })
  it('reminds about an old empty orphan but still never purges it; terminal content becomes eligible after 7 days', () => {
    const orphan = { status: 'orphaned' as const, terminalAt: new Date(now - 14 * day).toISOString(), items: [{ id: 'x', state: 'applied' }] } as unknown as Pick<ReviewDraft, 'status' | 'items' | 'terminalAt'>
    const reminder = draftCleanupEligibility(orphan, now)
    expect(reminder).toMatchObject({ contentPurgeEligible: false, orphanReminderDue: true })
    const terminal = { status: 'fully_resolved' as const, terminalAt: new Date(now - 8 * day).toISOString(), items: [{ id: 'x', state: 'applied' }] } as unknown as Pick<ReviewDraft, 'status' | 'items' | 'terminalAt'>
    expect(draftCleanupEligibility(terminal, now)).toMatchObject({ contentPurgeEligible: true })
    const recent = { ...terminal, terminalAt: new Date(now - 6 * day).toISOString() }
    expect(draftCleanupEligibility(recent, now).contentPurgeEligible).toBe(false)
  })
})
