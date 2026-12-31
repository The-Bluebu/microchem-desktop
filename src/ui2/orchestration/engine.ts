import { isLessonStep, lessonTargets } from '../lessons/catalog'
import { createSceneDocument, decodeSceneDocument, encodeSceneDocument } from '../../scene/core'
import { advanceTask, isReviewOpenForTask, type TaskEvent } from '../lifecycle/taskMachine'
import { DraftAutosaveController } from '../drafts/autosave'
import { Conversation } from './conversation'
import { P3_DEFAULT_LIMITS, type P3Attempt, type P3DraftEnvelope, type P3Execution, type P3Limits, type P3PlanNode, type P3Preview, type P3Snapshot, type P3TaskRecord } from './types'
import { NativeDraftSandbox, emptyPresentation, type DraftSandboxState } from '../draft-sandbox/tools'
import { EquationInputError, P3ToolError, type DraftArtifact, type DraftPresentation, type JsonObject, type P3ToolName } from '../draft-sandbox/types'
import { P3_TOOL_NAMES } from '../draft-sandbox/types'
import type { Ui2DraftReaderResult, Ui2P2Bridge } from '../shell/p1Bridge'
import { P3ModelError, buildP3Prompt, parseP3Decision, type P3Decision, type P3ModelPort, type P3ModelAvailability, type P3PromptState } from './model'
import { nativeSummary, publicSource } from './outcomes'
import { taskDraftId } from './identity'
import type { ReviewItem } from '../review-model/application'

type Identity = { scopeId: string; projectId: string; lineageId?: string | null }

export interface P3OrchestratorOptions {
  bridge: Ui2P2Bridge
  model: P3ModelPort
  identity: Identity
  /** Stable renderer/window id for the same-lineage execution mutex. */
  ownerId?: string
  limits?: Partial<P3Limits>
  onChange?: (snapshot: P3Snapshot) => void
  sandboxFactory?: (state: DraftSandboxState) => NativeDraftSandbox
  now?: () => Date
}

class P3DraftPersistError extends Error {
  constructor(message: string) { super(message); this.name = 'P3DraftPersistError' }
}

/** Small non-cryptographic digest used only for audit/idempotency display. */
export function stableDigest(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  let a = 0x811c9dc5; let b = 0x9e3779b9
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    a = Math.imul(a ^ code, 0x01000193) >>> 0
    b = Math.imul(b ^ code, 0x85ebca6b) >>> 0
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}

function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T }

function missingMeasurement(goal: string, plan: P3PlanNode[]) {
  const clauses = goal.split(/[，。；！？,;\n]/).filter(s => !/无需|不必|不要|不用|取消|不测|不再/.test(s) && /测量|量出|测出|量一下|量取/.test(s))
  const required = [
    ['angle', /键角|夹角/], ['distance', /键长|距离/], ['dihedral', /二面角/],
  ] as const
  for (const [type, match] of required) {
    if (clauses.some(s => match.test(s)) && !plan.some(n => n.status === 'done' &&
        n.tool === 'measurement.' + type && typeof n.output?.value === 'number'))
      return '尚未获得所要求的本机测量结果（' + type + '），已完成的画布操作保留。'
  }
}

function wantsAnimation(goal:string) {
  return /动画/.test(goal) && /制作|绘制|画出|生成|创建|做一个|播放|暂停|想看|演示|展示|放映|打开|放一段/.test(goal) &&
    !/如何|为什么|怎么|是否|能否|只解释|只回答|仅说明|不要|无需|不用|不必|取消|不再/.test(goal)
}

function missingOutcome(goal: string, plan: P3PlanNode[]) {
  const missing = missingMeasurement(goal, plan)
  if (missing) return missing
  const done = plan.filter(n => n.status === 'done')
  const has = (...tools: string[]) => done.some(n=>tools.includes(n.tool))
  const intent = goal.split(/[，。；！？,;\n]/).filter(c=>!/无需|不必|不要|不用|取消|不再/.test(c)).join(' ')
  if (/练习|推演|模板/.test(intent) && /配一道|加入|组织|合成|组合|可编辑|可修改|做成/.test(intent) && !has('lesson.compose','lesson.revise'))
    return '尚未组织教学步骤。请用 lesson.search 和 lesson.compose 组合真实素材与科学对象。'
  if (/练习|推演|模板/.test(intent) && has('lesson.compose')) {
    const ids = done.filter(n=>n.tool==='lesson.compose').flatMap(n=>Array.isArray(n.output?.steps)?n.output.steps:[])
      .map(step=>step&&typeof step==='object'&&!Array.isArray(step)?String(step.assetId):'')
    for (const [name,kind] of [['练习','exercise'],['推演','scenario'],['模板','template']] as const)
      if (intent.includes(name) && !ids.some(id=>id.startsWith(kind+':'))) return '教学步骤缺少'+name+'，请查询'+kind+'并只追加缺少的内容。'
  }
  if ((/播放|暂停/.test(intent) || wantsAnimation(goal)) && /动画|反应/.test(intent) && !has('reaction.play','reaction.compare','reaction.control'))
    return '动画未创建或播放，文字回答不能代替演示。请调用 reaction.play，库外传已配平的 equation 和 title，条件不明用 ask。'
  if (/暂停/.test(intent) && /播放|动画/.test(intent) && !done.some(n=>n.tool==='reaction.control' && n.output?.playing===false))
    return '尚未从真实播放器取得已暂停状态。'
  if (/实验|模拟|重新运行/.test(intent) && /读数|运行|模拟结果/.test(intent) && !done.some(n=>n.output?.nativeResult || n.output?.runs))
    return '尚未运行实验并获得真实读数。'
}

function resolveRefs(value: unknown, outputs: Map<string, JsonObject>): unknown {
  if (typeof value === 'string' && /^\$ref:[a-z][a-z0-9_-]*(?:\.[A-Za-z0-9_-]+)+$/.test(value)) {
    return resolveRefs({ $ref: value.slice(5) }, outputs)
  }
  if (Array.isArray(value)) return value.map(item => resolveRefs(item, outputs))
  if (!value || typeof value !== 'object') return value
  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length === 1 && keys[0] === '$ref' && typeof record.$ref === 'string') {
    const [nodeId, ...path] = record.$ref.replace(/\[(\d+)\]/g, '.$1').split('.')
    if (!nodeId || !path.length) throw new P3ToolError('invalid-argument', `无效的 $ref：${record.$ref}`)
    let current: unknown = outputs.get(nodeId)
    if (current && path.length > 1 && path[0] === 'output' && !Object.hasOwn(current, 'output')) path.shift()
    for (const part of path) {
      if (current && typeof current === 'object' && Object.hasOwn(current, part)) current = (current as Record<string, unknown>)[part]
      else throw new P3ToolError('invalid-argument', `$ref 引用了尚未完成或不存在的结果：${record.$ref}`)
    }
    return current
  }
  return Object.fromEntries(keys.map(key => [key, resolveRefs(record[key], outputs)]))
}

type ValidPlanStep = { id: string; title: string; tool: P3ToolName; dependsOn: string[]; input: Record<string, unknown> }

function validatePlan(decision: Extract<P3Decision, { type: 'plan' }>['steps'], maxNodes: number, completedIds: ReadonlySet<string> = new Set()): ValidPlanStep[] {
  if (decision.length > maxNodes) throw new P3ModelError('invalid-response', `计划节点超过上限 ${maxNodes}。`)
  const ids = new Set<string>()
  for (const step of decision) {
    if (ids.has(step.id)) throw new P3ModelError('invalid-response', `计划含重复节点 ID：${step.id}`)
    ids.add(step.id)
  }
  for (const step of decision) {
    if (!P3_TOOL_NAMES.includes(step.tool as P3ToolName)) throw new P3ModelError('invalid-response', `工具“${step.tool}”不在 P3 草稿白名单内。`)
    for (const dependency of step.dependsOn) {
      if (dependency === step.id || (!ids.has(dependency) && !completedIds.has(dependency))) throw new P3ModelError('invalid-response', `计划依赖无效：${step.id} → ${dependency}`)
    }
  }
  // Cycle detection (Kahn); a DAG is required, plan order is not trusted.
  const indegree = new Map(decision.map(step => [step.id, step.dependsOn.filter(dependency => ids.has(dependency)).length]))
  const queue = decision.filter(step => indegree.get(step.id) === 0).map(step => step.id)
  let visited = 0
  while (queue.length) {
    const id = queue.shift()!
    visited += 1
    for (const step of decision) {
      if (!step.dependsOn.includes(id)) continue
      const next = (indegree.get(step.id) ?? 0) - 1
      indegree.set(step.id, next)
      if (next === 0) queue.push(step.id)
    }
  }
  if (visited !== decision.length) throw new P3ModelError('invalid-response', '计划依赖存在循环；未执行任何工具。')
  return decision.map(step => ({ ...step, tool: step.tool as P3ToolName }))
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'undefined'
}

