import { isLessonStep, lessonTargets } from '../lessons/catalog'
import {
  createSceneHistory, executeSceneCommands, type SceneCommand, type SceneDocument, type SceneMeasurement, type SceneView,
} from '../../scene/core'
import { encodeSceneDocument } from '../../scene/core'
import { stableDigest } from '../orchestration/engine'
import type { P3Preview, P3TaskRecord } from '../orchestration/types'
import { canonicalJson, docDigest } from '../evidence/hash'
import {
  buildExperimentEvidence, buildMeasurementEvidence, buildReactionEvidence, buildStructureEvidence, cloneCompanion,
  evidenceForWorkingDocument, legacyEvidenceForDocument, modelNatureLabel, NOT_PROVIDED, revalidateEvidenceRecords,
} from '../evidence/ledger'
import type {
  EvidenceRecord, P4ApplicationBatch, P4Change, P4Companion, P4ReviewDraft, P4ReviewItem, P4TeachingNoteItem,
} from '../evidence/types'

export class P4ReviewError extends Error {
  constructor(readonly code: 'invalid-state' | 'missing-item' | 'not-pending' | 'dependency' | 'stale' | 'conflict' | 'empty-selection' | 'undo-blocked' | 'evidence' | 'blocked' | 'invalid-change', message: string) {
    super(message); this.name = 'P4ReviewError'
  }
}

export function p4DraftId(taskId: string) { return `p4-${taskId}` }
export function recomputeDraftId(scopeId: string) { return `p4-recompute-${scopeId}` }
export function isRecomputeDraftId(draftId: string) { return draftId.startsWith('p4-recompute-') }
export function workingDigest(doc: SceneDocument) { return docDigest(doc) }

export function matchesDraftBase(draft: P4ReviewDraft, working: SceneDocument): boolean {
  const base = draft.p4Review?.baseWorkingDigest ?? draft.baseWorkingDigest
  if (!base) return false
  return base === docDigest(working) || base === stableDigest(encodeSceneDocument(working))
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}
function asString(value: unknown): string | undefined { return typeof value === 'string' ? value : undefined }
function change<T>(collection: P4Change['collection'], id: string, value: T): P4Change { return { collection, id, op: 'set', value: value as unknown } }
function viewLabel(id: string) { return id === 'left' ? '左侧' : id === 'right' ? '右侧' : id }

export interface DerivedP4Review { items: P4ReviewItem[]; evidence: EvidenceRecord[] }

