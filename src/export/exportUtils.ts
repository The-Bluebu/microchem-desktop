import { zipSync, strToU8 } from 'fflate'
import { ExportPresetSchema, type ExportPreset, type LessonTemplate } from '../schema/lessonSchema'

export interface ExportSource {
  getPngDataUrl: () => string | null
}

export function validateExportPreset(preset: ExportPreset) {
  return ExportPresetSchema.safeParse(preset)
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('无法读取 3D 舞台画面，请重试或重置视角。'))
    image.src = src
  })
}

export async function composePng(
  dataUrl: string,
  preset: ExportPreset,
  title: string,
  narration: string,
): Promise<Blob> {
  const parsed = ExportPresetSchema.parse({ ...preset, format: 'png' })
  const canvas = document.createElement('canvas')
  canvas.width = parsed.width
  canvas.height = parsed.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('浏览器无法创建图片画布。')
  if (parsed.background !== 'transparent') {
    const colors = { white: '#ffffff', black: '#101412', custom: parsed.customBackground ?? '#f7faf8' }
    context.fillStyle = colors[parsed.background]
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  const image = await loadImage(dataUrl)
  const textHeight = parsed.includeText ? Math.round(canvas.height * 0.18) : 0
  const availableHeight = canvas.height - textHeight
  const scale = Math.min(canvas.width / image.width, availableHeight / image.height)
  const width = image.width * scale
  const height = image.height * scale
  context.drawImage(image, (canvas.width - width) / 2, (availableHeight - height) / 2, width, height)
  if (parsed.includeText) {
    const dark = parsed.background === 'black'
    context.fillStyle = dark ? '#f7faf8' : '#13221d'
    context.font = `700 ${Math.max(28, Math.round(canvas.height * 0.035))}px "Microsoft YaHei", sans-serif`
    context.fillText(title, Math.round(canvas.width * 0.055), availableHeight + Math.round(textHeight * 0.4))
    context.font = `400 ${Math.max(20, Math.round(canvas.height * 0.024))}px "Microsoft YaHei", sans-serif`
    const clipped = narration.length > 72 ? `${narration.slice(0, 72)}…` : narration
    context.fillText(clipped, Math.round(canvas.width * 0.055), availableHeight + Math.round(textHeight * 0.72))
  }
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error('图片编码失败，请检查浏览器内存后重试。')),
    'image/png',
  ))
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function supportsWebM(): boolean {
  return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
}

export function buildLessonText(template: LessonTemplate): string {
  return [
    template.title,
    '',
    `适用章节：${template.gradeChapter}`,
    `学习目标：${template.learningObjectives.join('；')}`,
    `模型边界：${template.boundaryNote}`,
    '',
    ...template.steps.flatMap((lessonStep, index) => [`${index + 1}. ${lessonStep.title}`, lessonStep.narration, '']),
  ].join('\r\n')
}

export function createMaterialZip(template: LessonTemplate, stepPngs: Uint8Array[], animationWebM?: Uint8Array): Blob {
  const entries: Record<string, Uint8Array> = {
    [`${template.id}_封面_1920x1080.png`]: stepPngs[0] ?? new Uint8Array(),
    [`${template.id}_讲解与来源.txt`]: strToU8(buildLessonText(template)),
    [`${template.id}_模板摘要.json`]: strToU8(JSON.stringify({
      id: template.id,
      title: template.title,
      version: template.version,
      steps: template.steps.map(({ id, title, narration, durationMs }) => ({ id, title, narration, durationMs })),
      boundaryNote: template.boundaryNote,
    }, null, 2)),
  }
  stepPngs.forEach((png, index) => {
    const lessonStep = template.steps[index]
    const safeTitle = (lessonStep?.title ?? `步骤${index + 1}`).replace(/[\\/:*?"<>|]/g, '_')
    entries[`关键步骤/${String(index + 1).padStart(2, '0')}_${safeTitle}.png`] = png
  })
  if (animationWebM) entries[`${template.id}_完整动画.webm`] = animationWebM
  else entries['动画格式说明.txt'] = strToU8('当前浏览器不支持 WebM（VP9）录制。关键步骤 PNG 已完整提供；请在最新版 Chrome 或 Edge 中重新导出动画。')
  const archive = zipSync(entries, { level: 6 })
  return new Blob([archive.buffer as ArrayBuffer], { type: 'application/zip' })
}
