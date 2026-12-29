export interface TimelineSnapshot {
  progress: number
  playing: boolean
  speed: number
}

export interface AnimationClock {
  request(handler: (timestamp: number) => void): number
  cancel(handle: number): void
}

const clock: AnimationClock = {
  request: (handler) => requestAnimationFrame(handler),
  cancel: (handle) => cancelAnimationFrame(handle),
}

function clamp(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

export class SimulationTimeline {
  private state: Readonly<TimelineSnapshot> = { progress: 0, playing: false, speed: 1 }
  private listeners = new Set<(state: Readonly<TimelineSnapshot>) => void>()
  private lastTime?: number
  private pending?: number

  constructor(private readonly durationMs = 14_000, private readonly frames: AnimationClock = clock) {
    if (!Number.isFinite(durationMs) || durationMs <= 0) throw new RangeError('播放时长必须为有限正数。')
  }

  get snapshot() {
    return this.state
  }

  subscribe(listener: (state: Readonly<TimelineSnapshot>) => void) {
    this.listeners.add(listener)
    listener(this.state)
    return () => { this.listeners.delete(listener) }
  }

  private update(update: Partial<TimelineSnapshot>) {
    this.state = { ...this.state, ...update }
    for (const listener of this.listeners) listener(this.state)
  }

  private frame = (timestamp: number) => {
    this.pending = undefined
    if (!this.state.playing) return
    const delta = this.lastTime === undefined ? 0 : Math.max(0, timestamp - this.lastTime)
    this.lastTime = timestamp
    const progress = clamp(this.state.progress + delta * this.state.speed / this.durationMs)
    this.update({ progress, playing: progress < 1 })
    if (this.state.playing && this.pending === undefined) this.pending = this.frames.request(this.frame)
  }

  play() {
    if (this.state.playing) return
    this.lastTime = undefined
    this.update({ progress: this.state.progress === 1 ? 0 : this.state.progress, playing: true })
    if (this.state.playing && this.pending === undefined) this.pending = this.frames.request(this.frame)
  }

  pause() {
    if (this.pending !== undefined) this.frames.cancel(this.pending)
    this.pending = undefined
    this.lastTime = undefined
    if (this.state.playing) this.update({ playing: false })
  }

  seek(position: number) {
    this.lastTime = undefined
    if (clamp(position) === 1) this.pause()
    this.update({ progress: clamp(position) })
  }

  reset() {
    this.pause()
    this.seek(0)
  }

  setSpeed(speed: number) {
    if (!Number.isFinite(speed) || speed < .25 || speed > 4) throw new RangeError('播放速度范围为 0.25–4 倍。')
    this.lastTime = undefined
    this.update({ speed })
  }

  dispose() {
    this.listeners.clear()
    this.pause()
  }
}
