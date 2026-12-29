import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Save, Maximize, Download, PanelLeftClose, PanelRightClose, RotateCcw, Play, Pause, SkipBack, SkipForward, Eye, EyeOff, Info, FlaskConical, Moon, Sun, Menu, X } from 'lucide-react'
import type { LessonStep, LessonTemplate } from '../schema/lessonSchema'
import { entityById } from '../data/entities'
import { usePlayback } from '../hooks/usePlayback'
import { downloadBlob } from '../export/exportUtils'
import { MoleculeStage, type MoleculeStageHandle } from './MoleculeStage'
import { ExportDialog } from './ExportDialog'

interface StudioPageProps { template: LessonTemplate; onBack: () => void }

function formatTime(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function StudioPage({ template, onBack }: StudioPageProps) {
  const [working, setWorking] = useState(template)
  const playback = usePlayback(working)
  const lessonStep = working.steps[playback.state.stepIndex] ?? working.steps[0] as LessonStep
  const [modelStyle, setModelStyle] = useState<LessonStep['modelState']['style']>(lessonStep.modelState.style)
  const [showLabels, setShowLabels] = useState(lessonStep.modelState.showLabels)
  const [showAngles, setShowAngles] = useState(lessonStep.modelState.showAngles)
  const [showLonePairs, setShowLonePairs] = useState(lessonStep.modelState.showLonePairs)
  const [background, setBackground] = useState(lessonStep.modelState.background)
  const [isPresentation, setIsPresentation] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [legendOpen, setLegendOpen] = useState(false)
  const stageRef = useRef<MoleculeStageHandle>(null)
  const studioRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setWorking(template)
  }, [template])

  useEffect(() => {
    setModelStyle(lessonStep.modelState.style)
    setShowLabels(lessonStep.modelState.showLabels)
    setShowAngles(lessonStep.modelState.showAngles)
    setShowLonePairs(lessonStep.modelState.showLonePairs)
  }, [lessonStep.id, lessonStep.modelState.showAngles, lessonStep.modelState.showLabels, lessonStep.modelState.showLonePairs, lessonStep.modelState.style])

  useEffect(() => {
    const onFullscreenChange = () => setIsPresentation(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  const exitPresentation = () => {
    setIsPresentation(false)
    if (document.fullscreenElement) void document.exitFullscreen()
  }

  const enterPresentation = () => {
    setBackground('#101412')
    setIsPresentation(true)
    studioRef.current?.requestFullscreen?.().catch(() => undefined)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return
      if (event.code === 'Space') { event.preventDefault(); playback.toggle() }
      if (event.key === 'ArrowLeft') playback.previous()
      if (event.key === 'ArrowRight') playback.next()
      if (event.key.toLowerCase() === 'r') stageRef.current?.resetView()
      if (event.key.toLowerCase() === 'l') setShowLabels((value) => !value)
      if (event.key === 'Escape' && isPresentation) exitPresentation()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isPresentation, playback])

  const updateStep = (patch: Partial<LessonStep>) => {
    setWorking((current) => ({ ...current, steps: current.steps.map((item, index) => index === playback.state.stepIndex ? { ...item, ...patch } : item) }))
  }

  const saveLocalCopy = () => {
    const json = JSON.stringify(working, null, 2)
    localStorage.setItem(`microchem:${working.id}`, json)
    downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), `${working.id}_本地副本.json`)
  }

  const progress = playback.duration ? (playback.state.totalElapsedMs / playback.duration) * 100 : 0
  const entitySummary = useMemo(() => working.entityIds.map((id) => entityById.get(id)).filter(Boolean), [working.entityIds])

  return (
    <div ref={studioRef} className={`studio ${isPresentation ? 'presentation-mode' : ''}`} data-testid="studio-page">
      {!isPresentation && <header className="studio-header">
        <div className="studio-heading">
          <button className="icon-button" onClick={onBack} aria-label="返回模板库"><ArrowLeft /></button>
          <span className="mini-brand"><FlaskConical /> 微观化学</span>
          <i />
          <div><span>{working.category}</span><h1>{working.title}</h1></div>
        </div>
        <div className="studio-actions">
          <button onClick={saveLocalCopy}><Save /> 保存本地副本</button>
          <button onClick={enterPresentation}><Maximize /> 全屏演示</button>
          <button className="export-button" onClick={() => setExportOpen(true)}><Download /> 导出</button>
        </div>
      </header>}

      <div className="studio-workspace">
        {!isPresentation && <aside className={`steps-panel ${leftOpen ? '' : 'collapsed'}`}>
          <header><div><h2>教学步骤</h2></div><button className="icon-button" onClick={() => setLeftOpen(false)} aria-label="收起步骤面板"><PanelLeftClose /></button></header>
          <div className="steps-list">
            {working.steps.map((item, index) => <button key={item.id} className={index === playback.state.stepIndex ? 'active' : index < playback.state.stepIndex ? 'done' : ''} onClick={() => playback.goTo(index)}><span>{index < playback.state.stepIndex ? '✓' : String(index + 1).padStart(2, '0')}</span><div><b>{item.title}</b><small>{Math.round(item.durationMs / 1000)} 秒{item.pauseOnEnter ? ' · 进入时暂停' : ''}</small></div></button>)}
          </div>
          <div className="model-boundary"><Info size={17} /><p><b>模型边界</b>{working.boundaryNote}</p></div>
        </aside>}

        <main className="stage-column">
          {!isPresentation && <div className="stage-toolbar">
            {!leftOpen && <button onClick={() => setLeftOpen(true)}><Menu size={17} /> 步骤</button>}
            <div className="segmented" aria-label="模型显示方式">
              {([['ball-stick', '球棍'], ['stick', '棍状'], ['space-fill', '空间填充']] as const).map(([value, label]) => <button className={modelStyle === value ? 'active' : ''} key={value} onClick={() => setModelStyle(value)}>{label}</button>)}
            </div>
            <button onClick={() => stageRef.current?.resetView()}><RotateCcw size={16} /> 重置视角</button>
            <button onClick={() => setShowLabels((value) => !value)}>{showLabels ? <Eye size={16} /> : <EyeOff size={16} />} 标签</button>
            <button onClick={() => setBackground((value) => value === '#101412' ? '#f7faf8' : '#101412')} aria-label="切换舞台明暗背景">{background === '#101412' ? <Sun size={16} /> : <Moon size={16} />}</button>
            {!rightOpen && <button onClick={() => setRightOpen(true)}>参数</button>}
          </div>}
          <div className="stage-frame">
            <MoleculeStage ref={stageRef} template={working} step={lessonStep} style={modelStyle} showLabels={showLabels} showAngles={showAngles} showLonePairs={showLonePairs} background={background} dark={background === '#101412'} />
            {isPresentation && <>
              <button className="presentation-exit" onClick={exitPresentation} aria-label="退出全屏演示"><X /></button>
              <div className="presentation-copy"><span>第 {playback.state.stepIndex + 1} / {working.steps.length} 步</span><h1>{lessonStep.title}</h1><p>{lessonStep.narration}</p></div>
              <div className="presentation-shortcuts">空格 播放/暂停 | ← → 切换步骤 | R 重置 | L 标签 | Esc 退出</div>
            </>}
          </div>
          <div className="timeline-panel">
            <div className="timeline-copy"><span>第 {playback.state.stepIndex + 1} 步</span><div><h2>{lessonStep.title}</h2><p>{lessonStep.narration}</p></div></div>
            <div className="timeline-controls">
              <button onClick={playback.previous} aria-label="上一步"><SkipBack /></button>
              <button className="play-button" onClick={playback.toggle} aria-label={playback.state.status === 'playing' ? '暂停' : '播放'}>{playback.state.status === 'playing' ? <Pause /> : <Play />}</button>
              <button onClick={playback.next} aria-label="下一步"><SkipForward /></button>
              <span>{formatTime(playback.state.totalElapsedMs)}</span>
              <input type="range" min="0" max={playback.duration} value={playback.state.totalElapsedMs} onChange={(event) => playback.seek(Number(event.target.value))} aria-label="教学时间轴" style={{ '--progress': `${progress}%` } as React.CSSProperties} />
              <span>{formatTime(playback.duration)}</span>
            </div>
          </div>
        </main>

        {!isPresentation && <aside className={`settings-panel ${rightOpen ? '' : 'collapsed'}`}>
          <header><div><h2>当前步骤参数</h2></div><button className="icon-button" onClick={() => setRightOpen(false)} aria-label="收起参数面板"><PanelRightClose /></button></header>
          <div className="settings-scroll">
            <label>步骤标题<input value={lessonStep.title} onChange={(event) => updateStep({ title: event.target.value })} /></label>
            <label>讲解文字<textarea value={lessonStep.narration} onChange={(event) => updateStep({ narration: event.target.value })} rows={5} /><small>{lessonStep.narration.length} 字 · 建议不超过 80 字</small></label>
            <label>步骤时长 <b>{Math.round(lessonStep.durationMs / 1000)} 秒</b><input type="range" min="2000" max="15000" step="500" value={lessonStep.durationMs} onChange={(event) => updateStep({ durationMs: Number(event.target.value) })} /></label>
            <label className="toggle-row"><span><b>进入时暂停</b><small>方便教师补充讲解</small></span><input type="checkbox" checked={lessonStep.pauseOnEnter} onChange={(event) => updateStep({ pauseOnEnter: event.target.checked })} /></label>
            <div className="settings-group"><b>教学图层</b><label className="toggle-row"><span>元素标签</span><input type="checkbox" checked={showLabels} onChange={(event) => setShowLabels(event.target.checked)} /></label><label className="toggle-row"><span>键角标注</span><input type="checkbox" checked={showAngles} onChange={(event) => setShowAngles(event.target.checked)} /></label><label className="toggle-row"><span>孤电子对</span><input type="checkbox" checked={showLonePairs} onChange={(event) => setShowLonePairs(event.target.checked)} /></label></div>
            <div className="background-setting"><b>舞台背景</b><div><button className={background === '#f7faf8' ? 'active' : ''} onClick={() => setBackground('#f7faf8')} style={{ background: '#f7faf8' }} aria-label="浅色背景" /><button className={background === '#101412' ? 'active' : ''} onClick={() => setBackground('#101412')} style={{ background: '#101412' }} aria-label="深色背景" /><input type="color" value={background} onChange={(event) => setBackground(event.target.value)} aria-label="自定义背景颜色" /></div></div>
            <button className="legend-toggle" onClick={() => setLegendOpen((value) => !value)}>CPK 元素配色图例 <span>{legendOpen ? '−' : '+'}</span></button>
            {legendOpen && <div className="cpk-legend">{[['H', '#ffffff'], ['C', '#3d4543'], ['N', '#3050f8'], ['O', '#ff0d0d'], ['F', '#90e050'], ['P', '#ff8000'], ['S', '#ffff30'], ['Cl', '#1ff01f']].map(([symbol, color]) => <span key={symbol}><i style={{ background: color }} />{symbol}</span>)}</div>}
            <div className="entity-sources"><b>结构来源 / 构建说明</b>{entitySummary.map((entity) => entity && <p key={entity.id}><strong>{entity.formula}</strong><span className={entity.sourceKind === 'user' ? 'source-user' : 'source-reviewed'}>{entity.sourceKind === 'user' ? '用户自建 · 待审核' : '内置 · 已审核'}</span>{entity.sourceNote}</p>)}</div>
          </div>
        </aside>}
      </div>
      {exportOpen && <ExportDialog template={working} stage={stageRef.current} currentTitle={lessonStep.title} currentNarration={lessonStep.narration} onClose={() => setExportOpen(false)} onGoToStep={playback.goTo} />}
    </div>
  )
}
