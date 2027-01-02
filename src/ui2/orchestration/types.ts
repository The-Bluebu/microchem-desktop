import type { TaskStatus } from '../lifecycle/taskMachine'
import type { SceneDocument } from '../../scene/core'
import type { DraftArtifact, DraftPresentation, EvidenceItem, P3ToolName } from '../draft-sandbox/types'
import type { ReviewItem } from '../review-model/application'

export type PlanNodeStatus = 'pending' | 'running' | 'done' | 'failed' | 'blocked' | 'skipped'

export interface P3PlanNode {
  id: string
  title: string
  tool: P3ToolName
  dependsOn: string[]
  input: Record<string, unknown>
  status: PlanNodeStatus
  attempts: number
  idempotencyKey: string
  output?: Record<string, unknown>
  evidence?: EvidenceItem[]
  error?: string
  errorCode?: string
  summary?: string
  startedAt?: string
  completedAt?: string
}

export interface P3Attempt {
  attemptId: string
  kind: 'model' | 'tool'
  nodeId?: string
  tool?: P3ToolName
  modelTurn?: number
  status: 'running' | 'succeeded' | 'failed' | 'cancelled' | 'uncertain' | 'waiting_teacher'
  startedAt: string
  completedAt?: string
  errorCode?: string
  error?: string
  usage?: number | null
  outputDigest?: string
  modelRequestId?: string
  idempotencyKey?: string
}

export interface P3PendingQuestion {
  kind: 'ambiguity' | 'permission' | 'unsupported' | 'model-unavailable' | 'other'
  question: string
  options?: string[]
  nodeId?: string
}

export interface P3Execution {
  threadId?: string
  plotMemory?: Partial<Record<'orbital'|'solution'|'rates',unknown>>
  version: 1
  taskId: string
  goal: string
  projectId: string
  scopeId: string
  lineageId?: string | null
  draftId: string
  baseWorkingRevision: number
  baseWorkingDigest?: string
  parentTaskId?: string
  planVersion: number
  plan: P3PlanNode[]
  attempts: P3Attempt[]
  completedNodeIds: string[]
  modelTurns: number
  toolCalls: number
  startedAt: string
  finishedAt?: string
  resultMessage?: string
  resultSummary?: string
  clarifications?: { question: string; answer: string }[]
  pendingQuestion?: P3PendingQuestion
  lastError?: { code: string; message: string }
  reviewDecision?: 'accepted_science' | 'rejected' | null
  acceptedAt?: string
  closedAt?: string
  artifacts?: DraftArtifact[]
  presentation?: DraftPresentation
}

export interface P3TaskRecord {
  taskId: string
  projectId: string
  scopeId: string
  lineageId?: string | null
  goal: string
  status: TaskStatus
  draftId: string
  revision?: number
  updatedAt?: string
  execution?: P3Execution
}

export interface P3DraftEnvelope {
  draftId: string
  taskId: string
  projectId: string
  scopeId: string
  revision: number
  status: 'building' | 'awaiting_review' | 'partially_applied' | 'fully_resolved' | 'abandoned' | 'stale' | 'orphaned' | 'archived'
  baseWorkingVersion: number
  items: ReviewItem[]
  updatedAt?: string
  editor: {
    sceneText: string
    title: string
    goal: string
  }
  presentation: DraftPresentation
  artifacts: DraftArtifact[]
  p3: {
    taskId: string
    scopeId: string
    lineageId?: string | null
    baseWorkingRevision: number
    evidence: EvidenceItem[]
  }
}

export interface P3Preview {
  taskId: string
  draftId: string
  draftRevision: number
  sceneText: string
  document: SceneDocument
  presentation: DraftPresentation
  artifacts: DraftArtifact[]
  items: ReviewItem[]
  pendingReview: boolean
  reviewAccess: 'preview_only' | 'open_for_review' | 'closed'
  status: TaskStatus
}

export interface P3Snapshot {
  task: P3TaskRecord | null
  preview: P3Preview | null
  running: boolean
  thoughts: string[]
}

export interface P3Limits {
  maxModelCalls: number
  maxToolCalls: number
  maxNodeAttempts: number
  maxNodes: number
  maxWallMs: number
  maxInputChars?: number
}

export const P3_DEFAULT_LIMITS: P3Limits = Object.freeze({
  maxModelCalls: 14, maxToolCalls: 12, maxNodeAttempts: 2, maxNodes: 12, maxWallMs: 120_000,
})
