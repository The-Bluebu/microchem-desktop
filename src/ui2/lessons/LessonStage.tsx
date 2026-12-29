import { useState, useEffect } from 'react'
import { MoleculeStage } from '../../components/MoleculeStage'
import { ModelCanvas } from '../../workbench/WorkbenchModels'
import { applyAction, initialModelState } from '../../workbench/modelActions'
import type { SceneDocument, SceneStep } from '../../scene/core'
import { getBuiltinStep, sourceToken, isLessonStep, resolveStep } from './catalog'
import './stage.css'

interface Props {
  scene: SceneDocument
  focus: string | null
  projected?: boolean
  onFocusChange?: (selected: string | null) => void
  onSelect: (step: SceneStep | undefined) => void
}

export default function LessonStage({ scene, focus, onSelect, projected, onFocusChange }: Props) {
  const steps = projected ? [] : scene.steps.filter(isLessonStep)
  const [selected, setCurrent] = useState(focus)
  function setSelected(id: string | null) {
    setCurrent(id)
    onFocusChange?.(id)
  }
  const [projection, setProjection] = useState<'perspective' | 'orthographic'>('perspective')
  const [picked, setPicked] = useState<string>()
  const standalone = selected ? getBuiltinStep(selected) : undefined
  const index = steps.findIndex(s => s.id === selected)
  const step = steps[index]
  const source = step ? resolveStep(scene, step).source : standalone
  const a = source?.asset
  const [initialStep] = useState(() => !projected && scene.steps.find(s => s.id === focus))
  useEffect(() => {
    if (initialStep && !resolveStep(scene, initialStep).source) onSelect(initialStep)
    // Activate only the initial step when a fresh preview mounts. A later teacher selection wins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStep])
  const total = standalone ? standalone.asset.steps.length : steps.length
  const current = standalone?.index ?? index
  function choose(n: number) {
    setPicked(undefined)
    if (standalone) setSelected(sourceToken(standalone.asset, n))
    else {
      const next = steps[n]
      setSelected(next?.id ?? null)
      onSelect(next)
    }
  }
  if (!a && !step && !steps.length) return null
  if (!a && !step) return <button className="ls4-launch" onClick={() => choose(0)}>教学步骤 · {steps.length}</button>
  const templateStep = a?.template?.steps[source!.index]
  const style = templateStep?.modelState
  const state = a?.lesson?.steps.slice(0,source!.index + 1).flatMap(item => item.modelActions)
    .reduce((s,action) => applyAction(s,action,a.scenario),initialModelState) ?? initialModelState
  const linked = step && step.visibleStructureIds.length > 0
  return <aside className={'ls4-stage' + (a ? ' ls4-open' : '')} data-clip={step?.id.includes(".clip.")} aria-label="教学场景">
    {projected ? <header><span>{source?.unit.title}</span></header> : <header>
      <button disabled={current <= 0} onClick={() => choose(current - 1)}>上一步</button>
      <span>{current + 1} / {total} {step?.title ?? source?.unit.title}</span>
      <button disabled={current + 1 >= total} onClick={() => choose(current + 1)}>下一步</button>
      {a && linked && <button onClick={() => { setSelected(null); onSelect(step) }}>关联结构</button>}
      <button onClick={() => { setSelected(null); onSelect(undefined) }}>返回画布</button>
    </header>}
    {!a && step && step.id.includes('.clip.') && !['原生实验','反应演示'].includes(step.description) && <p>{step.description}</p>}
    {a && source && <>
      {a.kind !== 'exercise' && <p>{a.title !== (step?.title ?? source.unit.title) && a.title + ' · '}{step?.description ?? source.unit.text}</p>}
      <div className="ls4-model" key={selected}>
        {a.template && templateStep && style && <MoleculeStage template={a.template} step={templateStep}
          style={style.style} showLabels={style.showLabels} showAngles={style.showAngles}
          showLonePairs={style.showLonePairs} background={style.background} dark={false} />}
        {a.scenario && <ModelCanvas scenario={a.scenario} state={picked ? { ...state, selected: [picked] } : state}
          onSelect={setPicked} cellOptions={{ viewMode: 'complete', transparent: false, cutaway: false, projection, onProjection: setProjection }} />}
        {a.kind === 'exercise' && <div className="ls4-exercise"><strong>课堂练习</strong><h2>{step?.description ?? source.unit.text}</h2>
          <p>请同学先独立画出结构并解释判断依据。此处只展示题面，不提交答案或记录成绩。</p></div>}
      </div>
      <footer>内置素材 · {a.version} {a.limits.join(' ')}</footer>
    </>}
  </aside>
}
