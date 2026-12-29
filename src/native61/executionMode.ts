export type TeachingExecutionMode = 'ai' | 'offline'
export const teachingExecutionModeKey = 'microchem:teaching-execution-mode:v1'

export function readTeachingExecutionMode(storage: Pick<Storage, 'getItem'> = localStorage): TeachingExecutionMode {
  try { return storage.getItem(teachingExecutionModeKey) === 'offline' ? 'offline' : 'ai' }
  catch { return 'ai' }
}

export function writeTeachingExecutionMode(mode: TeachingExecutionMode, storage: Pick<Storage, 'setItem'> = localStorage): boolean {
  try { storage.setItem(teachingExecutionModeKey, mode); return true }
  catch { return false }
}
