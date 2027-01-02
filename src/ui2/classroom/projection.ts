import {readSpec} from '../../reactions/charts/plots'
import { decodeSceneDocument, encodeSceneDocument, type SceneDocument } from '../../scene/core'
import { classroomSequence, type ClassroomFrame } from './sequence'
import { measurementValidityById } from '../review/p4'
import { revalidateEvidenceRecords } from '../evidence/ledger'
import type { P4Companion, P4TeachingNoteItem } from '../evidence/types'

export interface P5ClassroomMeasurement {
  id: string
  structureId: string
  structureTitle: string
  kind: 'distance' | 'angle' | 'dihedral'
  value: number
  unit: string
  method: string
  modelNature: string
}

export interface P5ClassroomTeachingItem {
  id: string
  title: string
  text: string
  kind: 'note' | 'annotation'
}

export interface P5ClassroomProjection {
  schemaVersion: 1
  projectId: string
  projectTitle: string
  projectRevision: number
  /** Canonical applied working document captured at entry. This never includes P3/P4 preview state. */
  sceneText: string
  structures: Array<{ id: string; title: string; formula?: string; kind: string; sourceLabel: string; visible: boolean }>
  views: number
  reactionClips: number
  experimentClips: number
  validMeasurements: P5ClassroomMeasurement[]
  excludedMeasurements: Array<{ id: string; structureTitle: string; reason: string }>
  unpresentedMeasurements: number
  confirmedTeaching: P5ClassroomTeachingItem[]
  excludedTeachingCount: number
  frames: ClassroomFrame[]
  excludedSteps: number
  canPresent: boolean
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child)
  }
  return value
}

function sourceLabel(origin?: string): string {
  switch (origin) {
    case 'ideal': return '理想教学模型'
    case 'experiment': return '实验结构'
    case 'literature': return '文献结构'
    case 'computed': return '计算模型'
    case 'illustration': return '示意结构'
    case 'user': return '教师创建'
    case 'ai': return 'AI 起草 · 教师已应用'
    default: return '项目内科学结构'
  }
}

function noteIsPresentable(
  note: P4TeachingNoteItem,
  validEvidenceIds: ReadonlySet<string>,
  projectedStructureIds: ReadonlySet<string>,
): boolean {
  if (!note.confirmedAt) return false
  return note.linkedEvidenceIds.every(evidenceId => validEvidenceIds.has(evidenceId)) &&
    note.sourceStructureIds.every(structureId => projectedStructureIds.has(structureId))
}

/**
 * Build the read-only classroom snapshot from the applied project state.
 * The caller must pass `sceneText` from the UI2 working copy, never a P3/P4 preview.
 */