function samePlanOperation(node: P3PlanNode, step: ValidPlanStep): boolean {
  return node.tool === step.tool
    && [...node.dependsOn].sort().join('\u0000') === [...step.dependsOn].sort().join('\u0000')
    && canonicalJson(node.input) === canonicalJson(step.input)
}

function toNode(step: { id: string; title: string; tool: string; dependsOn: string[]; input: Record<string, unknown> }, taskId: string): P3PlanNode {
  return {
    id: step.id, title: step.title, tool: step.tool as P3ToolName, dependsOn: [...step.dependsOn], input: clone(step.input),
    status: 'pending', attempts: 0, idempotencyKey: `${taskId}:${step.id}`,
  }
}

function rejectCredentials(text: string) {
  if (/(?:<think>|\bsk-[\w-]{10,}|authorization\s*:|bearer\s+\S+|api[_ -]?key\s*[:=])/i.test(text))
    throw new Error('请移除密钥或请求头后再发送。')
}

export class P3Orchestrator {
  readonly limits: P3Limits
  private identity: Identity
  private task: P3TaskRecord | null = null
  private execution: P3Execution | null = null
  private taskRevision = 0
  private draft: P3DraftEnvelope | null = null
  private draftRevision = 0
  private controller: DraftAutosaveController | null = null
  private sandbox: NativeDraftSandbox | null = null
  private abort: AbortController | null = null
  private runToken = 0
  private running = false
  private leaseHeld = false
  private leaseTaskId = ''
  private thoughts: string[] = []

  constructor(private readonly options: P3OrchestratorOptions) {
    this.identity = { ...options.identity }
    this.limits = { ...P3_DEFAULT_LIMITS, ...(options.limits ?? {}) }
  }

  private now() { return (this.options.now ?? (() => new Date()))() }
  private stamp() { return this.now().toISOString() }
  readonly conversation = new Conversation()
  private emit() {
    const snapshot = this.snapshot()
    this.conversation.update(snapshot)
    this.options.onChange?.(snapshot)
  }
  private get bridge() { return this.options.bridge }

  private async acquireExecutionLease(taskId: string) {
    const ownerId = this.options.ownerId
    const bridge = this.bridge
    if (!ownerId || typeof bridge.acquireExecution !== 'function') return
    const result = await bridge.acquireExecution(this.identity.scopeId, ownerId, taskId)
    if (!result.acquired) throw new Error(result.reason || '该项目的另一个窗口正在执行任务；本窗口不能同时启动。')
    this.leaseHeld = true; this.leaseTaskId = taskId
  }

  private async releaseExecutionLease() {
    if (!this.leaseHeld) return
    const ownerId = this.options.ownerId
    this.leaseHeld = false
    if (!ownerId || typeof this.bridge.releaseExecution !== 'function') return
    await this.bridge.releaseExecution(this.identity.scopeId, ownerId).catch(() => {})
  }

  snapshot(): P3Snapshot {
    return {
      task: this.task ? { ...clone(this.task), ...(this.execution ? { execution: clone(this.execution) } : {}) } : null,
      preview: this.buildPreview(), running: this.running, thoughts: [...this.thoughts],
    }
  }

  private buildPreview(): P3Preview | null {
    if (!this.task || !this.execution || !this.draft) return null
    if (this.execution.reviewDecision) return null
    if (!this.draft.artifacts.length && !this.draft.presentation.lessonFocus) return null
    let document
    try { document = decodeSceneDocument(this.draft.editor.sceneText) } catch { return null }
    const status = this.task.status
    const open = this.draft.artifacts.length > 0 && isReviewOpenForTask(status)
    return {
      taskId: this.task.taskId, draftId: this.draft.draftId, draftRevision: this.draft.revision,
      sceneText: this.draft.editor.sceneText, document, presentation: clone(this.draft.presentation),
      artifacts: clone(this.draft.artifacts), items: clone(this.draft.items),
      pendingReview: open, reviewAccess: status === 'closed' ? 'closed' : open ? 'open_for_review' : 'preview_only', status,
    }
  }

  private makeDraftEnvelope(state: DraftSandboxState, status: P3DraftEnvelope['status'], artifacts: DraftArtifact[], items: ReviewItem[]): P3DraftEnvelope {
    const task = this.task!
    const execution = this.execution!
    return {
      draftId: task.draftId, taskId: task.taskId, projectId: task.projectId, scopeId: execution.scopeId, revision: 0,
      status, baseWorkingVersion: execution.baseWorkingRevision, items: clone(items),
      editor: { sceneText: encodeSceneDocument(state.document), title: state.document.title, goal: task.goal },
      presentation: clone(state.presentation), artifacts: clone(artifacts),
      p3: { taskId: task.taskId, scopeId: execution.scopeId, ...(execution.lineageId ? { lineageId: execution.lineageId } : {}), baseWorkingRevision: execution.baseWorkingRevision, evidence: artifacts.flatMap(item => item.evidence) },
    }
  }

  private async persistDraft(state: DraftSandboxState, status: P3DraftEnvelope['status'], artifacts: DraftArtifact[], items: ReviewItem[]) {
    if (!this.controller || !this.task || !this.execution) throw new P3DraftPersistError('草稿账本尚未初始化。')
    const envelope = this.makeDraftEnvelope(state, status, artifacts, items)
    this.controller.scheduleImmediate(envelope as never)
    const ok = await this.controller.flushBeforeApply()
    if (!ok) throw new P3DraftPersistError(this.controller.state.lastError || '草稿暂存失败；上一完整版本仍保留。')
    const revision = this.controller.state.persistedRevision
    this.draftRevision = revision
    this.draft = { ...envelope, revision }
    return this.draft
  }

  private initController(initialRevision: number) {
    this.draftRevision = initialRevision
    this.controller = new DraftAutosaveController({
      initialRevision,
      persist: async (snapshot, context) => {
        const saved = await this.bridge.saveDraft(snapshot, context.expectedRevision)
        return { revision: saved.revision }
      },
    })
  }

  private async saveTaskRecord(status: P3TaskRecord['status'] = this.task!.status) {
    if (!this.task || !this.execution) throw new Error('任务尚未初始化。')
    this.task.status = status
    const record: P3TaskRecord = {
      ...this.task, status, revision: this.taskRevision, scopeId: this.execution.scopeId, projectId: this.execution.projectId,
      ...(this.execution.lineageId ? { lineageId: this.execution.lineageId } : {}),
      execution: clone(this.execution),
    }
    const saved = await this.bridge.saveTask(record as unknown as Record<string, unknown>, this.taskRevision)
    this.taskRevision = typeof saved.revision === 'number' ? saved.revision : this.taskRevision + 1
    this.task = { ...record, revision: this.taskRevision, updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : this.stamp() }
    return this.task
  }

  private nextStatus(event: TaskEvent) {
    if (!this.task || !this.execution) throw new Error('任务尚未初始化。')
    const next = advanceTask({ taskId: this.task.taskId, projectId: this.task.projectId, goal: this.task.goal, status: this.task.status }, event)
    return next.status
  }

  private async transition(event: TaskEvent, extra: Partial<P3Execution> = {}) {
    const status = this.nextStatus(event)
    this.execution = { ...this.execution!, ...extra }
    return this.saveTaskRecord(status)
  }