/** Translate the persisted P3 task outputs + isolated draft into four kinds of P4 review items. No model calls, no side effects. */
export function deriveP4Review(task: P3TaskRecord, preview: P3Preview): DerivedP4Review {
  const items: P4ReviewItem[] = []
  const evidence: EvidenceRecord[] = []
  const doc = preview.document
  const projectId = task.projectId
  const taskId = task.taskId
  const plan = task.execution?.plan ?? []
  const baseTime = task.execution?.startedAt ?? NOT_PROVIDED
  const structureItemByStructure = new Map<string, string>()
  const measurementEvidenceByMeasurement = new Map<string, string>()
  const measurementItemByMeasurement = new Map<string, string>()

  // First pass: structures / views added from the local catalog or created by
  // the local RDKit adapter (review order follows plan order).
  for (const node of plan) {
    if (node.status !== 'done' || !['scene.add_structure', 'molecule.create_from_structure', 'molecule.create_from_pubchem', 'molecule.edit_structure'].includes(node.tool)) continue
    const output = asObject(node.output)
    const structureId = asString(output.structureId); const slot = asString(output.slot) ?? 'left'
    const structure = doc.structures.find(item => item.id === structureId)
    if (!structureId || !structure) continue
    const reused = output.reused === true
    const nodeId = `item-${node.id}`
    const view = doc.views.find(item => item.id === asString(output.viewId)) ?? doc.views.find(item => item.structureId === structureId)
    if (!reused) {
      const evId = `ev-${taskId}-${node.id}-structure`
      const record = buildStructureEvidence({ evidenceId: evId, structure, projectId, scope: 'draft', calculatedAt: node.completedAt ?? baseTime })
      evidence.push(record)
      structureItemByStructure.set(structure.id, nodeId)
      const origin = structure.provenance?.origin
      items.push({
        id: nodeId, taskId, tool: node.tool, nodeId: node.id, category: 'structure', type: 'structureChange', state: 'pending',
        title: `结构 · ${structure.title}`, summary: `${structure.kind === 'crystal' ? '晶体' : '分子'} · ${modelNatureLabel(origin as never)}${structure.sourceRevision ? ` · 来源修订 ${structure.sourceRevision}` : ' · 来源修订未提供'}`,
        detail: structure.provenance?.citation ?? '来源引文未提供', objectKind: structure.kind === 'crystal' ? 'crystal' : 'molecule',
        ...(['molecule.create_from_structure', 'molecule.create_from_pubchem'].includes(node.tool) && (output.conformerConverged === false || !(output.identityVerified === true || (output.sourceRecordResolved === true && output.requestedNameAliasVerified === true)))
          ? { automaticApplyBlockedReason: output.conformerConverged === false ? '构象优化未收敛，请先核实结构身份与几何可靠性。' : '结构已由本机化学引擎校验，但物质名称与结构的身份对应尚未由可靠来源确认。先补足身份依据或请教师判断，避免把候选误作已确认物质。' }
          : {}),
        dependsOn: [], changes: [{ ...change('structures', structure.id, structure), ...(node.tool === 'molecule.edit_structure' ? { replaceExisting: true } : {}) }], evidenceIds: [evId], targetIds: [structure.id],
        source: structure.sourceId, nodeCompletedAt: node.completedAt,
      })
      if (view && view.structureId === structure.id) {
        items.push({
          id: `${nodeId}-view`, taskId, tool: node.tool, nodeId: node.id, category: 'view', type: 'viewLayoutChange', state: 'pending',
          title: `视图 · ${viewLabel(slot)}（${structure.title}）`, summary: `将 ${structure.title} 放入${viewLabel(slot)}视图；仅常规放置，不改科学坐标。`,
          dependsOn: [nodeId], changes: [change('views', view.id, view)], evidenceIds: [], targetIds: [view.id], nodeCompletedAt: node.completedAt,
        })
      }
    } else if (view && view.structureId === structure.id) {
      // Reused structure: only a view placement is new (if any). It depends on an existing working object, not a new structure item.
      const existingView = doc.views.find(item => item.id === view.id)
      if (existingView) items.push({
        id: `${nodeId}-view`, taskId, tool: node.tool, nodeId: node.id, category: 'view', type: 'viewLayoutChange', state: 'pending',
        title: `视图 · ${viewLabel(slot)}（复用 ${structure.title}）`, summary: `复用已有结构并放入${viewLabel(slot)}视图。`,
        dependsOn: [], changes: [change('views', view.id, view)], evidenceIds: [], targetIds: [view.id], nodeCompletedAt: node.completedAt,
      })
    }
  }

  // Views / labels / synchronize; measurement; teaching; reaction and experiment objects.
  const lastExperiment = new Map<string, string>()
  for (const node of plan) {
    if (node.status !== 'done' || !['experiment.prepare', 'experiment.run', 'experiment.control', 'experiment.compare'].includes(node.tool)) continue
    const output = asObject(node.output)
    if (output.transient === true) continue
    for (const entry of Array.isArray(output.runs) ? output.runs.map(asObject) : [output]) {
      if (typeof entry.clipId === 'string') lastExperiment.set(entry.clipId, node.id)
    }
  }
  for (const node of plan) {
    if (node.status !== 'done') continue
    const output = asObject(node.output)
    const input = asObject(node.input)
    if (node.tool === 'measurement.angle' || node.tool === 'measurement.distance' || node.tool === 'measurement.dihedral') {
      if (output.reused === true) continue
      const measurementId = asString(output.measurementId)
      const measurement = doc.measurements.find(item => item.id === measurementId)
      if (!measurement) continue
      const structure = doc.structures.find(item => item.id === measurement.structureId)
      if (!structure) continue
      const evId = `ev-${taskId}-${node.id}-measurement`
      const view = doc.views.find(item => item.structureId === structure.id)
      const supercell = Array.isArray(output.supercell) && output.supercell.length === 3 ? output.supercell as [number, number, number] : view?.crystalSupercell
      const record = buildMeasurementEvidence({
        evidenceId: evId, measurement, structure, projectId, scope: 'draft', calculatedAt: node.completedAt ?? baseTime,
        pointLabels: Array.isArray(output.pointLabels) ? output.pointLabels.map(String) : undefined,
        periodic: output.periodic === true, supercell, viewId: view?.id,
      })
      evidence.push(record)
      measurementEvidenceByMeasurement.set(measurement.id, evId)
      const itemId = `item-${node.id}`
      measurementItemByMeasurement.set(measurement.id, itemId)
      const structureItemId = structureItemByStructure.get(structure.id)
      const unit = measurement.unit
      items.push({
        id: itemId, taskId, tool: node.tool, nodeId: node.id, category: 'measurement', type: 'computedResult', state: 'pending',
        title: `本机计算 · ${structure.title} ${measurement.kind === 'angle' ? '键角' : measurement.kind === 'distance' ? '距离' : '二面角'}`,
        summary: `${measurement.value.toFixed(4)} ${unit} · ${measurement.method}${node.tool === 'measurement.distance' && output.periodic ? '（周期）' : ''}`,
        detail: `真实选点 ${measurement.pointIds.join(' → ')}；坐标与结果由本机原生引擎计算。`,
        dependsOn: structureItemId ? [structureItemId] : [], changes: [change('measurements', measurement.id, measurement)],
        evidenceIds: [evId], targetIds: [measurement.id, structure.id], source: structure.sourceId, nodeCompletedAt: node.completedAt,
      })
      continue
    }
    if(node.tool==='chart.plot'){
      const note=doc.notes.find(n=>n.id==='plot-main')
      if(note)items.push({id:'item-'+node.id,taskId,tool:node.tool,nodeId:node.id,category:'view',type:'viewLayoutChange',state:'pending',
        title:note.title,summary:String(output.summary),detail:'本机模型或表达式采样，参数保存在课件中。',dependsOn:[],
        changes:[{...change('notes',note.id,note),replaceExisting:true}],evidenceIds:[],targetIds:[note.id],nodeCompletedAt:node.completedAt})
      continue
    }
    if (node.tool === 'view.update') {
      const ref = asString(input.viewRef) ?? 'left'
      const targets = ref === 'both' ? doc.views : doc.views.filter(view => view.id === ref)
      if (!targets.length) continue
      const changes: P4Change[] = []
      const targetIds: string[] = []
      const dependsOn = new Set<string>()
      for (const view of targets) {
        if (typeof input.display === 'string' || typeof input.background === 'string' || typeof input.supercellSize === 'number') {
          const nextView: SceneView = { ...view, ...(typeof input.display === 'string' ? { display: input.display as SceneView['display'] } : {}), ...(typeof input.background === 'string' ? { background: input.background as SceneView['background'] } : {}), ...(typeof input.supercellSize === 'number' ? { crystalSupercell: [input.supercellSize, input.supercellSize, input.supercellSize] as [number, number, number], selection: [], hidden: [] } : {}) }
          changes.push(change('views', view.id, nextView)); targetIds.push(view.id)
        }
        if (typeof input.labels === 'boolean' && (view.id === 'left' || view.id === 'right')) {
          changes.push(change('presentation', view.id, input.labels)); targetIds.push(view.id)
        }
        const structureItemId = structureItemByStructure.get(view.structureId)
        if (structureItemId) dependsOn.add(structureItemId)
      }
      if (typeof input.synchronize === 'boolean') { changes.push(change('document', 'synchronizeViews', input.synchronize)) }
      if (typeof input.cameraAction === 'string') {
        for (const view of targets) changes.push({ collection: 'presentation', id: `camera:${node.id}:${view.id}`, op: 'set', value: { cameraAction: input.cameraAction, viewId: view.id, requestId: `${task.taskId}:${node.id}:${view.id}` } })
      }
      if (!changes.length) continue
      const changedText = Array.isArray(output.changed) ? output.changed.map(String).join('；') : ''
      const summaryText = changedText || [
        typeof input.display === 'string' ? `显示 ${input.display}` : '', typeof input.background === 'string' ? `背景 ${input.background}` : '',
        typeof input.labels === 'boolean' ? `元素标记 ${input.labels ? '开' : '关'}` : '', typeof input.synchronize === 'boolean' ? `同步旋转 ${input.synchronize ? '开' : '关'}` : '',
      ].filter(Boolean).join('；')
      items.push({
        id: `item-${node.id}`, taskId, tool: node.tool, nodeId: node.id, category: 'view', type: 'viewLayoutChange', state: 'pending',
        title: `视图与显示 · ${ref === 'both' ? '左右两侧' : viewLabel(ref)}`, summary: summaryText,
        detail: '只改变呈现方式/背景/元素标记/同步，不改变坐标、选点或本机测量结果。',
        dependsOn: [...dependsOn], changes, evidenceIds: [], targetIds: [...new Set(targetIds)], nodeCompletedAt: node.completedAt,
      })
      continue
    }
    if (node.tool === 'teaching.explain') {
      const noteId = asString(output.noteId)
      const note = doc.notes.find(item => item.id === noteId)
      if (!note) continue
      const lessonStep = doc.steps.find(s => s.id === output.lessonStepId && isLessonStep(s))
      const linkedMeasurementIds = note.evidence.map(item => item.id)
      const linkedEvidenceIds = linkedMeasurementIds.map(id => measurementEvidenceByMeasurement.get(id)).filter((id): id is string => Boolean(id))
      const linkedItemIds = linkedMeasurementIds.map(id => measurementItemByMeasurement.get(id)).filter((id): id is string => Boolean(id))
      const teaching: P4TeachingNoteItem = {
        id: note.id, kind: 'note', title: note.title || 'AI 讲解建议', text: note.text, origin: 'ai', revision: 0,
        linkedEvidenceIds, sourceStructureIds: [...new Set(note.evidence.map(item => item.structureId))], createdAt: node.completedAt,
      }
      items.push({
        id: `item-${node.id}`, taskId, tool: node.tool, nodeId: node.id, category: 'teaching', type: 'teachingNote', state: 'pending',
        title: `讲解 · ${teaching.title}`, summary: note.text.slice(0, 170), detail: 'AI 起草的教学讲解，不是科学测量证据；默认不选。教师可编辑后独立采用。',
        dependsOn: [], changes: lessonStep ? [change('steps', lessonStep.id, { ...lessonStep, description: note.text })] : [], evidenceIds: [], linkedEvidenceIds, linkedItemIds, teaching, targetIds: [note.id], nodeCompletedAt: node.completedAt,
      })
      continue
    }
    if (node.tool === 'annotation.add') {
      const annotationId = asString(output.annotationId)
      const annotation = doc.annotations.find(item => item.id === annotationId)
      if (!annotation) continue
      const structure = doc.structures.find(item => item.id === annotation.structureId)
      const teaching: P4TeachingNoteItem = {
        id: annotation.id, kind: 'annotation', title: `教学标注 · ${structure?.title ?? '结构'}`, text: annotation.text, origin: 'ai', revision: 0,
        linkedEvidenceIds: [], sourceStructureIds: annotation.structureId ? [annotation.structureId] : [], createdAt: node.completedAt,
        ...(annotation.position ? { position: [...annotation.position] as [number, number, number] } : {}),
        ...(annotation.measurementId ? { measurementId: annotation.measurementId } : {}),
      }
      items.push({
        id: `item-${node.id}`, taskId, tool: node.tool, nodeId: node.id, category: 'teaching', type: 'teachingNote', state: 'pending',
        title: `标注 · ${structure?.title ?? '教学标注'}`, summary: annotation.text, detail: 'AI 教学标注属于教学层，不是科学证据；默认不选，不改变测量。',
        dependsOn: [], changes: [], evidenceIds: [], linkedItemIds: structure ? [...(structureItemByStructure.get(structure.id) ? [structureItemByStructure.get(structure.id)!] : [])] : [],
        linkedEvidenceIds: annotation.measurementId ? [...(measurementEvidenceByMeasurement.get(annotation.measurementId) ? [measurementEvidenceByMeasurement.get(annotation.measurementId)!] : [])] : [],
        teaching, targetIds: [annotation.id], nodeCompletedAt: node.completedAt,
      })
      continue
    }
    if (node.tool === 'reaction.play' || node.tool === 'reaction.compare') {
      const clipIds = Array.isArray(output.clips) ? output.clips.map(value => asString(asObject(value).clipId)).filter((value): value is string => Boolean(value))
        : [asString(output.clipId)].filter((value): value is string => Boolean(value))
      for (const [index, clipId] of clipIds.entries()) {
        const clip = (doc.reactionClips ?? []).find(item => item.id === clipId)
        if (!clip) continue
        const evId = `ev-${taskId}-${node.id}-reaction-${index}`
        evidence.push(buildReactionEvidence({ evidenceId: evId, clip, projectId, calculatedAt: node.completedAt ?? baseTime }))
        items.push({
          id: clipIds.length > 1 ? `item-${node.id}-${index}` : `item-${node.id}`, taskId, tool: node.tool, nodeId: node.id, category: 'structure', type: 'structureChange', state: 'pending',
          title: `反应动画 · ${clip.title}`, summary: clip.equation || '本机已有反应动画', detail: clip.reactionId.startsWith('rx-net-') ? '根据方程式生成的理论计量动画，条件及反应可行性待核实。' : '引用已有反应场景库中的动画片段。',
          objectKind: 'reaction', dependsOn: [], changes: [change('reactionClips', clip.id, clip)], evidenceIds: [evId], targetIds: [clip.id], source: clip.reactionId, nodeCompletedAt: node.completedAt,
        })
      }
      continue
    }
    if (node.tool === 'experiment.prepare' || node.tool === 'experiment.run' || node.tool === 'experiment.control' || node.tool === 'experiment.compare') {
      if (output.transient === true) continue
      const records = Array.isArray(output.runs) ? output.runs.map(asObject) : [output]
      for (const [index, record] of records.entries()) {
        const clipId = asString(record.clipId)
        const clip = (doc.experimentClips ?? []).find(item => item.id === clipId)
        if (!clip || lastExperiment.get(clip.id) !== node.id) continue
        // A later control may have superseded this node. Never bind an earlier reading to the final checkpoint.
        if ((record.progress !== undefined && record.progress !== clip.progress) ||
            (record.parameters && canonicalJson(record.parameters) !== canonicalJson(clip.parameters))) continue
        const sample = asObject(record.nativeResult)
        const ran = Object.keys(sample).length > 0
        const evId = `ev-${taskId}-${node.id}-experiment-${index}`
        const requestedProgress = typeof record.requestedProgress === 'number' ? record.requestedProgress : undefined
        evidence.push(buildExperimentEvidence({ evidenceId: evId, clip, projectId, calculatedAt: node.completedAt ?? baseTime, requestedProgress,
          ...(ran ? { nativeResult: sample as import('../evidence/types').P4JsonObject } : {}) }))
        const nativeValues = asObject(sample.values)
        const shortValues = Object.entries(nativeValues).filter(([, v]) => v != null && typeof v !== 'object').slice(0, 4).map(([key, value]) => `${key}: ${typeof value === 'number' ? Number(value).toPrecision(4) : String(value)}`).join('；')
        items.push({
          id: records.length > 1 ? `item-${node.id}-${index}` : `item-${node.id}`, taskId, tool: node.tool, nodeId: node.id, category: 'structure', type: 'structureChange', state: 'pending',
          title: `${ran ? '实验结果' : '实验准备'} · ${clip.title}`,
          summary: ran ? `${sample.progressLabel ? String(sample.progressLabel) + ' · ' : ''}${shortValues || clip.modelId}` : `参数预填 · ${clip.modelId} · 尚未运行模拟`,
          detail: ran ? `原生结果来自 ${String(sample.method ?? '原生计算接口')} 产生。${String(sample.assumptions ?? '')}` : '只准备并校验实验参数；尚未运行模拟。',
          objectKind: 'experiment', dependsOn: [], changes: [change('experimentClips', clip.id, clip)], evidenceIds: [evId], targetIds: [clip.id], source: clip.modelId, nodeCompletedAt: node.completedAt,
        })
      }
      continue
    }
  }
  // Persist only the final, native v1 steps produced by successful operations.
  // A new explanation can cite an actual experiment dependency, never the
  // wording of a proposed action. A superseded condition cannot stand in for it.
  for (const item of items) {
    if (item.teaching?.kind !== 'note') continue
    const node = plan.find(n => n.id === item.nodeId)
    for (const dep of plan.filter(n => node?.dependsOn.includes(n.id) && n.status === 'done' &&
      (n.tool === 'experiment.run' || n.tool === 'experiment.compare' || n.tool === 'experiment.control'))) {
      const data = asObject(dep.output)
      const samples = (Array.isArray(data.runs) ? data.runs : [data]).map(asObject)
        .filter(record => record.nativeResult && record.clipId)
      for (const sample of samples) {
        const owner = items.find(i => i.nodeId === dep.id && i.objectKind === 'experiment' && i.targetIds?.includes(String(sample.clipId)))
        if (!owner) {
          item.blockedReason = '讲解所依据的实验条件已变化，请以当前结果重新生成。'
          continue
        }
        item.dependsOn.push(owner.id)
        item.linkedItemIds?.push(owner.id)
        item.teaching.linkedEvidenceIds.push(...owner.evidenceIds)
      }
    }
  }
  // Group related edits so a reordered copy cannot be applied without its bindings.
  const operations = plan.filter(n => n.status === 'done' && (n.tool === 'lesson.compose' || n.tool === 'lesson.revise'))
  const last = operations.at(-1)
  if (last) {
    const touched = new Set(operations.flatMap(n => {
      const rows = asObject(n.output).steps
      return Array.isArray(rows) ? rows.map(row => asString(asObject(row).stepId)) : []
    }))
    const steps = doc.steps.filter(step => touched.has(step.id) && isLessonStep(step))
    if (steps.length) {
      const targets = steps.map(step => lessonTargets(doc, step))
      const sources = [...new Set(targets.map(t => t.assetId).filter(Boolean))]
      const required = new Set(targets.flatMap(t => [...t.structureIds, ...(t.clipId ? [t.clipId] : [])]))
      const deps = items.filter(i => i.category !== 'teaching' && i.changes.some(c =>
        ['structures', 'reactionClips', 'experimentClips'].includes(c.collection) && required.has(c.id)))
      for (const item of items) {
        if (item.teaching && item.changes.some(c => c.collection === 'steps' && touched.has(c.id)))
          item.dependsOn.push('item-' + last.id)
      }
      const changes = steps.map(step => change('steps', step.id, step))
      if (operations.some(n => asObject(n.output).reordered === true))
        changes.push(change('document', 'lessonOrder', doc.steps.map(step => step.id)))
      items.push({ id: 'item-' + last.id, taskId, tool: last.tool, nodeId: last.id, category: 'view',
        type: 'viewLayoutChange', state: 'pending', objectKind: 'resource',
        title: '教学场景 · ' + steps.length + ' 个步骤', summary: steps.map(s => s.title).join(' → ').slice(0,200),
        detail: '原生教学步骤副本，保留原素材。自拟讲解和问题独立待审。',
        source: sources.join(' · '), targetIds: steps.map(s => s.id), dependsOn: deps.map(d => d.id),
        changes, evidenceIds: [], nodeCompletedAt: last.completedAt })
    }
  }
  const order: Record<string, number> = { structure: 0, view: 1, measurement: 2, teaching: 3 }
  items.sort((a, b) => (order[a.category] ?? 9) - (order[b.category] ?? 9))
  return { items, evidence }
}

