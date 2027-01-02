import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSceneDocument, decodeSceneDocument, encodeSceneDocument } from '../../scene/core'
import { classroomSources, type SourceRecord } from '../../scene/ui/sources'
import { NativeDraftSandbox } from '../draft-sandbox/tools'
import { P3Orchestrator } from './engine'
import { P3ModelError, parseP3Decision, type P3Decision, type P3ModelPort, type P3ModelTurnRequest } from './model'
import type { P3Snapshot, P3TaskRecord } from './types'
import { ReactionPlaybackRuntime, reactionRuntimeScope } from '../../reactions/agent/runtime'
import { SimulationTimeline } from '../../reactions/simulation/timeline'
import { emptyP4Companion } from '../evidence/ledger'
import { prepareElectroplating, defaultPlatingSettings } from '../../reactions/expansion/electroplating-lab/electroplatingModel'
import { rejectP4Items, restoreP4RejectedItem, editP4TeachingItem, materializeP4Draft, automaticScienceSelection, applyP4Selection, undoLatestP4Batch } from '../review/p4'
import { searchReactions } from '../../reactions/agent/local-tools'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const crystalStructure = JSON.parse(fs.readFileSync(path.join(root, 'public', 'crystal-library', 'v1', 'structures', 'cod-9003308.json'), 'utf8'))
const sourceList: SourceRecord[] = [...classroomSources, {
  id: 'crystal-sodium-chloride-halite', kind: 'crystal', name: '氯化钠', formula: 'NaCl', search: ['NaCl', 'sodium chloride'],
  category: '实验坐标', source: 'COD', revision: 'fixture', limitation: 'fixture', review: '待教师审核', references: [{ label: 'COD fixture' }],
  candidate: { assetPath: 'fixture' },
} as unknown as SourceRecord]
const loadModel = async (record: SourceRecord) => record.kind === 'crystal'
  ? { kind: 'crystal' as const, structure: crystalStructure }
  : { kind: 'molecule' as const, data: fs.readFileSync(path.join(root, 'public', record.coordinates!.path), 'utf8'), format: record.coordinates!.format }

class MemoryBridge {
  drafts = new Map<string, { snapshot: Record<string, unknown>; revision: number }>()
  tasks = new Map<string, Record<string, unknown>>()
  async saveDraft(snapshot: Record<string, unknown>, expectedRevision: number) {
    const head = this.drafts.get(String(snapshot.draftId))
    if (head && head.revision !== expectedRevision) throw new Error('draft-conflict')
    if (!head && expectedRevision !== 0) throw new Error('draft-conflict')
    if (Number(snapshot.revision) !== expectedRevision) throw new Error('draft-revision')
    const revision = expectedRevision + 1
    const next = { ...JSON.parse(JSON.stringify(snapshot)), revision }
    this.drafts.set(String(snapshot.draftId), { snapshot: next, revision })
    return { revision, snapshot: next }
  }
  async readDraft(draftId: string) {
    const head = this.drafts.get(draftId); return head ? { snapshot: JSON.parse(JSON.stringify(head.snapshot)), revision: head.revision, recovered: false } : null
  }
  async saveTask(task: Record<string, unknown>, expectedRevision: number) {
    const current = this.tasks.get(String(task.taskId))
    const currentRevision = Number(current?.revision ?? 0)
    if (expectedRevision !== currentRevision) throw new Error('task-conflict')
    const revision = currentRevision + 1
    const next = { ...JSON.parse(JSON.stringify(task)), revision, updatedAt: new Date().toISOString() }
    this.tasks.set(String(task.taskId), next)
    return JSON.parse(JSON.stringify(next))
  }
  async readTask(taskId: string) { const value = this.tasks.get(taskId); return value ? JSON.parse(JSON.stringify(value)) : null }
  async listTasks(projectId?: string) { return [...this.tasks.values()].filter(task => !projectId || task.projectId === projectId).map(task => JSON.parse(JSON.stringify(task))) }
  async readDraftQuiet(id: string) { return this.readDraft(id) }
}

class ScriptedModel implements P3ModelPort {
  calls = 0
  prompts: string[] = []
  cancel = vi.fn(async () => {})
  constructor(public script: Array<P3Decision | Error | 'PAUSE' | ((r:P3ModelTurnRequest) => P3Decision)>, public delay = 0) {}
  async available() { return { available: true, enabled: true, modelName: 'p3-scripted', provider: 'compatible' as const } }
  async decide(request: P3ModelTurnRequest) {
    this.prompts.push(request.prompt)
    const next = this.script.shift()
    this.calls += 1
    if (this.delay) await new Promise(resolve => setTimeout(resolve, this.delay))
    if (next instanceof Error) throw next
    if (!next) throw new Error('script exhausted')
    return { text: JSON.stringify(typeof next === 'function' ? next(request) : next), usage: 7, requestId: `req-${this.calls}` }
  }
}

const createBridge = () => new MemoryBridge()
const makeEngine = (bridge: MemoryBridge, model: P3ModelPort, identity = { scopeId: 'lineage-a', projectId: 'project-same', lineageId: 'a' }, ownerId?: string, runtime?: { reactionRuntime: ReactionPlaybackRuntime; reactionRuntimeScopeId: string }) => {
  const snapshots: P3Snapshot[] = []
  const engine = new P3Orchestrator({
    bridge: bridge as never, model, identity, ...(ownerId ? { ownerId } : {}), limits: { maxModelCalls: 12, maxToolCalls: 10, maxNodes: 10, maxWallMs: 20_000 },
    onChange: snapshot => snapshots.push(snapshot),
    sandboxFactory: state => new NativeDraftSandbox({ initialDocument: state.document, initialPresentation: state.presentation, sources: async () => sourceList, loadModel, ...(runtime ?? {}) }),
  })
  return { engine, snapshots }
}
const next = (): P3Decision => ({ type: 'next' })
const finish = (say = '真实成果已整理为待审草稿。'): P3Decision => ({ type: 'finish', status: 'succeeded', say, summary: say })
const aPlan: P3Decision = {
  type: 'plan', say: '先取真实分子模型，再测量键角并整理讲解。',
  steps: [
    { id: 'find_nh3', title: '检索氨', tool: 'resource.search', dependsOn: [], input: { query: 'NH3' } },
    { id: 'find_ch4', title: '检索甲烷', tool: 'resource.search', dependsOn: [], input: { query: 'CH4' } },
    { id: 'add_nh3', title: '加入氨', tool: 'scene.add_structure', dependsOn: ['find_nh3'], input: { sourceId: { $ref: 'find_nh3.results.0.sourceId' }, slot: 'left' } },
    { id: 'add_ch4', title: '加入甲烷', tool: 'scene.add_structure', dependsOn: ['find_ch4'], input: { sourceId: { $ref: 'find_ch4.results.0.sourceId' }, slot: 'right' } },
    { id: 'angle_nh3', title: '测 H–N–H', tool: 'measurement.angle', dependsOn: ['add_nh3'], input: { structureId: { $ref: 'add_nh3.structureId' }, points: ['H 2', 'N 1', 'H 3'] } },
    { id: 'angle_ch4', title: '测 H–C–H', tool: 'measurement.angle', dependsOn: ['add_ch4'], input: { structureId: { $ref: 'add_ch4.structureId' }, points: ['H 2', 'C 1', 'H 3'] } },
    { id: 'explain', title: '整理讲解', tool: 'teaching.explain', dependsOn: ['angle_nh3', 'angle_ch4'], input: { title: '键角对比讲解草稿', text: '两分子键角均由本机坐标计算，请对照模型来源与适用范围。', structureRefs: [{ $ref: 'add_nh3.structureId' }, { $ref: 'add_ch4.structureId' }] } },
  ],
}

