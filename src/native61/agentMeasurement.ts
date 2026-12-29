import { z } from 'zod'
import type { SceneMeasurement, StructureInstance } from '../scene/core'
import { measureGeometry, type MeasurementKind } from '../scene/science/measurements'
import { minimumImage } from '../scene/science/periodic'
import type { ModelPoint, ViewerData } from '../scene/ui/SceneViewer'

const pointLabel = z.string().trim().min(3).max(24).regex(/^[A-Z][a-z]? [1-9]\d{0,5}$/)
const counts = { distance: 2, angle: 3, dihedral: 4 } satisfies Record<MeasurementKind, number>

const intentSchema = z.strictObject({
  kind: z.enum(['distance', 'angle', 'dihedral']),
  points: z.array(pointLabel).min(2).max(4),
  minimumImage: z.boolean().default(false),
}).superRefine((intent, context) => {
  if (intent.points.length !== counts[intent.kind]) {
    context.addIssue({ code: 'custom', path: ['points'], message: '点数与测量类型不一致。' })
  }
  if (new Set(intent.points).size !== intent.points.length) {
    context.addIssue({ code: 'custom', path: ['points'], message: '同一测量不能重复选择一个点。' })
  }
  if (intent.minimumImage && intent.kind !== 'distance') {
    context.addIssue({ code: 'custom', path: ['minimumImage'], message: '最小镜像仅用于两点距离。' })
  }
})

export type AgentMeasurementIntent = z.output<typeof intentSchema>
export type AgentMeasurementPreview = {
  measurement: SceneMeasurement
  structureTitle: string
  pointLabels: string[]
}
export const minimumImageZeroToleranceAngstrom = 0.00005
export function isDegeneratePeriodicMeasurement(measurement: SceneMeasurement): boolean {
  return measurement.kind === 'distance' && measurement.coordinateMode === 'minimum-image' &&
    Number.isFinite(measurement.value) && measurement.value < minimumImageZeroToleranceAngstrom
}
export type AgentMeasurementOutcome =
  | { requestId: string; status: 'ready'; preview: AgentMeasurementPreview }
  | { requestId: string; status: 'confirmed'; preview: AgentMeasurementPreview }
  | { requestId: string; status: 'already-present'; preview: AgentMeasurementPreview; existingMeasurementId: string }
  | { requestId: string; status: 'reverted'; preview: AgentMeasurementPreview }
  | { requestId: string; status: 'discarded'; structureTitle: string }
  | { requestId: string; status: 'failed'; message: string }
export type AgentMeasurementDispatch = {
  requestId: string
  expectedRevision: number
  expectedStructureId: string
  intent: AgentMeasurementIntent
}

/** Finds a semantically identical saved result so a fresh AI request cannot append a duplicate row. */
export function findEquivalentAgentMeasurement(
  saved: readonly SceneMeasurement[],
  candidate: SceneMeasurement,
): SceneMeasurement | undefined {
  const samePoints = (measurement: SceneMeasurement) => {
    if (measurement.kind !== candidate.kind || measurement.pointIds.length !== candidate.pointIds.length) return false
    if (candidate.kind === 'distance') {
      return new Set(measurement.pointIds).size === 2 &&
        candidate.pointIds.every((id) => measurement.pointIds.includes(id))
    }
    if (candidate.kind === 'angle') {
      const sameVertex = measurement.pointIds[1] === candidate.pointIds[1]
      return sameVertex && (
        measurement.pointIds[0] === candidate.pointIds[0] && measurement.pointIds[2] === candidate.pointIds[2] ||
        measurement.pointIds[0] === candidate.pointIds[2] && measurement.pointIds[2] === candidate.pointIds[0]
      )
    }
    return measurement.pointIds.every((id, index) => id === candidate.pointIds[index])
  }
  const valueTolerance = 1e-9 * Math.max(1, Math.abs(candidate.value))
  return saved.find((measurement) =>
    measurement.structureId === candidate.structureId &&
    measurement.structureRevision === candidate.structureRevision &&
    samePoints(measurement) &&
    measurement.unit === candidate.unit &&
    measurement.coordinateMode === candidate.coordinateMode &&
    measurement.method === candidate.method &&
    Math.abs(measurement.value - candidate.value) <= valueTolerance,
  )
}

/** Claims a single review decision before any synchronous state transition can be repeated. */
export function claimAgentMeasurementDecision(requestId: string, decided: Set<string>): boolean {
  if (decided.has(requestId)) return false
  decided.add(requestId)
  return true
}

export type AgentMeasurementConfirmationCandidate = Pick<AgentMeasurementDispatch, 'requestId' | 'expectedRevision' | 'expectedStructureId'> & {
  measurement: SceneMeasurement
}
export type AgentMeasurementConfirmationState = {
  revision: number
  structures: readonly Pick<StructureInstance, 'id' | 'revision'>[]
  measurements: readonly SceneMeasurement[]
}
export type AgentMeasurementConfirmationDecision =
  | { status: 'repeat' }
  | { status: 'degenerate-periodic-distance' }
  | { status: 'stale' }
  | { status: 'already-present'; existing: SceneMeasurement }
  | { status: 'add' }

