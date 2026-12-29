import type { SceneDocument, SceneMeasurement, StructureInstance } from '../../scene/core'
import { measureGeometry } from '../../scene/science/measurements'
import { minimumImage } from '../../scene/science/periodic'
import { loadModel as defaultLoadModel, loadSceneSources, type ModelData, type SourceRecord } from '../../scene/ui/sources'
import { crystalPoints, moleculePoints } from '../draft-sandbox/tools'
import { buildMeasurementEvidence, measurementFingerprint, NOT_PROVIDED } from './ledger'
import type { EvidenceRecord, P4JsonObject, P4MeasurementInputSnapshot } from './types'

export interface P4RecomputeLoaders {
  sources?: () => Promise<SourceRecord[]>
  loadModel?: (record: SourceRecord, signal: AbortSignal) => Promise<ModelData>
}

export class P4RecomputeError extends Error {
  constructor(readonly code: 'source-missing' | 'points-missing' | 'zero-distance' | 'invalid-input' | 'engine-failed' | 'unsupported', message: string) {
    super(message); this.name = 'P4RecomputeError'
  }
}

async function loadCurrentModel(structure: StructureInstance, loaders: P4RecomputeLoaders): Promise<ModelData> {
  if (structure.kind === 'molecule' && structure.snapshot?.data) {
    if (structure.snapshot.format !== 'sdf') throw new P4RecomputeError('unsupported', '当前结构快照不是支持的 SDF 格式。')
    return { kind: 'molecule', data: structure.snapshot.data, format: 'sdf' }
  }
  let records: SourceRecord[]
  try { records = loaders.sources ? await loaders.sources() : (await loadSceneSources()).records } catch { throw new P4RecomputeError('source-missing', '无法读取本机资源目录，未重新计算。') }
  const record = records.find(item => item.id === structure.sourceId)
  if (!record) throw new P4RecomputeError('source-missing', `当前结构的来源 ${structure.sourceId} 未提供/不在本机资源目录，无法重算。`)
  try { return await (loaders.loadModel ?? defaultLoadModel)(record, new AbortController().signal) }
  catch { throw new P4RecomputeError('source-missing', '无法读取当前结构的真实坐标，未重新计算。') }
}

/**
 * Teacher-triggered recomputation using the current working structure and the
 * native geometry / periodic engines. Never called by a model; never overwrites
 * an old evidence record: a new record is returned with supersedes.
 */
