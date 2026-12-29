import { builtinLessonTemplates } from '../../data/templates'
import { builtinTasks } from '../../student/tasks'
import { moduleInfo, reasoningLessons, scenarioBindings, scenarios } from '../../workbench/lessons'
import { docDigest } from '../evidence/hash'
import type { SceneDocument, SceneStep } from '../../scene/core'

export type AssetKind = 'template' | 'lesson' | 'scenario' | 'exercise'
interface Unit { title: string; text: string; seconds?: number }
export interface BuiltinAsset {
  assetId: string
  kind: AssetKind
  title: string
  tags: string[]
  version: string
  limits: string[]
  steps: Unit[]
  template?: typeof builtinLessonTemplates[number]
  scenario?: typeof scenarios[number]
  lesson?: typeof reasoningLessons[number]
  binding?: typeof scenarioBindings[number]
}
const bound = (id: string) => ({
  binding: scenarioBindings.find(b => b.scenarioId === id)!,
  scenario: scenarios.find(s => s.id === id)!,
})

// Only whitelisted built-in fields can cross into the planner. No tasks from storage,
// student answers, hints, assessment rubrics or teacher drafts.
export const assets: BuiltinAsset[] = [
  ...builtinLessonTemplates.map(template => ({
    kind: 'template' as const, assetId: 'template:' + template.id, template, title: template.title, version: template.version,
    tags: [template.category, ...template.entityIds, ...template.knowledgePoints, ...template.learningObjectives],
    limits: [template.boundaryNote],
    steps: template.steps.map(s => ({ title: s.title, text: s.narration, seconds: s.durationMs / 1000 })),
  })),
  ...reasoningLessons.filter(x => x.contentOrigin === 'builtin').map(lesson => ({
    kind: 'lesson' as const, assetId: 'lesson:' + lesson.id, lesson, ...bound(lesson.scenarioId),
    title: lesson.title, version: lesson.version, limits: lesson.boundaryNotes,
    tags: [moduleInfo[lesson.module].title, lesson.gradeChapter, ...lesson.learningObjectives],
    steps: lesson.steps.map(s => ({ title: s.title, text: s.studentPrompt, seconds: s.timing.lectureMs / 1000 })),
  })),
  ...scenarios.map(s => ({
    kind: 'scenario' as const, assetId: 'scenario:' + s.id, ...bound(s.id),
    title: s.title, version: s.version, limits: s.boundaryNotes,
    tags: [s.type, s.rendererId, ...(s.id.startsWith('vsepr-') ? ['分子构型','分子空间构型','分子几何'] : []), ...('formula' in s ? [s.formula] : [])],
    steps: [{ title: s.title, text: moduleInfo[bound(s.id).binding.moduleId].question }],
  })),
  ...builtinTasks.map(t => ({
    kind: 'exercise' as const, assetId: 'exercise:' + t.id, title: t.title, version: t.taskVersion,
    tags: [t.targetFormula ?? '', ...t.allowedElements], limits: [t.scopeNote],
    steps: [{ title: t.title, text: t.prompt }],
  })),
]
const normalized = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
export function findAssets(query: string, kind?: AssetKind) {
  const q = normalized(query)
  const topic = query.replace(/分子空间构型|空间构型|分子构型|分子结构|键角|课堂|教学|内置|推演|场景|模板|练习|分子|结构|构型|空间/g,' ').split(/[\s，、,]+/).map(normalized).filter(Boolean)
  // A classroom action and its subject may appear in different fields
  // (e.g. the title and the prompt). Still require both terms.
  const terms = query.replace(/^(搭建|绘制|解释|识别|比较|观察|推演)(?=\S)/, '$1 ').split(/[\s，、,]+/).map(normalized).filter(Boolean)
  return assets.filter(a => !kind || a.kind === kind).map(a => {
    const title = normalized(a.title)
    const haystack = normalized([a.assetId, a.title, ...a.tags, ...a.steps.map(s => s.title + s.text)].join(' '))
    const score = title === q || normalized(a.assetId) === q ? 5 : title.includes(q) ? 4 :
      haystack.includes(q) ? 3 : terms.every(t => haystack.includes(t)) ? 2 : topic.length && topic.every(t=>haystack.includes(t)) ? 1 : 0
    return { assetId: a.assetId, title: a.title, kind: a.kind, count: a.steps.length, score }
  }).filter(a => a.score).sort((a,b) => b.score - a.score)
}

// Opaque v1 step IDs carry versioned references without adding fields to the project.
// Missing or changed assets are never resolved by title or approximate match.
export const refToken = (value: unknown) => docDigest(value).slice(0, 32)
const sourceSteps = new Map(assets.flatMap(a => a.steps.map((unit,index) =>
  [refToken([a.assetId, a.version, index, unit]), { asset: a, index, unit }] as const)))
export function sourceToken(a: BuiltinAsset, index: number) {
  return refToken([a.assetId, a.version, index, a.steps[index]])
}
export const getBuiltinStep = (token: string) => sourceSteps.get(token)
export const isLessonStep = (s: SceneStep) => /^ls4\.[a-f0-9]{32}\.(?:[a-f0-9]{32}|objects|clip)\.(?:[a-f0-9]{32}|none)$/.test(s.id)
export function resolveStep(doc: SceneDocument, step: SceneStep) {
  if (!isLessonStep(step)) return {}
  const [, , token, clipToken] = step.id.split('.')
  const source = sourceSteps.get(token!)
  const reaction = doc.reactionClips?.find(c => refToken(['reaction', c.id]) === clipToken)
  const experiment = doc.experimentClips?.find(c => refToken(['experiment', c.id]) === clipToken)
  return { source, reaction, experiment }
}
export function lessonTargets(doc: SceneDocument, step: SceneStep) {
  const { source, reaction, experiment } = resolveStep(doc,step)
  return { stepId: step.id, assetId: source?.asset.assetId ?? null, position: source ? source.index + 1 : null,
    structureIds: step.visibleStructureIds, clipId: experiment?.id ?? reaction?.id ?? null }
}
