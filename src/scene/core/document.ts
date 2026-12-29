import {caseSchema,readCase} from '../../reactions/expansion/unknown-reaction/unknownReactionModel'
import { z } from 'zod'
import { isMoleculeSnapshotSdf, MAX_MOLECULE_SNAPSHOT_BYTES } from './snapshot'

export const SCENE_SCHEMA_VERSION = 1
export const MAX_PROJECT_BYTES = 4 * 1024 * 1024
const NOTE_SCREENSHOT_PREFIX = 'data:image/png;base64,'
const MAX_NOTE_SCREENSHOT_BYTES = 120 * 1024
export const MAX_NOTE_SCREENSHOT_URL_CHARS = NOTE_SCREENSHOT_PREFIX.length + Math.ceil(MAX_NOTE_SCREENSHOT_BYTES / 3) * 4

const id = z.string().min(1).max(160).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/)
const title = z.string().min(1).max(160).refine((value) => value.trim().length > 0)
const text = z.string().max(16_384)
const finite = z.number().finite()
const revision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const point = z.tuple([finite, finite, finite])
const positive = finite.positive()
const provenanceSchema = z.strictObject({
  origin: z.enum(['experiment', 'literature', 'computed', 'ideal', 'illustration', 'user', 'ai']),
  sourceId: id.optional(),
  citation: z.string().max(2048).optional(),
  sourceUrl: z.url({ protocol: /^https?$/ }).max(2048).optional(),
  method: z.string().max(1024).optional(),
  conditions: z.string().max(1024).optional(),
  license: z.string().max(256).optional(),
  limitations: z.array(z.string().max(1024)).max(32),
  reviewStatus: z.enum(['unreviewed', 'reviewed', 'unknown', 'draft']),
})

const groupSchema = z.strictObject({
  id, title,
  visible: z.boolean().default(true),
  parentId: id.optional(),
})

const moleculeSnapshotSchema = z.strictObject({
  format: z.literal('sdf'),
  data: z.string().max(MAX_MOLECULE_SNAPSHOT_BYTES).refine(isMoleculeSnapshotSdf, '分子快照不是有效的单分子 V2000/V3000 结构。'),
  formula: z.string().min(1).max(256),
  name: z.string().max(160).optional(),
  normalizedSmiles: z.string().max(4096).optional(),
})

const structureSchema = z.strictObject({
  id,
  sourceId: id,
  kind: z.enum(['molecule', 'crystal', 'packing']),
  title,
  visible: z.boolean().default(true),
  revision: revision.default(0),
  groupId: id.optional(),
  provenance: provenanceSchema.optional(),
  sourceRevision: z.string().min(1).max(160).optional(),
  snapshot: moleculeSnapshotSchema.optional(),
}).refine((structure) => structure.kind === 'molecule' || structure.snapshot === undefined, {
  path: ['snapshot'],
  message: '只有分子结构可嵌入 SDF 快照。',
})

const cameraSchema = z.union([
  z.array(finite).min(8).max(10),
  z.strictObject({ target: point, position: point, up: point, zoom: positive }),
])

const viewSchema = z.strictObject({
  id,
  structureId: id,
  camera: cameraSchema.optional(),
  selection: z.array(id).max(512).default([]),
  hidden: z.array(id).max(512).default([]),
  display: z.enum(['ball-and-stick', 'space-filling']).optional(),
  background: z.enum(['light', 'dark']).optional(),
  crystalSupercell: z.tuple([
    z.number().int().min(1).max(12),
    z.number().int().min(1).max(12),
    z.number().int().min(1).max(12),
  ]).optional(),
})

const annotationSchema = z.strictObject({
  id,
  text: text.min(1),
  structureId: id.optional(),
  position: point.optional(),
  measurementId: id.optional(),
  origin: z.enum(['user', 'ai']).default('user'),
})

const measurementSchema = z.strictObject({
  id,
  structureId: id,
  structureRevision: revision,
  kind: z.enum(['distance', 'angle', 'dihedral']),
  pointIds: z.array(id).min(2).max(4),
  coordinates: z.array(point).min(2).max(4),
  value: finite,
  unit: z.enum(['Å', '°', '模型单位']),
  coordinateMode: z.enum(['cartesian', 'periodic-instance', 'minimum-image']).default('cartesian'),
  method: z.string().min(1).max(1024),
}).superRefine((measurement, context) => {
  const sizes = { distance: 2, angle: 3, dihedral: 4 }
  const count = sizes[measurement.kind]
  if (measurement.pointIds.length !== count || measurement.coordinates.length !== count ||
      new Set(measurement.pointIds).size !== count) {
    context.addIssue({ code: 'custom', message: '测量点数与测量类型不一致，或重复选择了同一点。' })
  }

  const usesAngle = measurement.unit === '°'
  if (usesAngle !== (measurement.kind !== 'distance')) {
    context.addIssue({ code: 'custom', message: '测量单位与测量类型不一致。' })
    return
  }

  const min = measurement.kind === 'dihedral' ? -180 : 0
  const max = measurement.kind === 'distance' ? Infinity : 180
  if (measurement.value < min || measurement.value > max) {
    context.addIssue({ code: 'custom', message: '测量结果超出数值范围。' })
  }
})