describe('P3 continuous orchestrator — controlled model + real local tools', () => {
  it('keeps complete turns and clarification IDs inside their own thread', async () => {
    const answer = (say: string): P3Decision => ({ type: 'answer', say })
    const model = new ScriptedModel([answer('分子式 C47H51NO14'), { type: 'ask', say: '构象还是异构体？', reason: 'ambiguity' },
      answer('未取得候选'), answer('继续核对'), answer('独立问题')])
    const { engine } = makeEngine(createBridge(), model)
    const first = await engine.startTask('画一下紫杉醇的结构')
    const second = await engine.startTask('再画一个可能的结构')
    expect(model.prompts[1]).toContain('紫杉醇')
    expect(model.prompts[1]).toContain('C47H51NO14')
    const id = second.task!.taskId
    const q = engine.conversation.view(id).current[1]
    await engine.resume('另一种构象')
    expect(engine.conversation.view(id).current[1]).toEqual(q)
    const third = await engine.startTask('接着讲')
    const history = engine.conversation.view(third.task!.taskId).past
    expect(history.map(m => m.text)).toEqual([first.task!.goal, '分子式 C47H51NO14', second.task!.goal, '构象还是异构体？', '另一种构象', '未取得候选'])
    expect(model.prompts[3]).toContain('另一种构象')
    const fresh = await engine.startTask('独立', { newThread: true })
    expect(engine.conversation.view(fresh.task!.taskId).past).toEqual([])
    expect(model.prompts[4]).not.toContain('紫杉醇')
    expect(model.prompts.every(prompt => prompt.length <= 4000)).toBe(true)
  })

  it('does not accept a generated conformer without a structure result', async () => {
    const model = new ScriptedModel([{ type: 'ask', say: '构象还是异构体？', reason: 'ambiguity' },
      { type: 'answer', say: '已生成新的构象。' }])
    const { engine } = makeEngine(createBridge(), model)
    await engine.startTask('再构建一个结构')
    const result = await engine.resume('另一种构象')
    expect(model.prompts[1]).toContain('构象还是异构体？')
    expect(result.task?.status).toBe('failed')
    expect(result.preview).toBeNull()
  })

  it('reuses the same message identities after cancellation and retry', async () => {
    const model = new ScriptedModel([{ type: 'answer', say: '迟到' }, { type: 'answer', say: '重试成功' }], 60)
    const { engine } = makeEngine(createBridge(), model)
    const pending = engine.startTask('请解释')
    await vi.waitFor(() => expect(model.calls).toBe(1), { interval: 2 })
    engine.cancel()
    const id = (await pending).task!.taskId
    const keys = engine.conversation.view(id).current.map(m => m.id)
    await engine.resume()
    const messages = engine.conversation.view(id).current
    expect(messages.map(m => m.id)).toEqual(keys)
    expect(messages.map(m => m.text)).toEqual(['请解释', '重试成功'])
  })

  it('keeps corrected values across long turns without inheriting hidden credentials', async () => {
    const model = new ScriptedModel(Array.from({ length: 31 }, () => ({ type: 'answer' as const, say: '观察现象。'.repeat(80) })))
    const { engine } = makeEngine(createBridge(), model)
    await expect(engine.startTask('Authorization: Bearer fake-token')).rejects.toThrow('移除')
    for (let i = 0; i < 30; i++) {
      await engine.startTask(i === 0 ? '浓度为 0.10 mol·L⁻¹' : i === 9 ? '更正浓度为 0.05 mol·L⁻¹' : i === 27 ? '上次讨论的浓度是多少？' : '继续解释')
    }
    expect(model.calls).toBe(30)
    expect(model.prompts[29]).toContain('0.05 mol·L⁻¹')
    expect(model.prompts[29]).not.toContain('0.10')
    expect(model.prompts[29]).toContain(':goal')
    expect(model.prompts[29]!.length).toBeLessThanOrEqual(4000)
    await engine.startTask('另一个问题', { newThread: true })
    expect(model.prompts[30]).not.toContain('0.05')
  })

  it('rejects an incomplete JSON action without dispatching a tool', async () => {
    const model = new ScriptedModel([])
    model.decide = async () => ({ text: '{"type":"action","step":{"id":"broken"', usage: 1, requestId: 'broken' })
    const result = await makeEngine(createBridge(), model).engine.startTask('请测量')
    expect(result.task?.execution?.toolCalls).toBe(0)
    expect(result.preview).toBeNull()
    expect(result.task?.status).not.toBe('succeeded')
  })

  it('does not accept a promise of animation as execution', async () => {
    const answer = parseP3Decision(JSON.stringify({type:'answer',say:'将播放该动画。'}))
    const run = async (goal:string) => {
      const model = Object.assign(new ScriptedModel([answer, answer]), {correctKnownFailures:true})
      return makeEngine(createBridge(), model).engine.startTask(goal, {baseSceneText: encodeSceneDocument(createSceneDocument('测试'))})
    }
    expect((await run('制作分解反应动画')).task?.status).toBe('failed')
    expect((await run('想看反应动画')).task?.status).toBe('failed')
    expect((await run('如何制作反应动画？')).task?.status).toBe('succeeded')
  })
  it('repairs rejected equation input before playback without duplicating clips', async () => {
    const draw = (equation: string) => parseP3Decision(JSON.stringify({ type:'call', tool:'reaction.play', input:{ equation } }))
    const model = Object.assign(new ScriptedModel([
      draw('2 H2O2(aq) -> 2 H2O(l) + O2(g)(aq)'), draw('2 H2O2(aq) -> 2 H2O(l) + O2(g)'), finish(),
    ]), {correctKnownFailures:true})
    const {engine} = makeEngine(createBridge(), model)
    const result = await engine.startTask('制作分解反应动画', {baseSceneText: encodeSceneDocument(createSceneDocument('演示'))})
    expect(result.task?.status).toBe('succeeded')
    expect(result.task?.execution?.plan).toHaveLength(1)
    expect(result.task?.execution?.plan[0]?.attempts).toBe(2)
  })
  it('does not confuse a finished loading plan with a requested native measurement', async () => {
    const model = Object.assign(new ScriptedModel([{ type: 'plan', steps: [
      {id: 'open', title: '加载', tool: 'scene.add_structure', dependsOn: [], input: {query: 'NH3'}},
    ] }, next(), finish()]), {correctKnownFailures:true})
    const {engine} = makeEngine(createBridge(), model)
    const result = await engine.startTask('展示氨分子并测量键角', {baseSceneText: encodeSceneDocument(createSceneDocument('测量'))})
    expect(result.task?.status).toBe('partially_completed')
    expect(result.task?.execution?.resultMessage).toContain('尚未获得')
    expect(model.prompts.at(-1)).toContain('currentPoints')
    expect(result.preview?.document.structures).toHaveLength(1)
  })
  it('reads the native nearest pair through a discovery reference and refuses silent supercell clamping', async () => {
    const base = createSceneDocument('尺寸边界')
    const model = new ScriptedModel([{ type: 'plan', runReady: true, steps: [
      { id: 'find', title: '查询', tool: 'resource.search', dependsOn: [], input: { query: 'NaCl' } },
      { id: 'add', title: '加载', tool: 'scene.add_structure', dependsOn: ['find'], input: { sourceId: { $ref: 'find.output.results.0.sourceId' } } },
      { id: 'pair', title: '最近邻', tool: 'measurement.distance', dependsOn: ['add'], input: { structureId: '$ref:add.structureId', nearestElements: ['Na','Cl'], periodic: true } },
      { id: 'expand', title: '超胞', tool: 'view.update', dependsOn: ['pair'], input: { viewRef: 'left', supercellSize: 3 } },
    ] }, next(), next(), next()])
    const {engine} = makeEngine(createBridge(), model, { scopeId: 'lineage-a', projectId: base.id, lineageId: 'a' })
    const snapshot = await engine.startTask('量最近邻，再尝试 8×8×8', {baseSceneText: encodeSceneDocument(base)})
    expect(snapshot.task?.execution?.plan[2]?.output?.value).toBeCloseTo(2.82005, 4)
    expect(snapshot.task?.status).toBe('waiting_teacher')
    expect(snapshot.task?.execution?.lastError?.message).toContain('未调整')
  })

  it.each(['electroplatingLab', 'hydrolysis', 'thermogravimetryEvidence', 'organicPathways', 'unknownReaction', 'polymerModel', 'formationEnthalpy', 'esterEquilibrium', 'indicatorError'])(
    'executes %s in the real sandbox, auto-applies once and restores the base on undo', async modelId => {
      const base = createSceneDocument('原生实验')
      const steps = [
        { id: 'start', title: '准备', tool: 'experiment.run', dependsOn: [], input: { modelId, parameters: {}, progress: .1 } },
        { id: 'adjust', title: '调整', tool: 'experiment.control', dependsOn: ['start'], input: { modelId,
          action: modelId === 'esterEquilibrium' ? 'run' : 'step', clipId: { $ref: 'start.clipId' },
          parameters: modelId === 'electroplatingLab' ? { charge: 300 } : modelId === 'esterEquilibrium' ? { increase: 1 } : {} } },
      ]
      const model = new ScriptedModel([{ type: 'plan', say: '准备并继续', steps }, next(), next(), finish()])
      const { engine } = makeEngine(createBridge(), model, { scopeId: 'lineage-a', projectId: base.id, lineageId: 'a' })
      const snapshot = await engine.startTask('调整原生实验并保留结果', { baseSceneText: encodeSceneDocument(base) })
      expect(snapshot.task?.status).toBe('succeeded')
      const draft = materializeP4Draft({ task: snapshot.task!, preview: snapshot.preview!, workingDocument: base })
      expect(draft.items).toHaveLength(1)
      if (modelId === 'thermogravimetryEvidence' || modelId === 'organicPathways') {
        expect(draft.evidence[0]?.result).toMatchObject({ simulationRun: false })
        expect(draft.evidence[0]?.modelNature.origin).toBe(modelId === 'organicPathways' ? 'illustration' : 'literature')
      }
      const selectedIds = automaticScienceSelection(draft.items, base, draft.evidence)
      expect(selectedIds).toHaveLength(1)
      const applied = applyP4Selection({ workingDocument: base, workingCompanion: emptyP4Companion(base.id), draft, selectedIds, actor: 'system' })
      expect(applied.document.experimentClips).toHaveLength(1)
      if (modelId === 'electroplatingLab') {
        const sample = prepareElectroplating({ ...defaultPlatingSettings, charge: 300 }).sample(.1 + .05)
        expect(draft.evidence[0]?.result).toMatchObject({ nativeResult: { values: sample } })
      }
      const undo = undoLatestP4Batch({ workingDocument: applied.document, workingCompanion: applied.companion, draft: applied.draft })
      expect(undo.document.experimentClips ?? []).toEqual([])
      model.script.push({ type: 'answer', say: '已撤销。' })
      await engine.startTask('当前实验有哪些？', { baseSceneText: encodeSceneDocument(undo.document) })
      expect(model.prompts.at(-1)).not.toContain(applied.document.experimentClips![0]!.id)
    })
  it('runs a native experiment comparison through the Agent plan/tool executor and derives native evidence', async () => {
    const bridge = createBridge()
    const first = { calciumMmolPerL: 2, alkalinityOffsetMmolPerL: 0, carbonMaximumMmolPerL: 12, plotMode: 'calciums' }
    const second = { ...first, carbonMaximumMmolPerL: 18 }
    const model = new ScriptedModel([
      { type: 'plan', say: '先读取原生实验能力，再用相同模型对照两组投碳条件。', steps: [
        { id: 'inspect', title: '检查实验能力', tool: 'experiment.inspect', dependsOn: [], input: { modelId: 'limewater' } },
        { id: 'compare', title: '运行两组条件', tool: 'experiment.compare', dependsOn: ['inspect'], input: { modelId: 'limewater', first, second, progress: .5 } },
      ] }, next(), next(), finish(),
    ])
    const { engine } = makeEngine(bridge, model)
    const baseDocument = createSceneDocument('AI 实验对比任务')
    const snapshot = await engine.startTask('打开碳酸盐平衡实验，把起始条件保持一致，对照两种总投碳量。', { baseSceneText: encodeSceneDocument(baseDocument) })
    expect(snapshot.task?.status).toBe('succeeded')
    expect(snapshot.task?.execution?.plan.every(node => node.status === 'done')).toBe(true)
    expect(snapshot.task?.execution?.attempts.filter(item => item.kind === 'tool' && item.status === 'succeeded')).toHaveLength(2)
    expect(snapshot.preview?.document.experimentClips).toHaveLength(2)
    const compareNode = snapshot.task!.execution!.plan.find(node => node.id === 'compare')!
    const result = compareNode.output as { runs: Array<{ nativeResult: { values: Record<string, unknown> } }> }
    expect(result.runs).toHaveLength(2)
    expect(result.runs.map(run => Number(run.nativeResult.values.carbonMmolPerL))).toEqual([6, 9])
    const review = materializeP4Draft({ task: snapshot.task!, preview: snapshot.preview!, workingDocument: baseDocument })
    expect(review.items).toHaveLength(2)
    expect(review.evidence.every(item => item.resultKind === 'experiment.run' && item.result && (item.result as Record<string, unknown>).simulationRun === true)).toBe(true)
    expect(review.evidence.map(item => item.validity.state)).toEqual(['valid', 'valid'])
  })

  it('runs a reaction search, opens the draft and controls/reads the registered native timeline in the same Agent task', async () => {
    const bridge = createBridge()
    const runtime = new ReactionPlaybackRuntime()
    const runtimeScopeId = reactionRuntimeScope('project-same', 'lineage-a')
    const reactionId = String(searchReactions('氯化银沉淀').find(item => item.playable)?.reactionId)
    const timeline = new SimulationTimeline(14_000, { request: () => 1, cancel: () => {} })
    const unregister = runtime.register(runtimeScopeId, reactionId, {
      snapshot: () => timeline.snapshot,
      control: (action, value) => {
        if (action === 'play' || action === 'resume') timeline.play()
        else if (action === 'pause') timeline.pause()
        else if (action === 'replay') { timeline.reset(); timeline.play() }
        else if (action === 'step') { timeline.pause(); timeline.seek(Math.min(1, timeline.snapshot.progress + .05)) }
        else if (action === 'seek') { timeline.pause(); timeline.seek(value!) }
        else if (action === 'set_speed') timeline.setSpeed(value!)
        return timeline.snapshot
      },
    })
    const model = new ScriptedModel([
      { type: 'plan', say: '查找并启动现有沉淀动画，再操作真实播放器并核对状态。', steps: [
        { id: 'find', title: '查找沉淀动画', tool: 'reaction.find', dependsOn: [], input: { query: '氯化银沉淀' } },
        { id: 'play', title: '打开现有动画', tool: 'reaction.play', dependsOn: ['find'], input: { reactionId: { $ref: 'find.results.0.reactionId' } } },
        { id: 'seek', title: '定位到教学节点', tool: 'reaction.control', dependsOn: ['play'], input: { reactionId: { $ref: 'play.reactionId' }, action: 'seek', value: .6 } },
        { id: 'status', title: '读取播放器状态', tool: 'reaction.status', dependsOn: ['seek'], input: { reactionId: { $ref: 'play.reactionId' } } },
      ] }, next(), next(), next(), finish(),
    ])
    const { engine } = makeEngine(bridge, model, undefined, undefined, { reactionRuntime: runtime, reactionRuntimeScopeId: runtimeScopeId })
    const snapshot = await engine.startTask('在沉淀演示库中找氯化银沉淀动画，打开后定位到 60% 并读取播放器状态。', { baseSceneText: encodeSceneDocument(createSceneDocument('反应动画任务')) })
    expect(snapshot.task?.status).toBe('succeeded')
    expect(snapshot.task?.execution?.plan.every(node => node.status === 'done')).toBe(true)
    expect(snapshot.preview?.document.reactionClips).toHaveLength(1)
    expect(snapshot.preview?.document.reactionClips?.[0]?.progress).toBe(.6)
    const status = snapshot.task!.execution!.plan.find(node => node.id === 'status')!.output as Record<string, unknown>
    expect(status).toMatchObject({ progress: .6, playing: false, source: 'mounted-native-ReactionPlayer' })
    unregister(); timeline.dispose()
  })

  it('routes a two-reaction teaching comparison through the Agent executor and persists both native clips to its draft', async () => {
    const pair = searchReactions('').filter(item => item.playable).slice(0, 2)
    expect(pair).toHaveLength(2)
    const bridge = createBridge()
    const model = new ScriptedModel([
      { type: 'plan', say: '把两段本机已有反应动画并排打开。', steps: [{ id: 'pair', title: '打开动画对照', tool: 'reaction.compare', dependsOn: [], input: { primaryReactionId: pair[0]!.reactionId, secondaryReactionId: pair[1]!.reactionId } }] },
      finish(),
    ])
    const { engine } = makeEngine(bridge, model)
    const snapshot = await engine.startTask('比较软件中前两条可播放反应场景。', { baseSceneText: encodeSceneDocument(createSceneDocument('动画对照工程')) })
    expect(snapshot.task?.status).toBe('succeeded')
    expect(snapshot.preview?.document.reactionClips).toHaveLength(2)
    expect(snapshot.preview?.presentation).toMatchObject({ playbackReactionId: pair[0]!.reactionId, secondaryPlaybackReactionId: pair[1]!.reactionId })
    const review = materializeP4Draft({ task: snapshot.task!, preview: snapshot.preview!, workingDocument: createSceneDocument('动画对照工程') })
    expect(review.items).toHaveLength(2)
    expect(review.evidence.every(item => item.resultKind === 'reaction.playback')).toBe(true)
  })

  it('runs the full NH3/CH4 goal without per-tool confirmation, persists each step, and only trusted UI adopts science', async () => {
    const bridge = createBridge()
    const model = new ScriptedModel([aPlan, ...Array.from({ length: 6 }, next), finish()])
    const { engine } = makeEngine(bridge, model)
    const baseDocument = createSceneDocument('教师起始工程')
    const base = encodeSceneDocument(baseDocument)
    const snapshot = await engine.startTask('并排展示氨和甲烷，分别测量键角，并准备讲解草稿。', { baseSceneText: base })
    expect(snapshot.task?.status).toBe('succeeded')
    expect(snapshot.preview?.reviewAccess).toBe('open_for_review')
    expect(snapshot.preview?.pendingReview).toBe(true)
    const doc = snapshot.preview!.document
    expect(doc.structures.map(item => item.title).sort()).toEqual(['氨', '甲烷'])
    expect(doc.measurements.map(item => Number(item.value.toFixed(4))).sort()).toEqual([106.7042, 109.4712])
    expect(doc.notes[0]?.text).toContain('本机坐标计算')
    expect(doc.notes[0]?.evidence).toHaveLength(2)
    expect(snapshot.preview?.presentation.labels).toEqual({})
    expect(snapshot.task?.execution?.plan.every(node => node.status === 'done')).toBe(true)
    expect(snapshot.task?.execution?.attempts.filter(item => item.kind === 'tool' && item.status === 'succeeded')).toHaveLength(7)
    expect(bridge.tasks.size).toBe(1); expect(bridge.drafts.size).toBe(1)
    // The teacher's working copy/document was never written by the engine.
    expect(base).toBe(encodeSceneDocument(baseDocument))
    // A model cannot smuggle an apply/save action into the protocol.
    expect(() => parseP3Decision(JSON.stringify({ type: 'action', step: { id: 'x', title: 'apply', tool: 'apply', dependsOn: [], input: { approved: true } } }))).toThrow(P3ModelError)
    const draftBefore = await bridge.readDraft('task-' + snapshot.task!.taskId)
    expect(draftBefore?.snapshot.status).toBe('awaiting_review')
    const accepted = await engine.acceptScience()
    expect(accepted.teachingPending).toBe(1)
    const acceptedDoc = decodeSceneDocument(accepted.sceneText)
    expect(acceptedDoc.structures).toHaveLength(2); expect(acceptedDoc.measurements).toHaveLength(2)
    expect(acceptedDoc.notes).toHaveLength(0) // AI explanation is NOT silently adopted
    const closed = engine.snapshot()
    expect(closed.task?.status).toBe('closed'); expect(closed.task?.execution?.reviewDecision).toBe('accepted_science')
    expect(closed.preview).toBeNull()
    const draftAfter = await bridge.readDraft('task-' + snapshot.task!.taskId)
    expect(draftAfter?.snapshot.status).toBe('partially_applied')
    // Teacher makes a further change on top of the adopted science; other results survive.
    const follow = new ScriptedModel([
      { type: 'plan', steps: [{ id: 'style', title: '调整显示', tool: 'view.update', dependsOn: [], input: { viewRef: 'both', display: 'space-filling', background: 'dark', labels: true } }] },
      finish(),
    ])
    const { engine: second } = makeEngine(bridge, follow)
    const updated = await second.startTask('在当前成果上改为空间填充、深色背景并打开元素标记。', { baseSceneText: accepted.sceneText, parentTaskId: snapshot.task!.taskId })
    expect(updated.task?.status).toBe('succeeded')
    expect(updated.preview?.document.structures).toHaveLength(2)
    expect(updated.preview?.document.measurements).toHaveLength(2)
    expect(updated.preview?.document.views.every(view => view.display === 'space-filling' && view.background === 'dark')).toBe(true)
    expect(updated.preview?.presentation.labels).toEqual({ left: true, right: true })
    expect(updated.preview?.artifacts).toHaveLength(1)
    expect(updated.preview?.artifacts[0]?.tool).toBe('view.update')
    expect(updated.preview?.artifacts[0]?.evidence[0]?.data).toMatchObject({ changed: expect.arrayContaining([expect.stringContaining('元素标记=开')]) })
    const secondAccept = await second.acceptScience()
    expect(decodeSceneDocument(secondAccept.sceneText).structures).toHaveLength(2)
    expect(secondAccept.presentation.labels).toEqual({ left: true, right: true })
    expect(secondAccept.teachingPending).toBe(0)
    expect(follow.calls).toBe(2)
  })

  it('keeps completed draft on mid-task failure, resumes only on explicit teacher action without duplicating objects, and does not auto-call after a fresh engine load', async () => {
    const bridge = createBridge()
    const baseText = encodeSceneDocument(createSceneDocument('教师工作副本'))
    const firstModel = new ScriptedModel([{
      type: 'plan', steps: [
        { id: 'add_nh3', title: '加入氨', tool: 'scene.add_structure', dependsOn: [], input: { query: 'NH3', slot: 'left' } },
        { id: 'measure', title: '错误选点', tool: 'measurement.angle', dependsOn: ['add_nh3'], input: { structureId: { $ref: 'add_nh3.structureId' }, points: ['H 2', 'N 1', 'H 999'] } },
        { id: 'explain', title: '整理讲解', tool: 'teaching.explain', dependsOn: ['measure'], input: { text: '应当等待上一步修复。' } },
      ],
    }, next()])
    const { engine } = makeEngine(bridge, firstModel)
    const failed = await engine.startTask('加入氨并测键角。', { baseSceneText: baseText })
    expect(failed.task?.status).toBe('partially_completed')
    expect(failed.preview?.reviewAccess).toBe('open_for_review')
    expect(failed.preview?.document.structures).toHaveLength(1)
    expect(failed.preview?.document.measurements).toHaveLength(0)
    expect(failed.task?.execution?.plan.map(node => node.status)).toEqual(['done', 'failed', 'pending'])
    expect(failed.task?.execution?.completedNodeIds).toEqual(['add_nh3'])
    expect(failed.task?.execution?.attempts.filter(item => item.kind === 'tool')).toHaveLength(2)
    expect(failed.task?.execution?.lastError?.code).toBe('invalid-argument')
    expect(firstModel.calls).toBe(2) // plan + one next; failure stops the loop, no automatic retry
    const savedDraft = await bridge.readDraft('task-' + failed.task!.taskId)
    expect(savedDraft?.snapshot.status).toBe('awaiting_review')
    expect(JSON.parse(String((savedDraft?.snapshot.editor as { sceneText: string }).sceneText)).structures).toHaveLength(1)

    // Fresh orchestrator = restart. Loading restores state only; zero model/tool calls.
    const restartedModel = new ScriptedModel([
      { type: 'action', say: '已定位错误选点，复用草稿中的氨并重新取合法原子。', step: { id: 'measure', title: '重新测 H–N–H', tool: 'measurement.angle', dependsOn: ['add_nh3'], input: { structureId: { $ref: 'add_nh3.structureId' }, points: ['H 2', 'N 1', 'H 3'] } } },
      { type: 'action', step: { id: 'explain', title: '整理讲解', tool: 'teaching.explain', dependsOn: ['measure'], input: { title: '键角讲解草稿', text: '氨的 H–N–H 键角来自本机坐标计算。' } } },
      finish(),
    ])
    const { engine: afterRestart } = makeEngine(bridge, restartedModel)
    const loaded = await afterRestart.loadLatestTask()
    expect(restartedModel.calls).toBe(0)
    expect(loaded.task?.status).toBe('partially_completed')
    expect(loaded.task?.execution?.completedNodeIds).toEqual(['add_nh3'])
    expect(loaded.preview?.document.structures).toHaveLength(1)
    const resumed = await afterRestart.resume(undefined, baseText)
    expect(resumed.task?.status).toBe('succeeded')
    expect(resumed.preview?.document.structures).toHaveLength(1) // reused, not duplicated
    expect(resumed.preview?.document.measurements).toHaveLength(1)
    expect(resumed.preview?.document.notes).toHaveLength(1)
    const doc = resumed.preview!.document
    expect(Number(doc.measurements[0]!.value.toFixed(4))).toBe(106.7042)
    expect(resumed.task?.execution?.plan.map(node => node.status)).toEqual(['done', 'done', 'done'])
    expect(resumed.task?.execution?.completedNodeIds).toEqual(['add_nh3', 'measure', 'explain'])
    expect(restartedModel.calls).toBe(3)
    expect(await bridge.listTasks()).toHaveLength(1)
    expect([...bridge.drafts.keys()]).toHaveLength(1)
  })

  it('does not replay an uncertain native tool after restart, even when the teacher explicitly resumes the task', async () => {
    const bridge = createBridge()
    const originalModel = new ScriptedModel([{
      type: 'plan', steps: [{ id: 'pick_structure', title: '加入指定结构', tool: 'scene.add_structure', dependsOn: [], input: { query: 'C', slot: 'left' } }],
    }])
    const { engine } = makeEngine(bridge, originalModel)
    const waiting = await engine.startTask('把未明确指代的结构放入画布。', { baseSceneText: encodeSceneDocument(createSceneDocument('起始工程')) })
    const taskId = waiting.task!.taskId
    const stored = JSON.parse(JSON.stringify(bridge.tasks.get(taskId))) as P3TaskRecord
    stored.status = 'running'
    stored.execution!.plan[0]!.status = 'running'
    const toolAttempt = stored.execution!.attempts.find(attempt => attempt.kind === 'tool')!
    toolAttempt.status = 'running'
    toolAttempt.completedAt = undefined
    bridge.tasks.set(taskId, stored as unknown as Record<string, unknown>)

    const restartedModel = new ScriptedModel([
      { type: 'action', step: { id: 'pick_structure', title: '重试加入结构', tool: 'scene.add_structure', dependsOn: [], input: { query: 'C', slot: 'left' } } },
      finish(),
    ])
    const { engine: restarted } = makeEngine(bridge, restartedModel)
    await restarted.loadTask(taskId)
    const recovered = await restarted.resume('请继续执行刚才的工具。')
    expect(recovered.task?.status).toBe('waiting_teacher')
    expect(recovered.task?.execution?.attempts.find(attempt => attempt.kind === 'tool')?.status).toBe('uncertain')
    expect(recovered.task?.execution?.pendingQuestion?.question).toContain('没有重放该工具')
    expect(restartedModel.calls).toBe(0)
    expect(recovered.preview).toBeNull()
    const persisted = await bridge.readDraft(waiting.task!.draftId)
    expect(decodeSceneDocument(String((persisted?.snapshot.editor as { sceneText: string }).sceneText)).structures).toHaveLength(0)
  })

  it('stops dispatch on teacher cancel and rejects a late model response without writing tools', async () => {
    const bridge = createBridge()
    let resolveLate: ((value: { text: string; usage: number; requestId: string }) => void) | undefined
    const late = new Promise<{ text: string; usage: number; requestId: string }>(resolve => { resolveLate = resolve })
    const model: P3ModelPort = {
      available: async () => ({ available: true, enabled: true, modelName: 'slow', provider: 'compatible' }),
      decide: vi.fn(async () => late),
      cancel: vi.fn(async () => {}),
    }
    const { engine } = makeEngine(bridge, model)
    const starting = engine.startTask('慢慢准备一个任务。')
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(engine.snapshot().running).toBe(true)
    engine.cancel()
    resolveLate?.({ text: JSON.stringify(aPlan), usage: 1, requestId: 'late-1' })
    const stopped = await starting
    expect(stopped.task?.status).toBe('cancelled')
    expect(stopped.task?.execution?.toolCalls).toBe(0)
    expect(stopped.task?.execution?.plan).toHaveLength(0)
    expect(stopped.preview).toBeNull()
    expect(model.cancel).toHaveBeenCalled()
    expect(stopped.task?.execution?.attempts.filter(item => item.kind === 'model')[0]?.status).toBe('cancelled')
  })

  it('binds durable task/draft records to lineage scope; a same-projectId copy cannot load another lineage task', async () => {
    const bridge = createBridge()
    const model = new ScriptedModel([aPlan, ...Array.from({ length: 6 }, next), finish()])
    const { engine } = makeEngine(bridge, model, { scopeId: 'lineage-original', projectId: 'project-same', lineageId: 'original' })
    const first = await engine.startTask('并排展示氨和甲烷并测键角。', { baseSceneText: encodeSceneDocument(createSceneDocument('副本A')) })
    const taskId = first.task!.taskId
    expect(bridge.tasks.get(taskId)?.scopeId).toBe('lineage-original')
    expect(bridge.drafts.get('task-' + taskId)?.snapshot.scopeId).toBe('lineage-original')
    const copyModel = new ScriptedModel([])
    const { engine: copy } = makeEngine(bridge, copyModel, { scopeId: 'lineage-copy', projectId: 'project-same', lineageId: 'copy' })
    const copySnapshot = await copy.loadLatestTask()
    expect(copySnapshot.task).toBeNull()
    await expect(copy.loadTask(taskId)).rejects.toThrow('另一个项目身份')
    expect(copyModel.calls).toBe(0)
    // Identity handover follows a trusted save-as/fork: same task/draft keys move to the new lineage only.
    await engine.handoverScope('lineage-new', 'new-lineage-id')
    const movedTask = bridge.tasks.get(taskId)
    expect(movedTask?.scopeId).toBe('lineage-new')
    expect(movedTask?.lineageId).toBe('new-lineage-id')
    const movedDraft = bridge.drafts.get('task-' + taskId)
    expect(movedDraft?.snapshot.scopeId).toBe('lineage-new')
    const { engine: moved } = makeEngine(bridge, new ScriptedModel([]), { scopeId: 'lineage-new', projectId: 'project-same', lineageId: 'new-lineage-id' })
    const loaded = await moved.loadLatestTask()
    expect(loaded.task?.taskId).toBe(taskId)
    expect(loaded.preview?.document.structures).toHaveLength(2)
  })

  it('pauses on a genuinely ambiguous resource, then uses the teacher reply to choose without guessing', async () => {
    const bridge = createBridge()
    const model = new ScriptedModel([
      { type: 'plan', say: '按元素 C 直接检索可能对应多个资料，先试一次。', steps: [
        { id: 'pick', title: '加入 C 资料', tool: 'scene.add_structure', dependsOn: [], input: { query: 'C', slot: 'left' } },
      ] },
      { type: 'action', say: '按教师回复改用氨。', step: { id: 'pick', title: '加入氨', tool: 'scene.add_structure', dependsOn: [], input: { query: 'NH3', slot: 'left' } } },
      finish('教师澄清后已准备氨结构草稿。'),
    ])
    const { engine } = makeEngine(bridge, model)
    const waiting = await engine.startTask('把 C 放到左边。', { baseSceneText: encodeSceneDocument(createSceneDocument('起始')) })
    expect(waiting.task?.status).toBe('waiting_teacher')
    expect(waiting.task?.execution?.pendingQuestion?.kind).toBe('ambiguity')
    expect(waiting.task?.execution?.pendingQuestion?.options?.length).toBeGreaterThan(0)
    expect(waiting.task?.execution?.plan[0]?.status).toBe('pending')
    expect(waiting.task?.execution?.plan[0]?.errorCode).toBe('ambiguous')
    expect(waiting.preview).toBeNull()
    expect(waiting.task?.execution?.attempts.filter(item => item.kind === 'tool')[0]?.status).toBe('waiting_teacher')
    expect(model.calls).toBe(1)
    const answered = await engine.resume('请用氨（NH3），不要选其他含碳资料。')
    expect(answered.task?.status).toBe('succeeded')
    expect(answered.preview?.document.structures.map(item => item.title)).toEqual(['氨'])
    expect(answered.task?.execution?.pendingQuestion).toBeUndefined()
    expect(answered.task?.execution?.plan[0]?.status).toBe('done')
    expect(model.calls).toBe(3)
  })

  it('merges a teacher-authorized continuation plan while preserving completed read-only search output', async () => {
    const bridge = createBridge()
    const model = new ScriptedModel([
      { type: 'plan', steps: [
        { id: 'find_nacl', title: '检索氯化钠', tool: 'resource.search', dependsOn: [], input: { query: 'NaCl', kind: 'crystal' } },
      ] },
      { type: 'ask', say: '检索到氯化钠晶体。要把它放在左侧还是右侧？', reason: 'ambiguity', options: ['左侧', '右侧'] },
      { type: 'plan', say: '沿用已经完成的本机检索，再加入氯化钠。', steps: [
        { id: 'find_nacl', title: '检索氯化钠', tool: 'resource.search', dependsOn: [], input: { query: 'NaCl', kind: 'crystal' } },
        { id: 'add_nacl', title: '加入左侧晶体', tool: 'scene.add_structure', dependsOn: ['find_nacl'], input: { sourceId: { $ref: 'find_nacl.results.0.sourceId' }, slot: 'left' } },
      ] },
      finish('氯化钠晶体已放入待审核草稿。'),
    ])
    const { engine } = makeEngine(bridge, model)
    const baseDocument = createSceneDocument('教师起始工程')
    const baseText = encodeSceneDocument(baseDocument)
    const waiting = await engine.startTask('检索氯化钠晶体并准备在画布中展示。', { baseSceneText: baseText })
    expect(waiting.task?.status).toBe('waiting_teacher')
    expect(waiting.task?.execution?.plan[0]?.status).toBe('done')
    const searchOutput = JSON.parse(JSON.stringify(waiting.task?.execution?.plan[0]?.output))
    expect(searchOutput?.results?.[0]?.sourceId).toBe('crystal-sodium-chloride-halite')
    expect(waiting.task?.execution?.toolCalls).toBe(1)

    const completed = await engine.resume('放在左侧，请沿用刚才找到的氯化钠。')
    expect(completed.task?.status).toBe('succeeded')
    expect(completed.task?.execution?.pendingQuestion).toBeUndefined()
    expect(completed.task?.execution?.plan.map(node => node.id)).toEqual(['find_nacl', 'add_nacl'])
    expect(completed.task?.execution?.plan.every(node => node.status === 'done')).toBe(true)
    expect(completed.task?.execution?.plan[0]?.output).toEqual(searchOutput)
    expect(completed.task?.execution?.attempts.filter(item => item.kind === 'tool' && item.nodeId === 'find_nacl')).toHaveLength(1)
    expect(completed.task?.execution?.attempts.filter(item => item.kind === 'tool' && item.nodeId === 'add_nacl')).toHaveLength(1)
    expect(completed.task?.execution?.toolCalls).toBe(2)
    expect(completed.preview?.document.structures.map(item => item.title)).toEqual(['氯化钠'])
    expect(completed.preview?.artifacts.map(item => item.tool)).toEqual(['scene.add_structure'])
    expect(model.prompts[2]).toContain('教师本轮回答："放在左侧，请沿用刚才找到的氯化钠。"')
    expect(model.prompts[3]).not.toContain('教师本轮回答：')
    expect(baseText).toBe(encodeSceneDocument(baseDocument))
    expect(bridge.drafts.size).toBe(1)
  })

  it('gives one bounded deterministic recovery turn when the model says next after a read-only search', async () => {
    const bridge = createBridge()
    const target = classroomSources[0]!
    const model = new ScriptedModel([
      { type: 'plan', steps: [{ id: 'find_molecule', title: '查找结构', tool: 'resource.search', dependsOn: [], input: { query: target.name, kind: 'molecule' } }] },
      { type: 'next', say: '继续。' },
      { type: 'action', say: '沿用刚才的精确候选加入画布。', step: { id: 'add_molecule', title: '加入检索到的结构', tool: 'scene.add_structure', dependsOn: ['find_molecule'], input: { sourceId: { $ref: 'find_molecule.results.0.sourceId' }, slot: 'left' } } },
      finish('结构已加入待审核画布。'),
    ])
    const { engine } = makeEngine(bridge, model)
    const result = await engine.startTask(`把${target.name}放到画布。`, { baseSceneText: encodeSceneDocument(createSceneDocument('新工程')) })
    expect(result.task?.status).toBe('succeeded')
    expect(result.preview?.document.structures).toHaveLength(1)
    expect(result.preview?.document.structures[0]?.title).toBe(target.name)
    expect(result.task?.execution?.attempts.filter(attempt => attempt.kind === 'tool' && attempt.nodeId === 'find_molecule')).toHaveLength(1)
    expect(result.task?.execution?.attempts.filter(attempt => attempt.kind === 'tool' && attempt.nodeId === 'add_molecule')).toHaveLength(1)
    expect(model.calls).toBe(4)
    expect(model.prompts[2]).toContain('上一决策没有可执行节点')
    expect(result.task?.execution?.lastError).toBeUndefined()
  })

  it('rejects an unresolved result reference before dispatching a dependent native tool', async () => {
    const bridge = createBridge()
    const target = classroomSources[0]!
    const model = new ScriptedModel([
      { type: 'plan', steps: [{ id: 'find', title: '查找资源', tool: 'resource.search', dependsOn: [], input: { query: target.name, kind: 'molecule' } }] },
      { type: 'action', step: { id: 'add', title: '加入候选', tool: 'scene.add_structure', dependsOn: ['find'], input: { sourceId: { $ref: 'find.sourceId' }, slot: 'left' } } },
    ])
    const { engine } = makeEngine(bridge, model)
    const result = await engine.startTask('找到一个分子并展示。', { baseSceneText: encodeSceneDocument(createSceneDocument('新工程')) })
    expect(result.task?.status).toBe('failed')
    expect(result.task?.execution?.lastError?.code).toBe('invalid-argument')
    expect(result.task?.execution?.toolCalls).toBe(2) // one search + one rejected reference attempt; no native add dispatch
    expect(result.preview).toBeNull()
    expect(model.calls).toBe(2)
    const draft = await bridge.readDraft(result.task!.draftId)
    expect(decodeSceneDocument(String((draft?.snapshot.editor as { sceneText: string }).sceneText)).structures).toHaveLength(0)
    expect(await bridge.listTasks()).toHaveLength(1)
  })

  it('stops after one repeated no-ready decision without repeating completed search work', async () => {
    const bridge = createBridge()
    const target = classroomSources[0]!
    const model = new ScriptedModel([
      { type: 'plan', steps: [{ id: 'find_molecule', title: '查找结构', tool: 'resource.search', dependsOn: [], input: { query: target.name, kind: 'molecule' } }] },
      { type: 'next' },
      { type: 'next' },
    ])
    const { engine } = makeEngine(bridge, model)
    const result = await engine.startTask(`查找${target.name}结构并放到画布。`, { baseSceneText: encodeSceneDocument(createSceneDocument('新工程')) })
    expect(result.task?.status).toBe('failed')
    expect(result.task?.execution?.resultMessage).toContain('没有可执行的依赖就绪节点')
    expect(result.task?.execution?.toolCalls).toBe(1)
    expect(result.task?.execution?.attempts.filter(attempt => attempt.kind === 'tool')).toHaveLength(1)
    expect(model.calls).toBe(3)
  })

  it('finishes a direct conceptual answer without a native draft or project mutation', async () => {
    const bridge = createBridge()
    const model = new ScriptedModel([
      { type: 'answer', say: '氨分子的孤对电子排斥较强，所以 H–N–H 键角小于甲烷的 H–C–H 键角。' },
    ])
    const { engine } = makeEngine(bridge, model)
    const baseDocument = createSceneDocument('教师起始工程')
    const baseText = encodeSceneDocument(baseDocument)
    const answer = await engine.startTask('为什么氨的键角比甲烷小？', { baseSceneText: baseText })
    expect(answer.task?.status).toBe('succeeded')
    expect(answer.task?.execution?.resultMessage).toContain('孤对电子')
    expect(answer.task?.execution?.toolCalls).toBe(0)
    expect(answer.task?.execution?.plan).toHaveLength(0)
    expect(answer.preview).toBeNull()
    expect(bridge.drafts.size).toBe(1) // an empty task envelope may exist, but it cannot become a science preview or project write
    const draft = await bridge.readDraft('task-' + answer.task!.taskId)
    expect(draft?.snapshot.artifacts).toEqual([])
    expect(draft?.snapshot.items).toEqual([])
    expect(draft?.snapshot.editor.sceneText).toBe(baseText)
    expect(baseText).toBe(encodeSceneDocument(baseDocument))
    expect(await bridge.listTasks()).toHaveLength(1)
    expect(model.calls).toBe(1)
  })

  it('retains ordered clarification turns after completion and task reload without changing the goal', async () => {
    const bridge = createBridge()
    const { engine } = makeEngine(bridge, new ScriptedModel([
      { type: 'ask', reason: 'ambiguity', say: '介质环境？', options: ['酸性', '碱性'] },
      { type: 'ask', reason: 'ambiguity', say: '观察什么？' },
      { type: 'answer', say: '已说明颜色变化。' },
    ]))
    const goal = '解释反应现象'
    await engine.startTask(goal, { baseSceneText: encodeSceneDocument(createSceneDocument('课堂')) })
    const waiting = await engine.resume('酸性')
    expect(waiting.task?.execution?.clarifications).toEqual([{ question: '介质环境？', answer: '酸性' }])
    const result = await engine.resume('颜色变化')
    expect(result.task?.status).toBe('succeeded')
    const restored = await makeEngine(bridge, new ScriptedModel([])).engine.loadTask(result.task!.taskId)
    expect(restored.task?.goal).toBe(goal)
    expect(restored.task?.execution?.pendingQuestion).toBeUndefined()
    expect(restored.task?.execution?.clarifications).toEqual([
      { question: '介质环境？', answer: '酸性' }, { question: '观察什么？', answer: '颜色变化' },
    ])
  })
  it('does not allow a model-only plan replacement or a teacher-answer replan to rewrite completed tool input', async () => {
    const noTeacherBridge = createBridge()
    const noTeacherModel = new ScriptedModel([
      { type: 'plan', steps: [{ id: 'find_nacl', title: '检索氯化钠', tool: 'resource.search', dependsOn: [], input: { query: 'NaCl', kind: 'crystal' } }] },
      { type: 'plan', steps: [
        { id: 'find_nacl', title: '检索氯化钠', tool: 'resource.search', dependsOn: [], input: { query: 'NaCl', kind: 'crystal' } },
        { id: 'add_nacl', title: '加入氯化钠', tool: 'scene.add_structure', dependsOn: ['find_nacl'], input: { sourceId: { $ref: 'find_nacl.results.0.sourceId' } } },
      ] },
    ])
    const { engine: noTeacherEngine } = makeEngine(noTeacherBridge, noTeacherModel)
    const noTeacherResult = await noTeacherEngine.startTask('查找氯化钠晶体并放进画布。', { baseSceneText: encodeSceneDocument(createSceneDocument('空白工程')) })
    expect(noTeacherResult.task?.status).toBe('failed')
    expect(noTeacherResult.task?.execution?.resultMessage).toContain('只有在教师回答澄清后')
    expect(noTeacherResult.task?.execution?.plan[0]?.status).toBe('done')
    expect(noTeacherResult.task?.execution?.toolCalls).toBe(1)
    expect(noTeacherResult.preview).toBeNull()

    const changedPlanBridge = createBridge()
    const changedPlanModel = new ScriptedModel([
      { type: 'plan', steps: [{ id: 'find_nacl', title: '检索氯化钠', tool: 'resource.search', dependsOn: [], input: { query: 'NaCl', kind: 'crystal' } }] },
      { type: 'ask', say: '找到氯化钠，是否加入？', reason: 'ambiguity', options: ['加入'] },
      { type: 'plan', steps: [
        { id: 'find_nacl', title: '改成检索溴化钠', tool: 'resource.search', dependsOn: [], input: { query: 'NaBr', kind: 'crystal' } },
        { id: 'add_nacl', title: '加入结构', tool: 'scene.add_structure', dependsOn: ['find_nacl'], input: { sourceId: { $ref: 'find_nacl.results.0.sourceId' } } },
      ] },
    ])
    const { engine: changedPlanEngine } = makeEngine(changedPlanBridge, changedPlanModel)
    const waiting = await changedPlanEngine.startTask('检索氯化钠晶体。', { baseSceneText: encodeSceneDocument(createSceneDocument('空白工程')) })
    const searchOutput = JSON.parse(JSON.stringify(waiting.task?.execution?.plan[0]?.output))
    const rejected = await changedPlanEngine.resume('请继续。')
    expect(rejected.task?.status).toBe('failed')
    expect(rejected.task?.execution?.resultMessage).toContain('试图修改已完成节点')
    expect(rejected.task?.execution?.plan[0]?.output).toEqual(searchOutput)
    expect(rejected.task?.execution?.toolCalls).toBe(1)
    expect(rejected.preview).toBeNull()
  })

  it('serializes active P3 execution per lineage owner, allows another independent scope, and releases the lease after completion', async () => {
    const bridge = createBridge()
    const leases = new Map<string, { ownerId: string; taskId: string }>()
    Object.assign(bridge, {
      acquireExecution: async (scopeId: string, ownerId: string, taskId?: string) => {
        const held = leases.get(scopeId)
        if (held && held.ownerId !== ownerId) return { acquired: false, scopeId, ownerId: held.ownerId, taskId: held.taskId, reason: '另一个窗口正在该项目上执行 AI 任务；本窗口不能同时启动。' }
        leases.set(scopeId, { ownerId, taskId: taskId ?? '' }); return { acquired: true, scopeId, ownerId }
      },
      releaseExecution: async (scopeId: string, ownerId: string) => {
        if (leases.get(scopeId)?.ownerId !== ownerId) return { released: false }
        leases.delete(scopeId); return { released: true }
      },
      executionStatus: async (scopeId: string) => ({ scopeId, active: leases.has(scopeId), ...(leases.get(scopeId) ?? {}) }),
    })
    leases.set('lineage-a', { ownerId: 'second-window', taskId: 'other-task' })
    const blockedModel = new ScriptedModel([])
    const { engine: blocked } = makeEngine(bridge, blockedModel, { scopeId: 'lineage-a', projectId: 'project-same', lineageId: 'a' }, 'this-window')
    await expect(blocked.startTask('这个任务不应启动。')).rejects.toThrow('另一个窗口')
    expect(blockedModel.calls).toBe(0); expect(await bridge.listTasks()).toHaveLength(0)
    // A different lineage/project can still run.
    const otherModel = new ScriptedModel([{ type: 'plan', steps: [{ id: 'add', title: '加入氨', tool: 'scene.add_structure', dependsOn: [], input: { query: 'NH3', slot: 'left' } }] }, finish()])
    const { engine: independent } = makeEngine(bridge, otherModel, { scopeId: 'lineage-b', projectId: 'project-other', lineageId: 'b' }, 'this-window')
    const started = await independent.startTask('独立项目加入氨。')
    expect(started.task?.status).toBe('succeeded')
    expect(leases.has('lineage-b')).toBe(false)
    expect(leases.get('lineage-a')?.ownerId).toBe('second-window') // releasing our own run never steals the other owner
    // After the other owner releases, the same scope can start and is released at completion.
    leases.delete('lineage-a')
    const nowModel = new ScriptedModel([{ type: 'plan', steps: [{ id: 'add', title: '加入氨', tool: 'scene.add_structure', dependsOn: [], input: { query: 'NH3', slot: 'left' } }] }, finish()])
    const { engine: now } = makeEngine(bridge, nowModel, { scopeId: 'lineage-a', projectId: 'project-same', lineageId: 'a' }, 'this-window')
    const run = await now.startTask('占用释放后加入氨。')
    expect(run.task?.status).toBe('succeeded'); expect(leases.has('lineage-a')).toBe(false)
  })
})

