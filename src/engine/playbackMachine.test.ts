import { describe, expect, it } from 'vitest'
import { templates } from '../data/templates'
import { initialPlaybackState, playbackReducer, resolveTime, templateDuration } from './playbackMachine'

const flagship = templates.find((item) => item.id === 'vsepr-comparison')!

describe('deterministic playback machine', () => {
  it('plays, pauses, resumes and completes deterministically', () => {
    let state = playbackReducer(initialPlaybackState, { type: 'PLAY' })
    expect(state.status).toBe('playing')
    state = playbackReducer(state, { type: 'TICK', deltaMs: 1000, template: flagship })
    state = playbackReducer(state, { type: 'PAUSE' })
    expect(state).toMatchObject({ status: 'paused', totalElapsedMs: 1000 })
    state = playbackReducer(state, { type: 'PLAY' })
    state = playbackReducer(state, { type: 'TICK', deltaMs: templateDuration(flagship), template: flagship })
    expect(state.status).toBe('completed')
  })

  it('resolves arbitrary timeline positions to the same scene step', () => {
    const firstDuration = flagship.steps[0]!.durationMs
    expect(resolveTime(flagship, firstDuration + 250)).toEqual({ stepIndex: 1, elapsedInStepMs: 250, totalElapsedMs: firstDuration + 250 })
  })

  it('cancels prior runs and clamps 20 rapid next/previous operations', () => {
    let state = initialPlaybackState
    for (let index = 0; index < 20; index += 1) state = playbackReducer(state, { type: 'NEXT', template: flagship })
    expect(state.stepIndex).toBe(flagship.steps.length - 1)
    expect(state.runId).toBe(20)
    for (let index = 0; index < 20; index += 1) state = playbackReducer(state, { type: 'PREVIOUS', template: flagship })
    expect(state.stepIndex).toBe(0)
    expect(state.runId).toBe(40)
  })
})