export function createP5ClassroomProjection(sceneText: string, companion: P4Companion): P5ClassroomProjection {
  const document = decodeSceneDocument(sceneText)
  const canonicalText = encodeSceneDocument(document)
  const currentEvidence = measurementValidityById(companion, document)
  const originalValid = new Set(companion.layers.evidence.records.filter(r => r.validity.state === 'valid').map(r => r.evidenceId))
  const eligible = revalidateEvidenceRecords(companion.layers.evidence.records, document)
    .filter(record => originalValid.has(record.evidenceId) && !record.legacyIncomplete && record.review.state === 'applied' && record.validity.state === 'valid' &&
      record.projectRef.projectId === document.id && companion.projectId === document.id)
  const validEvidenceIds = new Set(eligible.map(record => record.evidenceId))

  const groups = new Map(document.groups.map(group => [group.id, group]))
  const isStructureVisible = (structureId: string) => {
    const structure = document.structures.find(item => item.id === structureId)
    if (!structure?.visible) return false
    let group = structure.groupId ? groups.get(structure.groupId) : undefined
    const visited = new Set<string>()
    while (group) {
      if (!group.visible || visited.has(group.id)) return false
      visited.add(group.id)
      group = group.parentId ? groups.get(group.parentId) : undefined
    }
    return true
  }
  const structures = document.structures.map(structure => ({
    id: structure.id,
    title: structure.title,
    ...(structure.snapshot?.formula ? { formula: structure.snapshot.formula } : {}),
    kind: structure.kind,
    sourceLabel: sourceLabel(structure.provenance?.origin),
    visible: isStructureVisible(structure.id),
  }))
  const validMeasurements: P5ClassroomMeasurement[] = []
  const excludedMeasurements: P5ClassroomProjection['excludedMeasurements'] = []
  const { frames, skipped } = classroomSequence(document, eligible, isStructureVisible)
  const projectedStructureIds = new Set(frames.length ? [] : document.views
    .map(view => view.structureId)
    .filter(structureId => isStructureVisible(structureId)))
  for (const frame of frames) if (frame.kind === 'objects')
    for (const id of frame.step.visibleStructureIds) projectedStructureIds.add(id)
  let unpresentedMeasurements = 0
  for (const measurement of document.measurements) {
    const structure = document.structures.find(item => item.id === measurement.structureId)
    const record = currentEvidence[measurement.id]
    const valid = Boolean(
      record && validEvidenceIds.has(record.evidenceId) && !record.legacyIncomplete && record.review.state === 'applied' && record.validity.state === 'valid' &&
      Number.isFinite(record.value) && record.value === measurement.value && record.unit === measurement.unit,
    )
    if (!valid || !record) {
      excludedMeasurements.push({
        id: measurement.id,
        structureTitle: structure?.title ?? '未知结构',
        reason: record?.legacyIncomplete ? '旧测量缺少完整科学证据账本' : record?.validity.reasons[0] ?? '缺少已审核且有效的科学证据',
      })
      continue
    }
    if (!projectedStructureIds.has(measurement.structureId)) {
      unpresentedMeasurements += 1
      continue
    }
    validMeasurements.push({
      id: measurement.id,
      structureId: measurement.structureId,
      structureTitle: structure?.title ?? '当前结构',
      kind: measurement.kind,
      value: measurement.value,
      unit: measurement.unit,
      method: measurement.method,
      modelNature: record.modelNature.label,
    })
  }

  const teaching = [...companion.layers.teaching.notes, ...companion.layers.teaching.annotations]
  const confirmedTeaching = teaching.filter(note => companion.projectId === document.id && noteIsPresentable(note, validEvidenceIds, projectedStructureIds)).map(note => ({
    id: note.id, title: note.title, text: note.text, kind: note.kind,
  }))
  const excludedTeachingCount = teaching.length - confirmedTeaching.length
  const hasVisibleStructures = projectedStructureIds.size > 0
  const hasSequence = frames.length > 0 || skipped > 0
  const reactionClips = hasSequence ? frames.filter(f => f.kind === 'reaction').length : document.reactionClips?.length ?? 0
  const experimentClips = hasSequence ? frames.filter(f => f.kind === 'experiment').length : document.experimentClips?.length ?? 0
  const canPresent = !!readSpec(document.notes) || frames.length > 0 || hasVisibleStructures || reactionClips > 0 || experimentClips > 0 ||
    validMeasurements.length > 0 || confirmedTeaching.length > 0

  return deepFreeze({
    schemaVersion: 1 as const,
    projectId: document.id,
    projectTitle: document.title,
    projectRevision: document.revision,
    sceneText: canonicalText,
    structures,
    views: frames.length ? Math.max(0, ...frames.map(f => f.kind === 'objects' ? f.step.viewAssignments.length : 0)) : document.views.length,
    reactionClips, experimentClips,
    validMeasurements,
    excludedMeasurements,
    unpresentedMeasurements,
    confirmedTeaching,
    excludedTeachingCount,
    frames, excludedSteps: skipped,
    canPresent,
  })
}

export function validMeasurementIds(projection: P5ClassroomProjection): string[] {
  return projection.validMeasurements.map(measurement => measurement.id)
}

export function classroomProjectionSummary(projection: P5ClassroomProjection) {
  return {
    structures: projection.frames.length ? new Set(projection.frames.flatMap(f => f.kind === 'objects' ? f.step.visibleStructureIds : [])).size :
      projection.structures.filter(structure => structure.visible).length,
    views: projection.views,
    measurements: projection.validMeasurements.length,
    excludedMeasurements: projection.excludedMeasurements.length,
    unpresentedMeasurements: projection.unpresentedMeasurements,
    teaching: projection.confirmedTeaching.length,
    excludedTeaching: projection.excludedTeachingCount,
    reactionClips: projection.reactionClips,
    experimentClips: projection.experimentClips,
  }
}

export type { SceneDocument }