const stepSchema = z.strictObject({
  id,
  title,
  description: text.default(''),
  cameras: z.array(z.strictObject({ viewId: id, camera: cameraSchema })).max(2).default([]),
  viewAssignments: z.array(z.strictObject({ viewId: id, structureId: id })).max(2).default([]),
  visibleStructureIds: z.array(id).max(100).default([]),
  annotationIds: z.array(id).max(250).default([]),
  pauseSeconds: finite.nonnegative().max(3600).optional(),
  origin: z.enum(['user', 'ai']).default('user'),
})

export function isSafeNotebookScreenshot(value: string) {
  if (value.length > MAX_NOTE_SCREENSHOT_URL_CHARS || !value.startsWith(NOTE_SCREENSHOT_PREFIX)) return false
  const base64 = value.slice(NOTE_SCREENSHOT_PREFIX.length)
  if (base64.length < 64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  if (base64.length / 4 * 3 - padding > MAX_NOTE_SCREENSHOT_BYTES) return false

  try {
    const header = Uint8Array.from(atob(base64.slice(0, 32)), (byte) => byte.charCodeAt(0))
    const view = new DataView(header.buffer)
    const width = view.getUint32(16)
    const height = view.getUint32(20)
    return view.getUint32(0) === 0x89504e47 &&
      view.getUint32(4) === 0x0d0a1a0a &&
      view.getUint32(8) === 13 &&
      view.getUint32(12) === 0x49484452 &&
      width > 0 && width <= 1024 && height > 0 && height <= 1024 &&
      atob(base64.slice(-24)).endsWith('\0\0\0\0IEND\u00aeB\u0060\u0082')
  } catch {
    return false
  }
}

const noteViewEvidenceSchema = z.strictObject({
  title,
  sourceId: id,
  sourceRevision: title,
  camera: z.array(finite).min(8).max(10),
  png: z.string().refine(isSafeNotebookScreenshot, '截图必须为 120 KiB 以内且不超过 1024×1024 的 PNG。').optional(),
})

const noteSchema = z.strictObject({
  id,
  title,
  kind: z.enum(['freeform', 'hypothesis', 'observation', 'conclusion']).default('freeform'),
  text,
  // Values are embedded deliberately so editing the scene cannot change retained evidence.
  evidence: z.array(measurementSchema).max(30).default([]),
  references: z.array(provenanceSchema).max(30).default([]),
  viewEvidence: noteViewEvidenceSchema.optional(),
  revisions: z.array(z.strictObject({
    title,
    text,
    revisedAt: z.iso.datetime(),
  })).max(100).default([]),
})

const reactionClipSchema = z.strictObject({
  id, title,
  reactionId: id,
  reactionRevision: revision,
  origin: z.enum(['user', 'library', 'ai']),
  equation: z.string().min(3).max(750).optional(),
  parameters: z.strictObject({
    first: finite.min(0).max(4), second: finite.min(0).max(200),
    equilibriumK: finite.min(.01).max(100), volume: finite.min(.2).max(5),
  }),
  progress: finite.min(0).max(1),
  speed: finite.min(.25).max(4),
  layers: z.strictObject({ macro: z.boolean(), micro: z.boolean(), equation: z.boolean(), quantity: z.boolean() }),
})

const halfReactionDraft = z.string().max(320).refine((text) => Array.from(text).every((character) => {
  const code = character.charCodeAt(0)
  return code === 9 || code === 10 || code === 13 || (code >= 32 && (code < 127 || code > 159))
}), '半反应草稿含有无效的控制字符。')
export const experimentClipSchema = z.strictObject({
  id, title, modelId: id, modelRevision: revision,
  progress: finite.min(0).max(1),
  parameters: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,31}$/),
    z.union([finite.min(-1e9).max(1e9), z.boolean(), id]))
    .refine((parameters) => Object.keys(parameters).length <= 24, '实验参数超出数量限制。'),
  reading: caseSchema.optional(),
  halfReactions: z.strictObject({ first: halfReactionDraft, second: halfReactionDraft }).optional(),
}).refine(({modelId,reading,progress})=>{
  if(modelId!=='unknownReaction')return !reading
  if(!reading||reading.progress!==progress)return false
  try{readCase(reading);return true}catch{return false}
},{message:'读图数据或进度无效'}).refine(({ modelId, halfReactions }) => halfReactions === undefined || modelId === 'redoxBridge', {
  path: ['halfReactions'],
  message: '半反应草稿仅适用于氧化还原双线桥。',
})

