import { supportsWebM } from '../../export/exportUtils'

interface Channel {
  frame: () => HTMLCanvasElement | null | undefined
  caption: string
  source: string
}

export function webmAvailable() {
  return supportsWebM() && typeof HTMLCanvasElement.prototype.captureStream === 'function'
}

export function startSceneRecording(channels: Channel[], done: (blob?: Blob, error?: string) => void) {
  if (!webmAvailable()) throw new Error('当前设备不支持 WebM VP9 录制。')
  if (!channels.length) throw new Error('请先打开一个三维视图。')

  const canvas = document.createElement('canvas')
  canvas.width = 1280
  canvas.height = 720
  const context = canvas.getContext('2d')
  if (!context) throw new Error('无法初始化录制画布。')
  const stream = canvas.captureStream(20)
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 3_000_000 })
  } catch {
    stream.getTracks().forEach((track) => track.stop())
    throw new Error('WebM 编码器无法启动。')
  }

  const chunks: Blob[] = []
  let frameId = 0
  let timerId = 0
  let finishTimerId: number | undefined
  let include = true
  let failed = false

  function stopRecorder() {
    if (recorder.state !== 'inactive') recorder.stop()
  }

  function stop(exportVideo = true) {
    if (!exportVideo) include = false
    if (recorder.state === 'inactive') return
    if (!exportVideo || chunks.length > 0) {
      stopRecorder()
      return
    }

    // Chromium reports "recording" during encoder startup. An immediate stop
    // before the first encoded data can discard every frame.
    finishTimerId ??= window.setTimeout(stopRecorder, 5_000)
  }

  function cleanup() {
    window.cancelAnimationFrame(frameId)
    window.clearTimeout(timerId)
    window.clearTimeout(finishTimerId)
    stream.getTracks().forEach((track) => track.stop())
  }

  function draw() {
    if (!context || recorder.state === 'inactive') return
    context.fillStyle = '#eaf1f1'
    context.fillRect(0, 0, canvas.width, canvas.height)
    const panel = canvas.width / channels.length
    channels.forEach((channel, index) => {
      const offset = panel * index
      const source = channel.frame()
      if (source?.width && source.height) {
        const ratio = Math.min((panel - 30) / source.width, 590 / source.height)
        context.drawImage(source, offset + (panel - source.width * ratio) / 2,
          (600 - source.height * ratio) / 2, source.width * ratio, source.height * ratio)
      }
      context.fillStyle = '#183236'
      context.font = 'bold 26px Microsoft YaHei, sans-serif'
      context.fillText(channel.caption, offset + 18, 640, panel - 36)
      context.font = '16px Microsoft YaHei, sans-serif'
      context.fillText(channel.source, offset + 18, 675, panel - 36)
    })
    frameId = window.requestAnimationFrame(draw)
  }

  recorder.ondataavailable = (event) => {
    if (!event.data.size) return
    chunks.push(event.data)
    if (finishTimerId !== undefined) stopRecorder()
  }
  recorder.onerror = () => {
    failed = true
    cleanup()
    done(undefined, 'WebM 录制中断。')
  }
  recorder.onstop = () => {
    cleanup()
    if (failed || !include) return
    if (chunks.length) done(new Blob(chunks, { type: 'video/webm' }))
    else done(undefined, '没有录制到画面。')
  }
  try { recorder.start(500) }
  catch {
    cleanup()
    throw new Error('WebM 录制无法启动。')
  }
  draw()
  timerId = window.setTimeout(stop, 90_000)
  return { stop }
}
