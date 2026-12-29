/**
 * UI.2 P1-A Task lifecycle. A task is execution history, not a draft and not
 * a project. Recovery marks unknown in-flight work as interrupted and never
 * schedules a model/tool call by itself.
 */

export type TaskStatus =
  | 'created' | 'planning' | 'running' | 'waiting_teacher' | 'paused'
  | 'succeeded' | 'partially_completed' | 'failed' | 'cancelled'
  | 'interrupted' | 'handed_off' | 'closed'

export type TaskEvent =
  | 'plan' | 'start' | 'wait' | 'answer' | 'pause' | 'resume'
  | 'succeed' | 'partial' | 'fail' | 'cancel' | 'interrupt' | 'handoff' | 'close'

export interface TaskRecord {
  taskId: string
  projectId: string
  goal: string
  status: TaskStatus
}

export class TaskTransitionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TaskTransitionError'
  }
}

const transitions: Record<TaskStatus, Partial<Record<TaskEvent, TaskStatus>>> = {
  created: { plan: 'planning', cancel: 'cancelled', fail: 'failed' },
  planning: { start: 'running', wait: 'waiting_teacher', fail: 'failed', cancel: 'cancelled' },
  running: {
    wait: 'waiting_teacher', pause: 'paused', succeed: 'succeeded',
    partial: 'partially_completed', fail: 'failed', cancel: 'cancelled', interrupt: 'interrupted',
  },
  waiting_teacher: { answer: 'running', resume: 'running', cancel: 'cancelled', fail: 'failed', handoff: 'handed_off' },
  paused: { resume: 'running', cancel: 'cancelled', fail: 'failed', handoff: 'handed_off' },
  succeeded: { close: 'closed' },
  partially_completed: { resume: 'running', handoff: 'handed_off', cancel: 'cancelled', close: 'closed' },
  failed: { resume: 'running', handoff: 'handed_off', cancel: 'cancelled', close: 'closed' },
  cancelled: { resume: 'running', handoff: 'handed_off', close: 'closed' },
  interrupted: { resume: 'running', handoff: 'handed_off', cancel: 'cancelled', close: 'closed' },
  handed_off: { close: 'closed' },
  closed: {},
}

/** Explicit state changes only. `resume` is always driven by a teacher action. */
export function advanceTask(task: TaskRecord, event: TaskEvent): TaskRecord {
  const next = transitions[task.status][event]
  if (!next) throw new TaskTransitionError(`Task ${task.status} cannot handle event ${event}.`)
  return { ...task, status: next }
}

/**
 * Startup recovery cannot know whether a model/tool request was received, so
 * created/planning/running/waiting/paused tasks become interrupted. It returns
 * no commands to run: opening the app is never an authorization to resume.
 */
export function recoverTasksAfterRestart(tasks: readonly TaskRecord[]): {
  tasks: TaskRecord[]
  interrupted: string[]
  automaticActions: readonly []
} {
  const active = new Set<TaskStatus>(['created', 'planning', 'running', 'waiting_teacher', 'paused'])
  const interrupted: string[] = []
  const recovered = tasks.map((task) => {
    if (!active.has(task.status)) return { ...task }
    interrupted.push(task.taskId)
    return { ...task, status: 'interrupted' as const }
  })
  return { tasks: recovered, interrupted, automaticActions: [] }
}

/** A running task may produce preview items, but only a stopped task opens review. */
export function isReviewOpenForTask(status: TaskStatus): boolean {
  return status === 'succeeded' || status === 'partially_completed' || status === 'cancelled' ||
    status === 'failed' || status === 'interrupted' || status === 'handed_off' || status === 'closed'
}
