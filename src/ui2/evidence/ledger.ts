import { experimentOrigin } from '../../reactions/expansion/experimentOrigin'
import type { SceneDocument, SceneExperimentClip, SceneMeasurement, SceneProvenance, SceneReactionClip, StructureInstance } from '../../scene/core'
import { digestJson, docDigest, canonicalJson, sha256Text } from './hash'
import {
  P4_COMPANION_LAYER_VERSION, P4_EVIDENCE_SCHEMA_VERSION,
  type EvidenceRecord, type P4Companion, type P4CompanionInspection, type P4EvidenceMethod, type P4JsonObject,
  type P4MeasurementInputSnapshot, type P4ModelOrigin, type P4ReviewState, type P4ScientificObject, type P4ResourceRef, type P4TeachingLayer,
  type P4ApplicationBatch,
} from './types'

export const NOT_PROVIDED = 'not_provided'

const originLabels: Record<P4ModelOrigin, string> = {
  ideal: '理想教学模型', experiment: '实验结构坐标', literature: '文献结构来源', computed: '本机计算模型',
  illustration: '示意/教学模型', user: '教师提供', ai: 'AI 教学解释（非科学数值）', unknown: '来源未登记',
}

export function modelNatureLabel(origin: P4ModelOrigin | undefined) {
  return originLabels[(origin ?? 'unknown') as P4ModelOrigin] ?? originLabels.unknown
}

function mapOrigin(provenance?: SceneProvenance): P4ModelOrigin {
  const origin = provenance?.origin
  if (origin === 'ideal' || origin === 'experiment' || origin === 'literature' || origin === 'computed') return origin
  return 'unknown'
}

