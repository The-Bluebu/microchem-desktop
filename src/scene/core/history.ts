import {
  encodeSceneDocument, parseSceneDocument, SceneError,
  type SceneCommandValues, type SceneDocument,
} from './document'

type StructureChanges = Partial<Pick<SceneCommandValues['structure'], 'title' | 'visible' | 'groupId'>>

export type SceneCommand =
  | { type: 'scene.rename'; title: string }
  | { type: 'comparison.setSynchronization'; synchronized: boolean }
  | { type: 'structure.add'; structure: SceneCommandValues['structure'] }
  | { type: 'structure.replace'; structure: SceneCommandValues['structure'] }
  | { type: 'structure.update'; id: string; changes: StructureChanges }
  | { type: 'structure.remove'; id: string }
  | { type: 'group.upsert'; group: SceneCommandValues['group'] }
  | { type: 'group.remove'; id: string }
  | { type: 'view.set'; view: SceneCommandValues['view'] }
  | { type: 'view.remove'; id: string }
  | { type: 'annotation.upsert'; annotation: SceneCommandValues['annotation'] }
  | { type: 'annotation.remove'; id: string }
  | { type: 'measurement.upsert'; measurement: SceneCommandValues['measurement'] }
  | { type: 'measurement.remove'; id: string }
  | { type: 'step.upsert'; step: SceneCommandValues['step'] }
  | { type: 'step.remove'; id: string }
  | { type: 'step.reorder'; ids: readonly string[] }
  | { type: 'note.upsert'; note: SceneCommandValues['note'] }
  | { type: 'note.remove'; id: string }
  | { type: 'reaction.upsert'; clip: SceneCommandValues['reaction'] }
  | { type: 'reaction.remove'; id: string }
  | { type: 'experiment.upsert'; clip: SceneCommandValues['experiment'] }
  | { type: 'experiment.remove'; id: string }

type SceneDraft = Omit<SceneDocument, 'structures' | 'groups' | 'views' | 'annotations' | 'measurements' | 'steps' | 'notes'> & {
  structures: SceneCommandValues['structure'][]
  groups: SceneCommandValues['group'][]
  views: SceneCommandValues['view'][]
  annotations: SceneCommandValues['annotation'][]
  measurements: SceneCommandValues['measurement'][]
  steps: SceneCommandValues['step'][]
  notes: SceneCommandValues['note'][]
}

export type SceneHistory = Readonly<{
  document: SceneDocument
  past: readonly SceneDocument[]
  future: readonly SceneDocument[]
}>

const MAX_HISTORY_STEPS = 24
const MAX_HISTORY_BYTES = 16 * 1024 * 1024
const sceneBytes = (document: SceneDocument) => new TextEncoder().encode(JSON.stringify(document)).length

function appendSnapshot(snapshots: readonly SceneDocument[], document: SceneDocument) {
  const result = [...snapshots.slice(-(MAX_HISTORY_STEPS - 1)), document]
  let used = 0
  for (let index = result.length - 1; index >= 0; index -= 1) {
    const snapshot = result[index]
    if (!snapshot) continue
    used += sceneBytes(snapshot)
    if (used > MAX_HISTORY_BYTES) return result.slice(index + 1)
  }
  return result
}

function replaceById<Value extends { id: string }>(items: Value[], value: Value): Value[] {
  const index = items.findIndex((item) => item.id === value.id)
  if (index === -1) return [...items, value]
  const result = [...items]
  result[index] = value
  return result
}

function removeById<Value extends { id: string }>(items: Value[], id: string): Value[] {
  return items.filter((item) => item.id !== id)
}

function removeViews(scene: SceneDraft, ids: Set<string>) {
  scene.views = scene.views.filter((view) => !ids.has(view.id))
  scene.steps = scene.steps.map((step) => ({
    ...step,
    cameras: step.cameras?.filter((camera) => !ids.has(camera.viewId)),
    viewAssignments: step.viewAssignments?.filter((view) => !ids.has(view.viewId)),
  }))
}

function removeAnnotations(scene: SceneDraft, ids: Set<string>) {
  scene.annotations = scene.annotations.filter((annotation) => !ids.has(annotation.id))
  scene.steps = scene.steps.map((step) => ({
    ...step,
    annotationIds: step.annotationIds?.filter((id) => !ids.has(id)),
  }))
}

function removeMeasurements(scene: SceneDraft, ids: Set<string>) {
  scene.measurements = scene.measurements.filter((measurement) => !ids.has(measurement.id))
  // Keep annotation text when only its measurement is removed.
  scene.annotations = scene.annotations.map((annotation) =>
    annotation.measurementId && ids.has(annotation.measurementId)
      ? { ...annotation, measurementId: undefined }
      : annotation,
  )
}

function removeStructure(scene: SceneDraft, id: string) {
  const removedMeasurements = new Set(
    scene.measurements.filter((item) => item.structureId === id).map((item) => item.id),
  )
  removeViews(scene, new Set(scene.views.filter((view) => view.structureId === id).map((view) => view.id)))
  removeAnnotations(scene, new Set(scene.annotations.filter((item) => item.structureId === id).map((item) => item.id)))
  removeMeasurements(scene, removedMeasurements)
  scene.structures = removeById(scene.structures, id)
  scene.steps = scene.steps.map((step) => ({
    ...step,
    visibleStructureIds: step.visibleStructureIds?.filter((structureId) => structureId !== id),
    viewAssignments: step.viewAssignments?.filter((view) => view.structureId !== id),
  }))
}

