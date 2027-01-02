import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, Edit3, FileText, Inbox, RotateCcw, ShieldCheck, Undo2, X } from 'lucide-react'
import type { Ui2P2Bridge } from '../shell/p1Bridge'
import type { P3Preview, P3TaskRecord } from '../orchestration/types'
import type { SceneDocument } from '../../scene/core'
import { decodeSceneDocument, encodeSceneDocument } from '../../scene/core'
import { docDigest } from '../evidence/hash'
import { NOT_PROVIDED, evidenceForWorkingDocument } from '../evidence/ledger'
import { recomputeMeasurementEvidence } from '../evidence/recompute'
import type { EvidenceRecord, P4CanvasState, P4Companion, P4ReviewDraft, P4ReviewItem } from '../evidence/types'
import {
  appendRecomputeItem, applyP4Selection, automaticScienceSelection, buildP4Preview, createRecomputeDraft, defaultScienceSelection, editP4TeachingItem,
  evaluateP4Review, makeRecomputeItem, matchesDraftBase, materializeP4Draft, p4DraftId,
  recomputeDraftId, rejectP4Items, restoreP4RejectedItem, undoLatestP4Batch,
} from '../review/p4'
import './p4-review.css'

interface Props {
  onReviewBusy?: (value:boolean)=>void
  bridge: Ui2P2Bridge
  identity: { scopeId: string; projectId: string; lineageId?: string | null }
  ownerId: string
  task: P3TaskRecord
  preview: P3Preview
  workingSceneText: string
  workingCompanion: P4Companion
  onOpenTask: (taskId: string) => Promise<void>
  onP4Apply: (result: { document: SceneDocument; companion: P4Companion; taskId: string }) => void
  onCanvasState: (state: P4CanvasState | null) => void
}

type Busy = 'load' | 'apply' | 'undo' | 'reject' | 'edit' | 'recompute' | 'inbox' | 'recompute-apply' | null
type InboxEntry = { taskId: string; goal: string; taskStatus: string; draftStatus: string; pending: number | null; startedAt: string; current: boolean }

const taskStatusLabel: Record<string, string> = {
  succeeded: '已完成', partially_completed: '部分完成', failed: '失败', cancelled: '已停止', interrupted: '上次中断', handed_off: '已交手动接管', closed: '已结束', running: '执行中', waiting_teacher: '等待回答',
}

function sourceNature(origin: string | undefined) {
  return ({ ideal: '理想教学模型', experiment: '实验结构坐标', literature: '文献结构来源', computed: '本机计算模型', illustration: '示意/教学模型', user: '教师提供', unknown: '来源未登记' } as Record<string, string>)[origin ?? 'unknown'] ?? '来源未登记'
}

function stampOrMissing(value?: string) { return value && value !== NOT_PROVIDED ? value.replace('T', ' ').replace(/\.\d+Z$/, 'Z').replace('Z', ' UTC') : '未提供' }

function evidenceLabel(record: EvidenceRecord, document: SceneDocument): string {
  const measurement = document.measurements.find(item => item.id === record.targetId)
  const structure = document.structures.find(item => item.id === measurement?.structureId)
  if (record.resultKind.startsWith('measurement.')) return `${structure?.title ?? '当前结构'} · ${record.resultKind.endsWith('dihedral') ? '二面角' : record.resultKind.endsWith('angle') ? '键角' : record.resultKind.endsWith('distance') ? '距离' : '测量'}`
  if (record.resultKind === 'structure.reference') return `科学对象 · ${document.structures.find(item => item.id === record.targetId)?.title ?? '已移除对象'}`
  if (record.resultKind === 'reaction.playback') return `${record.modelNature.label} · ${(document.reactionClips ?? []).find(item => item.id === record.targetId)?.title ?? '已移除片段'}`
  if (record.resultKind === 'experiment.prepare') return `实验参数准备 · ${(document.experimentClips ?? []).find(item => item.id === record.targetId)?.title ?? '已移除片段'}`
  if (record.resultKind === 'experiment.run') return `${record.modelNature.label} · ${(document.experimentClips ?? []).find(item => item.id === record.targetId)?.title ?? '已移除片段'}`
  return record.resultKind
}

