import { describe, expect, it } from 'vitest'
import { ReactionPlaybackRuntime } from './runtime'
import { SimulationTimeline } from '../simulation/timeline'

describe('ReactionPlaybackRuntime', () => {
  it('controls and reads the actual timeline snapshot in the project scope', async () => {
    const runtime = new ReactionPlaybackRuntime()
    const timeline = new SimulationTimeline(14_000, { request: () => 1, cancel: () => {} })
    const scope = 'project-a:lineage-a'
    const unregister = runtime.register(scope, 'reaction-a', 'clip-a', {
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
    const seek = await runtime.control(scope, 'reaction-a', 'clip-a', 'seek', .6, new AbortController().signal)
    expect(seek).toMatchObject({ reactionId: 'reaction-a', scopeId: scope, progress: .6, playing: false, speed: 1 })
    await runtime.control(scope, 'reaction-a', 'clip-a', 'set_speed', 1.5, new AbortController().signal)
    await runtime.control(scope, 'reaction-a', 'clip-a', 'play', undefined, new AbortController().signal)
    expect(runtime.status(scope, 'reaction-a', 'clip-a')).toMatchObject({ progress: .6, playing: true, speed: 1.5, mounted: true })
    await runtime.control(scope, 'reaction-a', 'clip-a', 'pause', undefined, new AbortController().signal)
    expect(runtime.status(scope, 'reaction-a', 'clip-a')?.playing).toBe(false)
    expect(runtime.status('project-b:lineage-a', 'reaction-a')).toBeUndefined()
    unregister()
    expect(runtime.status(scope, 'reaction-a', 'clip-a')).toMatchObject({ progress: .6, playing: false, speed: 1.5, mounted: false })
    expect(runtime.status(scope, 'reaction-a', 'clip-b')).toBeUndefined()
    timeline.dispose()
  })

  it('does not fabricate state when the native player is missing or the task is cancelled', async () => {
    const runtime = new ReactionPlaybackRuntime()
    const controller = new AbortController(); controller.abort()
    await expect(runtime.control('scope', 'missing', 'clip-missing', 'play', undefined, controller.signal, 10)).rejects.toThrow(/取消/)
    await expect(runtime.control('scope', 'missing', 'clip-missing', 'play', undefined, new AbortController().signal, 10)).rejects.toThrow(/未就绪/)
  })
})
