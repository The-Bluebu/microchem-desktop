import type { SceneDocument, SceneExperimentClip, SceneMeasurement, SceneProvenance, SceneReactionClip, SceneView, StructureInstance } from '../../scene/core'
import type { ReviewItemType, ReviewItemState, DraftStatus, DraftChange } from '../review-model/application'

export const P4_EVIDENCE_SCHEMA_VERSION = 1 as const
export const P4_COMPANION_LAYER_VERSION = 1 as const

export type P4ResultKind = 'measurement.angle' | 'measurement.distance' | 'measurement.dihedral'
  | 'structure.reference' | 'reaction.playback' | 'experiment.prepare' | 'experiment.run'
export type P4ValidityState = 'valid' | 'invalidated' | 'recalculating' | 'error' | 'uncomputed'
export type P4ReviewState = 'pending_teacher' | 'applied' | 'rejected' | 'superseded'
export type P4ModelOrigin = 'ideal' | 'experiment' | 'literature' | 'computed' | 'illustration' | 'user' | 'ai' | 'unknown'

export type P4Json = string | number | boolean | null | P4Json[] | { [key: string]: P4Json }
export interface P4JsonObject { [key: string]: P4Json }

export interface P4ResourceRef {
  resourceId: string
  resourceVersion: string
  displayName: string
  modelNature: P4ModelOrigin
  citation?: string
  url?: string
  license?: string
  limitations: string[]
}

export interface P4ScientificObject {
  objectId: string
  kind: string
  instanceRevision: number
  sourceId: string
  sourceRevision: string
  objectFingerprint: string
}

export interface P4EvidenceMethod {
  id: string
  label: string
  version: string
  implementation?: string
  parameters?: P4JsonObject
  pointOrder?: string[]
}

export interface P4EvidenceValidity {
  state: P4ValidityState
  reasons: string[]
  checkedAt?: string
  checkedAgainst?: { objectIds?: string[]; documentDigest?: string; measurementId?: string }
}

export interface P4EvidenceReview {
  state: P4ReviewState
  actor?: 'teacher' | 'system' | 'legacy'
  at?: string
  batchId?: string
}

export interface P4MeasurementInputSnapshot {
  kind: SceneMeasurement['kind']
  structureId: string
  structureRevision: number
  structureSourceId: string
  structureSourceRevision: string
  pointIds: string[]
  coordinates: SceneMeasurement['coordinates']
  coordinateMode: SceneMeasurement['coordinateMode']
  unit: SceneMeasurement['unit']
  methodLabel: string
  periodic: boolean
  supercell?: [number, number, number]
  pointLabels?: string[]
  viewId?: string
}

export interface EvidenceRecord {
  evidenceSchemaVersion: typeof P4_EVIDENCE_SCHEMA_VERSION
  evidenceId: string
  supersedes?: string
  derivedFrom: string[]
  resultKind: P4ResultKind
  targetId: string
  projectRef: { projectId: string; baseRevision?: number; scope: 'draft' | 'working' | 'project' }
  resources: P4ResourceRef[]
  scientificObjects: P4ScientificObject[]
  participants: string[]
  coordinateMode?: string
  method: P4EvidenceMethod
  engine?: { id: string; version: string }
  value?: number
  result?: P4Json
  unit?: string
  displayPrecision?: number
  modelNature: { origin: P4ModelOrigin; label: string; limitations?: string[] }
  source: { resourceIds: string[]; citation?: string; url?: string; license?: string; limitations: string[] }
  calculatedAt: string
  appliedAt?: string
  invalidatedAt?: string
  inputFingerprint: string
  validity: P4EvidenceValidity
  review: P4EvidenceReview
  appliedBatchId?: string
  previousValue?: number
  invalidatedReason?: string
  legacyIncomplete?: boolean
  inputSnapshot?: P4JsonObject | P4MeasurementInputSnapshot
}

export interface P4TeachingNoteItem {
  id: string
  kind: 'note' | 'annotation'
  title: string
  text: string
  origin: 'ai' | 'teacher-edited'
  revision: number
  linkedEvidenceIds: string[]
  sourceStructureIds: string[]
  position?: [number, number, number]
  measurementId?: string
  createdAt?: string
  confirmedAt?: string
}

