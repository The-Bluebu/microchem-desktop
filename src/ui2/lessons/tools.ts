import { z } from 'zod'
import { createSceneHistory, executeSceneCommands, type SceneCommand, type SceneStep } from '../../scene/core'
import type { DraftSandboxState } from '../draft-sandbox/tools'
import { P3ToolError, type JsonObject, type P3ToolContext, type P3ToolDefinition, type P3ToolOutcome } from '../draft-sandbox/types'
import { assets, findAssets, isLessonStep, lessonTargets, refToken, sourceToken } from './catalog'

const id = z.string().trim().min(1).max(160)
const structures = z.array(id).max(2).refine(values => new Set(values).size === values.length)
const position = z.number().int().min(1).max(200)
const search = z.strictObject({ query: z.string().trim().max(120).default(''), kind: z.enum(['template','lesson','scenario','exercise']).optional() })
const read = z.strictObject({ assetId: id })
const open = read.extend({ position: position.default(1) })
const inspect = z.union([read, z.strictObject({ current: z.literal(true), offset: z.number().int().min(0).max(200).default(0) })])
const part = z.union([
  z.strictObject({ assetId: id, positions: z.array(position).min(1).max(32).optional(), structureIds: structures.optional() }),
  z.strictObject({ clipId: id }),
  z.strictObject({ structureIds: structures.refine(v => v.length > 0) }),
])
const compose = z.strictObject({ parts: z.array(part).min(1).max(24) })
const revise = z.strictObject({
  order: z.array(id).min(2).max(48).optional(),
  bindings: z.array(z.strictObject({ stepId: id, structureIds: structures })).min(1).max(48).optional(),
}).refine(v => v.order || v.bindings)
export const lessonTools: P3ToolDefinition[] = [
  { name: 'lesson.search', title: '查找内置素材', schema: search, description: '检索公开教学资产',
    modelGuide: 'query 主题或简称，kind? template/lesson/scenario/exercise。输出 results[].assetId、title、count。仅内置，不含私人课件。' },
  { name: 'lesson.read', title: '读取教学步骤', schema: inspect, description: '取公开步骤和场景绑定',
    modelGuide: 'assetId 取自 lesson.search。读取 steps[]、binding、limits，不提供学生答案。也可用 current:true 和 offset? 查看当前教学副本绑定（不读取私人笔记）。' },
  { name: 'lesson.open', title: '打开原生素材', schema: open, description: '在画布查看已有素材',
    modelGuide: 'assetId、position? 从1起。只预览原生素材，不创建项目副本。' },
  { name: 'lesson.compose', title: '组合教学步骤', schema: compose, description: '有序复用教学素材和现有草稿对象',
    modelGuide: 'parts 数组按教学顺序组合，每项为 {assetId,positions?:从1开始的序号数组,structureIds?:最多两个已创建结构ID}、{structureIds} 或 {clipId:本项目反应或实验片段ID}。返回 steps[].stepId。提问或解释另用 teaching.explain，不提交答案。' },
  { name: 'lesson.revise', title: '调整教学副本', schema: revise, description: '只调整本项目素材副本',
    modelGuide: 'order? 为需重排的 stepId 数组，仅交换列出的步骤；bindings? 为 {stepId,structureIds} 数组，替换关联。加内容用 lesson.compose，改编提问用 teaching.explain。' },
]
const fail = (message: string): never => { throw new P3ToolError('invalid-argument', message) }
function assetFor(key: string) {
  const asset = assets.find(a => a.assetId === key)
  if (!asset) throw new P3ToolError('not-found', '找不到该内置素材，请重新检索。')
  return asset
}
function result(tool: P3ToolOutcome['tool'], output: JsonObject, summary: string): P3ToolOutcome {
  return { tool, output, title: lessonTools.find(t => t.name === tool)!.title, summary, evidence: [], reviewItems: [] }
}
export function executeLesson(tool: P3ToolOutcome['tool'], input: unknown, state: DraftSandboxState, ctx: P3ToolContext): P3ToolOutcome {
  const doc = state.document
  if (tool === 'lesson.search') {
    const { query, kind } = search.parse(input)
    const results = findAssets(query, kind)
    return result(tool, { results, count: results.length }, '找到 ' + results.length + ' 项内置教学素材')
  }
  if (tool === 'lesson.read') {
    const args = inspect.parse(input)
    if ('current' in args) {
      const copies = doc.steps.filter(isLessonStep)
      const steps = copies.slice(args.offset,args.offset + 2).map(s => lessonTargets(doc,s))
      return result(tool, { count: copies.length, offset: args.offset, steps }, '已核对当前教学步骤及关联对象')
    }
  }
  if (tool === 'lesson.read' || tool === 'lesson.open') {
    const { assetId, position } = open.parse(input)
    const a = assetFor(assetId)
    if (!a.steps[position - 1]) fail('教学步骤序号超出素材范围。')
    const outcome = result(tool, {
      assetId, position, title: a.title, version: a.version, kind: a.kind, limits: a.limits,
      tags: a.tags, steps: a.steps.map((s,i) => ({ ...s, position: i + 1 })),
      binding: a.binding ? { ...a.binding } : null,
      entityIds: a.template?.entityIds ?? [],
    }, (tool === 'lesson.open' ? '已选择素材预览 · ' : '已读取 · ') + a.title)
    if (tool === 'lesson.open') {
      outcome.presentation = { ...state.presentation, lessonFocus: sourceToken(a, position - 1) }
      outcome.document = doc
    }
    return outcome
  }
  const commands: SceneCommand[] = []
  const affected = new Set<string>()
  function bind(step: SceneStep, ids: string[]) {
    if (ids.length > doc.views.length || ids.some(id => !doc.structures.some(s => s.id === id)))
      fail('需要本项目的有效结构及相应视图。请先加入结构或准备双视图。')
    const views = ids.map((structureId,i) => ({ structureId, viewId: doc.views[i]!.id }))
    return { ...step, visibleStructureIds: ids, viewAssignments: views, cameras: [], annotationIds: [] }
  }
  function put(step: SceneStep) {
    affected.add(step.id)
    commands.push({ type: 'step.upsert', step })
  }
  if (tool === 'lesson.compose') {
    let serial = 0
    const append = (title: string, description: string, token: string, ids: string[], clip = 'none', seconds?: number) => {
      const nonce = refToken([ctx.scopeId, ctx.taskId, ctx.nodeId, serial++])
      const id = ['ls4', nonce, token, clip].join('.')
      if (serial > 48 || doc.steps.length + serial > 200) fail('教学步骤数量超过本次或工程上限。')
      if (doc.steps.some(s => s.id === id)) fail('相同步骤已经创建，请调整现有副本。')
      put(bind({ id, title, description, origin: 'ai', cameras: [], viewAssignments: [], visibleStructureIds: [],
        annotationIds: [], ...(seconds ? { pauseSeconds: seconds } : {}) }, ids))
    }
    for (const item of compose.parse(input).parts) {
      if ('assetId' in item) {
        const a = assetFor(item.assetId)
        for (const p of item.positions ?? a.steps.map((_, i) => i + 1)) {
          const unit = a.steps[p - 1] ?? fail('素材不存在指定序号的教学步骤。')
          append(unit.title, unit.text, sourceToken(a,p - 1), item.structureIds ?? [], 'none', unit.seconds)
        }
      } else if ('clipId' in item) {
        const reaction = doc.reactionClips?.find(c => c.id === item.clipId)
        const experiment = doc.experimentClips?.find(c => c.id === item.clipId)
        if (!!reaction === !!experiment) fail('请使用本项目唯一的实验或反应片段。')
        append((reaction ?? experiment)!.title, reaction ? '反应演示' : '原生实验', 'clip', [],
          refToken([reaction ? 'reaction' : 'experiment', item.clipId]))
      } else {
        append('结构观察', '比较关联结构与本机测量。', 'objects', item.structureIds)
      }
    }
  } else {
    const { order, bindings } = revise.parse(input)
    const lookup = (id: string) => doc.steps.find(s => s.id === id && isLessonStep(s)) ?? fail('只能修改本项目已创建的教学副本。')
    for (const b of bindings ?? []) {
      const step = lookup(b.stepId)
      if (step.id.includes('.clip.') || affected.has(b.stepId) || (!b.structureIds.length && step.id.includes('.objects.')))
        fail('不能重复绑定、移除必需对象或更改片段身份。')
      put(bind(step, b.structureIds))
    }
    if (order) {
      if (new Set(order).size !== order.length) fail('重排不能重复同一步骤。')
      order.forEach(id => affected.add(lookup(id).id))
      let i = 0
      commands.push({ type: 'step.reorder', ids: doc.steps.map(s => order.includes(s.id) ? order[i++]! : s.id) })
    }
  }
  const document = executeSceneCommands(createSceneHistory(doc), commands).document
  const steps = document.steps.filter(s => affected.has(s.id)).map(s => lessonTargets(document, s))
  const summary = '已在工作副本草稿中整理 ' + steps.length + ' 个教学步骤'
  const output = { steps, reordered: commands.some(c => c.type === 'step.reorder') }
  const evidence = [{ id: 'lesson-' + ctx.nodeId, kind: 'resource' as const, title: '教学来源与对象绑定', summary, data: output }]
  return { ...result(tool, output, summary), document, presentation: { ...state.presentation, lessonFocus: steps[0]!.stepId },
    evidence, artifact: { id: 'lesson-' + ctx.nodeId, nodeId: ctx.nodeId, tool, kind: 'resource', title: '教学步骤', summary, evidence } }
}