function applyCommand(scene: SceneDraft, command: SceneCommand) {
  switch (command.type) {
    case 'scene.rename':
      scene.title = command.title
      break
    case 'comparison.setSynchronization':
      scene.synchronizeViews = command.synchronized
      break
    case 'structure.add':
      if (scene.structures.some((item) => item.id === command.structure.id)) {
        throw new SceneError('conflict', '工程中已有同 ID 的结构。')
      }
      scene.structures = [...scene.structures, command.structure]
      break
    case 'structure.replace': {
      if (!scene.structures.some((item) => item.id === command.structure.id)) {
        throw new SceneError('reference', '要替换的结构已不存在。')
      }
      scene.structures = replaceById(scene.structures, command.structure)
      break
    }
    case 'structure.update': {
      const previous = scene.structures.find((item) => item.id === command.id)
      if (!previous) throw new SceneError('reference', '要修改的结构已不存在。')
      const { title, visible } = command.changes
      const groupId = 'groupId' in command.changes ? command.changes.groupId : previous.groupId
      scene.structures = replaceById(scene.structures, {
        ...previous,
        title: title ?? previous.title,
        visible: visible ?? previous.visible,
        groupId,
      })
      break
    }
    case 'structure.remove':
      removeStructure(scene, command.id)
      break
    case 'group.upsert':
      scene.groups = replaceById(scene.groups, command.group)
      break
    case 'group.remove': {
      const parentId = scene.groups.find((group) => group.id === command.id)?.parentId
      scene.groups = removeById(scene.groups, command.id).map((group) =>
        group.parentId === command.id ? { ...group, parentId } : group,
      )
      scene.structures = scene.structures.map((item) =>
        item.groupId === command.id ? { ...item, groupId: parentId } : item,
      )
      break
    }
    case 'view.set':
      scene.views = replaceById(scene.views, command.view)
      break
    case 'view.remove':
      removeViews(scene, new Set([command.id]))
      break
    case 'annotation.upsert':
      scene.annotations = replaceById(scene.annotations, command.annotation)
      break
    case 'annotation.remove':
      removeAnnotations(scene, new Set([command.id]))
      break
    case 'measurement.upsert':
      scene.measurements = replaceById(scene.measurements, command.measurement)
      break
    case 'measurement.remove':
      removeMeasurements(scene, new Set([command.id]))
      break
    case 'step.upsert':
      scene.steps = replaceById(scene.steps, command.step)
      break
    case 'step.remove':
      scene.steps = removeById(scene.steps, command.id)
      break
    case 'step.reorder': {
      const byId = new Map(scene.steps.map((step) => [step.id, step]))
      if (command.ids.length !== byId.size || new Set(command.ids).size !== byId.size) {
        throw new SceneError('reference', '排序时必须使用每个现有步骤一次。')
      }
      scene.steps = command.ids.map((id) => {
        const step = byId.get(id)
        if (!step) throw new SceneError('reference', '排序引用的步骤不存在。')
        return step
      })
      break
    }
    case 'reaction.upsert':
      scene.reactionClips = replaceById(scene.reactionClips ?? [], command.clip)
      break
    case 'reaction.remove':
      if (scene.reactionClips) scene.reactionClips = removeById(scene.reactionClips, command.id)
      break
    case 'experiment.upsert':
      scene.experimentClips = replaceById(scene.experimentClips ?? [], command.clip)
      break
    case 'experiment.remove':
      if (scene.experimentClips) scene.experimentClips = removeById(scene.experimentClips, command.id)
      break
    case 'note.upsert':
      scene.notes = replaceById(scene.notes, command.note)
      break
    case 'note.remove':
      scene.notes = removeById(scene.notes, command.id)
      break
  }
}

export function createSceneHistory(document: SceneDocument): SceneHistory {
  return { document: parseSceneDocument(document), past: [], future: [] }
}

export function executeSceneCommands(
  history: SceneHistory,
  commands: readonly SceneCommand[],
  expectedRevision = history.document.revision,
): SceneHistory {
  if (history.document.revision !== expectedRevision) {
    throw new SceneError('conflict', '工程已修改。请按当前版本重新预览。')
  }
  if (commands.length === 0) return history

  const draft: SceneDraft = { ...history.document }
  for (const command of commands) applyCommand(draft, command)
  const next = parseSceneDocument(draft)
  if (JSON.stringify(next) === JSON.stringify(history.document)) return history
  const nextDocument = parseSceneDocument({ ...next, revision: next.revision + 1 })
  encodeSceneDocument(nextDocument)
  return {
    document: nextDocument,
    past: appendSnapshot(history.past, history.document),
    future: [],
  }
}

export function undoScene(history: SceneHistory): SceneHistory {
  const snapshot = history.past.at(-1)
  if (!snapshot) return history
  return {
    document: parseSceneDocument({ ...snapshot, revision: history.document.revision + 1 }),
    past: history.past.slice(0, -1),
    future: appendSnapshot(history.future, history.document),
  }
}

export function redoScene(history: SceneHistory): SceneHistory {
  const snapshot = history.future.at(-1)
  if (!snapshot) return history
  return {
    document: parseSceneDocument({ ...snapshot, revision: history.document.revision + 1 }),
    past: appendSnapshot(history.past, history.document),
    future: history.future.slice(0, -1),
  }
}
