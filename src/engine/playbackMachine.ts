import type { LessonTemplate } from '../schema/lessonSchema'

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'completed' | 'error'

export interface PlaybackState {
  status: PlaybackStatus
  stepIndex: number
  elapsedInStepMs: number
  totalElapsedMs: number
  errorMessage: string | null
  runId: number
}

export type PlaybackEvent =
  | { type: 'LOAD' }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'TICK'; deltaMs: number; template: LessonTemplate }
  | { type: 'NEXT'; template: LessonTemplate }
  | { type: 'PREVIOUS'; template: LessonTemplate }
  | { type: 'GOTO'; stepIndex: number; template: LessonTemplate }
  | { type: 'SEEK'; timeMs: number; template: LessonTemplate }
  | { type: 'ERROR'; message: string }

export const initialPlaybackState: PlaybackState = {
  status: 'idle', stepIndex: 0, elapsedInStepMs: 0, totalElapsedMs: 0, errorMessage: null, runId: 0,
}

export function templateDuration(template: LessonTemplate): number {
  return template.steps.reduce((sum, lessonStep) => sum + lessonStep.durationMs, 0)
}

export function timeAtStep(template: LessonTemplate, stepIndex: number): number {
  return template.steps.slice(0, Math.max(0, stepIndex)).reduce((sum, lessonStep) => sum + lessonStep.durationMs, 0)
}

export function resolveTime(template: LessonTemplate, inputMs: number): { stepIndex: number; elapsedInStepMs: number; totalElapsedMs: number } {
  const totalDuration = templateDuration(template)
  const safeTime = Math.max(0, Math.min(inputMs, totalDuration))
  let cursor = 0
  for (let index = 0; index < template.steps.length; index += 1) {
    const lessonStep = template.steps[index]
    if (!lessonStep) continue
    const end = cursor + lessonStep.durationMs
    if (safeTime < end || index === template.steps.length - 1) {
      return { stepIndex: index, elapsedInStepMs: Math.min(lessonStep.durationMs, safeTime - cursor), totalElapsedMs: safeTime }
    }
    cursor = end
  }
  return { stepIndex: template.steps.length - 1, elapsedInStepMs: 0, totalElapsedMs: safeTime }
}

export function playbackReducer(state: PlaybackState, event: PlaybackEvent): PlaybackState {
  switch (event.type) {
    case 'LOAD':
      return { ...initialPlaybackState, runId: state.runId + 1 }
    case 'PLAY':
      if (state.status === 'error') return state
      if (state.status === 'completed') return { ...initialPlaybackState, status: 'playing', runId: state.runId + 1 }
      return { ...state, status: 'playing' }
    case 'PAUSE':
      return state.status === 'playing' ? { ...state, status: 'paused' } : state
    case 'TICK': {
      if (state.status !== 'playing' || event.deltaMs <= 0) return state
      const totalDuration = templateDuration(event.template)
      const nextTime = Math.min(totalDuration, state.totalElapsedMs + event.deltaMs)
      const resolved = resolveTime(event.template, nextTime)
      if (nextTime >= totalDuration) return { ...state, ...resolved, status: 'completed' }
      const enteredNewStep = resolved.stepIndex !== state.stepIndex
      const targetStep = event.template.steps[resolved.stepIndex]
      return { ...state, ...resolved, status: enteredNewStep && targetStep?.pauseOnEnter ? 'paused' : 'playing' }
    }
    case 'NEXT': {
      const target = Math.min(event.template.steps.length - 1, state.stepIndex + 1)
      return { ...state, stepIndex: target, elapsedInStepMs: 0, totalElapsedMs: timeAtStep(event.template, target), status: 'paused', runId: state.runId + 1 }
    }
    case 'PREVIOUS': {
      const target = Math.max(0, state.stepIndex - 1)
      return { ...state, stepIndex: target, elapsedInStepMs: 0, totalElapsedMs: timeAtStep(event.template, target), status: 'paused', runId: state.runId + 1 }
    }
    case 'GOTO': {
      const target = Math.max(0, Math.min(event.stepIndex, event.template.steps.length - 1))
      return { ...state, stepIndex: target, elapsedInStepMs: 0, totalElapsedMs: timeAtStep(event.template, target), status: 'paused', runId: state.runId + 1 }
    }
    case 'SEEK': {
      const resolved = resolveTime(event.template, event.timeMs)
      const complete = resolved.totalElapsedMs >= templateDuration(event.template)
      return { ...state, ...resolved, status: complete ? 'completed' : 'paused', runId: state.runId + 1 }
    }
    case 'ERROR':
      return { ...state, status: 'error', errorMessage: event.message, runId: state.runId + 1 }
    default:
      return state
  }
}
