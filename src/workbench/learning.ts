import { assessStructuredAnswer, type AssessmentResult } from './rules'
import type { AssessmentRubric, ReasoningLesson, StructuredAnswer } from './schema'

export const LEARNING_PROGRESS_KEY = 'microchem:stage5:learning-progress:v1'
export interface AttemptRecord {
  answer: StructuredAnswer; explanation: string; result: AssessmentResult; hintLevel: number;
  answerRevealed: boolean; completedWithAnswer: boolean; submittedAt: string;
}
export interface LessonProgress {
  lessonId: string; scenarioId: string; currentStep: number; steps: Record<string, AttemptRecord>;
  transfer?: AttemptRecord; completedAt?: string;
}

export function emptyProgress(lesson: ReasoningLesson): LessonProgress { return { lessonId: lesson.id, scenarioId: lesson.scenarioId, currentStep: 0, steps: {} } }
const verdicts = new Set(['correct', 'partial', 'incorrect', 'out-of-scope'])
const errorCategories = new Set(['observation', 'model-selection', 'rule-application', 'conclusion'])
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function normalizeAttempt(value: unknown): AttemptRecord | undefined {
  if (!isRecord(value) || !isRecord(value.result) || !verdicts.has(value.result.verdict as string) || !errorCategories.has(value.result.errorCategory as string)) return undefined
  const answer = isRecord(value.answer) ? Object.fromEntries(Object.entries(value.answer).filter(([, item]) => typeof item === 'string' || Array.isArray(item) && item.every((entry) => typeof entry === 'string'))) as StructuredAnswer : {}
  return {
    answer,
    explanation: typeof value.explanation === 'string' ? value.explanation : '',
    result: {
      verdict: value.result.verdict as AssessmentResult['verdict'],
      score: typeof value.result.score === 'number' && Number.isFinite(value.result.score) ? value.result.score : 0,
      errorCategory: value.result.errorCategory as AssessmentResult['errorCategory'],
      misconceptionId: typeof value.result.misconceptionId === 'string' ? value.result.misconceptionId : 'legacy-progress',
      feedback: typeof value.result.feedback === 'string' ? value.result.feedback : '已恢复旧版学习记录。',
    },
    hintLevel: typeof value.hintLevel === 'number' && Number.isFinite(value.hintLevel) ? Math.max(0, Math.min(3, Math.trunc(value.hintLevel))) : 0,
    answerRevealed: value.answerRevealed === true,
    completedWithAnswer: value.completedWithAnswer === true || value.answerRevealed === true,
    submittedAt: typeof value.submittedAt === 'string' ? value.submittedAt : new Date(0).toISOString(),
  }
}

function normalizeProgress(lesson: ReasoningLesson, value: unknown): LessonProgress {
  if (!isRecord(value) || value.lessonId !== lesson.id || value.scenarioId !== lesson.scenarioId) return emptyProgress(lesson)
  const validStepIds = new Set(lesson.steps.map((step) => step.id)); const steps: Record<string, AttemptRecord> = {}
  if (isRecord(value.steps)) for (const [stepId, attempt] of Object.entries(value.steps)) { const normalized = normalizeAttempt(attempt); if (validStepIds.has(stepId) && normalized) steps[stepId] = normalized }
  const transfer = normalizeAttempt(value.transfer)
  const currentStep = typeof value.currentStep === 'number' && Number.isInteger(value.currentStep) ? Math.max(0, Math.min(lesson.steps.length - 1, value.currentStep)) : 0
  return { lessonId: lesson.id, scenarioId: lesson.scenarioId, currentStep, steps, ...(transfer ? { transfer } : {}), ...(typeof value.completedAt === 'string' ? { completedAt: value.completedAt } : {}) }
}

export function loadAllProgress(): Record<string, unknown> {
  try { const parsed: unknown = JSON.parse(localStorage.getItem(LEARNING_PROGRESS_KEY) ?? '{}'); return isRecord(parsed) ? parsed : {} } catch { return {} }
}
export function loadProgress(lesson: ReasoningLesson): LessonProgress {
  const all = loadAllProgress(); const normalized = normalizeProgress(lesson, all[lesson.id])
  if (JSON.stringify(all[lesson.id]) !== JSON.stringify(normalized)) { all[lesson.id] = normalized; localStorage.setItem(LEARNING_PROGRESS_KEY, JSON.stringify(all)) }
  return normalized
}
export function saveProgress(progress: LessonProgress): void {
  const all = loadAllProgress(); all[progress.lessonId] = progress; localStorage.setItem(LEARNING_PROGRESS_KEY, JSON.stringify(all))
}
export function submitAssessment(rubric: AssessmentRubric, answer: StructuredAnswer, explanation: string, hintLevel: number): AttemptRecord {
  return { answer, explanation: explanation.trim(), result: assessStructuredAnswer(rubric, answer), hintLevel, answerRevealed: false, completedWithAnswer: false, submittedAt: new Date().toISOString() }
}
export function revealAssessmentAnswer(record: AttemptRecord | undefined, rubric: AssessmentRubric, hintLevel: number): AttemptRecord {
  const fallback = record ?? submitAssessment(rubric, {}, '', hintLevel)
  return { ...fallback, hintLevel: Math.max(3, hintLevel), answerRevealed: true, completedWithAnswer: true }
}
export function progressSummary(lesson: ReasoningLesson, progress: LessonProgress) {
  const attempts = lesson.steps.map((step) => progress.steps[step.id]).filter(Boolean) as AttemptRecord[]
  const independent = attempts.filter((attempt) => attempt.result.verdict === 'correct' && !attempt.answerRevealed && attempt.hintLevel === 0).length
  const assisted = attempts.filter((attempt) => attempt.answerRevealed || attempt.hintLevel > 0).length
  const errors = attempts.filter((attempt) => attempt.result.verdict !== 'correct').map((attempt) => attempt.result.misconceptionId)
  return { completedSteps: attempts.length, totalSteps: lesson.steps.length, independent, assisted, errors: [...new Set(errors)], transfer: progress.transfer?.result.verdict ?? 'not-submitted' }
}
