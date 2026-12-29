import { useEffect, useRef, type KeyboardEvent } from 'react'
import { Eye, EyeOff, Presentation, Ruler, X } from 'lucide-react'
import type { SceneMeasurement } from '../../scene/core'
import { classroomProjectionSummary, type P5ClassroomProjection } from './projection'

export function P5ClassroomPreflight({
  projection, dirty, blockedReason, onCancel, onEnter,
}: {
  projection: P5ClassroomProjection
  dirty: boolean
  blockedReason?: string
  onCancel: () => void
  onEnter: () => void
}) {
  const summary = classroomProjectionSummary(projection)
  const dialog = useRef<HTMLElement>(null)
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const primary = dialog.current?.querySelector<HTMLButtonElement>('.ui2-p5-primary')
    primary?.focus()
    return () => previous?.focus()
  }, [])
  const containTab = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); onCancel(); return }
    if (event.key !== 'Tab') return
    const items = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])]
    if (!items.length) { event.preventDefault(); return }
    const first = items[0]!
    const last = items[items.length - 1]!
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }
  return <div className="ui2-p5-preflight-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onCancel() }}>
    <section ref={dialog} className="ui2-p5-preflight" role="dialog" aria-modal="true" aria-labelledby="ui2-p5-preflight-title" aria-describedby="ui2-p5-preflight-description" onKeyDown={containTab}>
      <div className="ui2-p5-preflight-icon"><Presentation size={20} /></div>
      <p className="ui2-p5-kicker">MICROCHEM · 课堂观察</p>
      <h2 id="ui2-p5-preflight-title">准备进入课堂展示</h2>
      <p id="ui2-p5-preflight-description">课堂将使用此刻已应用的科学工作副本快照。展示期间只读，不保存、不调用 AI；退出后回到原来的工作区状态。</p>

      <div className="ui2-p5-preflight-grid">
        <section className="ui2-p5-preflight-include" aria-label="将展示的内容">
          <strong><i />将展示</strong>
          <ul>
            <li>{summary.structures} 个当前工程科学对象 · {summary.views} 个视图</li>
            {summary.reactionClips > 0 && <li>{summary.reactionClips} 段已有反应动画</li>}
            {summary.experimentClips > 0 && <li>{summary.experimentClips} 个已应用实验配置</li>}
            {!!projection.frames.length && <li>{projection.frames.length} 个教学画面 · 使用原版素材和已应用科学对象</li>}
            <li>{summary.measurements} 项已应用且有效的本机测量</li>
            <li>{summary.teaching} 条已确认讲解或标注（按需显示）</li>
          </ul>
          {dirty && <small>当前工作副本有未保存修改。这些已应用内容可供本次展示，但课堂模式不会替你保存。</small>}
        </section>
        <section className="ui2-p5-preflight-exclude" aria-label="不会展示的内容">
          <strong><i />不会展示</strong>
          <ul>
            <li>AI 草稿、待审核内容和后台任务</li>
            <li>工程管理、助手输入与内部执行记录</li>
            {projection.excludedSteps > 0 && <li>{projection.excludedSteps} 步存在无法核对的来源或关联对象</li>}
            {summary.excludedMeasurements > 0 && <li>{summary.excludedMeasurements} 项失效或证据不完整的历史测量值</li>}
            {summary.unpresentedMeasurements > 0 && <li>{summary.unpresentedMeasurements} 项有效测量对应的结构当前不在投影视图中</li>}
            {summary.excludedTeaching > 0 && <li>{summary.excludedTeaching} 条未确认、引用失效或关联结构未展示的讲解</li>}
          </ul>
          {(summary.excludedMeasurements > 0 || summary.unpresentedMeasurements > 0) && <small>失效测量仅保留在工程/审核历史里；未上屏结构的有效测量也会暂不显示，原数据仍保留。</small>}
        </section>
      </div>

      {blockedReason && <p className="ui2-p5-blocked" role="alert">{blockedReason}</p>}
      {!projection.canPresent && <p className="ui2-p5-blocked" role="alert">当前没有可展示的已应用科学内容。先在工作区添加或审核内容，再进入课堂。</p>}
      <footer>
        <span>只读快照 · 不自动应用草稿 · 不自动保存</span>
        <div>
          <button type="button" className="ui2-p5-secondary" onClick={onCancel}>返回工作区</button>
          <button type="button" className="ui2-p5-primary" onClick={onEnter} disabled={Boolean(blockedReason) || !projection.canPresent}>
            <Presentation size={16} />仅展示已确认内容
          </button>
        </div>
      </footer>
    </section>
  </div>
}