function httpUrl(value?: string) { return value && /^https?:\/\//i.test(value) ? value : undefined }

export function structureObjectFingerprint(structure: StructureInstance): string {
  return 'sha256:' + sha256Text(canonicalJson({
    id: structure.id, kind: structure.kind, sourceId: structure.sourceId,
    sourceRevision: structure.sourceRevision ?? NOT_PROVIDED, instanceRevision: structure.revision,
    snapshot: structure.snapshot ?? null,
    provenance: structure.provenance ? {
      origin: structure.provenance.origin ?? null, sourceId: structure.provenance.sourceId ?? null,
      method: structure.provenance.method ?? null, conditions: structure.provenance.conditions ?? null,
    } : null,
  }))
}

export function resourcesForStructure(structure: StructureInstance): { resources: P4ResourceRef[]; scientificObject: P4ScientificObject; source: EvidenceRecord['source']; modelNature: EvidenceRecord['modelNature'] } {
  const provenance = structure.provenance
  const origin = mapOrigin(provenance)
  const limitations = [...(provenance?.limitations ?? [])]
  const resource: P4ResourceRef = {
    resourceId: structure.sourceId,
    resourceVersion: structure.sourceRevision ?? NOT_PROVIDED,
    displayName: structure.title,
    modelNature: origin,
    ...(provenance?.citation ? { citation: provenance.citation } : {}),
    ...(httpUrl(provenance?.sourceUrl) ? { url: httpUrl(provenance?.sourceUrl)! } : {}),
    license: NOT_PROVIDED,
    limitations,
  }
  return {
    resources: [resource],
    scientificObject: {
      objectId: structure.id, kind: structure.kind, instanceRevision: structure.revision,
      sourceId: structure.sourceId, sourceRevision: structure.sourceRevision ?? NOT_PROVIDED,
      objectFingerprint: structureObjectFingerprint(structure),
    },
    source: {
      resourceIds: [structure.sourceId], ...(provenance?.citation ? { citation: provenance.citation } : {}),
      ...(httpUrl(provenance?.sourceUrl) ? { url: httpUrl(provenance?.sourceUrl)! } : {}),
      license: NOT_PROVIDED, limitations,
    },
    modelNature: { origin, label: modelNatureLabel(origin), limitations },
  }
}

export function methodForMeasurement(measurement: SceneMeasurement, snapshot?: Partial<P4MeasurementInputSnapshot>): P4EvidenceMethod {
  const periodic = measurement.coordinateMode === 'minimum-image' || snapshot?.periodic === true
  const version = NOT_PROVIDED
  if (periodic) return {
    id: 'periodic.minimum-image', label: measurement.method, version, implementation: 'src/scene/science/periodic.ts#minimumImage',
    parameters: { periodic: true, supercell: (snapshot?.supercell ?? [1, 1, 1]) as P4JsonObject[string], coordinateMode: measurement.coordinateMode },
    pointOrder: measurement.pointIds,
  }
  return {
    id: measurement.kind === 'distance' ? 'geometry.distance' : measurement.kind === 'angle' ? 'geometry.angle' : 'geometry.dihedral',
    label: measurement.method, version, implementation: 'src/scene/science/measurements.ts#measureGeometry',
    parameters: { coordinateMode: measurement.coordinateMode, pointOrder: measurement.pointIds.join('>') },
    pointOrder: measurement.pointIds,
  }
}

export function measurementInputSnapshot(measurement: SceneMeasurement, structure: StructureInstance, extras: Partial<P4MeasurementInputSnapshot> = {}): P4MeasurementInputSnapshot {
  const periodic = measurement.coordinateMode === 'minimum-image' || extras.periodic === true
  const supercell = periodic ? (extras.supercell ?? [1, 1, 1]) : undefined
  return {
    kind: measurement.kind, structureId: structure.id, structureRevision: structure.revision,
    structureSourceId: structure.sourceId, structureSourceRevision: structure.sourceRevision ?? NOT_PROVIDED,
    pointIds: [...measurement.pointIds], coordinates: measurement.coordinates.map(point => [...point] as [number, number, number]),
    coordinateMode: measurement.coordinateMode, unit: measurement.unit, methodLabel: measurement.method,
    periodic,
    ...(supercell ? { supercell } : {}),
    ...(extras.pointLabels ? { pointLabels: [...extras.pointLabels] } : {}),
    ...(extras.viewId ? { viewId: extras.viewId } : {}),
  }
}

export function fingerprintMeasurementInput(input: P4MeasurementInputSnapshot, method: P4EvidenceMethod, objectFingerprint: string): string {
  return digestJson({
    method: { id: method.id, version: method.version, parameters: method.parameters ?? {}, unit: input.unit },
    structure: { objectId: input.structureId, instanceRevision: input.structureRevision, sourceId: input.structureSourceId, sourceRevision: input.structureSourceRevision, objectFingerprint },
    participants: input.pointIds, coordinates: input.coordinates, coordinateMode: input.coordinateMode,
    periodic: input.periodic, supercell: input.supercell ?? null,
  })
}

export function measurementFingerprint(measurement: SceneMeasurement, structure: StructureInstance, extras: Partial<P4MeasurementInputSnapshot> = {}) {
  const snapshot = measurementInputSnapshot(measurement, structure, extras)
  const method = methodForMeasurement(measurement, snapshot)
  return { snapshot, method, inputFingerprint: fingerprintMeasurementInput(snapshot, method, structureObjectFingerprint(structure)) }
}

function validBase(projectId: string): Pick<EvidenceRecord, 'evidenceSchemaVersion' | 'derivedFrom' | 'projectRef'> {
  return { evidenceSchemaVersion: P4_EVIDENCE_SCHEMA_VERSION, derivedFrom: [], projectRef: { projectId, scope: 'draft' } }
}

function reviewFields(state: P4ReviewState, at?: string, batchId?: string) {
  return { state, ...(state === 'applied' ? { actor: 'teacher' as const } : state === 'pending_teacher' ? { actor: 'system' as const } : {}), ...(at ? { at } : {}), ...(batchId ? { batchId } : {}) }
}

export function buildStructureEvidence(input: {
  evidenceId: string; structure: StructureInstance; projectId: string; scope: 'draft' | 'working'; calculatedAt: string;
  reviewState?: P4ReviewState; batchId?: string; taskId?: string; nodeId?: string;
}): EvidenceRecord {
  const meta = resourcesForStructure(input.structure)
  return {
    ...validBase(input.projectId), evidenceId: input.evidenceId, resultKind: 'structure.reference', targetId: input.structure.id,
    projectRef: { projectId: input.projectId, scope: input.scope, baseRevision: input.structure.revision },
    resources: meta.resources, scientificObjects: [meta.scientificObject], participants: [], method: { id: 'resource.reference', label: '本机真实资源引用', version: NOT_PROVIDED, implementation: 'src/scene/ui/sources.ts#loadModel' },
    engine: { id: 'microchem-native-resources', version: NOT_PROVIDED }, result: { structureId: input.structure.id, title: input.structure.title, sourceId: input.structure.sourceId, structureRevision: input.structure.revision, kind: input.structure.kind },
    modelNature: meta.modelNature, source: meta.source, calculatedAt: input.calculatedAt, inputFingerprint: digestJson({ targetId: input.structure.id, objectFingerprint: meta.scientificObject.objectFingerprint }),
    validity: { state: 'valid', reasons: [] }, review: reviewFields(input.reviewState ?? 'pending_teacher', undefined, input.batchId),
  }
}

export function buildMeasurementEvidence(input: {
  evidenceId: string; measurement: SceneMeasurement; structure: StructureInstance; projectId: string; scope: 'draft' | 'working';
  calculatedAt: string; pointLabels?: string[]; periodic?: boolean; supercell?: [number, number, number]; viewId?: string;
  reviewState?: P4ReviewState; batchId?: string; appliedAt?: string; valueOverride?: number; supersedes?: string; calculatedAtOverride?: string;
}): EvidenceRecord {
  const meta = resourcesForStructure(input.structure)
  const fp = measurementFingerprint(input.measurement, input.structure, { pointLabels: input.pointLabels, periodic: input.periodic, supercell: input.supercell, viewId: input.viewId })
  const zeroDistance = input.measurement.kind === 'distance' && !(Number.isFinite(input.measurement.value) && input.measurement.value > 1e-9)
  const calculatedAt = input.calculatedAtOverride ?? input.calculatedAt
  return {
    ...validBase(input.projectId), evidenceId: input.evidenceId, resultKind: (`measurement.${input.measurement.kind}`) as EvidenceRecord['resultKind'],
    targetId: input.measurement.id, projectRef: { projectId: input.projectId, scope: input.scope, baseRevision: input.structure.revision },
    resources: meta.resources, scientificObjects: [meta.scientificObject], participants: [...input.measurement.pointIds],
    coordinateMode: input.measurement.coordinateMode, method: fp.method, engine: { id: 'microchem-native-science', version: NOT_PROVIDED },
    ...(zeroDistance ? { result: { error: 'zero-distance', reason: '所选距离为 0；同一测量点/重合位点不能作为有效距离结果。' } } : { value: input.valueOverride ?? input.measurement.value, unit: input.measurement.unit, displayPrecision: 4 }),
    modelNature: meta.modelNature, source: meta.source, calculatedAt, inputFingerprint: fp.inputFingerprint,
    validity: { state: zeroDistance ? 'error' : 'valid', reasons: zeroDistance ? ['zero-distance', '同一测量点或重合位点导致零距离，结果不作为有效证据。'] : [] },
    review: reviewFields(zeroDistance ? 'pending_teacher' : input.reviewState ?? 'pending_teacher', input.appliedAt, input.batchId),
    ...(input.supersedes ? { supersedes: input.supersedes } : {}), ...(input.appliedAt && input.reviewState === 'applied' ? { appliedAt: input.appliedAt } : {}),
    ...(input.valueOverride !== undefined && !zeroDistance ? { previousValue: input.measurement.value } : {}),
    inputSnapshot: { ...fp.snapshot, ...(input.pointLabels ? { pointLabels: input.pointLabels } : {}) } as P4JsonObject,
  }
}

export function buildReactionEvidence(input: { evidenceId: string; clip: SceneReactionClip; projectId: string; calculatedAt: string; reviewState?: P4ReviewState; batchId?: string; appliedAt?: string }): EvidenceRecord {
  const authored = input.clip.reactionId.startsWith('rx-net-')
  const boundary = '本机校验原子与电荷守恒，未验证反应条件、方向、机理和实际现象。'
  const fingerprint = digestJson({ ...(authored ? { equation: input.clip.equation ?? '' } : {}), reactionId: input.clip.reactionId, reactionRevision: input.clip.reactionRevision ?? NOT_PROVIDED, parameters: input.clip.parameters ?? null, progress: input.clip.progress ?? null, speed: input.clip.speed ?? null, layers: input.clip.layers ?? null })
  return {
    ...validBase(input.projectId), evidenceId: input.evidenceId, resultKind: 'reaction.playback', targetId: input.clip.id,
    projectRef: { projectId: input.projectId, scope: 'draft' }, resources: [{ resourceId: input.clip.reactionId, resourceVersion: String(input.clip.reactionRevision ?? NOT_PROVIDED), displayName: input.clip.title, modelNature: 'illustration', limitations: [authored ? boundary : '既有反应动画的教学演示，不是新的测量或实验数据。'] }],
    scientificObjects: [], participants: [], method: { id: 'reaction.playback', label: authored ? '净式配平与计量演示' : '既有本机反应动画', version: NOT_PROVIDED, implementation: authored ? 'src/reactions/data/custom.ts' : 'src/reactions/data/playable-scenes.ts' },
    engine: { id: 'microchem-native-reactions', version: NOT_PROVIDED }, result: { clipId: input.clip.id, reactionId: input.clip.reactionId, reactionRevision: input.clip.reactionRevision ?? null, equation: input.clip.equation ?? '', playable: true } as P4JsonObject,
    modelNature: { origin: 'illustration', label: authored ? '自编反应计量示意' : '既有教学动画（非新测量）', limitations: [authored ? boundary : '本机已有反应场景库'] },
    source: { resourceIds: [input.clip.reactionId], limitations: [authored ? boundary : '已有反应场景库'] }, calculatedAt: input.calculatedAt, inputFingerprint: fingerprint,
    validity: { state: 'valid', reasons: [] }, review: reviewFields(input.reviewState ?? 'pending_teacher', input.appliedAt, input.batchId),
    ...(input.appliedAt && input.reviewState === 'applied' ? { appliedAt: input.appliedAt } : {}),
  }
}

export function buildExperimentEvidence(input: { evidenceId: string; clip: SceneExperimentClip; projectId: string; calculatedAt: string; requestedProgress?: number; nativeResult?: P4JsonObject; reviewState?: P4ReviewState; batchId?: string; appliedAt?: string }): EvidenceRecord {
  const actualProgress = typeof input.clip.progress === 'number' ? input.clip.progress : 0
  const ran = Boolean(input.nativeResult)
  const source = experimentOrigin(input.clip.modelId, input.clip.parameters)
  const limitations = [source.label + '，不代表本次实物实验观测或真实速率轨迹。详见结果来源和假设。']
  const fingerprint = digestJson({ modelId: input.clip.modelId, modelRevision: input.clip.modelRevision, parameters: input.clip.parameters ?? null, title: input.clip.title ?? '', progress: actualProgress, nativeResult: input.nativeResult ?? null, preparedOnly: !ran })
  return {
    ...validBase(input.projectId), evidenceId: input.evidenceId, resultKind: ran ? 'experiment.run' : 'experiment.prepare', targetId: input.clip.id,
    projectRef: { projectId: input.projectId, scope: 'draft' }, resources: [{ resourceId: 'experiment:' + input.clip.modelId, resourceVersion: String(input.clip.modelRevision), displayName: input.clip.title, modelNature: ran ? source.origin : 'illustration', limitations: ran ? limitations : ['仅参数预填与 checkpoint 校验；未运行原生模拟，不代表实验观测结果。'] }],
    scientificObjects: [], participants: [], method: { id: ran ? 'experiment.run' : 'experiment.prepare', label: ran ? source.label : '实验参数预填（未运行）', version: NOT_PROVIDED, implementation: ran ? 'src/reactions/expansion/agent-capabilities.ts#runNativeExperiment' : 'src/reactions/expansion/experimentCheckpoint.ts#readCheckpoint', parameters: { modelId: input.clip.modelId } },
    engine: { id: 'microchem-native-experiments', version: NOT_PROVIDED },
    result: ran
      ? { preparedOnly: false, simulationRun: source.simulation, modelId: input.clip.modelId, modelRevision: input.clip.modelRevision, parameters: input.clip.parameters ?? {}, actualProgress, nativeResult: input.nativeResult! }
      : { preparedOnly: true, simulationRun: false, modelId: input.clip.modelId, modelRevision: input.clip.modelRevision, parameters: input.clip.parameters ?? {}, actualProgress, requestedProgress: input.requestedProgress ?? null, progressNote: '未运行实验，真实模型结果尚未产生。' } as P4JsonObject,
    modelNature: ran ? { origin: source.origin, label: source.label, limitations } : { origin: 'illustration', label: '实验参数准备（未运行模拟）', limitations: ['参数预填不是实验观测或模拟结果；需在原生实验工作台运行。'] },
    source: { resourceIds: ['experiment:' + input.clip.modelId], limitations: ['原生实验 checkpoint 与模型方法记录于 result.nativeResult'] }, calculatedAt: input.calculatedAt, inputFingerprint: fingerprint,
    validity: { state: 'valid', reasons: [] }, review: reviewFields(input.reviewState ?? 'pending_teacher', input.appliedAt, input.batchId),
    ...(input.appliedAt && input.reviewState === 'applied' ? { appliedAt: input.appliedAt } : {}),
  }
}

function snapshotOf(record: EvidenceRecord): P4MeasurementInputSnapshot | undefined {
  return record.inputSnapshot as P4MeasurementInputSnapshot | undefined
}

function currentViewSupercell(doc: SceneDocument, snapshot: P4MeasurementInputSnapshot | undefined): [number, number, number] | undefined {
  if (!snapshot) return undefined
  if (!snapshot.periodic && !snapshot.supercell) return undefined
  const view = snapshot.viewId ? doc.views.find(item => item.id === snapshot.viewId) : doc.views.find(item => item.structureId === snapshot.structureId)
  return view?.crystalSupercell ?? snapshot.supercell ?? [1, 1, 1]
}

function validityFailure(record: EvidenceRecord, reason: string): EvidenceRecord {
  return { ...record, validity: { state: 'invalidated', reasons: [reason], checkedAt: record.validity.checkedAt }, invalidatedReason: reason, invalidatedAt: record.validity.state === 'valid' ? new Date().toISOString() : record.invalidatedAt }
}

function restoredValidity(record: EvidenceRecord, doc: SceneDocument, checkedAt: string): EvidenceRecord {
  const reasons = record.validity.state === 'invalidated' ? [] : record.validity.reasons
  return { ...record, validity: { state: 'valid', reasons, checkedAt, checkedAgainst: { objectIds: record.scientificObjects.map(item => item.objectId), documentDigest: docDigest(doc) } }, invalidatedReason: undefined, invalidatedAt: undefined }
}

/** Revalidate evidence against the supplied document (draft or working). Never fabricates valid for missing inputs. */
export function revalidateEvidenceRecords(records: readonly EvidenceRecord[], doc: SceneDocument, checkedAt = new Date().toISOString()): EvidenceRecord[] {
  const digest = docDigest(doc)
  return records.map(original => {
    const record: EvidenceRecord = JSON.parse(JSON.stringify(original)) as EvidenceRecord
    if (record.validity.state === 'error') return record
    if (record.review.state === 'superseded') {
      if (record.validity.state !== 'invalidated') return { ...record, validity: { state: 'invalidated', reasons: record.validity.reasons.length ? record.validity.reasons : ['已有新的有效结果替代'], checkedAt, checkedAgainst: { documentDigest: digest } }, invalidatedAt: record.invalidatedAt ?? checkedAt }
      return record
    }
    if (record.resultKind.startsWith('measurement.')) {
      const measurement = doc.measurements.find(item => item.id === record.targetId)
      if (!measurement) {
        const structureMissing = !doc.structures.some(item => item.id === record.scientificObjects[0]?.objectId)
        return validityFailure(record, structureMissing ? '依赖的结构已移除或替换，原测量已不在项目中。' : '原测量已不在项目中（可能被移除或替换）。')
      }
      const structure = doc.structures.find(item => item.id === measurement.structureId)
      if (!structure) return validityFailure(record, '依赖的结构已移除或替换。')
      const snapshot = snapshotOf(record)
      const current = measurementFingerprint(measurement, structure, { periodic: snapshot?.periodic, supercell: currentViewSupercell(doc, snapshot), viewId: snapshot?.viewId })
      if (snapshot?.periodic && currentViewSupercell(doc, snapshot) && canonicalJson(current.snapshot.supercell ?? [1, 1, 1]) !== canonicalJson(snapshot.supercell ?? [1, 1, 1])) return validityFailure(record, '晶体周期超胞/像已变化，原结果需重新计算。')
      if (current.inputFingerprint !== record.inputFingerprint) {
        return validityFailure(record, '结构、坐标、选点或科学计算参数已变化；原结果已失效。')
      }
      if (record.value !== undefined && (record.value !== measurement.value || record.unit !== measurement.unit)) return validityFailure(record, '当前测量值与证据快照不一致；请重新核对。')
      if (measurement.kind === 'distance' && !(measurement.value > 1e-9)) return validityFailure(record, '零距离异常：同一测量点或重合位点，不能作为有效距离。')
      return restoredValidity(record, doc, checkedAt)
    }
    if (record.resultKind === 'structure.reference') {
      const structure = doc.structures.find(item => item.id === record.targetId)
      if (!structure) return validityFailure(record, '科学对象已移除或替换。')
      const expected = digestJson({ targetId: structure.id, objectFingerprint: structureObjectFingerprint(structure) })
      if (expected !== record.inputFingerprint) return validityFailure(record, '科学对象修订/来源已变化，此对象证据失效。')
      return restoredValidity(record, doc, checkedAt)
    }
    if (record.resultKind === 'reaction.playback') {
      const clip = (doc.reactionClips ?? []).find(item => item.id === record.targetId)
      if (!clip) return validityFailure(record, '反应动画片段已移除或替换。')
      const fp = digestJson({ ...(clip.reactionId.startsWith('rx-net-') ? { equation: clip.equation ?? '' } : {}), reactionId: clip.reactionId, reactionRevision: clip.reactionRevision ?? NOT_PROVIDED, parameters: clip.parameters ?? null, progress: clip.progress ?? null, speed: clip.speed ?? null, layers: clip.layers ?? null })
      if (fp !== record.inputFingerprint) return validityFailure(record, '反应动画参数或来源已变化，需重新核对。')
      return restoredValidity(record, doc, checkedAt)
    }
    if (record.resultKind === 'experiment.prepare') {
      const clip = (doc.experimentClips ?? []).find(item => item.id === record.targetId)
      if (!clip) return validityFailure(record, '实验草稿已移除或替换。')
      const fp = digestJson({ modelId: clip.modelId, modelRevision: clip.modelRevision, parameters: clip.parameters ?? null, title: clip.title ?? '', progress: typeof clip.progress === 'number' ? clip.progress : 0, nativeResult: null, preparedOnly: true })
      if (fp !== record.inputFingerprint) return validityFailure(record, '实验模型/参数已变化，预填证据需重新核对。')
      return restoredValidity(record, doc, checkedAt)
    }
    if (record.resultKind === 'experiment.run') {
      const clip = (doc.experimentClips ?? []).find(item => item.id === record.targetId)
      if (!clip) return validityFailure(record, '实验模型结果的参数 checkpoint 已移除或替换。')
      const result = (record.result && typeof record.result === 'object' && !Array.isArray(record.result) ? record.result : {}) as P4JsonObject
      const nativeResult = result.nativeResult && typeof result.nativeResult === 'object' && !Array.isArray(result.nativeResult) ? result.nativeResult as P4JsonObject : null
      if (!nativeResult) return validityFailure(record, '原生实验结果缺失，不能标记为有效。')
      const fp = digestJson({ modelId: clip.modelId, modelRevision: clip.modelRevision, parameters: clip.parameters ?? null, title: clip.title ?? '', progress: typeof clip.progress === 'number' ? clip.progress : 0, nativeResult, preparedOnly: false })
      if (fp !== record.inputFingerprint) return validityFailure(record, '实验模型/参数/结果快照已变化，计算证据已失效。')
      return restoredValidity(record, doc, checkedAt)
    }
    return record
  })
}

/** Synthesize read-only legacy cards for core measurements with no ledger record. Never persisted as new evidence. */
export function legacyEvidenceForDocument(doc: SceneDocument, projectId: string): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  for (const measurement of doc.measurements) {
    const structure = doc.structures.find(item => item.id === measurement.structureId)
    if (!structure) continue
    const fp = measurementFingerprint(measurement, structure)
    const meta = resourcesForStructure(structure)
    records.push({
      evidenceSchemaVersion: P4_EVIDENCE_SCHEMA_VERSION, evidenceId: `legacy:${measurement.id}`, derivedFrom: [], resultKind: `measurement.${measurement.kind}`,
      targetId: measurement.id, projectRef: { projectId, scope: 'working' }, resources: meta.resources, scientificObjects: [meta.scientificObject],
      participants: [...measurement.pointIds], coordinateMode: measurement.coordinateMode, method: fp.method, engine: { id: 'microchem-native-science', version: NOT_PROVIDED },
      value: measurement.value, unit: measurement.unit, displayPrecision: 4, modelNature: meta.modelNature, source: meta.source,
      calculatedAt: NOT_PROVIDED, inputFingerprint: fp.inputFingerprint,
      validity: { state: 'valid', reasons: ['legacy-ledger-incomplete'], checkedAt: new Date().toISOString(), checkedAgainst: { documentDigest: docDigest(doc) } },
      review: { state: 'applied', actor: 'legacy' }, legacyIncomplete: true, inputSnapshot: fp.snapshot as unknown as P4JsonObject,
    })
  }
  return records
}

