import type { TimelineSnapshot } from '../simulation/timeline'

export type ReactionControlAction = 'play' | 'pause' | 'resume' | 'replay' | 'step' | 'seek' | 'set_speed'

export interface ReactionRuntimeSnapshot extends Readonly<TimelineSnapshot> {
  reactionId: string
  scopeId: string
  mounted: boolean
  manual?: boolean
}

export interface ReactionRuntimeController {
  manual?(): boolean
  snapshot(): Readonly<TimelineSnapshot>
  control(action: ReactionControlAction, value?: number): Readonly<TimelineSnapshot>
}

interface Registration { controller: ReactionRuntimeController; token: symbol }

/** Renderer-local bridge to the mounted native ReactionPlayer timeline. */
export class ReactionPlaybackRuntime {
  private readonly controllers = new Map<string, Registration>()
  private readonly snapshots = new Map<string, Readonly<TimelineSnapshot>>()
  private readonly waiters = new Map<string, Set<() => void>>()

  private key(scopeId: string, reactionId: string, clipId = '') { return `${scopeId}\u0000${reactionId}\u0000${clipId}` }

  register(scopeId: string, reactionId: string, controller: ReactionRuntimeController): () => void
  register(scopeId: string, reactionId: string, clipId: string, controller: ReactionRuntimeController): () => void
  register(scopeId: string, reactionId: string, clipOrController: string | ReactionRuntimeController, maybeController?: ReactionRuntimeController) {
    const clipId = typeof clipOrController === 'string' ? clipOrController : ''
    const controller = typeof clipOrController === 'string' ? maybeController! : clipOrController
    const key = this.key(scopeId, reactionId, clipId)
    const token = Symbol(key)
    this.controllers.set(key, { controller, token })
    this.remember(key, controller.snapshot())
    for (const resolve of this.waiters.get(key) ?? []) resolve()
    this.waiters.delete(key)
    return () => {
      const current = this.controllers.get(key)
      if (current?.token === token) {
        this.remember(key, current.controller.snapshot())
        this.controllers.delete(key)
      }
    }
  }

  status(scopeId: string, reactionId: string, clipId = ''): ReactionRuntimeSnapshot | undefined {
    const key = this.key(scopeId, reactionId, clipId)
    const exactRegistration = this.controllers.get(key)
    const registration = exactRegistration ?? (clipId ? this.controllers.get(this.key(scopeId, reactionId)) : undefined)
    const snapshot = registration?.controller.snapshot() ?? this.snapshots.get(key) ?? (clipId ? this.snapshots.get(this.key(scopeId, reactionId)) : undefined)
    return snapshot ? { scopeId, reactionId, ...snapshot, ...(registration?.controller.manual ? { manual: registration.controller.manual() } : {}), mounted: Boolean(registration) } : undefined
  }

  async control(
    scopeId: string,
    reactionId: string,
    clipId: string,
    action: ReactionControlAction,
    value: number | undefined,
    signal: AbortSignal,
    timeoutMs = 4_000,
  ): Promise<ReactionRuntimeSnapshot> {
    const key = this.key(scopeId, reactionId, clipId)
    const deadline = Date.now() + timeoutMs
    let registration = this.controllers.get(key) ?? (clipId ? this.controllers.get(this.key(scopeId, reactionId)) : undefined)
    while (!registration) {
      if (signal.aborted) throw new DOMException('任务已取消。', 'AbortError')
      const remaining = deadline - Date.now()
      if (remaining <= 0) throw new Error('原生反应播放器尚未就绪；没有报告或伪造播放状态。')
      await new Promise<void>((resolve, reject) => {
        const entries = this.waiters.get(key) ?? new Set<() => void>()
        const onReady = () => { cleanup(); resolve() }
        const onAbort = () => { cleanup(); reject(new DOMException('任务已取消。', 'AbortError')) }
        const timer = setTimeout(() => { cleanup(); resolve() }, Math.min(remaining, 100))
        const cleanup = () => {
          clearTimeout(timer)
          entries.delete(onReady)
          if (entries.size === 0 && this.waiters.get(key) === entries) this.waiters.delete(key)
          signal.removeEventListener('abort', onAbort)
        }
        entries.add(onReady)
        this.waiters.set(key, entries)
        signal.addEventListener('abort', onAbort, { once: true })
      })
      registration = this.controllers.get(key) ?? (clipId ? this.controllers.get(this.key(scopeId, reactionId)) : undefined)
    }
    if (signal.aborted) throw new DOMException('任务已取消。', 'AbortError')
    const snapshot = registration.controller.control(action, value)
    this.remember(key, snapshot)
    return { scopeId, reactionId, ...snapshot, ...(registration.controller.manual ? { manual: registration.controller.manual() } : {}), mounted: true }
  }

  private remember(key: string, snapshot: Readonly<TimelineSnapshot>) {
    this.snapshots.delete(key)
    this.snapshots.set(key, { ...snapshot })
    while (this.snapshots.size > 128) this.snapshots.delete(this.snapshots.keys().next().value!)
  }
}

export const sharedReactionPlaybackRuntime = new ReactionPlaybackRuntime()

export function reactionRuntimeScope(projectId: string, scopeId: string) {
  return `${projectId}:${scopeId}`
}