  private promptState(teacherAnswer?: string): P3PromptState {
    const state = this.sandbox!.snapshot
    const document = state.document
    const draftSummary: JsonObject = {
      revision: document.revision,
      structures: document.structures.slice(0, 8).map(item => ({
        id: item.id, sourceId: item.sourceId, title: item.title, kind: item.kind,
        ...(item.snapshot?.formula ? { formula: item.snapshot.formula } : {}),
      })) as unknown as JsonObject[],
      views: document.views.map(view => ({ id: view.id, structureId: view.structureId, display: view.display ?? 'ball-and-stick', background: view.background ?? 'light', labels: state.presentation.labels[view.id as 'left' | 'right'] ?? false })) as unknown as JsonObject[],
      synchronizeViews: document.synchronizeViews,
      measurements: document.measurements.slice(-8).map(item => ({ id: item.id, structureId: item.structureId, kind: item.kind, value: item.value, unit: item.unit, pointIds: item.pointIds })) as unknown as JsonObject[],
      lessonSteps: document.steps.filter(isLessonStep).slice(-48).map(step => lessonTargets(document, step)),
      notes: document.notes.slice(-4).map(item => ({ id: item.id })),
      reactionClips: (document.reactionClips ?? []).map(clip => ({ id: clip.id, reactionId: clip.reactionId })) as unknown as JsonObject[],
      experimentClips: (document.experimentClips ?? []).slice().reverse().sort((a,b)=> Number(b.id === state.presentation.experimentClipId)-Number(a.id === state.presentation.experimentClipId)).slice(0,4).map(clip => ({ id: clip.id, modelId: clip.modelId, active: clip.id === state.presentation.experimentClipId, progress: clip.progress, parameters: Object.fromEntries(Object.entries(clip.parameters ?? {}).filter(([,v])=>typeof v==='number'||typeof v==='boolean')) })) as unknown as JsonObject[],
      artifacts: (this.draft?.artifacts ?? []).map(item => ({ id: item.id, title: item.title, summary: item.summary })) as unknown as JsonObject[],
    }
    const lastModel = this.execution!.plan.slice().reverse().find(n => n.status === 'done' && Array.isArray(n.output?.pointLabels) &&
      n.output?.structureId && document.structures.some(s => s.id === n.output?.structureId) &&
      ['scene.add_structure','molecule.create_from_pubchem','molecule.create_from_structure'].includes(n.tool))
    if (lastModel?.output && typeof lastModel.output.structureId === 'string' && Array.isArray(lastModel.output.pointLabels)) {
      draftSummary.currentPoints = { structureId: lastModel.output.structureId, pointLabels: lastModel.output.pointLabels.filter(p => typeof p === 'string') }
    }
    const recentResults = this.execution!.plan.filter(node => node.status === 'done' || node.status === 'failed').slice(-8).map(node => ({
      nodeId: node.id, tool: node.tool, ok: node.status === 'done', summary: node.summary ?? node.error ?? '',
      ...(node.output && node.status === 'done' ? { output: node.output as JsonObject } : {}),
    }))
    return {
      facts: this.conversation.summary(this.task!.taskId),
      history: this.conversation.context(this.task!.taskId),
      clarifications: this.execution!.clarifications,
      goal: this.execution!.goal, scopeId: this.execution!.scopeId, projectId: this.execution!.projectId, draftSummary,
      plan: this.execution!.plan.map(node => ({ id: node.id, title: node.title, tool: node.tool, dependsOn: node.dependsOn, status: node.status, ...(node.summary ? { summary: node.summary } : {}), ...(node.error ? { error: node.error } : {}) })),
      recentResults, ...(this.execution!.pendingQuestion ? { pendingQuestion: this.execution!.pendingQuestion } : {}),
      ...(teacherAnswer ? { teacherAnswer } : {}), ...(this.execution!.lastError ? { lastError: this.execution!.lastError } : {}),
      modelTurns: this.execution!.modelTurns, toolCalls: this.execution!.toolCalls, limits: { maxModelCalls: this.limits.maxModelCalls, maxToolCalls: this.limits.maxToolCalls, maxNodes: this.limits.maxNodes },
      availableTools: this.sandbox!.catalogTools,
    }
  }

  /** Loads durable state only. It never calls a model, tool, or apply function. */
  async loadLatestTask(): Promise<P3Snapshot> {
    if (this.running) return this.snapshot()
    if (this.bridge.chatPage) {
      const page = await this.bridge.chatPage(this.identity.projectId, this.identity.scopeId)
      this.conversation.restore(page)
      const latest = page.turns.at(-1)
      if (latest && latest.scopeId === this.identity.scopeId) return this.loadTask(latest.taskId)
      this.emit()
      return this.snapshot()
    }
    const tasks = await this.bridge.listTasks(this.identity.projectId) as unknown as P3TaskRecord[]
    const matching = tasks.filter(task => task && task.scopeId === this.identity.scopeId && task.execution)
      .sort((a, b) => String(b.execution?.startedAt ?? b.updatedAt ?? '').localeCompare(String(a.execution?.startedAt ?? a.updatedAt ?? '')))
    const latest = matching[0]
    if (!latest) { this.task = null; this.execution = null; this.draft = null; this.sandbox = null; this.controller = null; this.thoughts = []; this.emit(); return this.snapshot() }
    await this.loadTask(latest.taskId!)
    return this.snapshot()
  }

  async olderMessages() {
    if (!this.bridge.chatPage || !this.conversation.before) return
    const { projectId, scopeId } = this.identity
    const page = await this.bridge.chatPage(projectId, scopeId, this.conversation.before)
    if (this.identity.scopeId !== scopeId) return
    this.conversation.restore(page, true)
    this.emit()
  }

  async loadTask(taskId: string): Promise<P3Snapshot> {
    if (this.running) throw new Error('任务正在执行，不能同时加载另一个任务。')
    const record = await this.bridge.readTask(taskId) as unknown as P3TaskRecord | null
    if (!record || !record.execution) throw new Error('任务记录不存在或缺少执行账本。')
    if (record.projectId !== this.identity.projectId || record.scopeId !== this.identity.scopeId || record.execution.projectId !== record.projectId || record.execution.scopeId !== record.scopeId) throw new Error('该任务属于另一个项目身份；不能在当前项目继续或查看。')
    const draftRead = await this.bridge.readDraft(record.draftId) as unknown as (Ui2DraftReaderResult & { snapshot: P3DraftEnvelope }) | null
    if (!draftRead) throw new Error('任务草稿账本缺失；不会重建或猜测草稿内容。')
    const draft = draftRead.snapshot
    if (draft.taskId !== taskId || draft.scopeId !== this.identity.scopeId) throw new Error('草稿与任务/项目作用域不一致，已拒绝加载。')
    this.task = { ...record, revision: record.revision ?? 0 }
    this.execution = clone(record.execution)
    this.taskRevision = record.revision ?? 0
    this.draft = clone(draft)
    this.draftRevision = draftRead.revision
    this.thoughts = this.execution.resultMessage ? [this.execution.resultMessage] : []
    this.initController(this.draftRevision)
    this.sandbox = this.options.sandboxFactory
      ? this.options.sandboxFactory({ document: decodeSceneDocument(draft.editor.sceneText), presentation: clone(draft.presentation) })
      : new NativeDraftSandbox({ initialDocument: decodeSceneDocument(draft.editor.sceneText), initialPresentation: draft.presentation })
    this.emit()
    return this.snapshot()
  }

  async modelAvailability(): Promise<P3ModelAvailability> { return this.options.model.available() }

  async startTask(goal: string, options: { baseSceneText?: string; parentTaskId?: string; newThread?: boolean } = {}): Promise<P3Snapshot> {
    if (this.running) throw new Error('当前已有任务在执行；请先停止或等待。')
    rejectCredentials(goal)
    if (goal.trim().length > 2000) throw new Error('本轮需求超过 2000 字，请分开发送。')
    const cleanGoal = goal.trim()
    if (!cleanGoal) throw new Error('请先描述具体教学目标。')
    if (!this.identity.scopeId) throw new Error('当前项目缺少作用域身份。')
    let baseDocument
    try { baseDocument = options.baseSceneText ? decodeSceneDocument(options.baseSceneText) : createSceneDocument() }
    catch { throw new Error('当前工作副本不是有效场景，未开始任务。') }
    const availability = await this.options.model.available()
    if (!availability.available) {
      // Do not call model and do not turn failure into a fake offline success.
      throw new P3ModelError(availability.code === 'offline' ? 'offline' : 'unconfigured', availability.reason ?? 'AI 暂不可用；未开始任务。')
    }
    const taskId = `p3-${crypto.randomUUID()}`
    const draftId = taskDraftId(taskId)
    const startedAt = this.stamp()
    await this.acquireExecutionLease(taskId)
    try {
    this.taskRevision = 0
    this.draft = null; this.draftRevision = 0; this.controller = null; this.sandbox = null
    this.execution = {
      version: 1, taskId, goal: cleanGoal, projectId: this.identity.projectId, scopeId: this.identity.scopeId,
      ...(this.identity.lineageId ? { lineageId: this.identity.lineageId } : {}), draftId,
      baseWorkingRevision: baseDocument.revision, baseWorkingDigest: stableDigest(encodeSceneDocument(baseDocument)),
      ...(options.parentTaskId ? { parentTaskId: options.parentTaskId } : {}),
      planVersion: 0, plan: [], attempts: [], completedNodeIds: [], modelTurns: 0, toolCalls: 0,
      startedAt, artifacts: [], presentation: emptyPresentation(),
    }
    this.execution.threadId = this.conversation.begin(taskId, options.newThread ? undefined : this.task?.taskId)
    this.task = { taskId, projectId: this.identity.projectId, scopeId: this.identity.scopeId, goal: cleanGoal, status: 'created', draftId }
    this.thoughts = ['已收到目标，正在准备任务草稿。']
    this.emit()
    // Persist task+draft BEFORE any model/tool call; if either write fails, no call is made.
    await this.saveTaskRecord('created')
    this.initController(0)
    this.sandbox = this.options.sandboxFactory
      ? this.options.sandboxFactory({ document: baseDocument, presentation: emptyPresentation() })
      : new NativeDraftSandbox({ initialDocument: baseDocument, initialPresentation: emptyPresentation() })
    await this.persistDraft(this.sandbox.snapshot, 'building', [], [])
    await this.transition('plan')
    await this.transition('start')
    this.thoughts = ['正在生成依赖计划…']
    await this.runLoop()
    return this.snapshot()
    } catch (error) {
      await this.releaseExecutionLease()
      throw error
    }
  }

