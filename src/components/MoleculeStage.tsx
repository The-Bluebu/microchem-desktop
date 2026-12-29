import {createScopedViewer,releaseViewer} from '../viewerLifetime'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import * as $3Dmol from '3dmol'
import type { GLViewer } from '3dmol'
import { entityById, getStoredEntityStructure } from '../data/entities'
import type { LessonStep, LessonTemplate } from '../schema/lessonSchema'

export interface MoleculeStageHandle {
  resetView: () => void
  getPngDataUrl: () => string | null
  getCanvas: () => HTMLCanvasElement | null
}

interface MoleculeStageProps {
  template: LessonTemplate
  step: LessonStep
  style: LessonStep['modelState']['style']
  showLabels: boolean
  showAngles: boolean
  showLonePairs: boolean
  background: string
  dark?: boolean
}

function shiftXyz(source: string, offsetX: number): string {
  const lines = source.split(/\r?\n/)
  return lines.map((line, index) => {
    if (index < 2 || !line.trim()) return line
    const parts = line.trim().split(/\s+/)
    const x = Number(parts[1])
    if (parts.length < 4 || !Number.isFinite(x)) return line
    return `${parts[0]} ${(x + offsetX).toFixed(4)} ${parts[2]} ${parts[3]}`
  }).join('\n')
}

function offsetsFor(count: number): number[] {
  if (count === 2) return [-2.3, 2.3]
  if (count === 3) return [-3.3, 0, 3.3]
  return [0]
}