describe('Phase 4 · mixed native teaching tasks', () => {
  const ref = ($ref: string) => ({ $ref })
  type Steps = Extract<P3Decision, { type: 'plan' }>['steps']
  const action = (id: string, tool: string, input: Steps[number]['input'], ...dependsOn: string[]) =>
    ({ id, title: id, tool, input, dependsOn })
  async function perform(steps: Steps, base = createSceneDocument('隔离课堂'), companion = emptyP4Companion(base.id), afterComparison?: (request:P3ModelTurnRequest) => P3Decision) {
    const model = new ScriptedModel([{ type: 'plan', steps }, next(), ...(afterComparison ? [afterComparison] : []), ...steps.slice(1).map(() => next()), finish()])
    const { engine } = makeEngine(createBridge(), model, { scopeId: 'demo', projectId: base.id, lineageId: 'demo' })
    const snapshot = await engine.startTask('使用已有素材组织科学场景并继续调整', { baseSceneText: encodeSceneDocument(base) })
    expect(snapshot.task?.status, JSON.stringify(snapshot.task?.execution?.plan.map(n => [n.id,n.status,n.error]))).toBe('succeeded')
    const draft = materializeP4Draft({ task: snapshot.task!, preview: snapshot.preview!, workingDocument: base })
    const selectedIds = automaticScienceSelection(draft.items, base, draft.evidence)
    const applied = applyP4Selection({ workingDocument: base, workingCompanion: companion, draft, selectedIds, actor: 'system' })
    const undo = undoLatestP4Batch({ workingDocument: applied.document, workingCompanion: applied.companion, draft: applied.draft })
    expect(undo.document.steps).toEqual(base.steps)
    expect(undo.document.measurements).toEqual(base.measurements)
    expect(undo.document.experimentClips).toEqual(base.experimentClips)
    return { ...applied, model }
  }

  it('A · builds three measured models and two paired views with guided template questions', async () => {
    const ids = ['h2o','nh3','ch4']
    const { document, companion } = await perform([
      ...ids.map((id,i) => action(id, 'scene.add_structure', { query: id, slot: i === 1 ? 'right' : 'left' })),
      ...ids.map((id,i) => action('measure'+i, 'measurement.angle', {
        structureId: ref(id+'.structureId'), points: ['H 2', ['O 1','N 1','C 1'][i]!, 'H 3'],
      }, id)),
      action('find','lesson.search',{ kind:'template', query:'电子对排布' }),
      action('mix','lesson.compose',{ parts: [[0,1],[1,2]].map(([a,b],i) => ({
        assetId: ref('find.results.0.assetId'), positions: [i+1], structureIds: [ref(ids[a!] + '.structureId'),ref(ids[b!] + '.structureId')],
      })) },'find',...ids),
      action('ask','teaching.explain',{ text:'哪些空间方向被孤电子对占据？请对照本机键角。' },'mix','measure0','measure1','measure2'),
    ])
    expect(document.structures).toHaveLength(3)
    expect(document.measurements).toHaveLength(3)
    expect(document.measurements.every(m => Number.isFinite(m.value))).toBe(true)
    expect(document.steps.map(s => s.viewAssignments.length)).toEqual([2,2])
    const idsRebound = [document.structures[0]!.id, document.structures[2]!.id]
    const revised = await perform([
      action('current','lesson.read',{current:true}),
      action('style','view.update',{viewRef:'both',display:'space-filling'}),
      action('adjust','lesson.revise',{bindings:[{stepId:ref('current.steps.0.stepId'),structureIds:idsRebound}]},'current','style'),
    ],document,companion)
    expect(revised.document.steps[0]?.visibleStructureIds).toEqual(idsRebound)
    expect(revised.document.steps[1]).toEqual(document.steps[1])
    expect(revised.document.views.every(v => v.display === 'space-filling')).toBe(true)
    expect(revised.document.measurements).toEqual(document.measurements)
    expect(revised.document.structures).toEqual(document.structures)
    expect(revised.companion.layers.evidence.records.filter(e => e.validity.state !== 'valid')).toEqual([])
    expect(companion.layers.teaching.notes).toHaveLength(0)
  })

  it('B · binds equilibrium animation to two locally evaluated conditions', async () => {
    const goals = ['rx.clipId','compare.runs.0.clipId','compare.runs.1.clipId']
    const { document, draft, model } = await perform([
      action('rx','reaction.play',{ reactionId:'rx-no2-dimer-equilibrium' }),
      action('compare','experiment.compare',{ modelId:'nitrogenDimer', first:{ kelvin:298.15 },second:{ kelvin:330 },progress:1 }),
      action('mix','lesson.compose',{ parts:goals.map(path => ({clipId:ref(path)})) },'rx','compare'),
    ], undefined, undefined, request => {
      // Controlled provider reads both native values, never an expected numeric answer.
      const values = [...request.prompt.matchAll(/"no2Mmol":([0-9.eE+-]+)/g)].map(m => Number(m[1]))
      if (values.length !== 2) throw new Error('模型没有收到完整的两组二氧化氮读数')
      const text = '同体积和总量下，二氧化氮从 ' + values[0] + ' 变为 ' + values[1] +
        ' mmol。' + (values[1]! > values[0]! ? '升温促进二聚体解离，符合二聚反应放热的特点。' : '请重新核对平衡条件。')
      return {type:'action',step:action('note','teaching.explain',{text},'compare')}
    })
    expect(document.steps).toHaveLength(3)
    expect(document.reactionClips).toHaveLength(1)
    const runs = draft.evidence.filter(e => e.resultKind === 'experiment.run')
    expect(runs).toHaveLength(2)
    const amounts = runs.map(r => (r.result as {nativeResult:{values:{no2Mmol:number}}}).nativeResult.values.no2Mmol)
    expect(amounts[1]).toBeGreaterThan(amounts[0]!)
    for (const amount of amounts) expect(draft.items.find(i => i.teaching)?.teaching?.text).toContain(String(amount))
    expect(model.prompts.some(p => amounts.every(v => p.includes(String(v))))).toBe(true)
    expect(draft.items.find(i => i.teaching)?.teaching?.linkedEvidenceIds).toEqual(runs.map(r => r.evidenceId))
    expect(draft.items.find(i => i.teaching)?.state).toBe('pending')
  })

  it('C/E · carries the same electrochemical clips into a second turn and reorders without duplication', async () => {
    const a = await perform([
      action('rx','reaction.play',{reactionId:'rx-zinc-copper-cell'}),
      action('compare','experiment.compare',{modelId:'electroplatingLab',first:{charge:100},second:{charge:200},progress:.5}),
      action('mix','lesson.compose',{ parts:['rx.clipId','compare.runs.0.clipId','compare.runs.1.clipId'].map(path => ({clipId:ref(path)})) },'rx','compare'),
    ])
    const order = a.document.steps.map(s => s.id).reverse()
    const b = await perform([
      action('adjust','experiment.control',{modelId:'electroplatingLab',clipId:a.document.experimentClips![1]!.id,action:'run',parameters:{charge:300}}),
      action('revise','lesson.revise',{order},'adjust'),
    ], a.document, a.companion)
    expect(b.document.steps.map(s => s.id)).toEqual(order)
    expect(b.document.experimentClips?.map(c => c.parameters.charge)).toEqual([100,300])
    expect(b.document.reactionClips).toEqual(a.document.reactionClips)
    expect(b.model.prompts[0]).toContain(order[0])
  })

  it('D · reads native steps, opens a scenario and adapts a template with an exercise and a linked object', async () => {
    const { document, draft, companion } = await perform([
      action('read','lesson.read',{ assetId:'template:methane-tetrahedral' }),
      action('open','lesson.open',{ assetId:'scenario:vsepr-nh3' }),
      action('add','scene.add_structure',{ query:'CH4' }),
      action('mix','lesson.compose',{parts:[{assetId:ref('read.assetId'),structureIds:[ref('add.structureId')]},{assetId:'exercise:build-methane'}]},'read','add'),
      action('rewrite','teaching.explain',{lessonStepId:ref('mix.steps.0.stepId'),text:'预测分子的结构后怎样验证？'},'mix'),
    ])
    expect(document.steps.length).toBeGreaterThan(2)
    expect(document.steps.at(-1)?.description).toContain('甲烷')
    const item = draft.items.find(i => i.teaching)!
    expect(item.state).toBe('pending')
    expect(document.steps[0]?.description).not.toContain('预测分子')
    const review = {workingDocument:document,workingCompanion:companion,draft,selectedIds:[item.id]}
    expect(() => applyP4Selection({...review,actor:'system'})).toThrow()
    const question = '哪种观察角度更便于比较？'
    const updated = applyP4Selection({...review,draft:editP4TeachingItem(draft,item.id,question)})
    expect(updated.document.steps[0]?.description).toBe(question)
    expect(updated.companion.layers.teaching.notes.at(-1)?.text).toBe(question)
    expect(document.steps[0]?.visibleStructureIds).toEqual([document.structures[0]?.id])
  })

  it('previews a single asset without creating application or review work', async () => {
    const steps = [action('open','lesson.open',{assetId:'scenario:vsepr-nh3'})]
    const model = new ScriptedModel([{type:'plan',steps},next(),finish()])
    const result = await makeEngine(createBridge(),model).engine.startTask('打开氨分子的推演')
    expect(result.task?.status).toBe('succeeded')
    expect(result.preview?.reviewAccess).toBe('preview_only')
    expect(result.preview?.presentation.lessonFocus).toBeTruthy()
    expect(result.preview?.document.steps).toHaveLength(0)
  })

  it('retains a playable clip but never fabricates a comparison outside the native range', async () => {
    const steps = [
      action('rx','reaction.play',{reactionId:'rx-no2-dimer-equilibrium'}),
      action('compare','experiment.compare',{modelId:'nitrogenDimer',first:{kelvin:298.15},second:{kelvin:350},progress:1},'rx'),
    ]
    const model = new ScriptedModel([{type:'plan',steps},next(),next(),finish()])
    const result = await makeEngine(createBridge(),model).engine.startTask('展示二聚平衡并比较升温前后')
    expect(result.task?.status).toBe('partially_completed')
    expect(result.preview?.document.reactionClips).toHaveLength(1)
    expect(result.preview?.document.experimentClips ?? []).toHaveLength(0)
    expect(result.task?.execution?.plan[1]?.error).toBeTruthy()
  })

  it('keeps explanations based on superseded conditions blocked even after reject and restore', async () => {
    const a = await perform([
      action('run','experiment.run',{modelId:'electroplatingLab',parameters:{charge:100},progress:.5}),
      action('note','teaching.explain',{text:'第一轮结果如何解释？'},'run'),
      action('adjust','experiment.control',{modelId:'electroplatingLab',clipId:ref('run.clipId'),action:'run',parameters:{charge:300}},'run','note'),
    ])
    const note = a.draft.items.find(i => i.teaching)!
    expect(note.blockedReason).toContain('条件已变化')
    const draft = restoreP4RejectedItem(rejectP4Items(a.draft,[note.id]),note.id)
    expect(() => applyP4Selection({workingDocument:a.document, workingCompanion:a.companion, draft, selectedIds:[note.id]})).toThrow(/条件已变化/)
    expect(a.companion.layers.teaching.notes).toHaveLength(0)
    expect(a.document.experimentClips?.map(c => c.parameters.charge)).toEqual([300])
  })
})