export function materializeP4Draft(input: { task: P3TaskRecord; preview: P3Preview; workingDocument: SceneDocument; now?: string }): P4ReviewDraft {
  const { task, preview, workingDocument } = input
  if (!task.execution) throw new P4ReviewError('invalid-state', '任务缺少执行账本，不能审核。')
  if (!task.scopeId) throw new P4ReviewError('invalid-state', '任务缺少项目作用域身份。')
  const derived = deriveP4Review(task, preview)
  const now = input.now ?? new Date().toISOString()
  const baseWorkingDigest = task.execution.baseWorkingDigest ?? docDigest(workingDocument)
  const baseWorkingRevision = task.execution.baseWorkingRevision ?? workingDocument.revision
  return {
    draftId: p4DraftId(task.taskId), taskId: task.taskId, projectId: task.projectId, scopeId: task.scopeId, revision: 0,
    status: derived.items.some(item => item.state === 'pending') ? 'awaiting_review' : 'fully_resolved',
    baseWorkingVersion: baseWorkingRevision, baseWorkingDigest, items: derived.items, evidence: derived.evidence, createdAt: now,
    p4Review: { schemaVersion: 1, taskId: task.taskId, scopeId: task.scopeId, baseWorkingDigest, baseWorkingRevision, derivedFromP3: true },
    editor: { sceneText: preview.sceneText, title: preview.document.title, goal: task.goal },
  }
}