export function P5ClassroomControls({
  projection, frameIndex, onFrameChange, showMeasurements, showTeaching, measurementToolOpen, temporaryMeasurements,
  onToggleMeasurements, onToggleTeaching, onToggleMeasurementTool, onExit,
}: {
  projection: P5ClassroomProjection
  frameIndex: number
  onFrameChange: (index: number) => void
  showMeasurements: boolean
  showTeaching: boolean
  measurementToolOpen: boolean
  temporaryMeasurements: SceneMeasurement[]
  onToggleMeasurements: () => void
  onToggleTeaching: () => void
  onToggleMeasurementTool: () => void
  onExit: () => void
}) {
  const frame = projection.frames[frameIndex]
  const objects = !frame || frame.kind === 'objects'
  const inView = (item: {structureId: string}) => !frame || (frame.kind === 'objects' && frame.step.visibleStructureIds.includes(item.structureId))
  const readings = projection.validMeasurements.filter(inView)
  const temporary = temporaryMeasurements.filter(inView)
  return <>
    {objects && showMeasurements && <section className="ui2-p5-readouts" aria-label="课堂测量结果">
      {readings.length ? readings.map(measurement => <article key={measurement.id} data-measurement-id={measurement.id}>
        <small>{measurement.kind === 'angle' ? '键角' : measurement.kind === 'dihedral' ? '二面角' : '距离'} · {measurement.structureTitle}</small>
        <strong>{measurement.value.toFixed(4)}<span>{measurement.unit}</span></strong>
        <small>{measurement.modelNature} · {measurement.method}</small>
      </article>) : !temporary.length ? <p>当前工程没有可投影的有效测量结果。</p> : null}
      {temporary.map(measurement => <article key={measurement.id} data-temporary-measurement-id={measurement.id}>
        <small>本次课堂临时测量 · {measurement.kind === 'angle' ? '键角' : measurement.kind === 'dihedral' ? '二面角' : '距离'} · {projection.structures.find(structure => structure.id === measurement.structureId)?.title ?? '当前结构'}</small>
        <strong>{measurement.value.toFixed(4)}<span>{measurement.unit}</span></strong>
        <small>本机原生科学引擎 · 未写入工程 · {measurement.method}</small>
      </article>)}
    </section>}
    {showTeaching && <section className="ui2-p5-teaching" aria-label="已确认教学内容">
      <header><span>课堂讲解 · 已确认</span><button type="button" onClick={onToggleTeaching} aria-label="隐藏已确认讲解"><X size={16} /></button></header>
      {projection.confirmedTeaching.length ? projection.confirmedTeaching.map(note => <article key={note.id}>
        <strong>{note.title || '课堂讲解'}</strong><p>{note.text}</p>
      </article>) : <p>当前工程没有已确认的教学讲解。</p>}
    </section>}
    <nav className="ui2-p5-controls" aria-label="课堂展示控制">
      <div className="ui2-p5-controls-title"><Presentation size={17} /><span>课堂展示</span><small>{projection.projectTitle}</small></div>
      {frame && <>
        <button disabled={!frameIndex} onClick={() => onFrameChange(frameIndex - 1)}>上一步</button>
        <span aria-live="polite">{frameIndex + 1} / {projection.frames.length}</span>
        <button disabled={frameIndex + 1 >= projection.frames.length} onClick={() => onFrameChange(frameIndex + 1)}>下一步</button>
      </>}
      {objects && <button type="button" aria-pressed={showMeasurements} onClick={onToggleMeasurements} title={showMeasurements ? '隐藏有效测量' : '显示有效测量'}>
        {showMeasurements ? <EyeOff size={16} /> : <Ruler size={16} />}{showMeasurements ? '隐藏测量' : '显示测量'}
      </button>}
      <button type="button" aria-pressed={showTeaching} onClick={onToggleTeaching} title={showTeaching ? '收起已确认讲解' : '显示已确认讲解'}>
        {showTeaching ? <EyeOff size={16} /> : <Eye size={16} />}{showTeaching ? '收起讲解' : '显示讲解'}
      </button>
      {objects && <button type="button" aria-pressed={measurementToolOpen} onClick={onToggleMeasurementTool} title={measurementToolOpen ? '关闭临时测量工具' : '用本机科学引擎进行临时测量'}>
        <Ruler size={16} />{measurementToolOpen ? '收起测量器' : '临时测量'}
      </button>}
      <span className="ui2-p5-control-separator" />
      <button type="button" className="ui2-p5-exit" onClick={onExit}><X size={16} />退出展示 <kbd>Esc</kbd></button>
    </nav>
  </>
}