it('repairs truncated decisions without replaying the structure, and verifies the vertex against bonds', async () => {
  const call = (tool:string, input:unknown) => parseP3Decision(JSON.stringify({type:'call',tool,input}))
  const model = Object.assign(new ScriptedModel([
    call('scene.add_structure',{query:'水',slot:'left'}),
    new P3ModelError('truncated','partial decision'),
    request => { expect(request.recoverOutput).toBe(true); return call('measurement.angle',{structureId:'left',points:['O 1','H 2','H 3']}) },
    { type:'answer',say:'done' },
    finish('incorrect number 37.7°'),
  ]),{correctKnownFailures:true})
  const result = await makeEngine(createBridge(),model).engine.startTask('测量水分子键角',{
    baseSceneText: encodeSceneDocument(createSceneDocument('测量')),
  })
  expect(result.task?.status).toBe('succeeded')
  expect(result.preview?.document.structures).toHaveLength(1)
  expect(result.preview?.document.measurements[0]?.value).toBeCloseTo(104.5125,3)
  expect(result.task?.execution?.resultMessage).toContain('104.51')
  expect(model.calls).toBe(5)
})

it.each([false,true])('keeps units and protects a single addition from replay (duplicate=%s)',async duplicate=>{
  const base=createSceneDocument('溶液')
  const add={id:'plot-main',append:{reagent:'NaCl',mmol:.12,ml:10}}
  const model=new ScriptedModel([{type:'plan',runReady:true,steps:[
    {id:'mix',title:'投料',tool:'chart.plot',dependsOn:[],input:{model:'solution',mix:{temperature:25,doses:[{reagent:'AgNO3',mmol:.0008,ml:40},{reagent:'NaCl',mmol:.12,ml:60}]}}},
    {id:'dose',title:'追加',tool:'chart.plot',dependsOn:['mix'],input:add},
    ...(duplicate?[{id:'repeat',title:'追加',tool:'chart.plot' as const,dependsOn:['dose'],input:add}]:[]),
  ]},next(),...(duplicate?[next()]:[]),finish('总银 8 mol')])
  const {engine}=makeEngine(createBridge(),model,{scopeId:'lineage-a',projectId:base.id,lineageId:'a'})
  const state=await engine.startTask('平衡图，追加一份氯化钠',{baseSceneText:encodeSceneDocument(base)})
  const e=state.task!.execution!
  expect(e.plan[1]?.output?.nativeReport).toContain('总银 0.8 μmol')
  if(duplicate)expect(e.plan[2]?.error).toContain('未重复加入')
  else expect(e.resultMessage).toContain('0.791907 μmol')
})