export function resolveP4DraftStatus(items: P4ReviewItem[]): P4ReviewDraft['status'] {
  const pending = items.filter(item => item.state === 'pending' || item.state === 'blocked').length
  const applied = items.some(item => item.state === 'applied')
  if (pending > 0) return applied ? 'partially_applied' : 'awaiting_review'
  return applied ? 'fully_resolved' : 'abandoned'
}

export function defaultScienceSelection(items: readonly P4ReviewItem[]): string[] {
  return items.filter(item => item.category !== 'teaching' && (item.state === 'pending')).map(item => item.id)
}

function structureIdOfChange(change: P4Change): string | undefined {
  const value = asObject(change.value)
  if (change.collection === 'views') return asString(value.structureId)
  if (change.collection === 'measurements') return asString(value.structureId)
  return undefined
}

/** Compute blocked reasons for all pending/blocked items under the current selection. Unselected parents block dependents without auto-selecting. */
export function evaluateP4Selection(items: readonly P4ReviewItem[], selectedIds: readonly string[], workingDocument: SceneDocument): { blocked: Record<string, string>; selectable: string[]; blockedIds: string[] } {
  const byId = new Map(items.map(item => [item.id, item]))
  const selected = new Set(selectedIds)
  const addedStructureIds = new Set<string>()
  for (const id of selected) {
    const item = byId.get(id)
    if (!item || item.state !== 'pending') continue
    for (const change of item.changes) if (change.collection === 'structures') { const value = asObject(change.value); if (asString(value.id)) addedStructureIds.add(asString(value.id)!) }
  }
  const workingStructures = new Set(workingDocument.structures.map(structure => structure.id))
  const workingViews = new Map(workingDocument.views.map(view => [view.id, view]))
  const blocked: Record<string, string> = {}
  let changed = true
  while (changed) {
    changed = false
    for (const item of items) {
      if (item.state !== 'pending' && item.state !== 'blocked') continue
      if (blocked[item.id]) continue
      let reason: string | undefined
      for (const depId of item.dependsOn) {
        const dependency = byId.get(depId)
        if (!dependency) { reason = '依赖的审核项已不存在'; break }
        if (dependency.state === 'rejected') { reason = `依赖项“${dependency.title}”已拒绝，需先重新允许或取消本项目`; break }
        if (dependency.state === 'blocked' || blocked[depId]) { reason = `依赖项“${dependency.title}”尚未可应用`; break }
        if (dependency.state === 'applied') continue
        if (!selected.has(depId)) { reason = `需要先勾选并应用“${dependency.title}”`; break }
      }
      if (!reason) {
        for (const ch of item.changes) {
          if (ch.collection === 'structures' && !ch.replaceExisting) {
            const value = asObject(ch.value); const id = asString(value.id)
            if (id && workingStructures.has(id)) { reason = '项目中已有同 ID 结构；为避免重复创建，请刷新草稿或放弃此结构项'; break }
          }
          const structureId = structureIdOfChange(ch)
          if (structureId) {
            const available = workingStructures.has(structureId) || addedStructureIds.has(structureId)
            if (!available) { reason = `依赖的结构（${structureId.slice(0, 8)}…）尚未应用到项目`; break }
            if (ch.collection === 'views') {
              const existing = workingViews.get(ch.id)
              const value = asObject(ch.value)
              if (existing && value.structureId && existing.structureId !== value.structureId) {
                // Replacing a view target is allowed only when the old target is not being silently removed by this batch; P4 add-only tasks do not replace working objects.
              }
            }
          }
        }
      }
      if (reason) { blocked[item.id] = reason; changed = true }
    }
  }
  const selectable = items.filter(item => (item.state === 'pending' || item.state === 'blocked') && !blocked[item.id]).map(item => item.id)
  return { blocked, selectable, blockedIds: Object.keys(blocked) }
}

export interface P4EvidenceContext {
  draftEvidence?: readonly EvidenceRecord[]
  draftDocument?: SceneDocument
}