export function P4ReviewSection({ onReviewBusy, bridge, identity, ownerId, task, preview, workingSceneText, workingCompanion, onOpenTask, onP4Apply, onCanvasState }: Props) {
  const [draft, setDraft] = useState<P4ReviewDraft | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [recomputeDraft, setRecomputeDraft] = useState<P4ReviewDraft | null>(null)
  const [recomputeSelected, setRecomputeSelected] = useState<string[]>([])
  const [busy, setBusy] = useState<Busy>(null)
  useLayoutEffect(()=>{
    onReviewBusy?.(busy!==null)
    return ()=>onReviewBusy?.(false)
  },[busy,onReviewBusy])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')

  const workingDoc = useMemo<SceneDocument | null>(() => {
    try { return decodeSceneDocument(workingSceneText) } catch { return null }
  }, [workingSceneText])
  const workingDocRef = useRef<SceneDocument | null>(workingDoc); workingDocRef.current = workingDoc
  const workingCompanionRef = useRef(workingCompanion); workingCompanionRef.current = workingCompanion
  const canvasRef = useRef(onCanvasState); canvasRef.current = onCanvasState
  const draftRef = useRef<P4ReviewDraft | null>(draft); draftRef.current = draft
  const recomputeRef = useRef<P4ReviewDraft | null>(recomputeDraft); recomputeRef.current = recomputeDraft
  const loadToken = useRef(0)
  const autoAppliedTaskKeys = useRef(new Set<string>())

  useEffect(() => {
    const token = ++loadToken.current
    let cancelled = false
    setEditingId(null); setError(''); setNotice(null); setSelected([])
    if (!preview || !workingDocRef.current || !['succeeded', 'partially_completed', 'failed', 'cancelled', 'interrupted', 'handed_off'].includes(task.status)) {
      setDraft(null); return
    }
    setBusy('load')
    void (async () => {
      try {
        const saved = await bridge.readDraft(p4DraftId(task.taskId))
        let next = saved?.snapshot as unknown as P4ReviewDraft | undefined
        if (!next || !next.p4Review || !Array.isArray(next.items) || !Array.isArray(next.evidence)) {
          if (next && saved) throw new Error('已有的 P4 审核草稿格式不兼容；不会自动覆盖。')
          const materialized = materializeP4Draft({ task, preview, workingDocument: workingDocRef.current! })
          const persisted = await bridge.saveDraft(JSON.parse(JSON.stringify({ ...materialized, revision: 0 })) as never, 0)
          next = persisted.snapshot as unknown as P4ReviewDraft
        }
        if (next && next.scopeId && next.scopeId !== identity.scopeId) {
          // Trusted save-as/fork handover: move the review draft to the new independent lineage scope.
          const migrated: P4ReviewDraft = {
            ...next, scopeId: identity.scopeId,
            p4Review: next.p4Review ? { ...next.p4Review, scopeId: identity.scopeId } : undefined,
            items: next.items.map(item => ({ ...item })),
          }
          const persisted = await bridge.saveDraft(JSON.parse(JSON.stringify({ ...migrated, revision: next.revision })) as never, next.revision)
          next = persisted.snapshot as unknown as P4ReviewDraft
        }
        if (cancelled || token !== loadToken.current) return
        setDraft(next)
        const science = defaultScienceSelection(next.items)
        const allowed = new Set(evaluateP4Review(next.items, science, workingDocRef.current!, { draftEvidence: next.evidence }).selectable)
        const undone = workingCompanion.layers.review.batches.filter(b => b.taskId === task.taskId && b.status === 'undone')
        setSelected(science.filter(id => allowed.has(id) && !undone.some(b => b.itemIds.includes(id))))
      } catch (failure) {
        if (!cancelled && token === loadToken.current) { setError(failure instanceof Error ? failure.message : '无法读取审核草稿；未自动覆盖。'); setDraft(null) }
      } finally { if (!cancelled && token === loadToken.current) setBusy(null) }
    })()
    return () => { cancelled = true }
    // Task/preview object identities change only on an explicit engine load; the draft is per task id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, task.taskId, task.status, preview?.reviewAccess, identity.scopeId])

  // The pending recompute draft is a normal P1 draft under a scope-specific key; it never enters companion until applied.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const saved = await bridge.readDraft(recomputeDraftId(identity.scopeId))
        if (cancelled) return
        const next = saved?.snapshot as unknown as P4ReviewDraft | null
        if (next && Array.isArray(next.items) && Array.isArray(next.evidence) && next.p4Review) setRecomputeDraft(next)
        else setRecomputeDraft(null)
      } catch { if (!cancelled) setRecomputeDraft(null) }
    })()
    return () => { cancelled = true }
  }, [bridge, identity.scopeId, identity.projectId])

  const workingEvidence = useMemo(() => workingDoc ? evidenceForWorkingDocument(workingCompanion, workingDoc) : [], [workingCompanion, workingDoc])
  const activeBatches = workingCompanion.layers.review.batches.filter(batch => batch.status === 'applied')
  const latestBatch = activeBatches.at(-1)
  const canUndoLatest = Boolean(latestBatch?.previousDocument)
  const evaluation = useMemo(() => draft && workingDoc ? evaluateP4Review(draft.items, selected, workingDoc, { draftEvidence: draft.evidence }) : { blocked: {}, selectable: [] }, [draft, selected, workingDoc])
  const taskCanvas = useMemo(() => draft && workingDoc ? buildP4Preview({ workingDocument: workingDoc, workingCompanion, draft, selectedIds: selected }) : null, [draft, selected, workingDoc, workingCompanion])
  const recomputeEvaluation = useMemo(() => recomputeDraft && workingDoc ? evaluateP4Review(recomputeDraft.items, recomputeSelected, workingDoc, { draftEvidence: recomputeDraft.evidence }) : { blocked: {}, selectable: [] }, [recomputeDraft, recomputeSelected, workingDoc])
  const recomputeCanvas = useMemo(() => recomputeDraft && workingDoc && recomputeSelected.length ? buildP4Preview({ workingDocument: workingDoc, workingCompanion, draft: recomputeDraft, selectedIds: recomputeSelected }) : null, [recomputeDraft, recomputeSelected, workingDoc, workingCompanion])
  const pendingTaskCount = draft ? draft.items.filter(item => item.state === 'pending' || item.state === 'blocked').length : 0
  const pendingRecomputeItems = recomputeDraft ? recomputeDraft.items.filter(item => item.state === 'pending' || item.state === 'blocked') : []

  useEffect(() => {
    const canvas = recomputeCanvas?.previewActive ? recomputeCanvas : taskCanvas
    if (!draft || !canvas) { canvasRef.current(null); return }
    const labels = canvas.labels
    const token = docDigest({ doc: canvas.document, labels }) + (canvas.previewActive ? ':p' : ':w')
    canvasRef.current({
      sceneText: encodeSceneDocument(canvas.document), labels, previewActive: canvas.previewActive, token,
      pendingCount: pendingTaskCount + pendingRecomputeItems.length,
      selectedCount: selected.length + recomputeSelected.length, taskId: task.taskId,
      mode: canvas.previewActive ? 'review-preview' : 'review-working', cameraActions: canvas.cameraActions,
    })
  }, [draft, taskCanvas, recomputeCanvas, pendingTaskCount, pendingRecomputeItems.length, selected.length, recomputeSelected.length, task.taskId])
  useEffect(() => () => { canvasRef.current(null) }, [])

  async function withLease<T>(taskId: string, action: () => Promise<T>): Promise<T> {
    let acquired = false
    try {
      if (bridge.acquireExecution) {
        const lease = await bridge.acquireExecution(identity.scopeId, `${ownerId}:p4`, taskId)
        if (!lease.acquired) throw new Error(lease.reason || '另一个窗口正在这个项目上执行；本次审核操作未开始。')
        acquired = true
      }
      return await action()
    } finally {
      if (acquired) await bridge.releaseExecution?.(identity.scopeId, `${ownerId}:p4`).catch(() => {})
    }
  }
  async function persistDraft(next: P4ReviewDraft, current: P4ReviewDraft): Promise<P4ReviewDraft> {
    // P1 hashes the canonical snapshot object; JSON round-trip removes
    // undefined-valued optional fields so the object hash and stored JSON agree.
    const payload = JSON.parse(JSON.stringify({ ...next, revision: current.revision })) as P4ReviewDraft
    const saved = await bridge.saveDraft(payload as never, current.revision)
    return saved.snapshot as unknown as P4ReviewDraft
  }
  function message(failure: unknown) { setError(failure instanceof Error ? failure.message : '操作未完成，未更改项目。') }

  async function toggleReject(item: P4ReviewItem, recomputeTarget = false) {
    const current = recomputeTarget ? recomputeDraft : draft
    if (!current || busy || !workingDoc) return
    setBusy('reject'); setError(''); setNotice(null)
    try {
      if (item.state === 'rejected') {
        const next = restoreP4RejectedItem(current, item.id)
        const saved = await persistDraft(next, current)
        if (recomputeTarget) setRecomputeDraft(saved); else setDraft(saved)
        setNotice({ kind: 'info', text: '已恢复这条内容为待审核；不会自动勾选。' })
      } else {
        if (!window.confirm(`拒绝“${item.title}”？\n\n只作用于这一项；项目不变，依赖它的测量/视图将显示为受阻，仍可稍后恢复。`)) return
        const next = rejectP4Items(current, [item.id], new Date().toISOString())
        const saved = await persistDraft(next, current)
        if (recomputeTarget) { setRecomputeDraft(saved); setRecomputeSelected(previous => previous.filter(id => id !== item.id)) }
        else { setDraft(saved); setSelected(previous => previous.filter(id => id !== item.id)) }
        setNotice({ kind: 'info', text: '已拒绝这一项；依赖它的项目会标出原因，不会生成悬空引用。' })
      }
    } catch (failure) { message(failure) } finally { setBusy(null) }
  }

  async function saveTeachingEdit() {
    if (!draft || !editingId || busy) return
    setBusy('edit'); setError('')
    try {
      const next = editP4TeachingItem(draft, editingId, editText)
      const saved = await persistDraft(next, draft)
      if (draft.items.find(item => item.id === editingId)?.state === 'pending' && !selected.includes(editingId)) setSelected(previous => previous.filter(id => id !== editingId))
      setDraft(saved); setEditingId(null); setNotice({ kind: 'info', text: '讲解已保存到草稿并标记为“教师修改”；仍未应用、仍未勾选，不是科学结论。' })
    } catch (failure) { message(failure) } finally { setBusy(null) }
  }

  async function applyItems(source: 'task' | 'recompute', explicitIds?: string[], actor: 'teacher' | 'system' = 'teacher') {
    const current = source === 'recompute' ? recomputeDraft : draft
    const ids = explicitIds ?? (source === 'recompute' ? recomputeSelected.filter(id => !recomputeEvaluation.blocked[id]) : actionableSelected)
    if (!current || !workingDoc || busy) return
    setBusy(source === 'recompute' ? 'recompute-apply' : 'apply'); setError(''); setNotice(null)
    try {
      await withLease(current.taskId, async () => {
        const result = applyP4Selection({
          workingDocument: workingDoc, workingCompanion, draft: current, selectedIds: ids,
          batchId: `batch-${crypto.randomUUID()}`, now: new Date().toISOString(), scopeId: identity.scopeId, actor,
        })
        // Persist draft state first. Only if it succeeds do we commit the working copy.
        const saved = await persistDraft(result.draft, current)
        onP4Apply({ document: result.document, companion: result.companion, taskId: current.taskId })
        if (source === 'recompute') { setRecomputeDraft(saved); setRecomputeSelected([]) }
        else { setDraft(saved); setSelected([]) }
        setNotice({ kind: 'success', text: `已应用 ${result.appliedIds.length} 项，文件尚未保存${result.invalidatedOldEvidenceIds.length ? ' · 旧重算证据已标为历史' : ''}。` })
      })
    } catch (failure) { message(failure) } finally { setBusy(null) }
  }
  const applyItemsRef = useRef(applyItems)
  applyItemsRef.current = applyItems

  // Valid, reversible scientific outcomes enter the working copy after a
  // completed task without requiring a per-item approval ritual. P1/P4 still
  // persist the draft first, apply one evidence-checked atomic batch, and keep
  // the batch undoable. Teaching text remains outside this selection.
  useEffect(() => {
    if (!draft || !workingDoc || busy !== null || !['succeeded', 'partially_completed'].includes(task.status)) return
    const eligible = automaticScienceSelection(draft.items, workingDoc, draft.evidence)
    if (!eligible.length) return
    // Restoring history must never replay a batch the teacher already undid.
    if (workingCompanion.layers.review.batches.some(b=>b.taskId===task.taskId&&b.status==='undone'&&b.itemIds.some(id=>eligible.includes(id))))return
    const key = `${identity.scopeId}:${task.taskId}:${draft.draftId}:${eligible.slice().sort().join(',')}`
    if (autoAppliedTaskKeys.current.has(key)) return
    autoAppliedTaskKeys.current.add(key)
    void applyItemsRef.current('task', eligible, 'system')
  }, [busy, draft, identity.scopeId, task.status, task.taskId, workingDoc, workingCompanion])

  async function applyAllIncludingTeaching() {
    if (!draft || !workingDoc || busy) return
    const pendingSelectable = evaluateP4Review(draft.items, draft.items.filter(item => item.state === 'pending').map(item => item.id), workingDoc, { draftEvidence: draft.evidence })
    // Re-evaluate with all pending selected first, then compute what can actually apply.
    const allPending = draft.items.filter(item => item.state === 'pending').map(item => item.id)
    const allEvaluation = evaluateP4Review(draft.items, allPending, workingDoc, { draftEvidence: draft.evidence })
    const selectable = new Set(allEvaluation.selectable)
    const science = draft.items.filter(item => item.category !== 'teaching' && allPending.includes(item.id) && selectable.has(item.id))
    const teaching = draft.items.filter(item => item.category === 'teaching' && allPending.includes(item.id) && selectable.has(item.id))
    if (!teaching.length) { setError('没有可应用的待审讲解；普通“应用所选”即可。'); return }
    void pendingSelectable
    const blocked = allPending.filter(id => !selectable.has(id))
    const lines = [
      '整组接受（含讲解）将应用：',
      `• 科学项 ${science.length} 项：${science.map(item => item.title).join('、') || '无'}`,
      `• 教学内容 ${teaching.length} 项：${teaching.map(item => item.title).join('、')}`,
      '',
      `接受讲解不代表它经过科学验证；它仍属于教学解释。`,
      blocked.length ? `\n注意：有 ${blocked.length} 项受阻，整组不会执行。` : '',
    ]
    if (blocked.length) { setError('整组接受已取消：存在受阻项。请先处理受阻原因，不会默默忽略后仍称整组接受。'); return }
    if (!window.confirm(lines.join('\n'))) return
    const ids = [...science, ...teaching].map(item => item.id)
    await applyItems('task', ids)
  }

  async function undoLatest() {
    if (busy || !workingDoc || !latestBatch) return
    setBusy('undo'); setError(''); setNotice(null)
    try {
      await withLease(latestBatch.taskId, async () => {
        const ownerDraft = latestBatch.draftId === draft?.draftId ? draft : latestBatch.draftId === recomputeDraft?.draftId ? recomputeDraft : null
        let source: P4ReviewDraft | undefined
        if (ownerDraft) source = ownerDraft
        else {
          const read = await bridge.readDraft(latestBatch.draftId)
          source = read?.snapshot as unknown as P4ReviewDraft | undefined
        }
        if (!source || !source.p4Review || !Array.isArray(source.items)) throw new Error('找不到该应用批次对应的草稿，无法安全撤销；未改动项目。')
        const result = undoLatestP4Batch({ workingDocument: workingDoc, workingCompanion, draft: source, now: new Date().toISOString(), batchId: latestBatch.batchId })
        const saved = await persistDraft(result.draft, source)
        onP4Apply({ document: result.document, companion: result.companion, taskId: source.taskId })
        if (draft?.draftId === source.draftId) { setDraft(saved); setSelected([]) }
        if (recomputeDraft?.draftId === source.draftId) { setRecomputeDraft(saved); setRecomputeSelected([]) }
        setNotice({ kind: 'info', text: '已撤销最近一次应用到工作副本；未应用草稿保留。磁盘/已提交版本不变，仍需成对保存才更新文件。' })
      })
    } catch (failure) { message(failure) } finally { setBusy(null) }
  }

  async function recompute(record: EvidenceRecord) {
    if (!workingDoc || busy) return
    setBusy('recompute'); setError(''); setNotice(null)
    try {
      await withLease(`recompute:${record.evidenceId}`, async () => {
        const currentWorking = workingDocRef.current!
        const result = await recomputeMeasurementEvidence({ record, document: currentWorking, projectId: identity.projectId, now: new Date().toISOString() })
        let rd = recomputeRef.current
        if (rd && !matchesDraftBase(rd, currentWorking) && rd.items.some(item => item.state === 'pending' || item.state === 'blocked')) {
          throw new Error('已有待审重算结果基于较旧的工作副本；请先处理或撤销该待审结果，再重新计算，避免覆盖。')
        }
        if (!rd || !matchesDraftBase(rd, currentWorking)) {
          rd = createRecomputeDraft({ taskId: `p4-recompute-${crypto.randomUUID()}`, projectId: identity.projectId, scopeId: identity.scopeId, workingDocument: currentWorking, now: new Date().toISOString() })
        }
        const item = makeRecomputeItem({ record, newEvidence: result.evidence, ...(result.ok ? { measurement: result.measurement } : {}), taskId: rd.taskId, now: new Date().toISOString() })
        const next = appendRecomputeItem(rd, item, result.evidence, currentWorking)
        const saved = await persistDraft(next, rd)
        setRecomputeDraft(saved); setRecomputeSelected(result.ok ? [item.id] : [])
        setNotice(result.ok
          ? { kind: 'info', text: '已用当前结构与选点在本机重新计算；新结果仍待教师审核，未应用到项目。' }
          : { kind: 'error', text: `重算未产生有效结果：${result.reason}。旧测量未被覆盖，仍为失效历史。` })
      })
    } catch (failure) { message(failure) } finally { setBusy(null) }
  }

  function toggle(id: string) {
    if (evaluation.blocked[id] || busy) return
    setSelected(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id])
  }

  const actionableSelected = selected.filter(id => !evaluation.blocked[id])
  function countScience() { return actionableSelected.filter(id => draft?.items.find(item => item.id === id)?.category !== 'teaching').length }
  const teachingPending = draft ? draft.items.filter(item => item.category === 'teaching' && item.state === 'pending') : []
  const selectedCount = countScience()
  const teachingSelected = actionableSelected.filter(id => draft?.items.find(item => item.id === id)?.category === 'teaching')
  const canApply = actionableSelected.length > 0 && !(selectedCount > 0 && teachingSelected.length > 0) && busy === null

  async function applyPrimary() {
    if (!draft || !workingDoc || busy) return
    const scienceIds = actionableSelected.filter(id => draft.items.find(item => item.id === id)?.category !== 'teaching')
    const teachingIds = actionableSelected.filter(id => draft.items.find(item => item.id === id)?.category === 'teaching')
    if (scienceIds.length && teachingIds.length) {
      setError('科学成果与讲解已同时勾选：普通应用不会采用讲解。请使用“整组接受（含讲解）…”作出明确确认，或取消其中一类选择。')
      return
    }
    if (teachingIds.length) {
      if (!window.confirm('采用所选教学讲解？\n\n只写入本项目的 UI2 教学层与伴随层；不修改科学对象、坐标或测量，也不代表讲解经过科学验证。\n应用后仍需保存项目文件。')) return
      await applyItems('task', teachingIds)
      return
    }
    await applyItems('task', scienceIds)
  }

  function renderItem(item: P4ReviewItem, options: { recompute?: boolean } = {}) {
    const blockedReason = evaluation.blocked[item.id]
    const checked = options.recompute ? recomputeSelected.includes(item.id) : selected.includes(item.id)
    const applied = item.state === 'applied'; const rejected = item.state === 'rejected'; const pending = item.state === 'pending' || item.state === 'blocked'
    const linkedEvidence = item.linkedEvidenceIds ?? []
    const linkedUnavailable = item.category === 'teaching' ? linkedEvidence.some(id => {
      const record = draft?.evidence.find(entry => entry.evidenceId === id)
      const itemForEvidence = draft?.items.find(entry => entry.evidenceIds.includes(id))
      return !record || !itemForEvidence || itemForEvidence.state !== 'applied'
    }) : false
    return <div key={item.id} className={`ui2-p4-item ui2-p4-item-${item.category}`} data-state={item.state} data-blocked={blockedReason ? 'true' : 'false'}>
      <div className="ui2-p4-item-main">
        <input type="checkbox" aria-label={`选择：${item.title}`} checked={applied || (checked && !blockedReason)} disabled={!pending || Boolean(blockedReason) || busy !== null}
          onChange={() => options.recompute ? setRecomputeSelected(previous => checked ? previous.filter(id => id !== item.id) : [...previous, item.id]) : toggle(item.id)} />
        <div className="ui2-p4-item-copy">
          <div className="ui2-p4-item-title"><strong>{item.title}</strong>
            {applied && <span className="ui2-p4-state applied"><Check size={11} /> 已应用</span>}
            {rejected && <span className="ui2-p4-state rejected">已拒绝</span>}
            {item.state === 'blocked' && <span className="ui2-p4-state blocked">受阻</span>}
            {item.state === 'pending' && blockedReason && <span className="ui2-p4-state blocked">受阻</span>}
            {item.state === 'pending' && !blockedReason && item.category !== 'teaching' && <span className="ui2-p4-state pending">{['succeeded', 'partially_completed'].includes(task.status) ? '准备进入工作副本' : '待处理'}</span>}
            {item.category === 'teaching' && item.teaching && <span className="ui2-p4-origin">{item.teaching.origin === 'teacher-edited' ? `教师修改 · 未确认` : 'AI 起草 · 未确认'}</span>}
          </div>
          <p>{item.summary}</p>
          {blockedReason && <small className="ui2-p4-blocked-reason"><AlertTriangle size={11} /> {blockedReason}</small>}
          {linkedUnavailable && item.category === 'teaching' && <small className="ui2-p4-weak-warning">引用的测量尚未应用或已失效；讲解可独立保留为教学方法文本，但不应称为当前有效结果的证据说明。</small>}
          {item.evidenceIds.length > 0 && item.category === 'measurement' && draft && <details className="ui2-p4-mini-details"><summary>查看证据与来源</summary>{item.evidenceIds.map(id => { const record = draft.evidence.find(entry => entry.evidenceId === id); return record ? <EvidenceCard key={id} record={record} document={preview.document} compact /> : null })}</details>}
          {item.category === 'teaching' && item.teaching && editingId === item.id && <div className="ui2-p4-teacher-edit">
            <label>编辑教学讲解（纯文本，不改科学结果）<textarea value={editText} maxLength={4000} rows={4} onChange={event => setEditText(event.target.value)} /></label>
            <div><button type="button" className="ui2-p4-primary small" disabled={busy !== null || !editText.trim()} onClick={() => void saveTeachingEdit()}>确认修改</button><button type="button" className="ui2-p4-link" onClick={() => { setEditingId(null); setEditText('') }}>取消</button></div>
            <small>教师编辑中 · 未应用；确认只改草稿与来源标记（AI 起草 → 教师修改），不回写项目、不改读数。</small>
          </div>}
          {item.category === 'teaching' && item.teaching && editingId !== item.id && <div className="ui2-p4-item-actions">
            {pending && !options.recompute && <button type="button" className="ui2-p4-link" onClick={() => { setEditingId(item.id); setEditText(item.teaching!.text) }}><Edit3 size={11} /> 编辑</button>}
            {pending && !options.recompute && <button type="button" className="ui2-p4-link danger" disabled={busy !== null} onClick={() => void toggleReject(item)}>拒绝这条讲解</button>}
          </div>}
          {options.recompute && item.category === 'measurement' && draft && <details className="ui2-p4-mini-details"><summary>查看新证据</summary>{item.evidenceIds.map(id => { const record = recomputeDraft?.evidence.find(entry => entry.evidenceId === id); return record ? <EvidenceCard key={id} record={record} document={workingDoc ?? preview.document} compact /> : null })}</details>}
        </div>
        <div className="ui2-p4-item-side">
          {rejected && !options.recompute && <button type="button" className="ui2-p4-link" disabled={busy !== null} onClick={() => void toggleReject(item)}>恢复</button>}
          {pending && !blockedReason && <button type="button" className="ui2-p4-link danger" disabled={busy !== null} onClick={() => void toggleReject(item, Boolean(options.recompute))}>拒绝</button>}
          {rejected && options.recompute && <button type="button" className="ui2-p4-link" disabled={busy !== null} onClick={() => void toggleReject(item, true)}>恢复</button>}
        </div>
      </div>
    </div>
  }

  return <section className="ui2-p4-review" aria-label="P4 分项审核与科学证据">
    <TaskInbox key={task.taskId} {...{bridge,identity,task,onOpenTask,busy,setBusy}}>
      <div>
        <span className="ui2-p4-badge"><ShieldCheck size={14} /> 本次成果</span>
        <small>{draft ? (pendingTaskCount ? `${pendingTaskCount} 项待处理` : '已处理') : '正在准备审核草稿…'}</small>
      </div>
    </TaskInbox>
    {error && <div className="ui2-p4-error" role="alert"><AlertTriangle size={14} /><div><strong>本次操作未完成</strong><p>{error}</p></div><button type="button" onClick={() => setError('')} aria-label="关闭错误"><X size={13} /></button></div>}
    {notice && <div className={`ui2-p4-notice ui2-p4-notice-${notice.kind}`} role="status"><Check size={14} /><span>{notice.text}</span><button type="button" onClick={() => setNotice(null)} aria-label="关闭提示"><X size={13} /></button></div>}
    {draft && workingDoc && <details className="ui2-p4-mini-details" key={task.taskId}>
      <summary>检查与调整 · {draft.items.length} 项{teachingPending.length ? ' · 含待确认讲解' : ''}</summary>
      <div className="ui2-p4-body">
      <div className="ui2-p4-task-note"><strong>{task.goal}</strong><small>{['succeeded', 'partially_completed'].includes(task.status)
        ? '通过本机校验且依赖完整的可逆科学成果会自动进入可撤销工作副本；AI 讲解不会自动确认为正式教学内容。保存文件仍由教师决定。'
        : '有效部分成果留在隔离草稿中；你可以按需应用或放弃。任何应用都不会自动保存或覆盖磁盘文件。'}</small></div>
      {draft.items.length === 0 && <p className="ui2-p4-muted">本任务没有可审核的成果。</p>}
      {(['structure', 'view', 'measurement'] as const).map(category => {
        const entries = draft.items.filter(item => item.category === category)
        if (!entries.length) return null
        return <div key={category} className="ui2-p4-group">
          <div className="ui2-p4-group-head"><strong>{category === 'structure' ? '科学对象' : category === 'view' ? '视图与显示' : '本机计算结果'}</strong><small>{category === 'measurement' ? '数值来自本机原生引擎；审核与有效性相互独立' : category === 'view' ? '只影响呈现；不会使科学测量失效' : '真实结构/反应/实验对象'}</small></div>
          <div className="ui2-p4-group-body">{entries.map(item => renderItem(item))}</div>
        </div>
      })}
      {teachingPending.length > 0 && <div className="ui2-p4-group ui2-p4-teaching-group">
        <div className="ui2-p4-group-head"><strong>AI 教学讲解与标注</strong><small>独立教学内容 · 默认不勾选 · 编辑后仍不是科学结论</small></div>
        <div className="ui2-p4-group-body">{draft.items.filter(item => item.category === 'teaching').map(item => renderItem(item))}</div>
      </div>}
      {teachingPending.length === 0 && draft.items.some(item => item.category === 'teaching' && item.state === 'rejected') && <div className="ui2-p4-group ui2-p4-teaching-group"><div className="ui2-p4-group-head"><strong>AI 教学讲解与标注</strong><small>已拒绝/已处理内容仍可在此恢复或查看</small></div><div className="ui2-p4-group-body">{draft.items.filter(item => item.category === 'teaching' && item.state !== 'applied').map(item => renderItem(item))}</div></div>}
      <div className="ui2-p4-selection-summary">
        <span>{draft.items.some(item => item.category !== 'teaching' && item.state === 'applied') ? `已进入工作副本 ${draft.items.filter(item => item.category !== 'teaching' && item.state === 'applied').length} 项科学成果` : selectedCount > 0 ? `准备应用 ${selectedCount} 项科学成果` : '没有待应用的科学成果'}{teachingSelected.length > 0 ? ` · 已明确勾选 ${teachingSelected.length} 条教学讲解` : ''}{teachingPending.length ? ` · ${teachingPending.length} 条讲解待独立决定` : ''}</span>
        <small>自动应用仅处理校验有效、依赖完整的科学项，并保留整批撤销；AI 讲解始终独立于科学结果，需要教师选择是否纳入正式教学内容。</small>
      </div>
      <div className="ui2-p4-apply-row">
        <button type="button" className="ui2-p4-primary" disabled={!canApply || busy !== null} onClick={() => void applyPrimary()}><ShieldCheck size={14} /> {selectedCount > 0 ? `应用所选 · ${selectedCount} 项科学成果` : teachingSelected.length > 0 ? '采用所选教学讲解（明确确认）' : draft.items.some(item => item.category !== 'teaching' && item.state === 'applied') ? '科学成果已进入工作副本' : '应用所选 · 0 项科学成果'}</button>
        {teachingPending.length > 0 && <button type="button" className="ui2-p4-secondary" disabled={busy !== null} onClick={() => void applyAllIncludingTeaching()}>整组接受（含讲解）…</button>}
        <button type="button" className="ui2-p4-secondary danger" disabled={busy !== null || !draft.items.some(item => item.state === 'pending' || item.state === 'blocked')} onClick={() => void (async () => { if (!window.confirm('放弃整组草稿？只关闭待审项，项目与已应用内容不会改变。')) return; try { setBusy('reject'); let next = draft; for (const item of draft.items.filter(entry => entry.state === 'pending' || entry.state === 'blocked')) next = rejectP4Items(next, [item.id]); const saved = await persistDraft(next, draft); setDraft(saved); setSelected([]); setNotice({ kind: 'info', text: '已放弃整组草稿；项目与已应用成果保持不变。' }) } catch (failure) { message(failure) } finally { setBusy(null) } })()}>放弃整组草稿</button>
      </div>
      <p className="ui2-p4-apply-note">科学成果自动应用 ≠ 保存文件。成果保存在可撤销的工作副本；AI 讲解和标注仍不自动确认为正式教学内容。覆盖与保存文件仍由教师决定。</p>
      </div></details>}
    {draft && workingDoc && <div>
      {latestBatch && <div className="ui2-p4-batch-row"><span>最近应用：{new Date(latestBatch.createdAt).toLocaleString('zh-CN')} · {latestBatch.itemIds.length} 项</span><button type="button" className="ui2-p4-secondary small" disabled={busy !== null || !canUndoLatest} onClick={() => void undoLatest()} title={canUndoLatest ? '撤销最近一次应用批次' : '重开后缺少会话快照，无法安全整体撤销'}><Undo2 size={13} /> 撤销本次应用</button></div>}
      {latestBatch && !canUndoLatest && <p className="ui2-p4-muted">该应用批次来自重开后的已提交记录，当前会话没有可安全还原的快照；不会自动覆盖后续修改。</p>}
    </div>}
    {!draft && busy === 'load' && <p className="ui2-p4-muted" role="status">正在读取该任务的审核草稿…</p>}

    {workingDoc && (workingCompanion.layers.teaching.notes.length > 0 || workingCompanion.layers.teaching.annotations.length > 0) && <section className="ui2-p4-confirmed-teaching" aria-label="已确认教学讲解">
      <div className="ui2-p4-evidence-head"><strong><FileText size={14} /> 已确认教学讲解与标注</strong><small>教师已应用的教学层 · 不是科学证据 · 保存时随项目写入</small></div>
      {workingCompanion.layers.teaching.notes.map(note => <div key={note.id} className="ui2-p4-confirmed-note"><div><strong>{note.title}</strong><span>{note.origin === 'teacher-edited' ? 'AI 起草 · 教师修改并确认' : 'AI 起草 · 教师确认'}{note.revision ? ` · 讲解修订 ${note.revision}` : ''}</span></div><p>{note.text}</p><small>教学内容，不改变任何测量、单位或科学有效性；引用结果失效时仅提示复核。</small></div>)}
      {workingCompanion.layers.teaching.annotations.map(note => <div key={note.id} className="ui2-p4-confirmed-note compact"><div><strong>{note.title}</strong><span>AI 教学标注 · 教师确认</span></div><p>{note.text}</p></div>)}
    </section>}

    {workingDoc && <details className="ui2-p4-mini-details"><summary>科学依据与历史 · {workingEvidence.length}</summary><section className="ui2-p4-evidence" aria-label="已应用成果的科学证据">
      <div className="ui2-p4-evidence-head"><strong><FileText size={14} /> 本项目科学证据</strong><small>已应用/失效历史；待审证据只在草稿中 · 缺失来源/版本会写“未提供”</small></div>
      {workingEvidence.length === 0 && <p className="ui2-p4-muted">项目尚未应用科学测量。旧核心测量会显示为“证据不完整”，不会伪造时间或版本。</p>}
      {workingEvidence.filter(record => record.resultKind.startsWith('measurement.')).map(record => <div key={record.evidenceId} className="ui2-p4-evidence-item">
        <EvidenceCard record={record} document={workingDoc} />
        {record.review.state === 'applied' && (record.validity.state === 'invalidated' || record.legacyIncomplete) && record.resultKind.startsWith('measurement.') && <div className="ui2-p4-evidence-actions"><button type="button" className="ui2-p4-secondary small" disabled={busy !== null} onClick={() => void recompute(record)}><RotateCcw size={13} /> 重新计算（本机原生引擎）</button><small>只生成待审重算结果；不会自动覆盖旧值。</small></div>}
      </div>)}
      {workingEvidence.some(record => !record.resultKind.startsWith('measurement.')) && <details className="ui2-p4-mini-details ui2-p4-other-evidence"><summary>对象 / 反应 / 实验证据（{workingEvidence.filter(record => !record.resultKind.startsWith('measurement.')).length}）</summary>{workingEvidence.filter(record => !record.resultKind.startsWith('measurement.')).map(record => <EvidenceCard key={record.evidenceId} record={record} document={workingDoc} compact />)}</details>}
      {recomputeDraft && pendingRecomputeItems.length > 0 && <div className="ui2-p4-recompute">
        <div className="ui2-p4-group-head"><strong>待审重算结果</strong><small>新证据取代旧记录，但只有应用后才替换项目测量与有效读数</small></div>
        {pendingRecomputeItems.map(item => renderItem(item, { recompute: true }))}
        <div className="ui2-p4-apply-row"><button type="button" className="ui2-p4-primary" disabled={busy !== null || !recomputeSelected.length || recomputeSelected.some(id => recomputeEvaluation.blocked[id])} onClick={() => void applyItems('recompute')}><ShieldCheck size={14} /> 应用所选重算结果 · {recomputeSelected.length} 项</button><small>旧证据保留为历史（已被新结果替代）；无法整体撤销时不会破坏后续修改。</small></div>
      </div>}
      {recomputeDraft && pendingRecomputeItems.length === 0 && recomputeDraft.items.some(item => item.state === 'applied') && <p className="ui2-p4-muted">重算草稿已应用；旧证据以“已被替代”保留在历史中。</p>}
    </section></details>}
  </section>
}