  async resume(teacherAnswer?: string, currentWorkingText?: string): Promise<P3Snapshot> {
    if (this.running) throw new Error('任务正在执行。')
    rejectCredentials(teacherAnswer ?? '')
    if (!this.task || !this.execution || !this.sandbox) throw new Error('没有可继续的任务。')
    const status = this.task.status
    if (status === 'succeeded' || status === 'closed') throw new Error('任务已完成；如需调整请在当前成果基础上发起新任务。')
    if (currentWorkingText !== undefined && this.execution.baseWorkingDigest) {
      const digest = stableDigest(currentWorkingText)
      if (digest !== this.execution.baseWorkingDigest) {
        if (status !== 'waiting_teacher') {
          if (['failed', 'partially_completed', 'cancelled', 'interrupted'].includes(status)) {
            this.task.status = this.nextStatus('resume')
          }
          const waiting = this.nextStatus('wait')
          this.execution.pendingQuestion = { kind: 'other', question: '工作副本在任务期间已变化。为避免把旧草稿套到新画面上，AI 不会自动继续；请放弃本次草稿或发起新任务。' }
          this.execution.lastError = { code: 'stale-base', message: '工作副本已变化' }
          await this.saveTaskRecord(waiting)
          this.emit()
        }
        return this.snapshot()
      }
    }
    await this.acquireExecutionLease(this.task.taskId)
    try {
      // An interrupted native tool may have changed an isolated draft before
      // the task record reached its final commit. Never ask the model to infer
      // whether that operation happened or replay it after process recovery.
      for (const attempt of this.execution.attempts) if (attempt.status === 'running') { attempt.status = 'uncertain'; attempt.completedAt = this.stamp() }
      for (const node of this.execution.plan) if (node.status === 'running') node.status = 'pending'
      const uncertainTool = this.execution.attempts.find(attempt => attempt.kind === 'tool' && attempt.status === 'uncertain')
      if (uncertainTool) {
        if (this.task.status !== 'waiting_teacher' && this.task.status !== 'running') {
          await this.transition('resume', { lastError: undefined })
        }
        const question = `步骤“${uncertainTool.nodeId ?? '未知'}”上次执行结果不确定。系统没有重放该工具，也不能推断它是否已生效。请先核对当前草稿；之后以核对后的项目状态发起新任务。`
        this.execution.pendingQuestion = { kind: 'other', question, ...(uncertainTool.nodeId ? { nodeId: uncertainTool.nodeId } : {}) }
        this.execution.lastError = { code: 'uncertain-tool', message: question }
        this.thoughts = [question]
        const waiting = this.task.status === 'waiting_teacher' ? this.task.status : this.nextStatus('wait')
        await this.saveTaskRecord(waiting)
        this.emit()
        await this.releaseExecutionLease()
        return this.snapshot()
      }
      if (status === 'waiting_teacher' && teacherAnswer !== undefined) {
        const pending = this.execution.pendingQuestion
        if (pending && teacherAnswer.trim()) {
          this.execution.clarifications = [...(this.execution.clarifications ?? []),
            { question: pending.question, answer: teacherAnswer }]
        }
        this.execution.pendingQuestion = undefined
        this.thoughts = ['已收到教师回复，继续执行。']
        await this.transition('answer', { lastError: undefined })
      } else if (status === 'waiting_teacher') {
        this.execution.pendingQuestion = undefined
        this.thoughts = ['继续执行未完成步骤。']
        await this.transition('resume', { lastError: undefined })
      } else {
        this.thoughts = ['从上次一致检查点继续；已完成节点直接复用，不重复创建。']
        await this.transition('resume', { lastError: undefined })
      }
      await this.saveTaskRecord(this.task.status)
      await this.runLoop(teacherAnswer)
      return this.snapshot()
    } catch (error) {
      await this.releaseExecutionLease()
      throw error
    }
  }

  private mergeTeacherContinuationPlan(steps: ValidPlanStep[]) {
    if (!this.execution) throw new Error('任务执行账本尚未初始化。')
    const existing = this.execution.plan
    const incoming = new Map(steps.map(step => [step.id, step]))
    const previous = new Map(existing.map(node => [node.id, node]))
    const merged: P3PlanNode[] = existing.map(node => {
      const step = incoming.get(node.id)
      if (node.status === 'done') {
        if (step && !samePlanOperation(node, step)) throw new P3ModelError('invalid-response', `续接计划试图修改已完成节点 ${node.id}；该结果及其输出保持不变。`)
        return node
      }
      if (node.status === 'running') throw new P3ModelError('invalid-response', `节点 ${node.id} 仍处于执行状态，不能重规划。`)
      if (!step) {
        if (['pending', 'failed', 'blocked'].includes(node.status)) return { ...node, status: 'skipped', summary: '教师澄清后调整了后续计划；此旧步骤未执行。' }
        return node
      }
      const uncertainAttempt = this.execution!.attempts.some(attempt => attempt.kind === 'tool' && attempt.nodeId === node.id && attempt.status === 'uncertain')
      if (uncertainAttempt) throw new P3ModelError('invalid-response', `节点 ${node.id} 有结果不确定的工具尝试；不会自动重跑，请另建步骤或重新确认状态。`)
      return {
        ...node, title: step.title, tool: step.tool, dependsOn: [...step.dependsOn], input: clone(step.input),
        status: 'pending', output: undefined, evidence: undefined, error: undefined, errorCode: undefined,
        summary: undefined, startedAt: undefined, completedAt: undefined,
      }
    })
    for (const step of steps) if (!previous.has(step.id)) merged.push(toNode(step, this.task!.taskId))
    if (merged.length > this.limits.maxNodes) throw new P3ModelError('invalid-response', `续接计划累计节点超过上限 ${this.limits.maxNodes}。`)
    const byId = new Map(merged.map(node => [node.id, node]))
    for (const node of merged.filter(item => item.status === 'pending')) {
      for (const dependencyId of node.dependsOn) {
        const dependency = byId.get(dependencyId)
        if (!dependency || ['skipped', 'blocked', 'failed'].includes(dependency.status)) {
          throw new P3ModelError('invalid-response', `续接计划依赖未完成或已放弃的节点：${node.id} → ${dependencyId}`)
        }
      }
    }
    this.execution.plan = merged
    this.execution.planVersion += 1
  }

  cancel(): void {
    if (!this.running) return
    this.abort?.abort(new Error('teacher-cancelled'))
    void this.options.model.cancel().catch(() => {})
  }