/** Applied ledger + legacy cards for display; legacy cards are never included in companion save. */
export function evidenceForWorkingDocument(companion: P4Companion, doc: SceneDocument): EvidenceRecord[] {
  const applied = companion.layers.evidence.records.filter(record => record.review.state === 'applied' || record.review.state === 'superseded')
  const ids = new Set(applied.map(record => record.targetId))
  return [...revalidateEvidenceRecords(applied, doc), ...legacyEvidenceForDocument(doc, companion.projectId).filter(record => !ids.has(record.targetId))]
}

/** Records that belong in a committed companion: applied/history only, no pending/rejected drafts. */
export function committedEvidenceRecords(companion: P4Companion, doc: SceneDocument): EvidenceRecord[] {
  return revalidateEvidenceRecords(companion.layers.evidence.records.filter(record => record.review.state === 'applied' || record.review.state === 'superseded'), doc)
}

export function emptyTeachingLayer(): P4TeachingLayer {
  return { schemaVersion: P4_COMPANION_LAYER_VERSION, notes: [], annotations: [], presentation: { labels: {}, cameraActionIds: [] } }
}

export function emptyP4Companion(projectId: string): P4Companion {
  return {
    format: 'microchem.ui2.companion', schemaVersion: 1, projectId,
    layers: {
      teaching: emptyTeachingLayer(), evidence: { schemaVersion: 1, records: [] }, review: { schemaVersion: 1, batches: [] },
    },
  }
}

