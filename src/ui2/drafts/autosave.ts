/**
 * UI.2 P1-B debounced draft auto-save coordinator.
 *
 * This only talks to a draft persistence adapter. It never receives project
 * save functions, so draft auto-save cannot mark the project dirty or saved.
 * There is no auto-retry after a failure; callers retry explicitly.
 */

import { DEFAULT_EDIT_DEBOUNCE_MS, type DraftPolicy } from './policy'
import type { ReviewDraft } from '../review-model/application'

export type AutosaveStatus = 'idle' | 'pending' | 'saving' | 'persisted' | 'failed'
export type AutosaveReason = 'immediate' | 'edit-debounce' | 'blur' | 'before-apply' | 'close' | 'retry'

export interface DraftAutosaveState {
  status: AutosaveStatus
  persistedRevision: number
  pending: boolean
  lastError?: string
  lastReason?: AutosaveReason
}

export interface AutosavePersistence {
  (snapshot: ReviewDraft, context: { expectedRevision: number; reason: AutosaveReason }): Promise<{ revision: number }>
}

export class DraftAutosaveController {
  private latest: ReviewDraft | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private active: Promise<boolean> | undefined
  private status: AutosaveStatus = 'idle'
  private persistedRevision: number
  private lastError: string | undefined
  private lastReason: AutosaveReason | undefined
  private readonly persist: AutosavePersistence
  private readonly debounceMs: number
  private readonly onChange?: (state: DraftAutosaveState) => void

  constructor(options: {
    persist: AutosavePersistence
    initialRevision?: number
    debounceMs?: number
    onChange?: (state: DraftAutosaveState) => void
  }) {
    this.persist = options.persist
    this.persistedRevision = options.initialRevision ?? 0
    this.debounceMs = options.debounceMs ?? DEFAULT_EDIT_DEBOUNCE_MS
    this.onChange = options.onChange
    if (!Number.isFinite(this.debounceMs) || this.debounceMs < 0) throw new Error('debounceMs must be non-negative.')
  }

  get state(): DraftAutosaveState {
    return {
      status: this.status,
      persistedRevision: this.persistedRevision,
      pending: this.latest !== undefined,
      ...(this.lastError ? { lastError: this.lastError } : {}),
      ...(this.lastReason ? { lastReason: this.lastReason } : {}),
    }
  }

  private emit(): void { this.onChange?.(this.state) }

  private cancelTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
  }

  /** Immediate checkpoint for a completed structural/AI step. */
  scheduleImmediate(snapshot: ReviewDraft): void {
    this.latest = snapshot
    this.status = 'pending'
    this.lastError = undefined
    this.lastReason = 'immediate'
    this.cancelTimer()
    this.emit()
    void this.flush('immediate')
  }

  /** Teacher text edits are debounced; every new edit resets the 500 ms window. */
  scheduleTextEdit(snapshot: ReviewDraft): void {
    this.latest = snapshot
    this.status = 'pending'
    this.lastError = undefined
    this.lastReason = 'edit-debounce'
    this.cancelTimer()
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.flush('edit-debounce')
    }, this.debounceMs)
    this.emit()
  }

  flushOnBlur(): Promise<boolean> { return this.flush('blur') }
  flushBeforeApply(): Promise<boolean> { return this.flush('before-apply') }
  flushBeforeClose(): Promise<boolean> { return this.flush('close') }

  /**
   * Flush the newest queued snapshot. A failure keeps that snapshot pending
   * and returns false; no timer is re-armed until the caller explicitly retries.
   */
  async flush(reason: AutosaveReason = 'retry'): Promise<boolean> {
    this.cancelTimer()
    if (this.active) return this.active
    const run = (async (): Promise<boolean> => {
      let ok = true
      while (this.latest) {
        const snapshot = this.latest
        this.status = 'saving'
        this.lastReason = reason
        this.emit()
        try {
          // The live draft snapshot may still carry the revision from when the
          // edit was queued. Bind it to our last verified HEAD before calling the
          // real ledger, whose contract requires snapshot.revision === HEAD.
          const result = await this.persist({ ...snapshot, revision: this.persistedRevision }, { expectedRevision: this.persistedRevision, reason })
          if (!Number.isInteger(result.revision) || result.revision <= this.persistedRevision) {
            throw new Error('Draft persistence did not advance the revision.')
          }
          this.persistedRevision = result.revision
          if (this.latest === snapshot) this.latest = undefined
          this.status = this.latest ? 'pending' : 'persisted'
          this.lastError = undefined
        } catch (error) {
          ok = false
          this.status = 'failed'
          this.lastError = error instanceof Error ? error.message : String(error)
          this.emit()
          break
        }
        this.emit()
      }
      return ok
    })()
    this.active = run.finally(() => { this.active = undefined })
    return this.active
  }

  /** Cancel an armed debounce timer without claiming the queued change was saved. */
  dispose(): void {
    this.cancelTimer()
  }
}

export function createDraftAutosave(
  persist: AutosavePersistence,
  options: { initialRevision?: number; policy?: Pick<DraftPolicy, 'draftHistoryLimit'>; onChange?: (state: DraftAutosaveState) => void } = {},
): DraftAutosaveController {
  return new DraftAutosaveController({ persist, initialRevision: options.initialRevision, onChange: options.onChange })
}