export function EvidenceCard({ record, document, compact = false }: { record: EvidenceRecord; document: SceneDocument; compact?: boolean }) {
  const invalid = record.validity.state === 'invalidated' || record.validity.state === 'error'
  const superseded = record.review.state === 'superseded'
  const legacy = record.legacyIncomplete === true
  const title = evidenceLabel(record, document)
  const stateLabel = record.validity.state === 'invalidated' ? (superseded ? '已被新结果替代 · 历史' : '结果已失效 · 需重新计算') : record.validity.state === 'error' ? '重算失败 · 无有效结果' : record.validity.state === 'recalculating' ? '重算中' : legacy ? '有效 · 旧证据不完整' : '当前有效'
  return <div className={`ui2-p4-evidence-card${invalid ? ' invalid' : ''}${compact ? ' compact' : ''}`} data-validity={record.validity.state}>
    <div className="ui2-p4-evidence-row">
      <div><strong>{title}</strong><small>{record.modelNature.label} · {record.method.label}</small></div>
      {record.resultKind.startsWith('measurement.') && <div className="ui2-p4-evidence-value">
        {invalid ? <s>{record.value !== undefined ? `${record.value.toFixed(4)} ${record.unit ?? ''}` : record.result ? '异常记录' : '—'}</s> : <strong>{record.value !== undefined ? record.value.toFixed(4) : '—'}<small>{record.unit ?? ''}</small></strong>}
        <span className={`ui2-p4-validity ${record.validity.state}`}>{stateLabel}</span>
      </div>}
    </div>
    <div className="ui2-p4-evidence-tags"><span>{record.review.state === 'applied' ? (record.review.actor === 'legacy' ? '旧核心测量' : '教师已应用') : record.review.state === 'superseded' ? '审核记录：曾被应用 · 已被替代' : '待审核'}</span><span>审核与有效性独立</span>{legacy && <span>证据账本不完整</span>}</div>
    {invalid && record.validity.reasons[0] && <p className="ui2-p4-invalid-reason"><AlertTriangle size={12} /> {record.validity.reasons[0]}</p>}
    {!compact && <details className="ui2-p4-evidence-details"><summary><ChevronDown size={12} /> 来源、方法、时间与指纹</summary>
      <dl>
        <div><dt>原生资源</dt><dd>{record.resources.map(resource => `${resource.displayName}（${resource.resourceId}）`).join('；') || '未提供'}</dd></div>
        <div><dt>资源修订/版本</dt><dd>{record.resources.map(resource => resource.resourceVersion === NOT_PROVIDED ? '未提供' : resource.resourceVersion).join('；') || '未提供'}</dd></div>
        <div><dt>模型性质</dt><dd>{sourceNature(record.modelNature.origin)}</dd></div>
        <div><dt>来源引文</dt><dd>{record.source.citation || '未提供'}</dd></div>
        <div><dt>来源审核</dt><dd>来源字段独立于本次教师应用与有效性；未登记时为“未提供”。</dd></div>
        <div><dt>对象与修订</dt><dd>{record.scientificObjects.map(object => `${object.objectId.slice(0, 8)}… · ${object.sourceId} · 实例修订 ${object.instanceRevision} · 来源修订 ${object.sourceRevision === NOT_PROVIDED ? '未提供' : object.sourceRevision}`).join('；') || '未提供'}</dd></div>
        <div><dt>参与实体/选点</dt><dd>{record.participants.join(' → ') || '未提供'}</dd></div>
        <div><dt>坐标模式</dt><dd>{record.coordinateMode ?? '未提供'}</dd></div>
        <div><dt>本机方法</dt><dd>{record.method.label}（{record.method.id}）</dd></div>
        <div><dt>方法/引擎版本</dt><dd>{record.method.version === NOT_PROVIDED ? '未提供' : record.method.version} · 引擎 {record.engine?.id ?? '未提供'} / {record.engine?.version === NOT_PROVIDED || !record.engine?.version ? '未提供' : record.engine.version}</dd></div>
        <div><dt>计算时间</dt><dd>{stampOrMissing(record.calculatedAt)}</dd></div>
        <div><dt>输入指纹</dt><dd><code>{record.inputFingerprint.slice(0, 40)}…</code></dd></div>
        <div><dt>审核状态</dt><dd>{record.review.state === 'applied' ? '教师已应用' : record.review.state === 'superseded' ? '曾被应用，已被新结果替代（历史）' : record.review.state === 'pending_teacher' ? '待审核' : '已拒绝'}{record.appliedBatchId ? ` · 批次 ${record.appliedBatchId.slice(0, 16)}…` : ''}</dd></div>
        <div><dt>适用边界</dt><dd>{record.modelNature.limitations?.join('；') || record.source.limitations.join('；') || '未提供'}</dd></div>
      </dl>
      {record.resultKind === 'experiment.prepare' && <p className="ui2-p4-principle"><strong>只准备，不是运行结果：</strong>progress 为模型请求的目标值；实际模拟运行结果与进度尚未产生。</p>}
      {record.resultKind === 'experiment.run' && <p className="ui2-p4-principle"><strong>{record.modelNature.label}</strong> · 结果来源与限制保存在证据中，不代表本次实物实验观测。</p>}
      {record.resultKind === 'reaction.playback' && <p className="ui2-p4-principle">{record.modelNature.label} · {record.modelNature.limitations?.join(' ')}</p>}
      {record.legacyIncomplete && <p className="ui2-p4-principle">旧项目/旧测量只有原生字段，没有完整账本；时间/方法版本等缺失处显示“未提供”，不会编造。教师可触发本机重算补全新证据。</p>}
    </details>}
  </div>
}