const sceneSchema = z.strictObject({
  schemaVersion: z.literal(SCENE_SCHEMA_VERSION),
  id,
  revision,
  title,
  structures: z.array(structureSchema).max(100),
  groups: z.array(groupSchema).max(100).default([]),
  views: z.array(viewSchema).max(2),
  synchronizeViews: z.boolean().default(false),
  annotations: z.array(annotationSchema).max(250),
  measurements: z.array(measurementSchema).max(500),
  steps: z.array(stepSchema).max(200),
  notes: z.array(noteSchema).max(200),
  reactionClips: z.array(reactionClipSchema).max(60).optional(),
  experimentClips: z.array(experimentClipSchema).max(60).optional(),
}).superRefine((scene, context) => {
  const collections = {
    structures: new Map(scene.structures.map((item) => [item.id, item])),
    groups: new Map(scene.groups.map((item) => [item.id, item])),
    views: new Map(scene.views.map((item) => [item.id, item])),
    annotations: new Map(scene.annotations.map((item) => [item.id, item])),
    measurements: new Map(scene.measurements.map((item) => [item.id, item])),
    steps: new Map(scene.steps.map((item) => [item.id, item])),
    notes: new Map(scene.notes.map((item) => [item.id, item])),
    reactionClips: new Map((scene.reactionClips ?? []).map((item) => [item.id, item])),
    experimentClips: new Map((scene.experimentClips ?? []).map((item) => [item.id, item])),
  }
  const report = (message: string, path: (string | number)[]) => {
    context.addIssue({ code: 'custom', message, path })
  }

  for (const key of Object.keys(collections) as Array<keyof typeof collections>) {
    if (collections[key].size !== (scene[key]?.length ?? 0)) report('同类对象的 ID 必须唯一。', [key])
  }
  for (const group of scene.groups) {
    const ancestorIds = new Set([group.id])
    let parentId = group.parentId
    while (parentId) {
      const parent = collections.groups.get(parentId)
      if (!parent || ancestorIds.has(parentId)) {
        report('分组不能引用不存在的分组或形成循环。', ['groups', group.id, 'parentId'])
        break
      }
      ancestorIds.add(parentId)
      parentId = parent.parentId
    }
  }
  for (const item of scene.structures) {
    if (item.groupId && !collections.groups.has(item.groupId)) {
      report('结构引用的分组不存在。', ['structures', item.id, 'groupId'])
    }
  }
  for (const item of [...scene.views, ...scene.measurements, ...scene.annotations]) {
    if (item.structureId && !collections.structures.has(item.structureId)) {
      report('引用的工程结构不存在。', ['structures', item.structureId])
    }
  }
  for (const item of scene.annotations) {
    if (item.measurementId && !collections.measurements.has(item.measurementId)) {
      report('标注引用的测量不存在。', ['annotations', item.id, 'measurementId'])
    }
    const measurement = item.measurementId && collections.measurements.get(item.measurementId)
    if (measurement && item.structureId && item.structureId !== measurement.structureId) {
      report('标注与测量必须引用同一个结构。', ['annotations', item.id, 'measurementId'])
    }
  }
  for (const item of scene.steps) {
    if (item.cameras.some((camera) => !collections.views.has(camera.viewId)) ||
        new Set(item.cameras.map((camera) => camera.viewId)).size !== item.cameras.length) {
      report('步骤中的视角引用无效。', ['steps', item.id, 'cameras'])
    }
    if (item.viewAssignments.some(({ viewId, structureId }) => !collections.views.has(viewId) || !collections.structures.has(structureId)) ||
        new Set(item.viewAssignments.map(({ viewId }) => viewId)).size !== item.viewAssignments.length) {
      report('步骤中的画布结构引用无效。', ['steps', item.id, 'viewAssignments'])
    }
    if (item.visibleStructureIds.some((structureId) => !collections.structures.has(structureId))) {
      report('步骤中引用了不存在的结构。', ['steps', item.id, 'visibleStructureIds'])
    }
    if (item.annotationIds.some((annotationId) => !collections.annotations.has(annotationId))) {
      report('步骤中引用了不存在的标注。', ['steps', item.id, 'annotationIds'])
    }
  }
})