/** Resolves an explicit teacher confirmation against the exact current document version. */
export function evaluateAgentMeasurementConfirmation(
  pending: AgentMeasurementConfirmationCandidate,
  current: AgentMeasurementConfirmationState,
  decided: Set<string>,
): AgentMeasurementConfirmationDecision {
  // Identical periodic images have zero minimum-image distance. Keep this guard
  // in the confirmation protocol so a disabled UI button is not the only barrier.
  if (isDegeneratePeriodicMeasurement(pending.measurement)) return { status: 'degenerate-periodic-distance' }
  if (!claimAgentMeasurementDecision(pending.requestId, decided)) return { status: 'repeat' }
  const structure = current.structures.find((item) => item.id === pending.expectedStructureId)
  if (current.revision !== pending.expectedRevision || !structure || structure.id !== pending.measurement.structureId ||
      structure.revision !== pending.measurement.structureRevision) return { status: 'stale' }
  const existing = findEquivalentAgentMeasurement(current.measurements, pending.measurement)
  return existing ? { status: 'already-present', existing } : { status: 'add' }
}

/** Reads one complete model-authored measurement request. It never accepts a computed value. */
export function parseAgentMeasurementIntent(text: string): AgentMeasurementIntent {
  const source = text.trim()
  const objects: string[] = []
  let start = -1
  let depth = 0
  let quoted = false
  let escaped = false
  for (let index = 0; index < source.length; index++) {
    const character = source[index]!
    if (quoted) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') quoted = false
      continue
    }
    if (character === '"') { quoted = true; continue }
    if (character === '{') {
      if (depth === 0) start = index
      depth++
    } else if (character === '}' && depth > 0) {
      depth--
      if (depth === 0 && start >= 0) { objects.push(source.slice(start, index + 1)); start = -1 }
    }
  }
  if (depth > 0) throw new Error('测量请求 JSON 未闭合，原生工具未运行。')
  if (objects.length !== 1) throw new Error('需要且只允许一个完整测量请求，原生工具未运行。')
  let value: unknown
  try { value = JSON.parse(objects[0]!) as unknown }
  catch { throw new Error('测量请求 JSON 无效，原生工具未运行。') }
  const parsed = intentSchema.safeParse(value)
  if (!parsed.success) throw new Error('测量类型、选点或最小镜像参数不符合原生协议，工具未运行。')
  return parsed.data
}

function label(point: ModelPoint) { return `${point.element} ${point.index + 1}` }

/** Resolves human-readable labels against the active native viewer and computes only from its coordinates. */
export function createAgentMeasurementPreview(input: {
  intent: AgentMeasurementIntent
  structure: StructureInstance
  data: ViewerData
  expectedRevision: number
  currentRevision: number
  expectedStructureId: string
}): AgentMeasurementPreview {
  const { intent, structure, data, expectedRevision, currentRevision, expectedStructureId } = input
  if (expectedRevision !== currentRevision) throw new Error('画布已在模型处理期间改变；请刷新上下文后重新发起测量。')
  if (structure.id !== expectedStructureId) throw new Error('活动结构已切换；请刷新上下文后重新发起测量。')
  if (intent.points.length !== counts[intent.kind] || new Set(intent.points).size !== intent.points.length) {
    throw new Error('测量选点数无效，未写入工程。')
  }
  const selected = intent.points.map((requested) => {
    const matches = data.points.filter((point) => label(point) === requested)
    if (matches.length !== 1) throw new Error(matches.length ? `画布标签“${requested}”不唯一，请先选定具体点。` : `当前活动结构中没有点“${requested}”。`)
    return matches[0]!
  })
  if (new Set(selected.map((point) => point.id)).size !== selected.length) throw new Error('测量点重复，未写入工程。')

  let value: number
  let unit: SceneMeasurement['unit']
  let coordinateMode: SceneMeasurement['coordinateMode']
  let method: string
  if (intent.minimumImage) {
    if (intent.kind !== 'distance' || structure.kind !== 'crystal' || !data.structure) {
      throw new Error('最小镜像距离需要当前晶体结构，原生工具未写入工程。')
    }
    const [from, to] = selected
    if (!from?.fractional || !to?.fractional) throw new Error('晶体点缺少分数坐标，无法计算周期距离。')
    const result = minimumImage(data.structure.cell.matrix, from.fractional, to.fractional)
    if (!result.ok) throw new Error('晶格最小镜像计算未通过，未写入工程。')
    value = result.distance
    unit = data.structure.cell.unit === 'normalized' ? '模型单位' : 'Å'
    coordinateMode = 'minimum-image'
    method = '非正交晶格最小镜像 · 精确整数搜索'
  } else {
    const result = measureGeometry(intent.kind, selected.map((point) => point.position))
    if (!result.ok) throw new Error(`本机坐标无法形成有效测量（${result.code}），未写入工程。`)
    value = result.value
    unit = intent.kind !== 'distance' ? '°' : data.structure?.cell.unit === 'normalized' ? '模型单位' : result.unit
    coordinateMode = data.structure ? 'periodic-instance' : 'cartesian'
    method = intent.kind === 'dihedral' ? '笛卡尔有符号二面角 · B→C 右手方向'
      : intent.kind === 'angle' ? '笛卡尔三点夹角 · 第二点为顶点'
        : data.structure ? '所选超胞实例的笛卡尔位移' : '笛卡尔两点距离'
  }
  const measurement = {
    id: crypto.randomUUID(), structureId: structure.id, structureRevision: structure.revision,
    kind: intent.kind, pointIds: selected.map((point) => point.id),
    coordinates: selected.map((point) => point.position), value, unit, coordinateMode, method,
  } satisfies SceneMeasurement
  return { measurement, structureTitle: structure.title, pointLabels: intent.points.slice() }
}
