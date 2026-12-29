import { ExperimentRuntimeContext } from './experimentRuntime'
import type { ReactionPlaybackRuntime } from '../agent/runtime'
import { useLayoutEffect, useRef, useState, Suspense } from 'react'
import { experiments } from './registry'
import type { SceneExperimentClip } from '../../scene/core'
import { experimentCheckpointRevision, isSavableExperiment, type CheckpointProps } from './experimentCheckpoint'

export type Experiment = keyof typeof experiments

interface Props {
  runtime?: ReactionPlaybackRuntime
  runtimeScopeId?: string
  initial?: Experiment
  checkpoint?: SceneExperimentClip
  onSave?: (clip: SceneExperimentClip) => void
}

// Inside Suspense so the panel is laid out before scrolling, even on first lazy load.
function ExperimentAnchor() {
  const anchor = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    anchor.current?.scrollIntoView?.({ block: 'start', inline: 'nearest' })
  }, [])
  return <div ref={anchor} className="rx-experiment-anchor" aria-hidden="true" />
}

export default function ExpansionWorkbench({ initial = 'electrolytes', checkpoint, onSave, runtime, runtimeScopeId }: Props) {
  const manual = useRef(false)
  const [active, setActive] = useState<Experiment>(initial)
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const keyword = query.trim().normalize('NFKC').toLocaleLowerCase('zh-CN')
  const matching = (Object.keys(experiments) as Experiment[]).filter((id) =>
    experiments[id].title.normalize('NFKC').toLocaleLowerCase('zh-CN').includes(keyword))
  const [title, setTitle] = useState(checkpoint?.title ?? experiments[initial].title)
  const experiment = experiments[active]
  const Workbench = experiment.Workbench
  const prior = checkpoint?.modelId === active ? checkpoint : undefined
  const save: CheckpointProps['onSave'] = onSave && isSavableExperiment(active) ? (parameters, progress, halfReactions, reading) => {
    onSave({ id: prior?.id ?? crypto.randomUUID(), title: title.trim() || experiment.title,
      modelId: active, modelRevision: experimentCheckpointRevision, parameters, progress,
      ...(reading?{reading}:{}), ...(halfReactions === undefined ? {} : { halfReactions }) })
  } : undefined
  return <section aria-label="反应专题实验">
    <div className="rx-topic-tools">
      <label className="rx-topic-filter">筛选专题 <input type="search" placeholder="搜索实验名称" value={query}
        onChange={(event) => setQuery(event.currentTarget.value)} /></label>
      {!keyword && <button type="button" className="rx-expand-topics" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? '收起列表' : `全部实验 (${matching.length})`}
      </button>}
    </div>
    <div className="rx-actions" role="group" aria-label="选择实验" data-compact={!expanded && !keyword}>
      {matching.map((id) => <button type="button" key={id}
        aria-pressed={id === active} onClick={() => {
          if (id === active) return
          setActive(id)
          setTitle(checkpoint?.modelId === id ? checkpoint.title : experiments[id].title)
        }}>{experiments[id].title}</button>)}
    </div>
    {matching.length === 0 && <p role="status">没有匹配的专题。</p>}
    {save && <div className="rx-actions">
      <label>课件实验名称 <input maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
    </div>}
    {!(runtime && prior) && <p className="rx-review-status">专题教学内容待教师审核。</p>}
    <ExperimentRuntimeContext.Provider value={runtime && runtimeScopeId && prior ? { runtime, scope: runtimeScopeId, clip: prior, manual } : null}>
    <div style={{ display: 'contents' }} onChangeCapture={() => { manual.current = true }} onClickCapture={() => { manual.current = true }}>
    <Suspense fallback={<p role="status">正在载入本地实验…</p>}>
      {runtime && runtimeScopeId && prior && <ExperimentAnchor key={prior.id} />}
      <Workbench key={active} checkpoint={prior} onSave={save} />
    </Suspense>
    </div>
    </ExperimentRuntimeContext.Provider>
  </section>
}