/** Evidence-aware selection evaluation for UI; adds invalid/error evidence reasons. */
export function evaluateP4Review(items: readonly P4ReviewItem[], selectedIds: readonly string[], workingDocument: SceneDocument, context: P4EvidenceContext = {}): { blocked: Record<string, string>; selectable: string[] } {
  const base = evaluateP4Selection(items, selectedIds, workingDocument)
  const blocked = { ...base.blocked }
  const records = new Map((context.draftEvidence ?? []).map(record => [record.evidenceId, record]))
  for (const item of items) {
    if (item.state !== 'pending' && item.state !== 'blocked') continue
    if (blocked[item.id]) continue
    if (item.blockedReason) { blocked[item.id] = item.blockedReason; continue }
    for (const evId of item.evidenceIds) {
      const record = records.get(evId)
      if (!record) { blocked[item.id] = '缺少可验证的证据记录，不能应用'; break }
      if (record.validity.state === 'error') { blocked[item.id] = record.validity.reasons[0] ?? '本机计算异常，不能应用'; break }
      if (record.validity.state !== 'valid') { blocked[item.id] = record.validity.reasons[0] ?? '证据已失效，需先重新核对'; break }
    }
  }
  return { blocked, selectable: items.filter(item => (item.state === 'pending' || item.state === 'blocked') && !blocked[item.id]).map(item => item.id) }
}

/** Science-only, evidence-valid subset eligible for reversible automatic application. */
export function automaticScienceSelection(items: readonly P4ReviewItem[], workingDocument: SceneDocument, draftEvidence: readonly EvidenceRecord[] = []): string[] {
  const requested = defaultScienceSelection(items).filter(id => !items.find(item => item.id === id)?.automaticApplyBlockedReason)
  if (!requested.length) return []
  const evaluation = evaluateP4Review(items, requested, workingDocument, { draftEvidence })
  return requested.filter(id => evaluation.selectable.includes(id))
}

function labelsFromCompanion(companion: P4Companion) { return { ...companion.layers.teaching.presentation.labels } }

function commandForChange(change: P4Change): SceneCommand | null {
  const value = change.value
  if (change.collection === 'structures') return change.replaceExisting ? { type: 'structure.replace', structure: value as never } : { type: 'structure.add', structure: value as never }
  if (change.collection === 'views') return { type: 'view.set', view: value as never }
  if (change.collection === 'measurements') return { type: 'measurement.upsert', measurement: value as never }
  if (change.collection === 'reactionClips') return { type: 'reaction.upsert', clip: value as never }
  if (change.collection === 'experimentClips') return { type: 'experiment.upsert', clip: value as never }
  if (change.collection === 'annotations') return { type: 'annotation.upsert', annotation: value as never }
  if (change.collection === 'steps') return { type: 'step.upsert', step: value as never }
  if (change.collection === 'document' && change.id === 'lessonOrder') return { type: 'step.reorder', ids: value as string[] }
  if (change.collection === 'notes') return { type: 'note.upsert', note: value as never }
  if (change.collection === 'document' && change.id === 'synchronizeViews') return { type: 'comparison.setSynchronization', synchronized: value === true }
  return null
}

export interface ApplyP4Input {
  workingDocument: SceneDocument; workingCompanion: P4Companion; draft: P4ReviewDraft; selectedIds: string[]; actor?: 'teacher' | 'system'
  batchId?: string; now?: string; scopeId?: string;
}
export interface ApplyP4Result {
  document: SceneDocument; companion: P4Companion; draft: P4ReviewDraft; batch: P4ApplicationBatch;
  duplicate: boolean; appliedIds: string[]; invalidatedOldEvidenceIds: string[];
}

/**
 * Pure planning/application of the selected pending items as one atomic batch.
 * Caller must persist the returned draft to the P1 ledger first, then commit
 * document/companion to the working copy. Any validation failure leaves inputs untouched.
 */
