import type { ReviewDraft } from '../review-model/application'

export interface Ui2RecentProject {
  title: string
  projectId: string
  scopeId?: string | null
  revision: number
  lastOpenedAt: string
  available: boolean
}

export interface Ui2P1RecoveryEvent {
  status: string
  readOnly: boolean
}

export interface Ui2P1ProjectResult {
  coverSaved?: boolean
  inLibrary?: boolean
  handle: string | null
  state: string
  coreText: string | null
  coreDigest: string | null
  projectId: string | null
  revision: number | null
  title: string | null
  lineageId: string | null
  scopeId?: string | null
  companion: unknown
  reason: string | null
  readOnly: boolean
  writable: boolean
  forkable: boolean
  recovery: Ui2P1RecoveryEvent[]
}

export interface Ui2DraftReaderResult {
  snapshot: ReviewDraft & { editor?: { sceneText?: string; title?: string } }
  revision: number
  recovered: boolean
  warning?: string
}

export interface Ui2P2Bridge {
  library?(op: string, id?: string, value?: string | boolean): Promise<unknown>
  status(): Promise<{ enabled: boolean; protocolVersion: number; policy: Record<string, number> | null }>
  openProject(): Promise<Ui2P1ProjectResult | null>
  createProject(coreText: string, options?: { thumbnail?: string; companion?: unknown }): Promise<(Ui2P1ProjectResult & { generation: number; readbackVerified: boolean }) | null>
  openRecentProject(index: number): Promise<Ui2P1ProjectResult | null>
  listRecentProjects(): Promise<{ projects: Ui2RecentProject[] }>
  saveProject(handle: string, coreText: string, options?: { thumbnail?: string; companion?: unknown; expectedBaseDigest?: string }): Promise<{ coverSaved?: boolean; inLibrary?: boolean; generation: number; readbackVerified: boolean; coreDigest: string; lineageId: string; scopeId?: string; companionDigest: string }>
  closeProject(handle: string): Promise<boolean>
  forkCopiedProject(handle: string): Promise<{ lineageId: string; scopeId?: string; writable: boolean; state: string; revision: number; coreDigest: string }>
  saveProjectAs(handle: string, working?: {coreText?:string; companion?:unknown}): Promise<({ handle: string; inLibrary?:boolean } & { generation: number; readbackVerified: boolean; coreDigest: string; lineageId: string; scopeId?: string }) | null>
  readDraft(draftId: string, revision?: number): Promise<Ui2DraftReaderResult | null>
  saveDraft(snapshot: ReviewDraft, expectedRevision: number): Promise<{ revision: number; snapshot: ReviewDraft }>
  listDrafts(projectId?: string): Promise<Array<Record<string, unknown>>>
  restoreDraftRevision(draftId: string, revision: number): Promise<{ revision: number }>
  recoverDraftHead(draftId: string): Promise<Ui2DraftReaderResult | null>
  pruneDraftHistory(draftId: string, keep?: number): Promise<{ removed: number[] }>
  unsavedChats?(): Promise<{ projectId: string; scopeId: string; updatedAt: string }[]>
  chatPage?(projectId: string, scopeId: string, before?: string): Promise<import('../orchestration/conversation').ChatPage>
  listTasks(projectId?: string): Promise<Array<Record<string, unknown>>>
  readTask(taskId: string): Promise<Record<string, unknown> | null>
  saveTask(task: Record<string, unknown>, expectedRevision: number): Promise<Record<string, unknown>>
  recoverTasksAfterRestart(): Promise<{ interrupted: string[]; automaticActions: unknown[] }>
  acquireExecution?(scopeId: string, ownerId: string, taskId?: string): Promise<{ acquired: boolean; scopeId?: string; ownerId?: string; taskId?: string; reason?: string }>
  releaseExecution?(scopeId: string, ownerId: string): Promise<{ released: boolean; scopeId?: string }>
  executionStatus?(scopeId: string): Promise<{ active: boolean; ownerId?: string; taskId?: string; updatedAt?: number; scopeId?: string }>
}

declare global {
  interface Window {
    microchemUi2P1?: Ui2P2Bridge
  }
}

export function ui2P1Bridge(): Ui2P2Bridge | undefined {
  return typeof window === 'undefined' ? undefined : window.microchemUi2P1
}
