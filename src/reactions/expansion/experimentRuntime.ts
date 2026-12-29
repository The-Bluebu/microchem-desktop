import { createContext, useContext, useLayoutEffect } from 'react'
import type { ReactionPlaybackRuntime } from '../agent/runtime'
import type { SimulationTimeline } from '../simulation/timeline'
import type { SceneExperimentClip } from '../../scene/core'

export const experimentTimelineId = (modelId: string) => 'experiment:' + modelId
export const experimentBinding = (clip: SceneExperimentClip) => JSON.stringify([
  clip.id, clip.modelRevision, clip.progress, Object.entries(clip.parameters).sort(([a], [b]) => a.localeCompare(b)),
])
export const ExperimentRuntimeContext = createContext<{
  runtime: ReactionPlaybackRuntime
  scope: string
  clip: SceneExperimentClip
  manual: { current: boolean }
} | null>(null)

// Use the same clock the teacher sees. Detached snapshots are never live controls.
export function useExperimentTimeline(timeline: SimulationTimeline, enabled = true) {
  const binding = useContext(ExperimentRuntimeContext)
  useLayoutEffect(() => {
    if (!binding) return
    const { runtime, scope, clip, manual } = binding
    return runtime.register(scope, experimentTimelineId(clip.modelId), experimentBinding(clip), {
      manual: () => manual.current,
      snapshot: () => timeline.snapshot,
      control(action) {
        if (action === 'pause') timeline.pause()
        else if (action === 'resume' || action === 'play') {
          if (manual.current) throw new Error('教师已接管实验，请先保留当前设置。')
          if (!enabled) throw new Error('当前实验条件或课堂预测阶段未开放播放。')
          if (action === 'resume' && timeline.snapshot.progress === 1) throw new Error('已到终点，请从头播放。')
          timeline.play()
        } else throw new Error('此操作不能直接控制实验时间轴。')
        return timeline.snapshot
      },
    })
  }, [binding, enabled, timeline])
}