function normalizeLabels(value: unknown): { left?: boolean; right?: boolean } {
  const labels = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  return { ...(typeof labels.left === 'boolean' ? { left: labels.left } : {}), ...(typeof labels.right === 'boolean' ? { right: labels.right } : {}) }
}

function normalizeTeachingItem(value: unknown, fallbackKind: 'note' | 'annotation'): import('./types').P4TeachingNoteItem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || typeof raw.text !== 'string') return null
  return {
    id: raw.id, kind: raw.kind === 'annotation' ? 'annotation' : (raw.kind === 'note' ? 'note' : fallbackKind),
    title: typeof raw.title === 'string' ? raw.title : (fallbackKind === 'annotation' ? '教学标注' : '教学讲解'),
    text: raw.text, origin: raw.origin === 'teacher-edited' ? 'teacher-edited' : 'ai', revision: Number.isSafeInteger(raw.revision) ? Number(raw.revision) : 0,
    linkedEvidenceIds: Array.isArray(raw.linkedEvidenceIds) ? raw.linkedEvidenceIds.filter((id): id is string => typeof id === 'string') : [],
    sourceStructureIds: Array.isArray(raw.sourceStructureIds) ? raw.sourceStructureIds.filter((id): id is string => typeof id === 'string') : [],
    ...(Array.isArray(raw.position) && raw.position.length === 3 && raw.position.every(number => typeof number === 'number') ? { position: raw.position as [number, number, number] } : {}),
    ...(typeof raw.measurementId === 'string' ? { measurementId: raw.measurementId } : {}),
    ...(typeof raw.createdAt === 'string' ? { createdAt: raw.createdAt } : {}), ...(typeof raw.confirmedAt === 'string' ? { confirmedAt: raw.confirmedAt } : {}),
  }
}