export const MoleculeStage = forwardRef<MoleculeStageHandle, MoleculeStageProps>(function MoleculeStage({
  template, step, style, showLabels, showAngles, showLonePairs, background, dark = false,
}, ref) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<GLViewer | null>(null)
  const baseViewRef = useRef<unknown[] | null>(null)
  const loadGeneration = useRef(0)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [message, setMessage] = useState('正在装载本地结构…')

  useImperativeHandle(ref, () => ({
    resetView: () => {
      const viewer = viewerRef.current
      if (!viewer) return
      viewer.zoomTo()
      viewer.render()
      baseViewRef.current = viewer.getView()
    },
    getPngDataUrl: () => viewerRef.current?.pngURI() ?? null,
    getCanvas: () => hostRef.current?.querySelector('canvas') ?? null,
  }), [])

  useEffect(() => {
    if (!hostRef.current) return
    const viewer = createScopedViewer(()=>$3Dmol.createViewer(hostRef.current!, { backgroundColor: '#f7faf8', antialias: true }))
    viewerRef.current = viewer
    const resizeObserver = new ResizeObserver(() => viewer.resize().render())
    resizeObserver.observe(hostRef.current)
    return () => {
      resizeObserver.disconnect()
      releaseViewer(viewer)
      viewerRef.current = null
    }
  }, [])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    const generation = ++loadGeneration.current
    const controller = new AbortController()
    setLoadState('loading')
    setMessage('正在装载本地结构…')
    viewer.clear()
    viewer.removeAllLabels()
    const offsets = offsetsFor(template.entityIds.length)
    Promise.all(template.entityIds.map(async (id, index) => {
      const entity = entityById.get(id)
      if (!entity) throw new Error(`模板引用了不存在的实体：${id}`)
      const stored = getStoredEntityStructure(id)
      if (stored) return { entity, xyz: stored, offset: offsets[index] ?? 0 }
      const response = await fetch(entity.structurePath, { signal: controller.signal })
      if (!response.ok) throw new Error(`${entity.nameZh} 结构文件读取失败（HTTP ${response.status}）`)
      const content = await response.text()
      return { entity, xyz: entity.format === 'xyz' ? shiftXyz(content, offsets[index] ?? 0) : content, offset: offsets[index] ?? 0 }
    })).then((loaded) => {
      if (generation !== loadGeneration.current) return
      loaded.forEach(({ entity, xyz, offset }) => {
        viewer.addModel(xyz, entity.format)
        viewer.addLabel(`${entity.formula} · ${entity.nameZh}`, {
          position: { x: offset, y: 2.15, z: 0 },
          fontColor: '#18312a',
          backgroundColor: '#ffffff',
          backgroundOpacity: 0.82,
          borderColor: '#93a49e',
          borderThickness: 1,
          fontSize: 18,
          inFront: true,
        })
      })
      viewer.zoomTo()
      viewer.render()
      baseViewRef.current = viewer.getView()
      setLoadState('ready')
      setMessage('')
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return
      setLoadState('error')
      setMessage(error instanceof Error ? error.message : '结构装载失败')
    })
    return () => controller.abort()
  }, [template.entityIds, template.id])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || loadState !== 'ready') return
    const styles = {
      'ball-stick': { sphere: { scale: 0.31 }, stick: { radius: 0.14 } },
      stick: { stick: { radius: 0.2 } },
      'space-fill': { sphere: { scale: 0.92 } },
    } as const
    viewer.setStyle({}, styles[style])
    viewer.removeAllLabels()
    const offsets = offsetsFor(template.entityIds.length)
    template.entityIds.forEach((id, index) => {
      const entity = entityById.get(id)
      if (!entity) return
      if (showLabels) {
        viewer.addLabel(`${entity.formula} · ${entity.nameZh}`, {
          position: { x: offsets[index] ?? 0, y: 2.15, z: 0 }, fontColor: dark ? '#ffffff' : '#18312a',
          backgroundColor: dark ? '#17201d' : '#ffffff', backgroundOpacity: 0.86, borderColor: '#93a49e',
          borderThickness: 1, fontSize: 18, inFront: true,
        })
      }
    })
    const base = baseViewRef.current
    if (base) viewer.setView(base)
    const [rx, ry, rz] = step.camera.rotation
    if (rx) viewer.rotate(rx, 'x', 350, true)
    if (ry) viewer.rotate(ry, 'y', 450, true)
    if (rz) viewer.rotate(rz, 'z', 350, true)
    viewer.zoom(step.camera.zoom, 420, true)
    viewer.render()
  }, [dark, loadState, showLabels, step.camera.rotation, step.camera.zoom, style, template.entityIds])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    viewer.setBackgroundColor(background, 1).render()
  }, [background])

  const angleText = template.id === 'methane-tetrahedral' ? '109.5°'
    : template.id === 'ammonia-pyramidal' ? '≈107°'
      : template.id === 'water-bent' ? '≈104.5°'
        : template.id === 'co2-water-compare' ? '180°  /  104.5°'
          : template.id === 'vsepr-comparison' ? '109.5°  →  107°  →  104.5°' : ''
  const pairGroups = template.id === 'water-bent' ? [{ count: 2, left: 50 }]
    : template.id === 'ammonia-pyramidal' ? [{ count: 1, left: 50 }]
      : template.id === 'co2-water-compare' ? [{ count: 2, left: 67 }]
        : template.id === 'vsepr-comparison' && step.id === 'compare-3' ? [{ count: 1, left: 50 }]
          : template.id === 'vsepr-comparison' && step.id === 'compare-4' ? [{ count: 2, left: 67 }]
            : template.id === 'vsepr-comparison' && ['compare-5', 'compare-6'].includes(step.id) ? [{ count: 1, left: 50 }, { count: 2, left: 67 }] : []

  return (
    <div className="molecule-stage" data-testid="molecule-stage" style={{ background }}>
      <div className="viewer-host" ref={hostRef} aria-label="可旋转缩放的三维化学结构" />
      {loadState !== 'ready' && <div className={`stage-message ${loadState}`}>{message}</div>}
      {showAngles && angleText && <div className="angle-callout" aria-label={`键角 ${angleText}`}><span className="angle-arc" />{angleText}</div>}
      {showLonePairs && pairGroups.map((group, groupIndex) => (
        <div className={`lone-pair-layer pairs-${group.count}`} style={{ left: `${group.left}%` }} aria-label={`${group.count}对孤电子对（教学放大示意）`} key={`${group.left}-${groupIndex}`}>
          {Array.from({ length: group.count }).map((_, index) => <span className="electron-pair" key={index}><i /><i /></span>)}
          <small>孤电子对 · 放大示意</small>
        </div>
      ))}
      <div className="stage-badge">教材模型 · 非量化计算</div>
    </div>
  )
})