export function TaskInbox({ bridge, identity, task, onOpenTask, busy, setBusy: setParentBusy, children }:
  Pick<Props,'bridge'|'identity'|'task'|'onOpenTask'> & {
    busy: string | null; setBusy?: (value: 'inbox' | null) => void; children?: React.ReactNode
  }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  function message(failure: unknown) { setError(failure instanceof Error ? failure.message : '无法打开历史任务。') }
  function setBusy(value: 'inbox' | null) { setLoading(!!value); setParentBusy?.(value) }
  const [inboxOpen, setInboxOpen] = useState(false)
  const [inbox, setInbox] = useState<InboxEntry[]>([])
  async function openInbox() {
    if (busy) return
    setBusy('inbox'); setError('')
    try {
      const tasks = await bridge.listTasks(identity.projectId) as Array<Record<string, unknown>>
      const relevant = tasks.filter(raw => {
        const status = String(raw.status ?? '')
        return raw.scopeId === identity.scopeId && raw.execution && !['closed', 'running', 'planning', 'created', 'waiting_teacher', 'paused'].includes(status)
      }).sort((a, b) => String((b.execution as Record<string, unknown>)?.startedAt ?? '').localeCompare(String((a.execution as Record<string, unknown>)?.startedAt ?? ''))).slice(0, 12)
      const entries: InboxEntry[] = []
      for (const raw of relevant) {
        const taskId = String(raw.taskId)
        let p4: P4ReviewDraft | null = null
        try { const read = await bridge.readDraft(p4DraftId(taskId)); p4 = read?.snapshot as unknown as P4ReviewDraft | null } catch { /* no p4 draft yet */ }
        const pending = p4 ? p4.items.filter(item => item.state === 'pending' || item.state === 'blocked').length : null
        entries.push({
          taskId, goal: String(raw.goal ?? '未命名任务'), taskStatus: String(raw.status ?? ''), draftStatus: p4?.status ?? '', pending,
          startedAt: String((raw.execution as Record<string, unknown>)?.startedAt ?? raw.updatedAt ?? ''), current: taskId === task.taskId,
        })
      }
      setInbox(entries); setInboxOpen(true)
    } catch (failure) { message(failure) } finally { setBusy(null) }
  }

  async function readInboxTask(taskId: string) {
    if (busy || taskId === task.taskId) { setInboxOpen(false); return }
    setBusy('inbox')
    try { await onOpenTask(taskId); setInboxOpen(false) } catch (failure) { message(failure) } finally { setBusy(null) }
  }

  function inboxState(entry: InboxEntry) {
    if (entry.draftStatus === 'partially_applied') return '部分应用 · 待审保留'
    if (entry.draftStatus === 'fully_resolved') return '审核完成'
    if (entry.draftStatus === 'abandoned') return '已拒绝'
    if (entry.draftStatus === 'awaiting_review') return '待审核'
    return `${taskStatusLabel[entry.taskStatus] ?? entry.taskStatus} · 未打开审核`
  }

  return <>
    <div className="ui2-p4-topline">
      {children}
      <button type="button" className="ui2-p4-inbox-button" onClick={() => inboxOpen ? setInboxOpen(false) : void openInbox()} disabled={loading || busy !== null}><Inbox size={14} /> 待审与历史{inboxOpen ? ' ▴' : ' ▾'}</button>
    </div>
    {inboxOpen && <div className="ui2-p4-inbox" aria-label="待审成果与任务历史">
      <div className="ui2-p4-inbox-head"><strong>当前项目的待审成果与历史</strong><button type="button" className="ui2-p4-link" onClick={() => setInboxOpen(false)}>关闭</button></div>
      {inbox.length === 0 && <p className="ui2-p4-muted">当前项目范围内没有可重新打开的任务。</p>}
      {inbox.map(entry => <div key={entry.taskId} className={`ui2-p4-inbox-row${entry.current ? ' current' : ''}`}>
        <div><strong>{entry.goal.slice(0, 90)}</strong><small>{inboxState(entry)}{entry.pending !== null ? ` · ${entry.pending} 项待处理` : ''}{entry.current ? ' · 当前打开' : ''}</small></div>
        <button type="button" disabled={loading || busy !== null} onClick={() => void readInboxTask(entry.taskId)}>{entry.current ? '当前' : '重新打开'}</button>
      </div>)}
      <p className="ui2-p4-inbox-note">旧任务不会自动重跑；旧草稿与旧讲解按任务独立保留。历史任务只在此按需展开，不堆入对话。</p>
    </div>}
    {error && <p role="alert">{error}</p>}
  </>
}