/** Read-only-normalize companion; malformed/missing never throws, never fabricates content. */
export function normalizeCompanion(raw: unknown, projectId: string): P4CompanionInspection {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { companion: emptyP4Companion(projectId), existed: false, legacyIncomplete: true, warning: raw == null ? undefined : '伴随层内容无效；增强层已隔离为只读空层，核心仍可用。' }
  const input = raw as Record<string, unknown>
  const base = emptyP4Companion(projectId)
  if (input.format !== 'microchem.ui2.companion' || input.schemaVersion !== 1 || input.projectId !== projectId || !input.layers || typeof input.layers !== 'object' || Array.isArray(input.layers)) {
    return { companion: base, existed: false, legacyIncomplete: true, warning: '伴随层格式/身份不匹配；未套用旧内容，核心工程仍可打开。' }
  }
  const layers = input.layers as Record<string, unknown>
  for (const name of ['teaching', 'evidence', 'review']) {
    const layer = layers[name]
    if (!layer || typeof layer !== 'object' || Array.isArray(layer) || (layer as Record<string, unknown>).schemaVersion !== 1) {
      return { companion: base, existed: false, legacyIncomplete: true, warning: `伴随层 ${name} 缺失或版本不支持；未套用旧内容，核心工程仍可打开。` }
    }
  }
  const teachingRaw = layers.teaching as Record<string, unknown>
  const evidenceRaw = layers.evidence as Record<string, unknown>
  const reviewRaw = layers.review as Record<string, unknown>
  const notes = Array.isArray(teachingRaw.notes) ? teachingRaw.notes.map(item => normalizeTeachingItem(item, 'note')).filter((item): item is NonNullable<typeof item> => Boolean(item)) : []
  const annotations = Array.isArray(teachingRaw.annotations) ? teachingRaw.annotations.map(item => normalizeTeachingItem(item, 'annotation')).filter((item): item is NonNullable<typeof item> => Boolean(item)) : []
  const presentationRaw = teachingRaw.presentation && typeof teachingRaw.presentation === 'object' ? teachingRaw.presentation as Record<string, unknown> : {}
  const records = Array.isArray(evidenceRaw.records) ? evidenceRaw.records.filter((record): record is EvidenceRecord => Boolean(record) && typeof record === 'object' && (record as Record<string, unknown>).evidenceSchemaVersion === P4_EVIDENCE_SCHEMA_VERSION && typeof (record as Record<string, unknown>).evidenceId === 'string' && typeof (record as Record<string, unknown>).targetId === 'string').map(record => JSON.parse(JSON.stringify(record)) as EvidenceRecord) : []
  const batches = Array.isArray(reviewRaw.batches) ? reviewRaw.batches.filter((batch): batch is import('./types').P4ApplicationBatch => Boolean(batch) && typeof batch === 'object' && typeof (batch as Record<string, unknown>).batchId === 'string').map(batch => JSON.parse(JSON.stringify(batch)) as import('./types').P4ApplicationBatch) : []
  return {
    companion: {
      format: 'microchem.ui2.companion', schemaVersion: 1, projectId,
      layers: {
        teaching: { schemaVersion: 1, notes, annotations, presentation: {
          labels: normalizeLabels(presentationRaw.labels),
          cameraActionIds: Array.isArray(presentationRaw.cameraActionIds)
            ? [...new Set(presentationRaw.cameraActionIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 512))].slice(-256)
            : [],
        }, ...(typeof teachingRaw.confirmedAt === 'string' ? { confirmedAt: teachingRaw.confirmedAt } : {}) },
        evidence: { schemaVersion: 1, records }, review: { schemaVersion: 1, batches },
      },
    },
    existed: true, legacyIncomplete: records.length === 0,
  }
}