export async function recomputeMeasurementEvidence(input: {
  record: EvidenceRecord; document: SceneDocument; projectId: string; now?: string; loaders?: P4RecomputeLoaders; evidenceId?: string;
}): Promise<{ ok: true; evidence: EvidenceRecord; measurement: SceneMeasurement; pointLabels: string[] } | { ok: false; evidence: EvidenceRecord; reason: string }> {
  const now = input.now ?? new Date().toISOString()
  const old = input.record
  const snapshot = old.inputSnapshot as P4MeasurementInputSnapshot | undefined
  if (!old.resultKind.startsWith('measurement.') || !snapshot || !old.targetId) throw new P4RecomputeError('unsupported', '当前证据不是可由原生引擎重算的测量。')
  const structure = input.document.structures.find(item => item.id === snapshot.structureId)
  if (!structure) throw new P4RecomputeError('source-missing', '原来的结构已移除或替换；请先在项目中选择当前结构并重新建立测量，不能对旧值静默重算。')
  const model = await loadCurrentModel(structure, input.loaders ?? {})
  const view = snapshot.viewId ? input.document.views.find(item => item.id === snapshot.viewId) : input.document.views.find(item => item.structureId === structure.id)
  const supercell = view?.crystalSupercell ?? snapshot.supercell ?? [1, 1, 1] as [number, number, number]
  const points = model.kind === 'crystal' ? crystalPoints(model, supercell[0]) : moleculePoints(model)
  const selected = snapshot.pointIds.map(id => points.find(point => point.id === id))
  if (selected.some(point => !point)) throw new P4RecomputeError('points-missing', '原选点 ID 在当前结构中已不存在；不能猜测替代原子，请重新选择测量点。')
  const chosen = selected as ReturnType<typeof moleculePoints>
  const coordinateMode = snapshot.coordinateMode
  let value: number; let unit: SceneMeasurement['unit']; let method: string
  try {
    if (coordinateMode === 'minimum-image' || snapshot.periodic) {
      if (model.kind !== 'crystal' || !chosen[0]?.fractional || !chosen[1]?.fractional) throw new P4RecomputeError('unsupported', '当前结构不是晶体，无法按周期最小镜像重算。')
      const calculated = minimumImage(model.structure.cell.matrix, chosen[0].fractional, chosen[1].fractional)
      if (!calculated.ok) throw new P4RecomputeError('invalid-input', `周期最小镜像计算失败：${calculated.code}`)
      value = calculated.distance; unit = model.structure.cell.unit === 'normalized' ? '模型单位' : 'Å'; method = '非正交晶格最小镜像 · 精确整数搜索'
    } else if (snapshot.kind === 'angle') {
      if (model.kind !== 'molecule' || chosen.length !== 3) throw new P4RecomputeError('unsupported', '当前结构/选点无法按键角重算。')
      const calculated = measureGeometry('angle', chosen.map(point => point.position))
      if (!calculated.ok) throw new P4RecomputeError('invalid-input', `原生几何计算未通过：${calculated.code}`)
      value = calculated.value; unit = '°'; method = '笛卡尔三点夹角 · 第二点为顶点'
    } else if (snapshot.kind === 'dihedral') {
      if (model.kind !== 'molecule' || chosen.length !== 4) throw new P4RecomputeError('unsupported', '当前结构/选点无法按二面角重算。')
      const calculated = measureGeometry('dihedral', chosen.map(point => point.position))
      if (!calculated.ok) throw new P4RecomputeError('invalid-input', `原生几何计算未通过：${calculated.code}`)
      value = calculated.value; unit = '°'; method = '笛卡尔四点有向二面角 · 本机原生几何引擎'
    } else if (snapshot.kind === 'distance') {
      const calculated = measureGeometry('distance', chosen.map(point => point.position))
      if (!calculated.ok) throw new P4RecomputeError('invalid-input', `原生几何计算未通过：${calculated.code}`)
      value = calculated.value; unit = 'Å'; method = structure.kind === 'crystal' ? '所选超胞实例的笛卡尔位移' : '笛卡尔两点距离'
    } else throw new P4RecomputeError('unsupported', '当前测量类型无法由 P4 重算。')
  } catch (error) {
    if (error instanceof P4RecomputeError) throw error
    throw new P4RecomputeError('engine-failed', '原生引擎重算失败，未产生新结果。')
  }
  const newEvidenceId = input.evidenceId ?? `ev-${crypto.randomUUID()}`
  const baseMeasurement: SceneMeasurement = {
    ...oldMeasurementShape(old, structure, snapshot, method),
    pointIds: chosen.map(point => point.id), coordinates: chosen.map(point => [...point.position] as [number, number, number]),
    structureRevision: structure.revision, coordinateMode,
  }
  if (snapshot.kind === 'distance' && !(Number.isFinite(value) && value > 1e-9)) {
    const errorEvidence: EvidenceRecord = {
      ...buildMeasurementEvidence({
        evidenceId: newEvidenceId, measurement: { ...baseMeasurement, value: Number.isFinite(value) ? value : 0, unit, method }, structure, projectId: input.projectId,
        scope: 'draft', calculatedAt: now, pointLabels: chosen.map(point => point.label), periodic: Boolean(snapshot.periodic || coordinateMode === 'minimum-image'), supercell, viewId: snapshot.viewId,
        reviewState: 'pending_teacher', supersedes: old.evidenceId,
      }),
      evidenceId: newEvidenceId, supersedes: old.evidenceId, derivedFrom: [old.evidenceId],
    }
    // Ensure this is an explicit error record, not a zero-valued valid reading.
    errorEvidence.result = { error: 'zero-distance', reason: '周期/距离重算得到 0（同一测量点或重合位点）；未生成有效距离。' } as P4JsonObject
    errorEvidence.value = undefined; errorEvidence.unit = undefined
    errorEvidence.validity = { state: 'error', reasons: ['zero-distance', '同一测量点或重合位点产生零距离，不能作为有效测量结果。'], checkedAt: now }
    return { ok: false, evidence: errorEvidence, reason: 'zero-distance：所选两点重合或为同一测量点，零距离不能作为有效测量。' }
  }
  const measurement: SceneMeasurement = {
    ...baseMeasurement, value, unit, method,
  }
  const evidence = buildMeasurementEvidence({
    evidenceId: newEvidenceId, measurement, structure, projectId: input.projectId, scope: 'draft', calculatedAt: now,
    pointLabels: chosen.map(point => point.label), periodic: Boolean(snapshot.periodic || coordinateMode === 'minimum-image'), supercell,
    viewId: snapshot.viewId, reviewState: 'pending_teacher', supersedes: old.evidenceId,
  })
  evidence.supersedes = old.evidenceId; evidence.derivedFrom = [old.evidenceId]
  // Fingerprint was built from the current model; assert it matches the current document input.
  const current = measurementFingerprint(measurement, structure, { periodic: Boolean(snapshot.periodic || coordinateMode === 'minimum-image'), supercell, viewId: snapshot.viewId })
  if (current.inputFingerprint !== evidence.inputFingerprint) throw new P4RecomputeError('engine-failed', '重算输入指纹不一致，未生成有效证据。')
  return { ok: true, evidence, measurement, pointLabels: chosen.map(point => point.label) }
}

function oldMeasurementShape(old: EvidenceRecord, structure: StructureInstance, snapshot: P4MeasurementInputSnapshot, method: string): SceneMeasurement {
  return {
    id: old.targetId, structureId: structure.id, structureRevision: structure.revision, kind: snapshot.kind,
    pointIds: [...snapshot.pointIds], coordinates: snapshot.coordinates.map(point => [...point] as [number, number, number]), value: old.value ?? 0,
    unit: snapshot.unit, coordinateMode: snapshot.coordinateMode, method: snapshot.methodLabel || method,
  }
}

export { NOT_PROVIDED }