it('does not execute a repeated display patch with a redundant model tag',async()=>{
 const base=createSceneDocument('轨道')
 const call=(input:unknown)=>parseP3Decision(JSON.stringify({type:'call',tool:'chart.plot',input}))
 const patch={id:'plot-main',orbEdit:{plane:'yz'}}
 const model=new ScriptedModel([call({model:'orbital',orbEdit:{kind:'2px'}}),call({...patch,model:'orbital'}),call(patch),finish('完成')])
 const {engine}=makeEngine(createBridge(),model,{scopeId:'lineage-a',projectId:base.id,lineageId:'a'})
 const result=await engine.startTask('创建轨道并切换切片',{baseSceneText:encodeSceneDocument(base)})
 const done=result.task!.execution!.plan.filter(n=>n.status==='done')
 expect(done).toHaveLength(2)
 expect(done.at(-1)?.output?.nativeReport).toContain('yz')
})

it('keeps requested atomic orbital identity',async()=>{
  const {orbitalMismatch}=await import('./engine')
  const {requestedOrbital}=await import('./orbitalIntent')
  expect(requestedOrbital('展示氢原子7dxz轨道，xz切片，阈值12%')).toBe('7dxz')
  expect(requestedOrbital('比较 6dyz 和 8dxz')).toBeUndefined()
  expect(orbitalMismatch('展示氢原子7dxz轨道','3dxz')).toContain('7dxz')
  expect(orbitalMismatch('展示氢原子4pz轨道','2pz')).toContain('指定轨道')
  expect(orbitalMismatch('3dₓz轨道','3dxy')).toContain('指定轨道')
  expect(orbitalMismatch('氢原子 2p(z)','2pz')).toBeUndefined()
  expect(orbitalMismatch('改为yz切片','2py')).toBeUndefined()
})