  private async runLoop(teacherAnswer?: string) {
    if (this.running) return
    const controller = new AbortController()
    this.abort = controller
    const token = ++this.runToken
    this.running = true
    const startedWall = Date.now()
    let answerForDecision: string | undefined = teacherAnswer
    let recoverOutput = false
    let lastNoReadySignature = ''
    const completionRepairs = new Set<string>()
    let repeated = ''
    this.emit()
    try {
      while (true) {
        if (controller.signal.aborted || token !== this.runToken) throw new P3ModelError('cancelled', '教师已停止任务。')
        if (Date.now() - startedWall > this.limits.maxWallMs) throw new P3ModelError('timeout', `任务执行超过 ${Math.round(this.limits.maxWallMs / 1000)} 秒；未完成的步骤不会被计为成功。`)
        if (this.execution!.modelTurns >= this.limits.maxModelCalls) throw new P3ModelError('budget', `已达到本次任务模型回合上限（${this.limits.maxModelCalls}）。`)
        let decision: P3Decision
        const teacherAnswerForDecision = answerForDecision
        const modelAttempt: P3Attempt = { attemptId: `att-${crypto.randomUUID()}`, kind: 'model', modelTurn: this.execution!.modelTurns + 1, status: 'running', startedAt: this.stamp() }
      this.execution!.attempts.push(modelAttempt)
        this.execution!.modelTurns += 1
        await this.saveTaskRecord(this.task!.status)
        try {
          const state = this.promptState(teacherAnswerForDecision)
          if (teacherAnswer && !teacherAnswerForDecision) state.goal += '\n本任务已澄清的限定：' + teacherAnswer
          const prompt = buildP3Prompt(state)
          const reply = await this.options.model.decide({ taskId: this.task!.taskId, turn: this.execution!.modelTurns, prompt, recoverOutput, signal: controller.signal })
          recoverOutput = false
          if (controller.signal.aborted || token !== this.runToken) throw new P3ModelError('cancelled', '教学模型响应迟到，已丢弃。')
          modelAttempt.status = 'succeeded'; modelAttempt.completedAt = this.stamp(); modelAttempt.usage = reply.usage; modelAttempt.modelRequestId = reply.requestId
          rejectCredentials(reply.text)
          decision = parseP3Decision(reply.text)
          answerForDecision = undefined
          await this.saveTaskRecord(this.task!.status)
        } catch (error) {
          if (error instanceof P3ModelError) {
            modelAttempt.status = error.code === 'cancelled' ? 'cancelled' : ['provider', 'timeout', 'truncated', 'budget'].includes(error.code) ? 'uncertain' : 'failed'
            modelAttempt.completedAt = this.stamp(); modelAttempt.errorCode = error.code; modelAttempt.error = error.message
            if (recoverOutput && error.code === 'truncated') throw error
            recoverOutput = error.code === 'truncated'
            if (this.options.model.correctKnownFailures && ((error.code === 'invalid-response' && modelAttempt.modelRequestId) || error.code === 'truncated') &&
                this.execution!.attempts.filter(a => a.kind === 'model' && ['truncated','invalid-response'].includes(a.errorCode ?? '')).length <= 2) {
              this.execution!.lastError = { code: error.code, message: error.message + ' 只给下一步 call 和必要参数，不要输出计划、解释或串联对象。' }
              await this.saveTaskRecord(this.task!.status)
              continue
            }
            throw error
          }
          modelAttempt.status = 'failed'; modelAttempt.error = error instanceof Error ? error.message : '未知模型错误'; modelAttempt.completedAt = this.stamp()
          throw new P3ModelError('invalid-response', error instanceof Error ? error.message : '任务决策无效。')
        }
        // A completed plan can still omit a requested measurement. This
        // guard can only withhold success, never select an object or run a tool.
        const plan = this.execution!.plan
        if (decision.type === 'action' && decision.step.id === 'auto_step') {
          const step = decision.step
          const previous = plan.at(-1)
          if (step.tool==='lesson.compose' && Array.isArray(step.input.parts)) {
            const added = new Set(plan.filter(n=>n.status==='done' && n.tool===step.tool)
              .flatMap(n=>Array.isArray(n.input.parts) ? n.input.parts.map(canonicalJson) : []))
            const fresh = step.input.parts.filter(part=>!added.has(canonicalJson(part)))
            if (fresh.length) step.input.parts = fresh
          }
          const prior = plan.find(n=>n.tool===step.tool && n.status==='done' && canonicalJson(n.input)===canonicalJson(step.input))
          if (prior && ['lesson.compose','molecule.create_from_pubchem','molecule.create_from_structure'].includes(step.tool)) {
            if (repeated===prior.id) throw new P3ModelError('invalid-response','已保留原生结果，未重复执行相同步骤。')
            repeated = prior.id
            this.execution!.lastError = {code:'no-ready-step',message:'该结果已创建。直接复用，若已满足所有要求请立即finish。'}
            continue
          }
          if (previous && previous.tool === step.tool && canonicalJson(previous.input) === canonicalJson(step.input)
            && (previous.status === 'failed' || /\.(search|find|catalog|inspect|add_structure|create_from_pubchem|compose|compare|run)$/.test(step.tool))) {
            if (repeated === previous.id) throw new P3ModelError('invalid-response','重复请求没有产生新进展，已停止并保留当前结果。')
            repeated = previous.id
            this.execution!.lastError = {code:'no-ready-step',message:'相同参数已执行，不会重放。请使用最新结果，修改参数或如实结束。'}
            continue
          }
          let number = plan.length+1
          while (plan.some(n=>n.id==='s'+number)) number++
          step.id = previous?.status === 'failed' && previous.attempts < this.limits.maxNodeAttempts ? previous.id : 's'+number
          step.title = this.sandbox!.catalogTools.find(t=>t.name===step.tool)?.title ?? '执行科学操作'
          const lastDone = plan.slice().reverse().find(n=>n.status==='done')
          if (lastDone) step.dependsOn = [lastDone.id]
        }
        // An explanatory reply after tools is not proof the plan is complete.
        // Preserve the draft and request a terminal decision once, without replaying it.
        if (this.options.model.correctKnownFailures && decision.type==='answer' && this.draft?.artifacts.length) {
          const reason = missingOutcome(this.execution!.goal, plan) ?? '已有原生操作，不能用 answer 结束。请检查未完成要求，已做完请用 finish，未做完请补做或给出 partially_completed。'
          if (!completionRepairs.has(reason) && completionRepairs.size < 3) {
            completionRepairs.add(reason)
            this.execution!.lastError = {code:'no-ready-step',message:reason}
            await this.saveTaskRecord(this.task!.status)
            continue
          }
        }
        const requestedAnimation = decision.type === 'answer' && wantsAnimation(this.execution!.goal)
        const ending = requestedAnimation || decision.type === 'finish' && decision.status === 'succeeded' ||
          decision.type === 'next' && plan.length > 0 && plan.every(n => n.status === 'done' || n.status === 'skipped')
        if (ending && this.options.model.correctKnownFailures) {
          const missing = missingOutcome(this.execution!.goal, plan)
          if (missing) {
            if (completionRepairs.has(missing) || completionRepairs.size >= 3) {
              await this.finishTask(this.draft?.artifacts.length ? 'partially_completed' : 'failed', missing, missing)
              return
            }
            completionRepairs.add(missing)
            this.execution!.lastError = { code: 'no-ready-step', message: missing + ' 用call补足缺项，不能猜点或重复添加结构。' }
            await this.saveTaskRecord(this.task!.status)
            continue
          }
        }
        if (decision.type === 'plan') {
          const appendOnly = this.execution!.plan.every(node => node.status === 'done' || node.status === 'skipped') &&
            decision.steps.every(step => !this.execution!.plan.some(old => old.id === step.id || (old.tool === step.tool && stableDigest(old.input) === stableDigest(step.input))))
          if (this.execution!.plan.length && !appendOnly && teacherAnswerForDecision === undefined) throw new P3ModelError('invalid-response', '已有计划时只有在教师回答澄清后才能续接重规划；请用 action 修复未完成节点。')
          const completedIds = new Set(this.execution!.plan.filter(node => node.status === 'done').map(node => node.id))
          const steps = validatePlan(decision.steps, this.limits.maxNodes, completedIds)
          if (this.execution!.plan.length) this.mergeTeacherContinuationPlan(steps)
          else {
            this.execution!.plan = steps.map(step => toNode(step, this.task!.taskId))
            this.execution!.planVersion += 1
          }
          this.execution!.toolCalls = this.execution!.toolCalls ?? 0
          if (decision.say) this.thoughts = [decision.say]
          await this.saveTaskRecord(this.task!.status)
        } else if (decision.type === 'next') {
          if (decision.say) this.thoughts = [decision.say]
        } else if (decision.type === 'action') {
          const step = { ...decision.step, tool: decision.step.tool as P3ToolName }
          const uncertainAttempt = this.execution!.attempts.find(attempt => attempt.kind === 'tool' && attempt.nodeId === step.id && attempt.status === 'uncertain')
          if (uncertainAttempt) throw new P3ModelError('invalid-response', `节点 ${step.id} 的工具结果不确定；不会通过 action 重放。请先核对草稿并以最新状态发起新任务。`)
          const existing = this.execution!.plan.find(node => node.id === step.id)
          if (existing?.status === 'done') throw new P3ModelError('invalid-response', `节点 ${step.id} 已完成，不能覆盖；请新增节点。`)
          if (existing) {
            if (existing.status === 'running') throw new P3ModelError('invalid-response', `节点 ${step.id} 正在执行，不能替换。`)
            existing.title = step.title; existing.tool = step.tool; existing.dependsOn = [...step.dependsOn]; existing.input = clone(step.input); existing.status = 'pending'; existing.error = undefined; existing.errorCode = undefined
          } else {
            if (this.execution!.plan.length >= this.limits.maxNodes) throw new P3ModelError('invalid-response', `计划节点数量超过上限 ${this.limits.maxNodes}。`)
            this.execution!.plan.push(toNode(step, this.task!.taskId))
          }
          if (decision.say) this.thoughts = [decision.say]
          await this.saveTaskRecord(this.task!.status)
        } else if (decision.type === 'ask') {
          const waiting = this.nextStatus('wait')
          this.execution!.pendingQuestion = { kind: decision.reason, question: decision.say, ...(decision.options?.length ? { options: decision.options } : {}) }
          this.execution!.lastError = undefined
          this.thoughts = [decision.say]
          await this.saveTaskRecord(waiting)
          return
        } else if (decision.type === 'answer') {
          if (this.execution!.plan.length && !this.draft?.artifacts.length &&
              this.execution!.plan.every(n=>n.status==='done' && /\.(search|find|catalog)$/.test(n.tool)) &&
              !/测量|展示|绘制|画出|播放|打开|运行|创建|组合|加入|内置/.test(this.execution!.goal)) {
            await this.finishTask('succeeded',decision.say,decision.say)
            return
          }
          if (this.execution!.plan.length || this.draft?.artifacts.length) {
            throw new P3ModelError('invalid-response', 'answer 只用于没有原生工具计划和草稿成果的直接问答；已有任务必须保留执行结果并继续计划。')
          }
          await this.finishTask('succeeded', decision.say, decision.say)
          return
        } else if (decision.type === 'finish') {
          const unfinished = this.execution!.plan.filter(node => node.status !== 'done' && node.status !== 'skipped')
          let status = decision.status
          const materialOnly = this.execution!.plan.some(n => n.tool === 'lesson.open' && n.status === 'done') &&
            this.execution!.plan.every(n => n.tool.startsWith('lesson.') && n.status === 'done') && !!this.draft?.presentation.lessonFocus
          if (status === 'succeeded' && (unfinished.length || (!materialOnly && !this.draft?.artifacts.length))) status = this.draft?.artifacts.length ? 'partially_completed' : 'failed'
          if (status === 'waiting_teacher') {
            this.execution!.pendingQuestion = { kind: 'other', question: decision.say }
            this.thoughts = [decision.say]
            await this.saveTaskRecord(this.nextStatus('wait'))
            return
          }
          if (status === 'failed' && !plan.length && wantsAnimation(this.execution!.goal) && /已.{0,8}(播放|打开|创建|展示)/.test(decision.say)) {
            const reason='未收到原生动画执行记录，无法确认已播放。'
            await this.finishTask(status, reason, reason)
            return
          }
          await this.finishTask(status, decision.say, decision.summary ?? decision.say)
          return
        }
        // Execute next ready planned node or the updated/action node.
        const target = decision.type === 'action'
          ? this.execution!.plan.find(node => node.id === decision.step.id)!
          : this.nextReadyNode()
        if (!target) {
          const allDone = this.execution!.plan.length > 0 && this.execution!.plan.every(node => node.status === 'done' || node.status === 'skipped')
          if (allDone && (this.draft?.artifacts.length || (this.draft?.presentation.lessonFocus && this.execution!.plan.every(n => n.tool.startsWith('lesson.') && n.status === 'done')))) { await this.finishTask('succeeded', '计划中的有效步骤已完成。成果采用情况请查看当前工作副本。', '计划中的有效步骤已完成。'); return }
          const signature = stableDigest(this.execution!.plan.map(node => ({ id: node.id, tool: node.tool, status: node.status, dependsOn: node.dependsOn })))
          if (signature !== lastNoReadySignature) {
            lastNoReadySignature = signature
            this.execution!.lastError = { code: 'no-ready-step', message: '上一决策没有可执行节点。请根据已完成结果给出 action、ask，或如实结束。已完成步骤不得重放。' }
            this.thoughts = ['执行器发现当前没有可运行步骤，正在要求 Agent 基于已保存结果重新判断。']
            await this.saveTaskRecord(this.task!.status)
            this.emit()
            continue
          }
          throw new P3ModelError('invalid-response', '当前没有可执行的依赖就绪节点；请给出 action 修复失败节点，或 finish/ask。')
        }
        const ok = await this.executeNode(target, controller, token, teacherAnswer)
        if (!ok) return
        // Only run a batch when the planner explicitly requested it. Stop at
        // discovery boundaries so the model can inspect alternatives first.
        if (decision.type === 'plan' && decision.runReady) {
          let current = target
          while (current.status === 'done' && !/\.(?:search|catalog|inspect|find|read)$/.test(current.tool)) {
            if (controller.signal.aborted || token !== this.runToken) throw new P3ModelError('cancelled', '教师已停止任务。')
            if (Date.now() - startedWall > this.limits.maxWallMs) throw new P3ModelError('timeout', '执行超时，后续步骤未执行。')
            const ready = this.nextReadyNode()
            if (!ready) break
            if (!await this.executeNode(ready, controller, token, teacherAnswer)) return
            current = ready
          }
        }
      }
    } catch (error) {
      if (token !== this.runToken) return
      if (error instanceof P3ModelError && error.code === 'cancelled') {
        await this.cancelTask(error.message)
      } else if (error instanceof P3ModelError) {
        await this.failTask(error.code, error.message)
      } else if (error instanceof P3DraftPersistError) {
        await this.failTask('persist-failed', `${error.message} 项目文件与上一完整草稿未被覆盖。`)
      } else {
        await this.failTask('internal', error instanceof Error ? error.message : '任务执行遇到未知错误。')
      }
    } finally {
      await this.releaseExecutionLease()
      if (token === this.runToken) {
        this.running = false
        this.abort = null
        this.emit()
      }
    }
  }

