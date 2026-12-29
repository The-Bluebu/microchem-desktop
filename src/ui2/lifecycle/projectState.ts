/**
 * UI.2 P1-A persistence semantics for the applied project working copy.
 *
 * A draft or task is never an input to these functions. Only an explicit
 * application batch changes the working digest. `saved` is reached solely
 * through a verified read-back proof.
 */

export type PersistenceStatus = 'saved' | 'dirty' | 'saving' | 'save_failed'

export interface SavedGenerationRef {
  generation: number
  coreDigest: string
  companionDigest: string
}

export interface PersistenceState {
  status: PersistenceStatus
  savedGeneration: SavedGenerationRef | null
  /** Digest of the applied work at the last verified save, or null for a new project. */
  persistedDigest: string | null
  workingDigest: string
  lastError?: string
}

export interface ReadbackProof {
  verified: boolean
  readbackCoreDigest: string
  savedGeneration: SavedGenerationRef
}

export class PersistenceTransitionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PersistenceTransitionError'
  }
}

export function createPersistenceState(input: {
  workingDigest: string
  savedGeneration?: SavedGenerationRef | null
}): PersistenceState {
  const saved = input.savedGeneration ?? null
  if (saved) {
    if (saved.coreDigest !== input.workingDigest) {
      throw new PersistenceTransitionError('A saved generation must match the current working digest.')
    }
    return { status: 'saved', savedGeneration: saved, persistedDigest: saved.coreDigest, workingDigest: input.workingDigest }
  }
  return { status: 'dirty', savedGeneration: null, persistedDigest: null, workingDigest: input.workingDigest }
}

/** Called only after an applied project edit, never from draft auto-save. */
export function updateWorkingDigest(state: PersistenceState, digest: string): PersistenceState {
  if (state.status === 'saving') throw new PersistenceTransitionError('Project edits cannot change the working state while a save is being verified.')
  return {
    ...state,
    status: state.persistedDigest !== null && state.persistedDigest === digest ? 'saved' : 'dirty',
    workingDigest: digest,
    lastError: undefined,
  }
}

export function beginSave(state: PersistenceState): { ok: boolean; state: PersistenceState } {
  if (state.status !== 'dirty' && state.status !== 'save_failed') return { ok: false, state }
  return { ok: true, state: { ...state, status: 'saving', lastError: undefined } }
}

/**
 * This is the only transition to `saved`. The read-back digest must prove
 * exactly the working version that was submitted, and the committed pair must
 * carry the same core digest.
 */
export function completeSaveReadback(
  state: PersistenceState,
  proof: ReadbackProof,
): { accepted: boolean; state: PersistenceState } {
  if (state.status !== 'saving') return { accepted: false, state }
  const valid = proof.verified === true &&
    proof.readbackCoreDigest === state.workingDigest &&
    proof.savedGeneration.coreDigest === state.workingDigest
  if (!valid) {
    return {
      accepted: false,
      state: { ...state, status: 'save_failed', lastError: 'readback-mismatch' },
    }
  }
  return {
    accepted: true,
    state: {
      ...state,
      status: 'saved',
      savedGeneration: proof.savedGeneration,
      persistedDigest: state.workingDigest,
      lastError: undefined,
    },
  }
}

export function failSave(state: PersistenceState, message: string): PersistenceState {
  if (state.status !== 'saving') return state
  return { ...state, status: 'save_failed', lastError: message }
}

/** A read-only description for startup/recovery code. It never starts work. */
export function describePersistence(state: PersistenceState): {
  label: '已保存' | '有未保存修改' | '保存中' | '保存失败'
  canEdit: boolean
  canCloseWithoutSave: boolean
} {
  if (state.status === 'saved') return { label: '已保存', canEdit: true, canCloseWithoutSave: true }
  if (state.status === 'saving') return { label: '保存中', canEdit: false, canCloseWithoutSave: false }
  if (state.status === 'save_failed') return { label: '保存失败', canEdit: true, canCloseWithoutSave: false }
  return { label: '有未保存修改', canEdit: true, canCloseWithoutSave: false }
}
