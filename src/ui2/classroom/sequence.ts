import type { SceneDocument, SceneExperimentClip, SceneReactionClip, SceneStep } from '../../scene/core'
import { authoredScene } from '../../reactions/data/custom'
import { playableScenes } from '../../reactions/data/playable-scenes'
import { isSavableExperiment, readCheckpoint } from '../../reactions/expansion/experimentCheckpoint'
import type { EvidenceRecord } from '../evidence/types'
import { isLessonStep, resolveStep, sourceToken } from '../lessons/catalog'

// Call only after applied, valid evidence has passed projection. Do not
// project AI titles, instructional prose or inferred reaction conditions.
export function classroomReaction(clip: SceneReactionClip) {
  if (!clip.reactionId.startsWith('rx-net-')) return playableScenes.find(s =>
    s.reaction.id === clip.reactionId && s.reaction.revision === clip.reactionRevision)
  if (clip.reactionRevision !== 1 || !clip.equation) return
  try {
    return authoredScene(clip.equation,'净式计量演示 · 条件未验证',clip.reactionId)
  } catch { return undefined }
}

export type ClassroomFrame =
  | { kind: 'builtin'; token: string }
  | { kind: 'objects'; step: SceneStep }
  | { kind: 'reaction'; clip: SceneReactionClip }
  | { kind: 'experiment'; clip: SceneExperimentClip }

// Only resolve references in the applied document. Never project mutable step
// prose, serialized readings or arbitrary annotations from the lesson editor.
export function classroomSequence(doc: SceneDocument, evidence: EvidenceRecord[], visible: (id: string) => boolean) {
  const frames: ClassroomFrame[] = []
  let skipped = 0
  const has = (id: string, kind: EvidenceRecord['resultKind']) =>
    evidence.some(r => r.resultKind === kind && r.targetId === id && r.projectRef.projectId === doc.id)
  for (const step of doc.steps.filter(isLessonStep)) {
    const start = frames.length
    const { source, reaction, experiment } = resolveStep(doc, step)
    if (step.id.endsWith('.none') && source) {
      frames.push({ kind: 'builtin', token: sourceToken(source.asset, source.index) })
    }
    if (step.id.includes('.clip.')) {
      if (reaction && !experiment && has(reaction.id, 'reaction.playback')) {
        const scene = classroomReaction(reaction)
        if (scene && scene.reaction.revision === reaction.reactionRevision)
          frames.push({ kind: 'reaction', clip: { ...reaction, title: scene.reaction.titleZh } })
      }
      if (experiment && !reaction && isSavableExperiment(experiment.modelId) &&
          (has(experiment.id, 'experiment.run') || has(experiment.id, 'experiment.prepare'))) {
        try {
          readCheckpoint(experiment.modelId, experiment)
          frames.push({ kind: 'experiment', clip: {
            id: experiment.id, title: '原生实验', modelId: experiment.modelId, modelRevision: experiment.modelRevision,
            parameters: experiment.parameters, progress: experiment.progress,
          } })
        } catch { /* Unsupported checkpoint revisions stay in preparation. */ }
      }
    }
    const ids = step.visibleStructureIds
    if ((source || step.id.endsWith('.objects.none')) && ids.length && ids.length === step.viewAssignments.length &&
        ids.every((id, i) => visible(id) && step.viewAssignments[i]?.structureId === id &&
          step.viewAssignments[i]?.viewId === doc.views[i]?.id && has(id, 'structure.reference'))) {
      frames.push({ kind: 'objects', step: {
        id: step.id, title: '结构观察', description: '', origin: step.origin, cameras: [],
        visibleStructureIds: ids, viewAssignments: step.viewAssignments, annotationIds: [],
      } })
    }
    if (start === frames.length || (ids.length && frames.at(-1)?.kind !== 'objects')) skipped++
  }
  return { frames, skipped }
}