  private nextReadyNode(): P3PlanNode | undefined {
    const plan = this.execution!.plan
    return plan.find(node => node.status === 'pending' && node.dependsOn.every(id => plan.find(dep => dep.id === id)?.status === 'done'))
  }

  private async executeNode(node: P3PlanNode, controller: AbortController, token: number, clarification?: string): Promise<boolean> {
    const uncertainAttempt = this.execution!.attempts.find(attempt => attempt.kind === 'tool' && attempt.nodeId === node.id && attempt.status === 'uncertain')
    if (uncertainAttempt) throw new P3ModelError('invalid-response', `节点 ${node.id} 的工具结果不确定；执行器拒绝自动重放。请先核对草稿并以最新状态发起新任务。`)
    if (node.attempts >= this.limits.maxNodeAttempts) {
      node.status = 'failed'; node.errorCode = 'attempt-limit'; node.error = `节点已达到最多 ${this.limits.maxNodeAttempts} 次尝试。`
      await this.finishTask(this.draft?.artifacts.length ? 'partially_completed' : 'failed', '该步骤多次失败；已完成草稿保留，未完成步骤未计为成功。', '步骤尝试次数达到上限。')
      return false
    }
    if (this.execution!.toolCalls >= this.limits.maxToolCalls) {
      await this.finishTask(this.draft?.artifacts.length ? 'partially_completed' : 'failed', `已达到本次任务工具调用上限（${this.limits.maxToolCalls}）；未完成步骤不会被视为成功。`, '工具调用达到上限。')
      return false
    }
    const depsOk = node.dependsOn.every(id => this.execution!.plan.find(dep => dep.id === id)?.status === 'done')
    if (!depsOk) {
      node.status = 'blocked'; node.errorCode = 'dependency'; node.error = '依赖节点尚未成功。'
      await this.finishTask(this.draft?.artifacts.length ? 'partially_completed' : 'failed', '依赖条件不满足，未执行该步骤。', '依赖未满足。')
      return false
    }
    node.status = 'running'; node.attempts += 1; node.startedAt = this.stamp(); node.error = undefined; node.errorCode = undefined
    this.execution!.toolCalls += 1
    const attempt: P3Attempt = {
      attemptId: `att-${crypto.randomUUID()}`, kind: 'tool', nodeId: node.id, tool: node.tool, status: 'running',
      startedAt: this.stamp(), idempotencyKey: node.idempotencyKey,
    }
    this.execution!.attempts.push(attempt)
    // Attempt is durable before any local tool effect is attempted.
    await this.saveTaskRecord(this.task!.status)
    const previousState = this.sandbox!.snapshot
    try {
      const outputs = new Map(this.execution!.plan.filter(item => item.status === 'done' && item.output).map(item => [item.id, item.output as JsonObject]))
      const resolved = clone(resolveRefs(node.input, outputs)) as Record<string, unknown>
      const fromSlot = (id: unknown) => (id==='left'||id==='right')
        ? previousState.document.views.find(v=>v.id===id)?.structureId ?? id : id
      for (const key of ['structureRef','structureId']) if (key in resolved) resolved[key] = fromSlot(resolved[key])
      if (Array.isArray(resolved.structureRefs)) resolved.structureRefs = resolved.structureRefs.map(fromSlot)
      if (node.tool === 'lesson.compose' && Array.isArray(resolved.parts)) {
        for (const part of resolved.parts) if (Array.isArray(part?.structureIds)) part.structureIds = part.structureIds.map(fromSlot)
        // An explicitly positioned exercise requires a real preceding observation.
        const exercise = resolved.parts.findIndex(p=>typeof p?.assetId==='string' && p.assetId.startsWith('exercise:'))
        if (exercise===0 && /(?:第二步|第2步)/.test(this.execution!.goal) && !previousState.document.steps.length) {
          const ids = [...new Set(this.execution!.plan.filter(n=>n.status==='done' && n.tool.startsWith('measurement.')).map(n=>n.output?.structureId).filter(Boolean))]
          if (ids.length && ids.length<=2) resolved.parts.unshift({structureIds:ids})
        }
      }
      if (node.tool === 'annotation.add' && typeof resolved.text==='string' && /PubChem|构象来源|坐标来源/i.test(resolved.text)) {
        const own = this.execution!.plan.find(n=>n.status==='done' && n.tool==='molecule.create_from_pubchem' &&
          n.output?.structureId===resolved.structureRef)
        const source = publicSource(own?.output)
        if (source) resolved.text = source
      }
      if (node.tool === 'view.update' && !resolved.viewRef && !resolved.viewId && resolved.structureId) {
        const views = previousState.document.views.filter(v=>v.structureId===resolved.structureId)
        if (views.length===1) resolved.viewRef = views[0]!.id
      }
      if (node.tool === 'view.update' && resolved.supercellSize !== undefined) {
        // An explicit triplet is an exact scientific constraint. Never silently clamp
        // an unsupported expansion to a different, otherwise valid, native preset.
        const request = clarification && /\d\s*[×xX*]\s*\d/.test(clarification) ? clarification : this.execution!.goal
        const triplets = [...request.normalize('NFKC').matchAll(/(?<![\d.])(\d+)\s*[×xX*]\s*(\d+)\s*[×xX*]\s*(\d+)(?![\d.])/g)]
        if (triplets.length && !triplets.some(row => row.slice(1).every(n => Number(n) === resolved.supercellSize)))
          throw new P3ToolError('unsupported', '拟用超胞与要求的尺寸不一致，未调整。仅支持原生晶格允许的 1–3 倍均匀超胞。')
      }
      const outcome = await this.sandbox!.execute(node.tool, resolved, {
        taskId: this.task!.taskId, nodeId: node.id, scopeId: this.execution!.scopeId, projectId: this.execution!.projectId,
        signal: controller.signal,
      })
      if (controller.signal.aborted || token !== this.runToken) throw new P3ModelError('cancelled', '本机工具返回迟到，结果已丢弃；未写入草稿。')
      const nextState: DraftSandboxState = {
        document: outcome.document ? clone(outcome.document) : previousState.document,
        presentation: outcome.presentation ? clone(outcome.presentation) : clone(previousState.presentation),
      }
      if (outcome.document && !node.tool.startsWith('lesson.') && node.tool !== 'teaching.explain')
        delete nextState.presentation.lessonFocus
      const artifacts = [...(this.draft?.artifacts ?? []).filter(item => item.nodeId !== node.id), ...(outcome.artifact ? [outcome.artifact] : [])]
      const items = [...(this.draft?.items ?? []).filter(item => item.id !== `item-${node.id}`), ...outcome.reviewItems]
      await this.persistDraft(nextState, 'building', artifacts, items)
      // Only after the draft ledger commit do we expose the step and commit sandbox memory.
      this.sandbox!.commit(nextState)
      node.status = 'done'; node.output = clone(outcome.output); node.evidence = clone(outcome.evidence); node.summary = outcome.summary; node.completedAt = this.stamp()
      this.execution!.lastError = undefined
      this.execution!.completedNodeIds = [...new Set([...this.execution!.completedNodeIds, node.id])]
      this.execution!.artifacts = clone(artifacts); this.execution!.presentation = clone(nextState.presentation)
      this.thoughts = [outcome.summary]
      attempt.status = 'succeeded'; attempt.completedAt = this.stamp(); attempt.outputDigest = stableDigest(outcome.output)
      if (node.tool === 'molecule.create_from_pubchem' && outcome.output.identityVerified !== true) {
        const record = outcome.output.pubchem as JsonObject
        const question = '已生成 PubChem ' + record.identifier + '（' + outcome.output.formula + '）的计算构象，但无法核实指定名称与记录的对应关系。' +
          (outcome.output.conformerConverged === false ? '力场优化未收敛。' : '') +
          '仅保留在草稿中。请核对英文名称或数据库标识后继续。'
        this.execution!.pendingQuestion = { kind: 'ambiguity', question, nodeId: node.id }
        this.thoughts = [question]
        await this.saveTaskRecord(this.nextStatus('wait'))
        this.emit()
        return false
      }
      await this.saveTaskRecord(this.task!.status)
      this.emit()
      return true
    } catch (error) {
      if (error instanceof P3ModelError && error.code === 'cancelled') {
        attempt.status = 'cancelled'; attempt.completedAt = this.stamp(); attempt.errorCode = 'cancelled'
        node.status = 'pending'
        throw error
      }
      if (error instanceof P3ToolError) {
        attempt.completedAt = this.stamp(); attempt.errorCode = error.code; attempt.error = error.message
        const waiting = error.code === 'ambiguous' || error.code === 'permission' || error.code === 'unsupported'
        attempt.status = waiting ? 'waiting_teacher' : 'failed'
        node.error = error.message; node.errorCode = error.code
        if (waiting) {
          node.status = 'pending'
          this.execution!.pendingQuestion = { kind: error.code === 'permission' ? 'permission' : error.code === 'ambiguous' ? 'ambiguity' : error.code === 'unsupported' ? 'unsupported' : 'other', question: error.message + (error.candidates?.length ? ` 可选：${error.candidates.join('；')}` : ''), ...(error.candidates?.length ? { options: error.candidates.slice(0, 3) } : {}), nodeId: node.id }
          this.execution!.lastError = { code: error.code, message: error.message }
          this.thoughts = [error.message]
          await this.saveTaskRecord(this.nextStatus('wait'))
          this.emit()
          return false
        }
        node.status = 'failed'
        if (this.options.model.correctKnownFailures && ['invalid-argument', 'not-found'].includes(error.code)
            && (error instanceof EquationInputError ||
              !['reaction.control', 'reaction.play', 'experiment.control', 'molecule.create_from_pubchem'].includes(node.tool))
            && node.attempts < this.limits.maxNodeAttempts &&
            this.execution!.attempts.filter(a => a.kind === 'tool' && a.status === 'failed').length <= 2) {
          this.execution!.lastError = { code: error.code, message: `请用 call 更正失败步骤 ${node.id} 的参数。原参数 ${JSON.stringify(node.input).slice(0,120)}。错误 ${error.message}` }
          await this.saveTaskRecord(this.task!.status)
          return true
        }
        this.execution!.lastError = { code: error.code, message: error.message }
        this.thoughts = [`${node.title} 未完成：${error.message}`]
        await this.finishTask(this.draft?.artifacts.length ? 'partially_completed' : 'failed', `步骤“${node.title}”未完成：${error.message}`, `未完成步骤：${node.title}`)
        return false
      }
      if (error instanceof P3DraftPersistError) {
        attempt.status = 'failed'; attempt.completedAt = this.stamp(); attempt.errorCode = 'persist-failed'; attempt.error = error.message
        node.status = 'failed'; node.errorCode = 'persist-failed'; node.error = error.message
        this.execution!.lastError = { code: 'persist-failed', message: error.message }
        await this.failTask('persist-failed', `${error.message} 未显示为已暂存；项目文件与上一完整草稿未被覆盖。`).catch(() => {})
        return false
      }
      attempt.status = 'failed'; attempt.completedAt = this.stamp(); attempt.error = error instanceof Error ? error.message : '本机工具失败'
      node.status = 'failed'; node.errorCode = 'tool-failed'; node.error = attempt.error
      this.execution!.lastError = { code: 'tool-failed', message: attempt.error }
      await this.finishTask(this.draft?.artifacts.length ? 'partially_completed' : 'failed', `步骤“${node.title}”未完成：${attempt.error}`, `未完成步骤：${node.title}`)
      return false
    }
  }