export function applyP4Selection(input: ApplyP4Input): ApplyP4Result {
  const now = input.now ?? new Date().toISOString()
  const { workingDocument, workingCompanion, draft } = input
  if (draft.projectId !== workingCompanion.projectId) throw new P4ReviewError('invalid-state', '草稿、项目与伴随层身份不一致。')
  if (!['awaiting_review', 'partially_applied'].includes(draft.status)) throw new P4ReviewError('invalid-state', '此草稿当前不可应用（未到审核态或已结束）。')
  const batchId = input.batchId ?? `batch-${crypto.randomUUID()}`
  const existing = workingCompanion.layers.review.batches.find(batch => batch.batchId === batchId)
  if (existing) {
    if (existing.status !== 'applied') throw new P4ReviewError('undo-blocked', '该应用批次已撤销，请重新选择后生成新批次。')
    return { document: workingDocument, companion: workingCompanion, draft, batch: existing, duplicate: true, appliedIds: existing.itemIds, invalidatedOldEvidenceIds: [] }
  }
  if (!matchesDraftBase(draft, workingDocument)) throw new P4ReviewError('stale', '项目工作副本已变化，草稿基于旧版本；未应用任何更改。请重新核验或放弃旧草稿。')
  const selected = [...new Set(input.selectedIds)]
  if (!selected.length) throw new P4ReviewError('empty-selection', '请先选择至少一项有效成果。')
  const byId = new Map(draft.items.map(item => [item.id, item]))
  for (const id of selected) {
    const item = byId.get(id)
    if (!item) throw new P4ReviewError('missing-item', '所选审核项不存在。')
    if (input.actor === 'system' && item.category === 'teaching') throw new P4ReviewError('blocked', '教学文字必须由教师审核。')
    if (item.state !== 'pending') throw new P4ReviewError('not-pending', `“${item.title}”当前不是待审核状态（${item.state}），不会重复应用。`)
  }
  const evaluation = evaluateP4Review(draft.items, selected, workingDocument, { draftEvidence: draft.evidence })
  for (const id of selected) if (evaluation.blocked[id]) throw new P4ReviewError('blocked', evaluation.blocked[id]!)
  // No selected item may silently depend on a pending/unselected item.
  const selectedSet = new Set(selected)
  for (const id of selected) {
    const item = byId.get(id)!
    for (const depId of item.dependsOn) {
      const dep = byId.get(depId)
      if (!dep) throw new P4ReviewError('dependency', '依赖项不存在。')
      if (dep.state !== 'applied' && !selectedSet.has(depId)) throw new P4ReviewError('dependency', `需要先应用“${dep.title}”。`)
    }
  }
  const order: Record<string, number> = { structure: 0, view: 1, measurement: 2, teaching: 3 }
  const ordered = [...selected].map(id => byId.get(id)!).sort((a, b) => (order[a.category] ?? 9) - (order[b.category] ?? 9))
  const commands: SceneCommand[] = []
  const addedStructureIds: string[] = []
  for (const item of ordered) {
    for (const ch of item.changes) {
      const command = commandForChange(ch)
      if (command) { commands.push(command); if (ch.collection === 'structures') { const value = asObject(ch.value); if (asString(value.id)) addedStructureIds.push(asString(value.id)!) } }
    }
  }
  let nextDocument: SceneDocument
  try {
    if (commands.length) {
      const executed = executeSceneCommands(createSceneHistory(workingDocument), commands)
      nextDocument = executed.document
    } else nextDocument = JSON.parse(JSON.stringify(workingDocument)) as SceneDocument
  } catch (error) {
    throw new P4ReviewError('conflict', `应用未执行，工作副本保持不变：${error instanceof Error ? error.message : '原生场景命令拒绝该更改。'}`)
  }
  // Verify newly added structures/views/measurements references landed as expected before any commit.
  for (const id of addedStructureIds) if (!nextDocument.structures.some(structure => structure.id === id)) throw new P4ReviewError('invalid-change', '结构更改未写入候选项目；整批未应用。')
  const evidenceById = new Map(draft.evidence.map(record => [record.evidenceId, record]))
  const chosenEvidence: EvidenceRecord[] = []
  for (const item of ordered) for (const evId of item.evidenceIds) {
    const record = evidenceById.get(evId)
    if (!record) throw new P4ReviewError('evidence', `“${item.title}”缺少证据记录，不能应用。`)
    if (record.validity.state !== 'valid') throw new P4ReviewError('evidence', `“${item.title}”证据无效（${record.validity.reasons[0] ?? record.validity.state}），不能应用。`)
    chosenEvidence.push(record)
  }
  // Revalidate exact evidence against the candidate document; a changed/mismatched input blocks the whole batch.
  const revalidated = revalidateEvidenceRecords(chosenEvidence, nextDocument, now)
  for (const record of revalidated) {
    if (record.validity.state !== 'valid') throw new P4ReviewError('evidence', `应用前复核失败：${record.validity.reasons[0] ?? '证据与候选项目不匹配'}；整批未应用。`)
  }
  const nextCompanion = cloneCompanion(workingCompanion)
  const previousLabels = labelsFromCompanion(workingCompanion)
  const nextLabels = { ...previousLabels }
  for (const item of ordered) {
    for (const ch of item.changes) if (ch.collection === 'presentation' && (ch.id === 'left' || ch.id === 'right') && typeof ch.value === 'boolean') nextLabels[ch.id] = ch.value
  }
  nextCompanion.layers.teaching.presentation.labels = nextLabels
  const previousEvidence: Record<string, EvidenceRecord | null> = {}
  const evidenceAddedIds: string[] = []
  const invalidatedOld: string[] = []
  for (const record of revalidated) {
    const before = nextCompanion.layers.evidence.records.find(entry => entry.evidenceId === record.evidenceId)
    if (!(record.evidenceId in previousEvidence)) previousEvidence[record.evidenceId] = before ? JSON.parse(JSON.stringify(before)) as EvidenceRecord : null
    const applied: EvidenceRecord = {
      ...record, projectRef: { ...record.projectRef, scope: 'working', baseRevision: nextDocument.revision }, review: { state: 'applied', actor: input.actor ?? 'teacher', at: now, batchId },
      appliedAt: now, appliedBatchId: batchId, validity: { state: 'valid', reasons: [], checkedAt: now, checkedAgainst: { objectIds: record.scientificObjects.map(item => item.objectId), documentDigest: docDigest(nextDocument) } },
    }
    const index = nextCompanion.layers.evidence.records.findIndex(entry => entry.evidenceId === record.evidenceId)
    if (index >= 0) nextCompanion.layers.evidence.records[index] = applied
    else nextCompanion.layers.evidence.records.push(applied)
    evidenceAddedIds.push(record.evidenceId)
    if (record.supersedes) {
      const old = nextCompanion.layers.evidence.records.find(entry => entry.evidenceId === record.supersedes)
      if (old) {
        if (!(old.evidenceId in previousEvidence)) previousEvidence[old.evidenceId] = JSON.parse(JSON.stringify(old)) as EvidenceRecord
        old.review = { ...old.review, state: 'superseded' }
        old.validity = { ...old.validity, state: 'invalidated', reasons: ['已被新的重算结果替代。'], checkedAt: now }
        old.invalidatedAt = now; old.invalidatedReason = `superseded by ${record.evidenceId}`
        invalidatedOld.push(old.evidenceId)
      }
    }
  }
  const teachingAddedIds: string[] = []
  for (const item of ordered) {
    if (!item.teaching) continue
    if (item.teaching.kind === 'note') nextCompanion.layers.teaching.notes = [...nextCompanion.layers.teaching.notes.filter(note => note.id !== item.teaching!.id), { ...item.teaching, origin: item.teaching.origin, confirmedAt: now }]
    else nextCompanion.layers.teaching.annotations = [...nextCompanion.layers.teaching.annotations.filter(note => note.id !== item.teaching!.id), { ...item.teaching, confirmedAt: now }]
    teachingAddedIds.push(item.teaching.id)
  }
  if (teachingAddedIds.length) nextCompanion.layers.teaching.confirmedAt = now
  const batch: P4ApplicationBatch = {
    batchId, draftId: draft.draftId, taskId: draft.taskId, projectId: draft.projectId, scopeId: input.scopeId ?? draft.scopeId ?? '', itemIds: selected,
    itemTypes: [...new Set(ordered.map(item => item.type))], createdAt: now, baseWorkingDigest: docDigest(workingDocument),
    appliedWorkingDigest: docDigest(nextDocument), appliedRevision: nextDocument.revision, status: 'applied',
    previousDocument: JSON.parse(JSON.stringify(workingDocument)) as SceneDocument, previousLabels, evidenceAddedIds,
    previousEvidence, teachingAddedIds,
  }
  nextCompanion.layers.review.batches.push(batch)
  const nextItems: P4ReviewItem[] = draft.items.map(item => selectedSet.has(item.id) ? {
    ...item, state: 'applied' as const, appliedBatchId: batchId, appliedAt: now, blockedReason: undefined,
  } : { ...item })
  const nextDigest = docDigest(nextDocument)
  const nextDraft: P4ReviewDraft = {
    ...draft, items: nextItems, status: resolveP4DraftStatus(nextItems), baseWorkingVersion: nextDocument.revision, baseWorkingDigest: nextDigest,
    p4Review: draft.p4Review ? { ...draft.p4Review, baseWorkingDigest: nextDigest, baseWorkingRevision: nextDocument.revision } : undefined,
  }
  return { document: nextDocument, companion: nextCompanion, draft: nextDraft, batch, duplicate: false, appliedIds: selected, invalidatedOldEvidenceIds: invalidatedOld }
}

/** Persist a native camera result once it has actually run in the working view.
 * Keep the application batch digest aligned with the reversible view command so
 * undo remains valid, and remember the request id so save/reopen never replays it.
 */
export function recordAppliedPresentationCamera(input: {
  workingDocument: SceneDocument
  workingCompanion: P4Companion
  taskId: string
  actionId: string
  previousDocument: SceneDocument
  now?: string
}): P4Companion {
  const { workingDocument, workingCompanion, taskId, actionId, previousDocument } = input
  if (!taskId || !actionId || workingDocument.id !== previousDocument.id || workingCompanion.projectId !== workingDocument.id) return workingCompanion
  const ids = workingCompanion.layers.teaching.presentation.cameraActionIds ?? []
  if (ids.includes(actionId)) return workingCompanion
  const next = cloneCompanion(workingCompanion)
  next.layers.teaching.presentation.cameraActionIds = [...ids, actionId].slice(-256)
  const batch = [...next.layers.review.batches].reverse().find(entry => entry.taskId === taskId && entry.status === 'applied')
  if (batch && batch.appliedWorkingDigest === docDigest(previousDocument)) {
    batch.appliedWorkingDigest = docDigest(workingDocument)
    batch.appliedRevision = workingDocument.revision
  }
  return next
}

export interface UndoP4Input { workingDocument: SceneDocument; workingCompanion: P4Companion; draft: P4ReviewDraft; now?: string; batchId?: string }
export interface UndoP4Result { document: SceneDocument; companion: P4Companion; draft: P4ReviewDraft; batch: P4ApplicationBatch }