export type SceneDocument = z.output<typeof sceneSchema>
export type StructureInstance = z.output<typeof structureSchema>
export type SceneView = z.output<typeof viewSchema>
export type SceneCamera = z.output<typeof cameraSchema>
export type SceneAnnotation = z.output<typeof annotationSchema>
export type SceneMeasurement = z.output<typeof measurementSchema>
export type SceneStep = z.output<typeof stepSchema>
export type SceneReactionClip = z.output<typeof reactionClipSchema>
export type SceneExperimentClip = z.output<typeof experimentClipSchema>
export type SceneNote = z.output<typeof noteSchema>
export type SceneViewEvidence = z.output<typeof noteViewEvidenceSchema>
export type SceneProvenance = z.output<typeof provenanceSchema>
export type SceneCommandValues = {
  structure: z.input<typeof structureSchema>
  group: z.input<typeof groupSchema>
  view: z.input<typeof viewSchema>
  annotation: z.input<typeof annotationSchema>
  measurement: z.input<typeof measurementSchema>
  step: z.input<typeof stepSchema>
  note: z.input<typeof noteSchema>
  reaction: z.input<typeof reactionClipSchema>
  experiment: z.input<typeof experimentClipSchema>
}

export class SceneError extends Error {
  constructor(
    readonly code: 'invalid-json' | 'invalid-document' | 'unsupported-version' | 'size' | 'conflict' | 'reference',
    message: string,
  ) {
    super(message)
    this.name = 'SceneError'
  }
}

function checkDocumentComplexity(raw: unknown) {
  // Keep a compact but pathological JSON object from feeding millions of Zod issues to the UI.
  const maxNodes = 120_000
  const maxDepth = 16
  const pending: { value: unknown; depth: number }[] = [{ value: raw, depth: 0 }]
  let visited = 0
  while (pending.length) {
    const entry = pending.pop()
    if (!entry) break
    visited += 1
    if (entry.depth > maxDepth || visited > maxNodes) {
      throw new SceneError('size', '工程文件嵌套层数或数据项过多。')
    }
    if (!entry.value || typeof entry.value !== 'object') continue
    const children = Array.isArray(entry.value) ? entry.value : Object.values(entry.value)
    if (visited + pending.length + children.length > maxNodes) {
      throw new SceneError('size', '工程文件数据项过多。')
    }
    for (const child of children) pending.push({ value: child, depth: entry.depth + 1 })
  }
}

export function parseSceneDocument(raw: unknown): SceneDocument {
  if (raw && typeof raw === 'object' && 'schemaVersion' in raw &&
      typeof raw.schemaVersion === 'number' && raw.schemaVersion > SCENE_SCHEMA_VERSION) {
    throw new SceneError('unsupported-version', '此工程由更新版本的 Microchem 创建。请用相应版本打开原文件。')
  }

  checkDocumentComplexity(raw)
  const result = sceneSchema.safeParse(raw)
  if (!result.success) {
    const issue = result.error.issues[0]
    const location = issue?.path.length ? issue.path.join('.') + '：' : ''
    throw new SceneError('invalid-document', '无效工程。' + location + (issue?.message ?? '工程格式不正确。'))
  }
  return result.data
}

export function createSceneDocument(projectTitle = '未命名工程'): SceneDocument {
  return parseSceneDocument({
    schemaVersion: SCENE_SCHEMA_VERSION,
    id: globalThis.crypto.randomUUID(),
    revision: 0,
    title: projectTitle,
    structures: [],
    views: [],
    annotations: [],
    measurements: [],
    steps: [],
    notes: [],
  })
}

function enforceSize(value: string) {
  if (value.length > MAX_PROJECT_BYTES || new TextEncoder().encode(value).length > MAX_PROJECT_BYTES) {
    throw new SceneError('size', '工程文件超过 4 MiB。')
  }
}

export function encodeSceneDocument(scene: SceneDocument): string {
  const serialized = JSON.stringify(parseSceneDocument(scene))
  enforceSize(serialized)
  return serialized
}

export function decodeSceneDocument(serialized: string): SceneDocument {
  enforceSize(serialized)
  let raw: unknown
  try {
    raw = JSON.parse(serialized.replace(/^\uFEFF/, ''))
  } catch {
    throw new SceneError('invalid-json', '工程文件不是有效的 JSON。')
  }
  return parseSceneDocument(raw)
}
