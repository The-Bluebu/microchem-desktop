import { describe, expect, it } from 'vitest'
import { SimulationTimeline, type AnimationClock } from './timeline'

function fakeClock() {
  let id = 0
  const queued = new Map<number, (time: number) => void>()
  const clock: AnimationClock = {
    request: (handler) => { queued.set(++id, handler); return id },
    cancel: (handle) => { queued.delete(handle) },
  }
  return { clock, fire(time: number) { for (const [key, handler] of [...queued]) { queued.delete(key); handler(time) } } }
}

describe('continuous playback clock', () => {
  it('uses elapsed time, pauses, seeks, and ends without frame-rate dependence', () => {
    const fake = fakeClock()
    const timeline = new SimulationTimeline(4_000, fake.clock)
    timeline.play()
    fake.fire(17)
    fake.fire(1017)
    expect(timeline.snapshot.progress).toBe(.25)
    timeline.pause()
    fake.fire(1700)
    expect(timeline.snapshot.progress).toBe(.25)
    timeline.seek(.5)
    timeline.setSpeed(2)
    timeline.play()
    fake.fire(2000)
    fake.fire(2500)
    expect(timeline.snapshot.progress).toBe(.75)
    fake.fire(3000)
    expect(timeline.snapshot).toEqual({ progress: 1, playing: false, speed: 2 })
    timeline.reset()
    expect(timeline.snapshot.progress).toBe(0)
  })
})
