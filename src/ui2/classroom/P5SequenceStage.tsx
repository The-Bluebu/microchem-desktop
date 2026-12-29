import { useMemo } from 'react'
import { decodeSceneDocument } from '../../scene/core'
import { classroomReaction } from './sequence'
import { experiments } from '../../reactions/expansion/registry'
import { isSavableExperiment } from '../../reactions/expansion/experimentCheckpoint'
import { ReactionPlayer } from '../../reactions/ui/ReactionPlayer'
import '../../reactions/ui/reaction.css'
import LessonStage from '../lessons/LessonStage'
import type { ClassroomFrame } from './sequence'

// No draft, Agent runtime, file bridge or attachment callback in this subtree.
export default function P5SequenceStage({ frame, text }: { frame: ClassroomFrame; text: string }) {
  const scene = useMemo(() => decodeSceneDocument(text), [text])
  if (frame.kind === 'builtin') return <LessonStage scene={scene} focus={frame.token} projected onSelect={() => {}} />
  if (frame.kind === 'reaction') {
    const flagship = classroomReaction(frame.clip)
    if (flagship) return <div className="rx-workspace"><ReactionPlayer readOnly flagship={flagship}
      clip={frame.clip} onSaveClip={() => { throw new Error('课堂展示不可写入课件') }} /></div>
  }
  if (frame.kind === 'experiment' && isSavableExperiment(frame.clip.modelId)) {
    const { Workbench } = experiments[frame.clip.modelId]
    return <div className="rx-workspace ui2-p5-experiment">
      <Workbench checkpoint={frame.clip} /></div>
  }
  return <p role="alert">原生教学素材不可用，请退出展示核对版本。</p>
}