export function cloneCompanion(companion: P4Companion): P4Companion { return JSON.parse(JSON.stringify(companion)) as P4Companion }

function batchAuditSummary(batch: P4ApplicationBatch) {
  return {
    batchId: batch.batchId, draftId: batch.draftId, taskId: batch.taskId, projectId: batch.projectId, scopeId: batch.scopeId,
    itemIds: [...batch.itemIds], itemTypes: [...batch.itemTypes], createdAt: batch.createdAt,
    baseWorkingDigest: batch.baseWorkingDigest, appliedWorkingDigest: batch.appliedWorkingDigest, appliedRevision: batch.appliedRevision,
    status: batch.status, ...(batch.undoneAt ? { undoneAt: batch.undoneAt } : {}),
  }
}

/** Serialize working overlay for a paired save. Pending drafts never enter; heavy undo snapshots are omitted from review audit summaries. */
export function companionForSave(companion: P4Companion, document: SceneDocument): P4Companion {
  const next = cloneCompanion(companion)
  next.layers.evidence.records = committedEvidenceRecords(companion, document).map(record => {
    const clean = { ...record } as EvidenceRecord & { inputSnapshot?: unknown }
    return clean as EvidenceRecord
  })
  next.layers.review.batches = next.layers.review.batches.map(batch => {
    return batchAuditSummary(batch) as P4ApplicationBatch
  })
  return next
}

export function overlayDigest(companion: P4Companion): string {
  return docDigest({
    teaching: companion.layers.teaching,
    evidence: companion.layers.evidence.records.map(record => ({ ...record, validity: { state: record.validity.state } })),
    review: companion.layers.review.batches.map(batchAuditSummary),
  })
}

export function measurementEvidenceForRecord(records: readonly EvidenceRecord[], measurementId: string): EvidenceRecord | undefined {
  return records.find(record => record.targetId === measurementId && record.resultKind.startsWith('measurement.') && record.review.state !== 'rejected')
}
