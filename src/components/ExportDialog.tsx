import { useMemo, useRef, useState } from 'react'
import { Download, Image, Video, Package, X, AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react'
import type { MoleculeStageHandle } from './MoleculeStage'
import type { ExportPreset, LessonTemplate } from '../schema/lessonSchema'
import { composePng, createMaterialZip, downloadBlob, supportsWebM, validateExportPreset } from '../export/exportUtils'

interface ExportDialogProps {
  template: LessonTemplate
  stage: MoleculeStageHandle | null
  currentTitle: string
  currentNarration: string
  onClose: () => void
  onGoToStep: (index: number) => void
}

type ExportMode = 'png' | 'webm' | 'package'

const defaultPreset: ExportPreset = { aspectRatio: '16:9', width: 1920, height: 1080, background: 'white', fps: 15, format: 'png', includeText: true, loop: false }

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms)
    signal.addEventListener('abort', () => { window.clearTimeout(timer); reject(new DOMException('已取消', 'AbortError')) }, { once: true })
  })
}

export function ExportDialog({ template, stage, currentTitle, currentNarration, onClose, onGoToStep }: ExportDialogProps) {
  const [mode, setMode] = useState<ExportMode>('png')
  const [preset, setPreset] = useState(defaultPreset)
  const [status, setStatus] = useState<'idle' | 'working' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState('')
  const [progress, setProgress] = useState(0)
  const abortRef = useRef<AbortController | null>(null)
  const webmAvailable = useMemo(() => supportsWebM(), [])
  const parsed = validateExportPreset({ ...preset, format: mode === 'webm' ? 'webm' : 'png' })

  const getFrame = async (title = currentTitle, narration = currentNarration) => {
    const uri = stage?.getPngDataUrl()
    if (!uri) throw new Error('3D 舞台尚未准备好，请等待模型显示后重试。')
    return composePng(uri, { ...preset, format: 'png' }, title, narration)
  }

  const renderLessonVideo = async (controller: AbortController): Promise<{ video: Blob; frames: Uint8Array[] }> => {
    const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720
    const context = canvas.getContext('2d'); if (!context) throw new Error('无法创建视频画布。')
    const stream = canvas.captureStream(preset.fps)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 4_000_000 })
    const chunks: Blob[] = []; const frames: Uint8Array[] = []
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
    const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve() })
    recorder.start(500)
    const total = template.steps.reduce((sum, item) => sum + item.durationMs, 0)
    let elapsed = 0
    try {
      for (let index = 0; index < template.steps.length; index += 1) {
        const lessonStep = template.steps[index]
        if (!lessonStep) continue
        onGoToStep(index); await wait(520, controller.signal)
        const frame = await getFrame(lessonStep.title, lessonStep.narration)
        frames.push(new Uint8Array(await frame.arrayBuffer()))
        const bitmap = await createImageBitmap(frame)
        const segmentStart = performance.now()
        while (performance.now() - segmentStart < lessonStep.durationMs) {
          context.clearRect(0, 0, canvas.width, canvas.height)
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
          const segmentElapsed = Math.min(lessonStep.durationMs, performance.now() - segmentStart)
          setProgress(Math.round(((elapsed + segmentElapsed) / total) * 100))
          await wait(1000 / preset.fps, controller.signal)
        }
        bitmap.close(); elapsed += lessonStep.durationMs
      }
    } catch (error) {
      if (recorder.state !== 'inactive') recorder.stop()
      await stopped
      throw error
    }
    recorder.stop(); await stopped
    return { video: new Blob(chunks, { type: 'video/webm' }), frames }
  }

  const exportPng = async () => {
    setStatus('working'); setMessage('正在合成 1920×1080 画面…'); setProgress(32)
    try {
      const blob = await getFrame()
      setProgress(100); downloadBlob(blob, `${template.id}_${template.steps.findIndex((item) => item.title === currentTitle) + 1}_1920x1080.png`)
      setStatus('success'); setMessage(`PNG 已导出：${preset.width}×${preset.height}，不含编辑器控件。`)
    } catch (error) { setStatus('error'); setMessage(error instanceof Error ? error.message : '导出失败') }
  }

  const exportWebM = async () => {
    if (!webmAvailable) { setStatus('error'); setMessage('当前浏览器不支持 VP9 WebM 录制。请使用最新版 Chrome/Edge，或先导出关键帧 PNG。'); return }
    const controller = new AbortController(); abortRef.current = controller
    setStatus('working'); setMessage('正在生成完整步骤动画，请保持此页面在前台…'); setProgress(1)
    try {
      const { video } = await renderLessonVideo(controller)
      downloadBlob(video, `${template.id}_完整动画.webm`)
      setProgress(100); setStatus('success'); setMessage('完整 WebM 已导出。视频包含全部步骤与讲解文字。')
    } catch (error) {
      setStatus('error'); setMessage(error instanceof DOMException && error.name === 'AbortError' ? '导出已取消，未保留不完整文件。' : error instanceof Error ? error.message : '视频导出失败')
    } finally { abortRef.current = null }
  }

  const exportPackage = async () => {
    const controller = new AbortController(); abortRef.current = controller
    setStatus('working'); setMessage(webmAvailable ? '正在生成关键步骤与完整动画素材包…' : '正在生成关键步骤素材包…'); setProgress(1)
    try {
      let frames: Uint8Array[] = []
      let animation: Uint8Array | undefined
      if (webmAvailable) {
        const rendered = await renderLessonVideo(controller)
        frames = rendered.frames
        animation = new Uint8Array(await rendered.video.arrayBuffer())
      } else {
        for (let index = 0; index < template.steps.length; index += 1) {
          const lessonStep = template.steps[index]
          if (!lessonStep) continue
          onGoToStep(index); await wait(520, controller.signal)
          frames.push(new Uint8Array(await (await getFrame(lessonStep.title, lessonStep.narration)).arrayBuffer()))
          setProgress(Math.round(((index + 1) / template.steps.length) * 100))
        }
      }
      const zip = createMaterialZip(template, frames, animation)
      downloadBlob(zip, `${template.id}_教学素材包.zip`)
      setProgress(100); setStatus('success'); setMessage(`素材包已导出：${frames.length} 张关键步骤 PNG、讲解与来源、模板摘要${animation ? '及完整 WebM 动画' : '；当前浏览器的动画替代说明'}。`)
    } catch (error) { setStatus('error'); setMessage(error instanceof DOMException && error.name === 'AbortError' ? '导出已取消，未保留不完整文件。' : error instanceof Error ? error.message : '素材包导出失败') }
    finally { abortRef.current = null }
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <header><div><span>EXPORT LESSON</span><h2 id="export-title">导出教学素材</h2></div><button className="icon-button" onClick={onClose} aria-label="关闭导出窗口"><X /></button></header>
        <div className="export-tabs">
          <button className={mode === 'png' ? 'active' : ''} onClick={() => setMode('png')}><Image /> 高清 PNG</button>
          <button className={mode === 'webm' ? 'active' : ''} onClick={() => setMode('webm')}><Video /> 完整动画</button>
          <button className={mode === 'package' ? 'active' : ''} onClick={() => setMode('package')}><Package /> 素材包</button>
        </div>
        <div className="export-content">
          {mode !== 'package' && <>
            <label>分辨率<select value={`${preset.width}x${preset.height}`} onChange={(event) => { const [width, height] = event.target.value.split('x').map(Number); if (width && height) setPreset({ ...preset, width, height }) }}><option value="1920x1080">1920 × 1080（课堂推荐）</option><option value="1280x720">1280 × 720</option><option value="960x540">960 × 540</option></select></label>
            <label>背景<select value={preset.background} onChange={(event) => setPreset({ ...preset, background: event.target.value as ExportPreset['background'] })}><option value="white">白色</option><option value="black">黑色</option><option value="custom">当前自定义色</option>{mode === 'png' && <option value="transparent">透明</option>}</select></label>
            <label className="check-row"><input type="checkbox" checked={preset.includeText} onChange={(event) => setPreset({ ...preset, includeText: event.target.checked })} /> 带步骤标题与讲解文字</label>
            {mode === 'webm' && <div className="capability-note"><AlertCircle size={18} /><span>{webmAvailable ? '浏览器支持 WebM（VP9）。将按真实步骤时长录制，导出时请保持页面在前台。' : '未检测到 WebM（VP9）能力，可改用 PNG 关键帧。MP4 不是浏览器原生稳定能力，本阶段不虚假承诺。'}</span></div>}
          </>}
          {mode === 'package' && <div className="package-list"><b>ZIP 包含</b><span>01 · 1920×1080 封面与全部关键步骤 PNG</span><span>02 · 完整 WebM 动画（浏览器支持时）</span><span>03 · 按步骤整理的中文讲解</span><span>04 · 模型来源、示意边界与版本化模板摘要</span></div>}
          {!parsed.success && <div className="validation-error">{parsed.error.issues[0]?.message}</div>}
          {status !== 'idle' && <div className={`export-status ${status}`}>{status === 'working' ? <LoaderCircle className="spin" /> : status === 'success' ? <CheckCircle2 /> : <AlertCircle />}<div><b>{message}</b>{status === 'working' && <progress max="100" value={progress} />}</div></div>}
        </div>
        <footer>
          {status === 'working' ? <button className="secondary-button" onClick={() => abortRef.current?.abort()}>取消导出</button> : <button className="secondary-button" onClick={onClose}>关闭</button>}
          <button className="primary-button" disabled={status === 'working' || !parsed.success} onClick={mode === 'png' ? exportPng : mode === 'webm' ? exportWebM : exportPackage}><Download size={18} /> {mode === 'png' ? '导出 PNG' : mode === 'webm' ? '开始录制 WebM' : '导出 ZIP'}</button>
        </footer>
      </section>
    </div>
  )
}