it('checks ion identity separately from orbital notation',async()=>{
 const {ionRequest,orbitalMismatch}=await import('./engine')
 expect(ionRequest('展示 He⁺ 的6s轨道')).toBe(2)
 expect(ionRequest('Li²⁺ 的轨道')).toBe(3)
 expect(ionRequest('Li+ 的轨道')).toBe(0)
 expect(ionRequest('中性氦原子')).toBe(0)
 expect(orbitalMismatch('8kc7轨道','8kc7')).toBeUndefined()
})

it.each([
 ['展示 2dxz','2dxz','2pz'],
 ['只展示 5fs2，不要 5fc2','5fs2','5fc2'],
 ['同时对比 4pz 与 6px','4pz','4pz'],
])('R02 refuses misleading single orbital %s',async(goal,label,actual)=>{
 const {orbitalMismatch}=await import('./engine')
 expect(orbitalMismatch(goal,actual)).toBeTruthy()
 if(goal.includes('不要'))expect(orbitalMismatch(goal,label)).toBeUndefined()
})
it('R02 neutral lithium is not a one-electron ion',async()=>{
 expect((await import('./engine')).ionRequest('请画中性锂的氢样解析轨道')).toBe(0)
})
it.each([
 ['仅改截面为 xy',{model:'orbital',orbEdit:{kind:'4pz',nuclearCharge:2}},{orbEdit:{kind:'2pz',plane:'xy',nuclearCharge:1}}],
 ['只改温度至327K',{model:'rates',rateEdit:{kind:'first',initial:.4}},{rateEdit:{T:327,initial:.2}}],
] as const)('R02 protects current conditions %s',async(goal,start,edit)=>{
 const base=createSceneDocument('回归')
 const model=new ScriptedModel([{type:'plan',runReady:true,steps:[
 {id:'setup',title:'创建',tool:'chart.plot',dependsOn:[],input:start},
 {id:'edit',title:'修改',tool:'chart.plot',dependsOn:['setup'],input:{id:'plot-main',...edit}},
 ]},next(),finish('修改完毕')])
 const {engine}=makeEngine(createBridge(),model,{scopeId:'lineage-a',projectId:base.id,lineageId:'a'})
 const state=await engine.startTask(goal,{baseSceneText:encodeSceneDocument(base)})
 const plan=state.task!.execution!.plan
 expect(plan[0]?.status).toBe('done')
 expect(plan[1]?.error).toBeTruthy()
})