export function undoLatestP4Batch(input: UndoP4Input): UndoP4Result {
  const now = input.now ?? new Date().toISOString()
  const { workingDocument, workingCompanion, draft } = input
  const active = workingCompanion.layers.review.batches.filter(batch => batch.status === 'applied')
  const batch = active.at(-1)
  if (!batch) throw new P4ReviewError('undo-blocked', '没有可撤销的应用批次。')
  if (input.batchId && input.batchId !== batch.batchId) throw new P4ReviewError('undo-blocked', '只能按逆序撤销最近一次应用；后续应用批次仍然生效，本次未撤销。')
  if (!batch.previousDocument) throw new P4ReviewError('undo-blocked', '此批次缺少可安全还原的会话快照（可能来自重开后的已提交记录）；不会破坏后续编辑。')
  if (docDigest(workingDocument) !== batch.appliedWorkingDigest) throw new P4ReviewError('undo-blocked', '应用之后项目已有其他修改，无法整体撤销；未改动当前项目。请逐项核对或手动处理。')
  const restored: SceneDocument = JSON.parse(JSON.stringify(batch.previousDocument)) as SceneDocument
  restored.revision = Math.max(workingDocument.revision + 1, batch.previousDocument.revision + 1)
  const nextCompanion = cloneCompanion(workingCompanion)
  nextCompanion.layers.teaching.presentation.cameraActionIds = (nextCompanion.layers.teaching.presentation.cameraActionIds ?? [])
    .filter(id => !id.startsWith(`${batch.taskId}:`))
  // Restore evidence ledger entries touched by the batch.
  const previousEvidence = batch.previousEvidence ?? {}
  nextCompanion.layers.evidence.records = nextCompanion.layers.evidence.records.flatMap(record => {
    if (!(record.evidenceId in previousEvidence)) return [record]
    const previous = previousEvidence[record.evidenceId]
    return previous ? [JSON.parse(JSON.stringify(previous)) as EvidenceRecord] : []
  })
  // Keep any superseded record that was not in previousEvidence? It was captured under previousEvidence; if absent, leave.
  // Remove teaching items added by this batch.
  const removeTeaching = new Set(batch.teachingAddedIds ?? [])
  nextCompanion.layers.teaching.notes = nextCompanion.layers.teaching.notes.filter(note => !removeTeaching.has(note.id))
  nextCompanion.layers.teaching.annotations = nextCompanion.layers.teaching.annotations.filter(note => !removeTeaching.has(note.id))
  nextCompanion.layers.teaching.presentation.labels = { ...(batch.previousLabels ?? {}) }
  const index = nextCompanion.layers.review.batches.findIndex(entry => entry.batchId === batch.batchId)
  if (index >= 0) nextCompanion.layers.review.batches[index] = { ...nextCompanion.layers.review.batches[index]!, status: 'undone', undoneAt: now }
  const batchIds = new Set(batch.itemIds)
  const nextItems: P4ReviewItem[] = draft.items.map(item => batchIds.has(item.id) && item.state === 'applied' && (!item.appliedBatchId || item.appliedBatchId === batch.batchId)
    ? { ...item, state: 'pending' as const, appliedBatchId: undefined, appliedAt: undefined, blockedReason: undefined } : { ...item })
  const nextDigest = docDigest(restored)
  const nextDraft: P4ReviewDraft = {
    ...draft, items: nextItems, status: resolveP4DraftStatus(nextItems), baseWorkingVersion: restored.revision, baseWorkingDigest: nextDigest,
    p4Review: draft.p4Review ? { ...draft.p4Review, baseWorkingDigest: nextDigest, baseWorkingRevision: restored.revision } : undefined,
  }
  return { document: restored, companion: nextCompanion, draft: nextDraft, batch: { ...batch, status: 'undone', undoneAt: now } }
}

/** Build a teacher-triggered recompute pending item + its new evidence record (not yet applied). */
export function makeRecomputeItem(input: { record: EvidenceRecord; newEvidence: EvidenceRecord; measurement?: SceneMeasurement; taskId: string; now?: string }): P4ReviewItem {
  const now = input.now ?? new Date().toISOString()
  const failed = input.newEvidence.validity.state === 'error'
  const measured = input.measurement
  const titleTarget = input.record.resultKind.endsWith('angle') ? '键角' : input.record.resultKind.endsWith('distance') ? '距离' : '测量'
  return {
    id: `recompute-${input.record.evidenceId}`, taskId: input.taskId, tool: 'recompute', nodeId: `recompute:${input.record.evidenceId}`, category: 'measurement', type: 'computedResult', state: 'pending',
    title: `${failed ? '重算异常' : '重新计算'} · ${titleTarget}`, summary: failed ? `未生成有效结果：${input.newEvidence.validity.reasons[0] ?? '零距离异常'}` : `${input.newEvidence.value?.toFixed(4)} ${input.newEvidence.unit} · ${input.newEvidence.method.label}`,
    detail: `本机原生引擎对当前结构/选点重新计算；${failed ? '失败不会覆盖旧测量' : '新证据取代旧记录，待教师审核后应用'}。`,
    dependsOn: [], changes: measured && !failed ? [change('measurements', measured.id, measured)] : [],
    evidenceIds: [input.newEvidence.evidenceId], linkedEvidenceIds: [input.record.evidenceId], targetIds: measured ? [measured.id] : [input.record.targetId],
    nodeCompletedAt: now, source: 'native-recompute',
  }
}

export function createRecomputeDraft(input: { taskId: string; projectId: string; scopeId: string; workingDocument: SceneDocument; now?: string }): P4ReviewDraft {
  const now = input.now ?? new Date().toISOString()
  return {
    draftId: recomputeDraftId(input.scopeId), taskId: input.taskId, projectId: input.projectId, scopeId: input.scopeId, revision: 0, status: 'awaiting_review',
    baseWorkingVersion: input.workingDocument.revision, baseWorkingDigest: docDigest(input.workingDocument), items: [], evidence: [], createdAt: now,
    p4Review: { schemaVersion: 1, taskId: input.taskId, scopeId: input.scopeId, baseWorkingDigest: docDigest(input.workingDocument), baseWorkingRevision: input.workingDocument.revision },
  }
}

export function appendRecomputeItem(draft: P4ReviewDraft, item: P4ReviewItem, evidence: EvidenceRecord, workingDocument: SceneDocument): P4ReviewDraft {
  const existingEvidence = draft.evidence.filter(record => record.evidenceId !== evidence.evidenceId)
  const existingItems = draft.items.filter(entry => entry.id !== item.id)
  return {
    ...draft, items: [...existingItems, item], evidence: [...existingEvidence, evidence],
    status: resolveP4DraftStatus([...existingItems, item]),
    baseWorkingVersion: workingDocument.revision, baseWorkingDigest: docDigest(workingDocument),
    p4Review: draft.p4Review ? { ...draft.p4Review, baseWorkingDigest: docDigest(workingDocument), baseWorkingRevision: workingDocument.revision } : undefined,
  }
}

/** Explicit reject of draft items only. Never touches project content or already applied items. */
export function rejectP4Items(draft: P4ReviewDraft, itemIds: readonly string[], now = new Date().toISOString()): P4ReviewDraft {
  const ids = new Set(itemIds)
  let touched = false
  const items = draft.items.map(item => {
    if (!ids.has(item.id)) return item
    if (item.state === 'applied') throw new P4ReviewError('not-pending', `“${item.title}”已应用，需先撤销应用批次后才能拒绝。`)
    if (item.state === 'rejected') return item
    if (item.state !== 'pending' && item.state !== 'blocked') return item
    touched = true
    return { ...item, state: 'rejected' as const, rejectedAt: now }
  })
  if (!touched) throw new P4ReviewError('not-pending', '没有可拒绝的待审项。')
  return { ...draft, items, status: resolveP4DraftStatus(items) }
}

