import { describe, expect, it } from 'vitest'
import { readTeachingExecutionMode, teachingExecutionModeKey, writeTeachingExecutionMode } from './executionMode'

describe('persisted teaching execution mode', () => {
  it('defaults to AI and restores an explicit offline preference', () => {
    const storage = new Map<string, string>()
    const adapter = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value) },
    }
    expect(readTeachingExecutionMode(adapter)).toBe('ai')
    expect(writeTeachingExecutionMode('offline', adapter)).toBe(true)
    expect(storage.get(teachingExecutionModeKey)).toBe('offline')
    expect(readTeachingExecutionMode(adapter)).toBe('offline')
    expect(writeTeachingExecutionMode('ai', adapter)).toBe(true)
    expect(readTeachingExecutionMode(adapter)).toBe('ai')
  })

  it('treats unknown persisted values as AI rather than falsely claiming offline or a model', () => {
    expect(readTeachingExecutionMode({ getItem: () => 'flash' })).toBe('ai')
  })

  it('falls back to AI when reading from storage throws', () => {
    const adapter = {
      getItem: (): string | null => { throw new Error('read blocked') },
    }
    expect(readTeachingExecutionMode(adapter)).toBe('ai')
  })

  it('returns false when writing to storage throws', () => {
    const adapter = {
      setItem: (): void => { throw new Error('write blocked') },
    }
    expect(writeTeachingExecutionMode('offline', adapter)).toBe(false)
  })
})