it('R02 does not echo premature success after only a resource search',async()=>{
 const base=createSceneDocument('测量')
 const model=new ScriptedModel([{type:'plan',runReady:true,steps:[
  {id:'search',title:'检索',tool:'resource.search',dependsOn:[],input:{query:'NaCl'}},
  {id:'add',title:'加载',tool:'scene.add_structure',dependsOn:['search'],input:{sourceId:{$ref:'search.results.0.sourceId'}}},
  {id:'measure',title:'测距',tool:'measurement.distance',dependsOn:['add'],input:{structureId:{$ref:'add.structureId'},nearestElements:['Na','Cl'],periodic:true}},
 ]},finish('已执行测量')])
 const {engine}=makeEngine(createBridge(),model,{scopeId:'lineage-a',projectId:base.id,lineageId:'a'})
 const state=await engine.startTask('检索NaCl晶体并测周期最近邻Na-Cl距离',{baseSceneText:encodeSceneDocument(base)})
 expect(state.task?.execution?.resultMessage).not.toContain('已执行测量')
 expect(state.task?.execution?.resultMessage).toContain('未完成：加载、测距')
})

it('binds an observation correction to the clock rather than the duration',async()=>{
 const base=createSceneDocument('时间')
 const model=new ScriptedModel([{type:'plan',runReady:true,steps:[
 {id:'setup',title:'创建',tool:'chart.plot',dependsOn:[],input:{model:'rates',rateEdit:{kind:'second',initial:.48,k:.125,duration:75,time:15}}},
 {id:'edit',title:'修改',tool:'chart.plot',dependsOn:['setup'],input:{id:'plot-main',rateEdit:{duration:25}}},
 ]},next(),finish('修改完毕')])
 const {engine}=makeEngine(createBridge(),model,{scopeId:'lineage-a',projectId:base.id,lineageId:'a'})
 const state=await engine.startTask('只改观察时刻到25秒',{baseSceneText:encodeSceneDocument(base)})
 expect(state.task?.execution?.resultMessage).toContain('0.192')
})

