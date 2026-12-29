import { ReasoningLessonSchema, TeachingScenarioSchema, type ReasoningLesson, type TeachingScenario } from './schema'
import { scenarioById } from './lessons'

// Old saved scene snapshots lacked molecular topology. Only known builtin IDs
// can be upgraded from the current explicit dataset; unknown structures are not guessed.
export function migrateOrParseScenario(input: unknown): { scenario?: TeachingScenario; diagnostics: Array<{ field: string; message: string }>; migrated: boolean } {
  const current = TeachingScenarioSchema.safeParse(input)
  if (current.success) return { scenario: current.data, diagnostics: [], migrated: false }
  const old = input && typeof input === 'object' ? input as Record<string, unknown> : null
  const known = old && typeof old.id === 'string' ? scenarioById.get(old.id) : undefined
  if (old?.schemaVersion === '5.0.0' && old.type === 'organic-geometry' && !old.structure && known?.type === 'organic-geometry' && typeof old.structureRef === 'string' && old.structureRef === `builtin:${old.id}:coordinates-v1`) {
    const upgraded = TeachingScenarioSchema.safeParse({ ...known, title: old.title ?? known.title, version: `${String(old.version ?? '5.0.0')}-feedback.1`, sourceNotes: [...known.sourceNotes, '旧 builtin 场景由显式结构 feedback-1 补齐真实键端点、H 和约束；未猜测连接，仍待审核。'] })
    if (upgraded.success) return { scenario: upgraded.data, diagnostics: [], migrated: true }
  }
  return { diagnostics: [{ field: 'structure', message: '旧场景缺少可信拓扑；仅支持已知 builtin ID 的显式数据迁移，未知场景需补齐结构后再导入。' }], migrated: false }
}

export interface MigrationResult { lesson?: ReasoningLesson; diagnostics: Array<{ field: string; message: string }>; migrated: boolean }
export function migrateOrParseLesson(input: unknown, boundLesson: ReasoningLesson | null): MigrationResult {
  const current = ReasoningLessonSchema.safeParse(input)
  if (current.success) return { lesson: current.data, diagnostics: [], migrated: false }
  if (!input || typeof input !== 'object' || (input as { schemaVersion?: unknown }).schemaVersion !== '4.0.0') return { diagnostics: current.error.issues.map((issue) => ({ field: issue.path.join('.') || '(root)', message: issue.message })), migrated: false }
  const legacy = input as Record<string, unknown>
  if (!boundLesson || legacy.scenarioId !== boundLesson.scenarioId) return { diagnostics: [{ field: 'scenarioId', message: 'v4 草稿只能迁移到同一场景的 v5 内置课程；未知场景需教师手工重建绑定' }], migrated: false }
  const legacySteps = Array.isArray(legacy.steps) ? legacy.steps as Array<Record<string, unknown>> : []
  const steps = boundLesson.steps.map((step, index) => {
    const old = legacySteps.find((item) => item.id === step.id) ?? legacySteps[index]
    if (!old) return step
    const text = (key: string, fallback: string) => typeof old[key] === 'string' && (old[key] as string).trim() ? old[key] as string : fallback
    return { ...step, title: text('title', step.title), teacherPrompt: text('teacherPrompt', step.teacherPrompt), studentPrompt: text('studentPrompt', step.studentPrompt), claim: text('claim', step.claim), evidence: text('evidence', step.evidence), reasoning: text('reasoning', step.reasoning), conclusion: text('conclusion', step.conclusion), expectedObservation: text('expectedObservation', step.expectedObservation) }
  })
  const migrated = { ...boundLesson, id: `${String(legacy.id ?? boundLesson.id)}-migrated-v5`, version: '5.0.0-migrated.1', title: typeof legacy.title === 'string' ? legacy.title : boundLesson.title, gradeChapter: typeof legacy.gradeChapter === 'string' ? legacy.gradeChapter : boundLesson.gradeChapter, learningObjectives: Array.isArray(legacy.learningObjectives) ? legacy.learningObjectives : boundLesson.learningObjectives, prerequisites: Array.isArray(legacy.prerequisites) ? legacy.prerequisites : boundLesson.prerequisites, steps, stepIds: steps.map((step) => step.id), contentOrigin: 'teacher-draft' as const, reviewStatus: 'pending-review' as const, reviewer: null, reviewedAt: null, reviewedVersion: null, sourceNotes: [...boundLesson.sourceNotes, '由 v4 草稿安全迁移：保留文字，判定 rubric、时长、迁移题和绑定采用 v5 当前课程数据。'] }
  const result = ReasoningLessonSchema.safeParse(migrated)
  return result.success ? { lesson: result.data, diagnostics: [], migrated: true } : { diagnostics: result.error.issues.map((issue) => ({ field: issue.path.join('.') || '(root)', message: issue.message })), migrated: false }
}