  private async finishTask(status: 'succeeded' | 'partially_completed' | 'failed', message: string, summary: string) {
    const execution = this.execution!
    const request = [execution.goal, ...(execution.clarifications ?? []).map(pair => pair.answer)].join(' ')
    if (status === 'succeeded' && /构象|异构体|构型/.test(request) &&
        /(?:已|成功).{0,8}(?:绘制|画出|创建|生成|添加|构建|显示|展示)/.test(message) &&
        !execution.plan.some(node => node.status === 'done' && typeof node.output?.structureId === 'string' &&
          ['molecule.create_from_pubchem', 'molecule.create_from_structure', 'scene.add_structure'].includes(node.tool))) {
      status = 'failed'
      message = summary = '本轮没有可核验的新结构候选，无法确认已生成所需结构。'
    }
    if (status==='succeeded' && this.options.model.correctKnownFailures && this.sandbox) {
      const verified = nativeSummary(this.execution!.goal,this.execution!.plan,this.sandbox.snapshot.document,message)
      if (verified!==message) message = summary = verified
    }
    const event: TaskEvent = status === 'succeeded' ? 'succeed' : status === 'partially_completed' ? 'partial' : 'fail'
    const next = this.nextStatus(event)
    this.execution!.finishedAt = this.stamp()
    this.execution!.resultMessage = message
    this.execution!.resultSummary = summary
    this.execution!.lastError = status === 'succeeded' ? undefined : this.execution!.lastError
    this.thoughts = [message]
    if (this.draft && this.sandbox) {
      const draftStatus: P3DraftEnvelope['status'] = this.draft.artifacts.length > 0 ? 'awaiting_review' : 'building'
      try { await this.persistDraft(this.sandbox.snapshot, draftStatus, this.draft.artifacts, this.draft.items) }
      catch (error) {
        // If the review snapshot cannot be persisted, do not report draft review-ready.
        const failed = this.nextStatus('fail')
        this.execution!.lastError = { code: 'persist-failed', message: error instanceof Error ? error.message : '草稿暂存失败' }
        this.execution!.resultMessage = '草稿未能暂存到本机；项目未被修改，上一完整草稿仍保留。'
        await this.saveTaskRecord(failed)
        this.emit()
        return
      }
    }
    await this.saveTaskRecord(next)
    this.emit()
  }