it('retires an impossible orbital when the corrected action has a new ID',async()=>{
 const base=createSceneDocument('轨道')
 const model=new ScriptedModel([
  {type:'plan',runReady:true,steps:[{id:'invalid',title:'轨道',tool:'chart.plot',dependsOn:[],input:{model:'orbital',orbEdit:{kind:'3fc2'}}}]},
  {type:'action',say:'按更正绘制',step:{id:'corrected',title:'轨道',tool:'chart.plot',dependsOn:[],input:{model:'orbital',orbEdit:{kind:'6fc2'}}}},
  finish('完成')])
 const {engine}=makeEngine(createBridge(),model,{scopeId:'lineage-a',projectId:base.id,lineageId:'a'})
 await engine.startTask('展示3fc2轨道',{baseSceneText:encodeSceneDocument(base)})
 const result=await engine.resume('改画6fc2轨道')
 expect(result.task!.execution!.plan.map(n=>n.status)).toEqual(['skipped','done'])
})

it('preserves the live titration after an obsolete full model is echoed for a position change',async()=>{
 const {linkedViewEdit}=await import('./engine')
 expect(linkedViewEdit('请把横轴切换为滴加体积')).toEqual({axis:'volume'})
 expect(linkedViewEdit('停在15 mL，乙酸改为0.02 M')).toBeUndefined()
 const base=createSceneDocument('滴定')
 const plot=(M:number)=>({model:'solution',titration:{initial:[{reagent:'CH3COOH',ml:32,M}],titrant:{reagent:'NaOH',maxMl:40,M:.016}},link:{revision:1,ml:18,axis:'ph'}})
 const model=new ScriptedModel([{type:'plan',runReady:true,steps:[
 {id:'setup',title:'投料',tool:'chart.plot',dependsOn:[],input:plot(.015)},
 {id:'edit',title:'定位',tool:'chart.plot',dependsOn:['setup'],input:{...plot(.01),id:'plot-main'}},
 ]},next(),finish('完成')])
 const {engine}=makeEngine(createBridge(),model,{scopeId:'lineage-a',projectId:base.id,lineageId:'a'})
 const state=await engine.startTask('仍用这组条件，停在15 mL。',{baseSceneText:encodeSceneDocument(base)})
 expect(state.task!.execution!.resultMessage).toContain('4.74777')
})

it('recalls only validated same-thread snapshots for an unmodified model return',async()=>{
 const {rememberPlots,recallPlot}=await import('./engine')
 const {initialOrb}=await import('../../reactions/charts/orbital')
 const {base}=await import('../../reactions/charts/rates')
 const m=rememberPlots(rememberPlots({}, {model:'orbital',orb:{...initialOrb,nuclearCharge:3}}),{model:'rates',kinetics:base})
 expect(recallPlot('回到刚才的轨道',JSON.parse(JSON.stringify(m)))?.orbEdit).toMatchObject({nuclearCharge:3})
 expect(recallPlot('恢复动力学',m)?.rateEdit).toMatchObject({initial:base.initial})
 expect(recallPlot('恢复轨道，改成 5s',m)).toBeUndefined()
 expect(recallPlot('恢复轨道',{orbital:{model:'orbital',orb:{kind:'3f'}}})).toBeUndefined()
 expect(recallPlot('恢复轨道',{})).toBeUndefined()
})