/** Short undo for an explicit reject; restores the item to pending (dependency rules re-evaluated live). */
export function restoreP4RejectedItem(draft: P4ReviewDraft, itemId: string): P4ReviewDraft {
  let touched = false
  const items = draft.items.map(item => {
    if (item.id !== itemId || item.state !== 'rejected') return item
    touched = true
    return { ...item, state: 'pending' as const, rejectedAt: undefined }
  })
  if (!touched) throw new P4ReviewError('not-pending', '该审核项当前不是已拒绝状态。')
  return { ...draft, items, status: resolveP4DraftStatus(items) }
}

/** Teacher inline edit of an AI teaching note. Text only; never changes science values, evidence, or selection. */
export function editP4TeachingItem(draft: P4ReviewDraft, itemId: string, text: string, now = new Date().toISOString()): P4ReviewDraft {
  const clean = text.trim()
  if (!clean) throw new P4ReviewError('invalid-state', '讲解内容不能为空；如需移除请拒绝这条讲解。')
  if (clean.length > 4000) throw new P4ReviewError('invalid-state', '讲解内容过长（最多 4000 字）。')
  let touched = false
  const items = draft.items.map(item => {
    if (item.id !== itemId || item.category !== 'teaching' || !item.teaching) return item
    if (item.state !== 'pending') throw new P4ReviewError('not-pending', '只有待审的教学讲解可以编辑；已应用或已拒绝的讲解不会原地改写。')
    touched = true
    const current = item.teaching
    const changed = clean !== current.text
    const nextTeaching: P4TeachingNoteItem = {
      ...current, text: clean, origin: changed ? 'teacher-edited' : current.origin, revision: changed ? current.revision + 1 : current.revision,
      title: changed && current.origin === 'ai' ? current.title : current.title,
    }
    const changes = item.changes.map(c => c.collection === 'steps'
      ? { ...c, value: { ...asObject(c.value), description: clean } } : c)
    return { ...item, changes, teaching: nextTeaching, summary: clean.slice(0, 170), title: nextTeaching.kind === 'note' ? `讲解 · ${nextTeaching.title}` : item.title }
  })
  if (!touched) throw new P4ReviewError('missing-item', '没有找到可编辑的教学讲解项。')
  return { ...draft, items, updatedAt: now }
}

export function workingEvidenceView(companion: P4Companion, document: SceneDocument): EvidenceRecord[] {
  return evidenceForWorkingDocument(companion, document)
}

/** Latest current evidence per measurement for readouts/evidence cards; invalidated applied records stay visible as invalid. */
export function measurementValidityById(companion: P4Companion, document: SceneDocument): Record<string, EvidenceRecord> {
  const records = evidenceForWorkingDocument(companion, document).filter(record => record.resultKind.startsWith('measurement.') && (record.review.state === 'applied' || record.review.state === 'superseded'))
  const byTarget = new Map<string, EvidenceRecord>()
  for (const record of records) {
    const current = byTarget.get(record.targetId)
    const rank = (entry: EvidenceRecord) => (entry.review.state === 'applied' ? 1 : 0) * 1e15 + (entry.appliedAt ? Date.parse(entry.appliedAt) || 0 : 0) + (entry.legacyIncomplete ? -1 : 0)
    if (!current || rank(record) >= rank(current)) byTarget.set(record.targetId, record)
  }
  return Object.fromEntries(byTarget.entries())
}

/** Preview selected pending items over the real working copy; no state is committed and no evidence is marked applied. */
export function buildP4Preview(input: { workingDocument: SceneDocument; workingCompanion: P4Companion; draft: P4ReviewDraft; selectedIds: readonly string[] }): {
  document: SceneDocument; labels: { left?: boolean; right?: boolean }; cameraActions: Array<{ id: string; viewId: string; action: 'fit' | 'front' | 'top' | 'side' | 'isometric' | 'rotate-left' | 'rotate-right' | 'zoom-in' | 'zoom-out'; persist?: boolean }>; previewActive: boolean; selectableIds: string[];
} {
  const evaluation = evaluateP4Review(input.draft.items, input.selectedIds, input.workingDocument, { draftEvidence: input.draft.evidence })
  const selectable = new Set(evaluation.selectable)
  const selected = input.selectedIds.filter(id => selectable.has(id))
  const order: Record<string, number> = { structure: 0, view: 1, measurement: 2, teaching: 3 }
  const items = input.draft.items.filter(item => item.state === 'pending' && selected.includes(item.id)).sort((a, b) => (order[a.category] ?? 9) - (order[b.category] ?? 9))
  const labels = { ...input.workingCompanion.layers.teaching.presentation.labels }
  const consumedCameraActions = new Set(input.workingCompanion.layers.teaching.presentation.cameraActionIds ?? [])
  const cameraActions: Array<{ id: string; taskId?: string; viewId: string; action: 'fit' | 'front' | 'top' | 'side' | 'isometric' | 'rotate-left' | 'rotate-right' | 'zoom-in' | 'zoom-out'; persist?: boolean }> = []
  const commands: SceneCommand[] = []
  for (const item of items) {
    for (const change of item.changes) {
      const command = commandForChange(change)
      if (command) commands.push(command)
      if (change.collection === 'presentation' && (change.id === 'left' || change.id === 'right') && typeof change.value === 'boolean') labels[change.id] = change.value
      if (change.collection === 'presentation') {
        const value = asObject(change.value)
        const actions = ['fit', 'front', 'top', 'side', 'isometric', 'rotate-left', 'rotate-right', 'zoom-in', 'zoom-out'] as const
        if (typeof value.requestId === 'string' && typeof value.viewId === 'string' && actions.includes(value.cameraAction as typeof actions[number]) && !consumedCameraActions.has(value.requestId)) {
          cameraActions.push({ id: value.requestId, taskId: item.taskId, viewId: value.viewId, action: value.cameraAction as typeof actions[number] })
        }
      }
    }
  }
  // Applied camera intent is an execution request, not a stored camera pose.
  // The native viewer executes it once in the real working view and snapshots
  // the resulting camera into SceneView before the project is saved.
  for (const item of input.draft.items.filter(entry => entry.state === 'applied' && entry.category === 'view')) {
    for (const change of item.changes) if (change.collection === 'presentation') {
      const value = asObject(change.value)
      const actions = ['fit', 'front', 'top', 'side', 'isometric', 'rotate-left', 'rotate-right', 'zoom-in', 'zoom-out'] as const
      if (typeof value.requestId === 'string' && typeof value.viewId === 'string' && actions.includes(value.cameraAction as typeof actions[number]) && !consumedCameraActions.has(value.requestId)) {
        cameraActions.push({ id: value.requestId, taskId: item.taskId, viewId: value.viewId, action: value.cameraAction as typeof actions[number], persist: true })
      }
    }
  }
  let document: SceneDocument = input.workingDocument
  let previewActive = false
  if (commands.length) {
    try { document = executeSceneCommands(createSceneHistory(input.workingDocument), commands).document; previewActive = true }
    catch { document = input.workingDocument; previewActive = false }
  } else if (canonicalJson(labels) !== canonicalJson(input.workingCompanion.layers.teaching.presentation.labels)) previewActive = true
  if (cameraActions.some(action => !action.persist)) previewActive = true
  return { document, labels, cameraActions, previewActive, selectableIds: evaluation.selectable }
}

export { evidenceForWorkingDocument, legacyEvidenceForDocument }