export interface P4ApplicationBatch {
  batchId: string
  draftId: string
  taskId: string
  projectId: string
  scopeId: string
  itemIds: string[]
  itemTypes: ReviewItemType[]
  createdAt: string
  baseWorkingDigest: string
  appliedWorkingDigest: string
  appliedRevision: number
  status: 'applied' | 'undone'
  undoneAt?: string
  /** Stored for a guarded in-session undo; omitted from committed companion summaries after save. */
  previousDocument?: SceneDocument
  previousLabels?: { left?: boolean; right?: boolean }
  evidenceAddedIds?: string[]
  previousEvidence?: Record<string, EvidenceRecord | null>
  teachingAddedIds?: string[]
  evidenceTimestamps?: Record<string, string>
}

export interface P4TeachingLayer {
  schemaVersion: 1
  notes: P4TeachingNoteItem[]
  annotations: P4TeachingNoteItem[]
  presentation: { labels: { left?: boolean; right?: boolean }; cameraActionIds?: string[] }
  confirmedAt?: string
}
export interface P4EvidenceLayer { schemaVersion: 1; records: EvidenceRecord[] }
export interface P4ReviewLayer { schemaVersion: 1; batches: P4ApplicationBatch[] }
export interface P4Companion {
  format: 'microchem.ui2.companion'
  schemaVersion: 1
  projectId: string
  layers: { teaching: P4TeachingLayer; evidence: P4EvidenceLayer; review: P4ReviewLayer }
}

export type P4ReviewCategory = 'structure' | 'view' | 'measurement' | 'teaching'

export interface P4ReviewItem {
  id: string
  taskId: string
  tool: string
  nodeId: string
  category: P4ReviewCategory
  type: ReviewItemType
  state: ReviewItemState
  title: string
  summary: string
  detail?: string
  objectKind?: 'molecule' | 'crystal' | 'reaction' | 'experiment' | 'resource'
  dependsOn: string[]
  changes: P4Change[]
  evidenceIds: string[]
  linkedEvidenceIds?: string[]
  linkedItemIds?: string[]
  blockedReason?: string
  /** Identity ambiguity is a meaningful science gate, not a routine approval prompt. */
  automaticApplyBlockedReason?: string
  targetIds?: string[]
  teaching?: P4TeachingNoteItem
  appliedBatchId?: string
  appliedAt?: string
  rejectedAt?: string
  source?: string
  nodeCompletedAt?: string
}

/** P4 changes can address core arrays not represented in P1's older ProjectContent helper. */
export type P4Collection = DraftChange['collection'] | 'steps' | 'reactionClips' | 'experimentClips' | 'annotations' | 'notes' | 'presentation' | 'document'
export interface P4Change extends Omit<DraftChange, 'collection'> { collection: P4Collection; value?: unknown; replaceExisting?: boolean }

export interface P4ReviewDraft {
  draftId: string
  taskId: string
  projectId: string
  scopeId: string
  revision: number
  status: DraftStatus
  baseWorkingVersion: number
  baseWorkingDigest: string
  items: P4ReviewItem[]
  evidence: EvidenceRecord[]
  createdAt: string
  updatedAt?: string
  p4Review?: {
    schemaVersion: 1
    taskId: string
    scopeId: string
    baseWorkingDigest: string
    baseWorkingRevision: number
    derivedFromP3?: boolean
    teachingDirty?: boolean
  }
  editor?: { sceneText?: string; title?: string; goal?: string }
}

export interface P4CompanionInspection {
  companion: P4Companion
  existed: boolean
  legacyIncomplete: boolean
  warning?: string
}

/** Canvas hand-off from the P4 review surface to the workspace shell. */
export interface P4CanvasState {
  sceneText: string
  labels: { left?: boolean; right?: boolean }
  previewActive: boolean
  token: string
  pendingCount: number
  selectedCount: number
  taskId?: string
  mode: 'review-preview' | 'review-working'
  cameraActions?: Array<{ id: string; taskId?: string; viewId: string; action: 'fit' | 'front' | 'top' | 'side' | 'isometric' | 'rotate-left' | 'rotate-right' | 'zoom-in' | 'zoom-out'; persist?: boolean }>
}

export type { DraftChange, ReviewItemState, ReviewItemType, DraftStatus }
export type { SceneDocument, SceneExperimentClip, SceneMeasurement, SceneProvenance, SceneReactionClip, SceneView, StructureInstance }