  private async failTask(code: string, message: string) {
    if (!this.task || !this.execution) return
    const status = this.task.status
    let next: TaskEvent | null
    if (status === 'running') next = (this.draft?.artifacts.length ? 'partial' : 'fail')
    else if (status === 'planning' || status === 'created') next = 'fail'
    else if (status === 'waiting_teacher') next = 'fail'
    else next = null
    if (next) {
      this.execution.lastError = { code, message }
      this.execution.finishedAt = this.stamp()
      this.execution.resultMessage = code === 'cancelled' ? message : `这次任务未完整完成：${message}`
      this.execution.resultSummary = message
      this.thoughts = [this.execution.resultMessage]
      const target = this.nextStatus(next)
      if (this.draft && this.sandbox && (target === 'partially_completed' || target === 'failed')) {
        try { await this.persistDraft(this.sandbox.snapshot, this.draft.artifacts.length ? 'awaiting_review' : 'building', this.draft.artifacts, this.draft.items) } catch { /* keep prior persisted draft */ }
      }
      await this.saveTaskRecord(target)
      this.emit()
    }
  }

  private async cancelTask(message: string) {
    if (!this.task || !this.execution) return
    let status = this.task.status
    try { if (status === 'running' || status === 'planning') status = this.nextStatus('cancel') }
    catch { /* phase transition is finalized below where legal */ }
    this.execution.finishedAt = this.stamp()
    this.execution.resultMessage = '教师已停止任务。已完成的有效草稿保留，未完成步骤不会被计为成功；已发出的模型请求可能仍会产生费用，不会自动重发。'
    this.execution.resultSummary = message
    this.thoughts = [this.execution.resultMessage]
    if (this.draft && this.sandbox) {
      try { await this.persistDraft(this.sandbox.snapshot, this.draft.artifacts.length ? 'awaiting_review' : 'building', this.draft.artifacts, this.draft.items) } catch { /* keep prior */ }
    }
    await this.saveTaskRecord(status)
    this.emit()
  }

  private async ensureLoaded(taskId?: string) {
    if (taskId && this.task?.taskId !== taskId) await this.loadTask(taskId)
    if (!this.task || !this.execution || !this.draft || !this.sandbox) throw new Error('没有可审核的任务草稿。')
  }

  /** Teacher trusted-UI action: reject the whole draft. Never exposed as a model tool. */
  async reject(taskId?: string) {
    if (this.running) throw new Error('请先停止正在执行的任务，再拒绝草稿。')
    await this.ensureLoaded(taskId)
    const status = this.task!.status
    if (!isReviewOpenForTask(status) && status !== 'waiting_teacher') throw new Error('当前任务尚未到达可拒绝状态。')
    let target = status
    if (status === 'waiting_teacher') { target = this.nextStatus('cancel') }
    if (target === 'cancelled') this.task!.status = 'cancelled'
    if (target !== 'closed') { target = this.nextStatus('close') }
    this.execution!.reviewDecision = 'rejected'; this.execution!.closedAt = this.stamp(); this.execution!.finishedAt = this.execution!.finishedAt ?? this.stamp()
    this.execution!.resultMessage = '教师已拒绝本次 AI 草稿；工作副本与项目文件均未改变。'
    this.thoughts = [this.execution!.resultMessage]
    try { await this.persistDraft(this.sandbox!.snapshot, 'abandoned', this.draft!.artifacts, this.draft!.items) } catch { /* keep existing draft; task status still records rejection */ }
    await this.saveTaskRecord(target)
    this.emit()
    return this.snapshot()
  }

  /**
   * P3 safe review upper bound: adopt scientific artifacts only as a whole.
   * AI teaching notes/annotations are NOT adopted; they stay pending for P4.
   * This method is only called from trusted teacher UI, never from a model tool.
   */
  async acceptScience(taskId?: string): Promise<{ taskId: string; sceneText: string; presentation: DraftPresentation; teachingPending: number }> {
    if (this.running) throw new Error('任务仍在执行；请先停止并等待草稿冻结。')
    await this.ensureLoaded(taskId)
    if (!isReviewOpenForTask(this.task!.status)) throw new Error('当前任务未到安全审核状态；运行中只能预览。')
    if (this.execution!.reviewDecision) throw new Error('该任务草稿已处理。')
    if (!this.draft!.artifacts.length) throw new Error('没有可采用的科学成果。')
    const original = decodeSceneDocument(this.draft!.editor.sceneText)
    const taskIdValue = this.task!.taskId
    const notePrefix = `ai-note-${taskIdValue}-`; const annotationPrefix = `ai-ann-${taskIdValue}-`
    const acceptedDocument = {
      ...original,
      notes: original.notes.filter(note => !note.id.startsWith(notePrefix)),
      annotations: original.annotations.filter(annotation => !(annotation.origin === 'ai' && annotation.id.startsWith(annotationPrefix))),
      revision: original.revision + 1,
    }
    const acceptedText = encodeSceneDocument(acceptedDocument)
    const teachingPending = this.draft!.items.filter(item => item.type === 'teachingNote').length
    const nextItems = this.draft!.items.map(item => item.type === 'teachingNote' ? item : { ...item, state: 'applied' as const })
    const targetStatus = teachingPending > 0 ? 'partially_applied' : 'fully_resolved'
    const acceptedState: DraftSandboxState = { document: acceptedDocument, presentation: clone(this.sandbox!.snapshot.presentation) }
    // Persist the review decision/audit before returning content to trusted UI for working-copy adoption.
    this.execution!.reviewDecision = 'accepted_science'; this.execution!.acceptedAt = this.stamp(); this.execution!.closedAt = this.stamp()
    this.execution!.resultMessage = teachingPending > 0
      ? '科学成果已由教师显式采用到工作副本（尚未保存文件）；AI 讲解仍为独立待审核草稿，未随采用进入工作副本。'
      : '科学成果已由教师显式采用到工作副本（尚未保存文件）。'
    this.thoughts = [this.execution!.resultMessage]
    try { await this.persistDraft(acceptedState, targetStatus, this.draft!.artifacts, nextItems) }
    catch (error) {
      this.execution!.reviewDecision = null; this.execution!.acceptedAt = undefined
      throw error
    }
    const closed = this.task!.status === 'closed' ? 'closed' : this.nextStatus('close')
    await this.saveTaskRecord(closed)
    this.emit()
    return { taskId: taskIdValue, sceneText: acceptedText, presentation: clone(acceptedState.presentation), teachingPending }
  }

  /** Teacher trusted-UI action: stop automatic AI and hand the rest to native tools. */
  async handoff(taskId?: string) {
    if (this.running) { this.cancel(); return }
    await this.ensureLoaded(taskId)
    let status = this.task!.status
    if (!['waiting_teacher', 'paused', 'partially_completed', 'failed', 'cancelled', 'interrupted'].includes(status)) throw new Error('当前任务状态不需要手动接管。')
    if (status === 'waiting_teacher') { status = this.nextStatus('handoff') }
    else if (status === 'paused') { status = this.nextStatus('handoff') }
    else if (status === 'partially_completed' || status === 'failed' || status === 'cancelled' || status === 'interrupted') { status = this.nextStatus('handoff') }
    this.execution!.resultMessage = 'AI 已停止自动执行，任务已交由教师用原生工具手动完成；已完成 AI 草稿仍待教师决定。'
    this.thoughts = [this.execution!.resultMessage]
    await this.saveTaskRecord(status)
    this.emit()
    return this.snapshot()
  }

  /** Move the currently loaded task/draft to a new lineage scope after trusted save/save-as/fork. */
  async handoverScope(nextScopeId: string, lineageId?: string | null) {
    if (this.running) throw new Error('任务执行期间不能交接项目身份。')
    this.identity = { scopeId: nextScopeId, projectId: this.identity.projectId, ...(lineageId ? { lineageId } : {}) }
    if (this.task && this.execution && this.draft) {
      if (this.task.scopeId !== nextScopeId) {
        this.task.scopeId = nextScopeId; this.task.lineageId = lineageId ?? null
        this.execution.scopeId = nextScopeId; this.execution.lineageId = lineageId ?? null
        await this.saveTaskRecord(this.task.status)
        const current = await this.bridge.readDraft(this.draft.draftId) as unknown as { snapshot: P3DraftEnvelope; revision: number } | null
        if (current) {
          const migrated: P3DraftEnvelope = { ...clone(current.snapshot), revision: current.revision, scopeId: nextScopeId, p3: { ...current.snapshot.p3, scopeId: nextScopeId, ...(lineageId ? { lineageId } : {}) } }
          const saved = await this.bridge.saveDraft(migrated as never, current.revision)
          this.draft = { ...migrated, revision: saved.revision }
          this.draftRevision = saved.revision
          this.initController(saved.revision)
        }
      }
    }
    this.emit()
  }

  dispose() { if (this.running) this.cancel() }
}

// Re-export small helpers used by the assistant UI/tests.
export { P3ModelError } from './model'
export type { P3ModelPort, P3Decision } from './model'
