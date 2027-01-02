import type { z } from 'zod'
import type { ReviewItem } from '../review-model/application'

export type JsonPrimitive = string | number | boolean | null
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue }
export type JsonObject = { [key: string]: JsonValue }

export interface DraftPresentation {
  lessonFocus?: string
  labels: { left?: boolean; right?: boolean }
  playbackReactionId?: string | null
  playbackReactionClipId?: string | null
  secondaryPlaybackReactionId?: string | null
  secondaryPlaybackReactionClipId?: string | null
  experimentClipId?: string | null
  experimentModelId?: string | null
  cameraActions?: Array<{ id: string; taskId?: string; viewId: string; action: 'fit' | 'front' | 'top' | 'side' | 'isometric' | 'rotate-left' | 'rotate-right' | 'zoom-in' | 'zoom-out'; persist?: boolean }>
}

export interface EvidenceItem {
  id: string
  kind: 'resource' | 'measurement' | 'reaction' | 'experiment' | 'note' | 'view'
  title: string
  summary: string
  data: JsonValue
}

export interface DraftArtifact {
  id: string
  nodeId: string
  tool: string
  kind: EvidenceItem['kind']
  title: string
  summary: string
  evidence: EvidenceItem[]
}

export type P3ToolName =
  | 'resource.search'
  | 'scene.add_structure'
  | 'molecule.create_from_structure'
  | 'molecule.create_from_pubchem'
  | 'molecule.edit_structure'
  | 'measurement.angle'
  | 'measurement.distance'
  | 'measurement.dihedral'
  | 'chart.plot'
  | 'view.update'
  | 'annotation.add'
  | 'lesson.search' | 'lesson.read' | 'lesson.open' | 'lesson.compose' | 'lesson.revise'
  | 'teaching.explain'
  | 'reaction.find'
  | 'reaction.play'
  | 'reaction.compare'
  | 'reaction.control'
  | 'reaction.status'
  | 'experiment.catalog'
  | 'experiment.inspect'
  | 'experiment.open'
  | 'experiment.prepare'
  | 'experiment.run'
  | 'experiment.control'
  | 'experiment.compare'

export const P3_TOOL_NAMES: readonly P3ToolName[] = [
  'resource.search', 'scene.add_structure', 'molecule.create_from_structure', 'molecule.create_from_pubchem', 'molecule.edit_structure',
  'measurement.angle', 'measurement.distance', 'measurement.dihedral',
  'lesson.search', 'lesson.read', 'lesson.open', 'lesson.compose', 'lesson.revise',
  'chart.plot', 'view.update', 'annotation.add', 'teaching.explain', 'reaction.find', 'reaction.play', 'reaction.compare', 'reaction.control', 'reaction.status',
  'experiment.catalog', 'experiment.inspect', 'experiment.open', 'experiment.prepare', 'experiment.run', 'experiment.control', 'experiment.compare',
]

export type P3ToolErrorCode = 'invalid-argument' | 'not-found' | 'ambiguous' | 'unsupported' | 'permission' | 'unavailable'

export class P3ToolError extends Error {
  constructor(readonly code: P3ToolErrorCode, message: string, readonly candidates?: string[]) {
    super(message)
    this.name = 'P3ToolError'
  }
}

// Raised only before a new animation has been created or sent to the player.
export class EquationInputError extends P3ToolError {
  constructor(reason: string) { super('invalid-argument', reason) }
}

export interface P3ToolContext {
  teacherGoal?: string
  taskId: string
  nodeId: string
  scopeId: string
  projectId: string
  signal: AbortSignal
}

export interface P3ToolOutcome {
  tool: P3ToolName
  title: string
  summary: string
  output: JsonObject
  evidence: EvidenceItem[]
  reviewItems: ReviewItem[]
  artifact?: DraftArtifact
  /** Omitted when the tool is read-only (search / find / resource inspection). */
  document?: import('../../scene/core').SceneDocument
  presentation?: DraftPresentation
}

export interface P3ToolDefinition {
  name: P3ToolName
  title: string
  description: string
  /** Exact model-facing argument and result paths for safe, typed orchestration. */
  modelGuide: string
  /** Zod schema used to strictly validate model-supplied arguments. */
  schema: z.ZodType<Record<string, unknown>>
}
