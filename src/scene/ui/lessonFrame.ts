import type { SceneDocument } from '../core'

// WebGL buffers may be discarded after compositing. Read in the same task as render().
export const refreshFrame = new WeakMap<Element, () => void>()

function compose(sources: HTMLCanvasElement[]) {
  const target = document.createElement('canvas')
  target.width = 360
  target.height = 216
  const ctx = target.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#edf4f0'
  ctx.fillRect(0, 0, target.width, target.height)
  ctx.imageSmoothingQuality = 'high'
  const width = target.width / sources.length
  let painted = false
  for (const [i, source] of sources.entries()) {
    try {
      const host = source.closest('.mc-viewer-host')
      if (host) refreshFrame.get(host)?.()
      const scale = Math.min(width / source.width, target.height / source.height)
      const w = source.width * scale, h = source.height * scale
      const x = i * width + (width - w) / 2, y = (target.height - h) / 2
      ctx.drawImage(source, x, y, w, h)
      const pixels = ctx.getImageData(Math.ceil(x)+1, Math.ceil(y)+1, Math.floor(w)-2, Math.floor(h)-2).data
      let low = 765, high = 0
      for (let j = 0; j < pixels.length; j += 16) {
        const value = pixels[j]! + pixels[j+1]! + pixels[j+2]!
        low = Math.min(low, value)
        high = Math.max(high, value)
      }
      painted ||= high - low > 12
    } catch { /* Another visible view may still be usable. */ }
  }
  if (!painted) return
  const jpeg = target.toDataURL('image/jpeg', .84)
  return jpeg.length <= 80000 ? jpeg : target.toDataURL('image/jpeg', .6)
}

export async function lessonFrame(host: HTMLElement | null, scene?: SceneDocument | null) {
  if (!host || !scene) return
  try {
    const visible = Array.from(host.querySelectorAll<HTMLCanvasElement>('canvas')).filter(c =>
      c.width && c.height && c.clientWidth >= 80 && c.clientHeight >= 60 &&
      !c.closest('[hidden],[aria-hidden="true"],dialog') && c.checkVisibility?.({visibilityProperty: true}) !== false)
    for (const selector of ['.rx-player', '.rx-workspace', '.mc-viewer-host', '.crystal-canvas', '.mc-stage']) {
      const group = visible.filter(c => c.closest(selector))
      if (!group.length) continue
      const cover = compose(selector === '.rx-workspace' || selector === '.mc-stage'
        ? group.sort((a,b) => b.clientWidth*b.clientHeight - a.clientWidth*a.clientHeight).slice(0,1)
        : group.slice(0,2))
      if (cover) return cover
    }
    // A reopened animation lesson initially shows its clip list without a mounted player.
    if (scene.reactionClips?.length && (host.querySelector('.rx-drafts') || !scene.structures.length)) {
      const [{recordForClip}, {createSimulationSampler}, {drawSimulation}] = await Promise.all([
        import('../../reactions/ui/ReactionCenter'), import('../../reactions/simulation/model'), import('../../reactions/simulation/drawing'),
      ])
      for (const clip of scene.reactionClips.slice(0,2)) {
        const record = recordForClip(clip)
        if (!record || (!clip.layers.micro && !clip.layers.macro)) continue
        const frame = document.createElement('canvas')
        frame.width = 720
        frame.height = 432
        drawSimulation(frame, record, createSimulationSampler(record,clip.parameters)(clip.progress),
          {...clip.layers, labels:true, contrast:false, reduced:true, zoom:1, panX:0, panY:0})
        const cover = compose([frame])
        if (cover) return cover
      }
    }
  } catch { /* Cover failure must never prevent saving a lesson. */ }
}
