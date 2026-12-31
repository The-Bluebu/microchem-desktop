import { refreshFrame } from './lessonFrame'
import {createScopedViewer,releaseViewer} from '../../viewerLifetime'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as mol from '3dmol'
import type { GLModel, GLViewer, GLShape, AtomSpec } from '3dmol'
import { allowedSupercells, cellCorners, displaySites } from '../../crystals/geometry'
import { elementColor } from '../../crystals/atomLabels'
import type { CrystalStructure, Vec3 } from '../../crystals/schema'
import type { SceneAnnotation, SceneView } from '../core/document'
import { loadModel, type ModelData, type SourceRecord } from './sources'

export interface ModelPoint {
  id: string
  element: string
  index: number
  position: Vec3
  fractional?: Vec3
  siteId?: string
  occupancy?: number
}

export interface ViewerControl {
  canvas: () => HTMLCanvasElement | null
  camera: () => number[] | undefined
  /** Restore a camera captured from the same mounted native viewer. */
  restore: (camera: number[]) => void
  orient: (camera: number[], delta: number) => void
  reset: () => void
  focus: (ids: string[]) => void
  image: (transparent?: boolean) => string | undefined
}

interface RenderedModel {
  viewer: GLViewer
  model: GLModel
  points: ModelPoint[]
  leaders: GLShape[]
}

export interface ViewerData {
  points: ModelPoint[]
  bonds: Array<[string, string]>
  structure?: CrystalStructure
}

function addCrystalOutline(viewer: GLViewer, structure: CrystalStructure, size: number) {
  const corners = cellCorners(structure, size)
  for (const [index, start] of corners.entries()) {
    for (const mask of [1, 2, 4]) {
      const end = corners[index | mask]
      if ((index & mask) !== 0 || !end) continue
      viewer.addLine({
        start: { x: start[0], y: start[1], z: start[2] },
        end: { x: end[0], y: end[1], z: end[2] },
        color: '#698680',
      })
    }
  }
}

function crystalPoints(model: GLModel, structure: CrystalStructure, size: number): ModelPoint[] {
  const points = displaySites(structure, size)
  model.addAtoms(points.map((point, index) => ({
    serial: index,
    elem: point.site.element === 'A' ? 'C' : point.site.element,
    x: point.point[0],
    y: point.point[1],
    z: point.point[2],
    bonds: [],
    bondOrder: [],
  })))
  return points.map((point, index) => ({
    id: 'site:' + point.id.replaceAll(',', ':').replaceAll('@', ':'),
    element: point.site.element,
    index,
    position: point.point,
    fractional: point.fractional,
    siteId: point.site.id,
    occupancy: point.site.occupancy,
  }))
}

interface Props {
  record: SourceRecord
  view: SceneView
  size: number
  layer?: number
  showLabels: boolean
  annotations: SceneAnnotation[]
  highlights: string[]
  cameraOverride?: number[]
  cameraAction?: { id: string; taskId?: string; action: 'fit' | 'front' | 'top' | 'side' | 'isometric' | 'rotate-left' | 'rotate-right' | 'zoom-in' | 'zoom-out'; persist?: boolean }
  onCameraActionApplied?: (action: NonNullable<Props['cameraAction']>, camera: number[]) => void
  onActivate: () => void
  onPick: (id: string) => void
  onData: (data: ViewerData | null) => void
  onControl: (control: ViewerControl | null) => void
  onOrient: (camera: number[], delta: number) => void
}

export function SceneViewer(props: Props) {
  const { record, size, layer, showLabels, annotations, highlights, cameraOverride, cameraAction, view } = props
  const host = useRef<HTMLDivElement>(null)
  const rendered = useRef<RenderedModel | null>(null)
  const handlers = useRef(props)
  const lastFrame = useRef<number[] | undefined>(undefined)
  const beforePreview = useRef<number[] | undefined>(undefined)
  const initialCamera = useRef<number[] | undefined>(undefined)
  const appliedCameraActions = useRef(new Map<string, number[]>())
  const persistedCameraActions = useRef(new Set<string>())
  const [model, setModel] = useState<ModelData | null>(null)
  const [generation, reload] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const crystal = model?.kind === 'crystal' ? model.structure : undefined
  const supercellOptions = useMemo(() => crystal ? allowedSupercells(crystal) : [], [crystal])
  const activeSize = supercellOptions.includes(size) ? size : 1

  useEffect(() => { handlers.current = props }, [props])

  useEffect(() => {
    const controller = new AbortController()
    setModel(null)
    setError('')
    void loadModel(handlers.current.record, controller.signal).then((data) => {
      if (!controller.signal.aborted) setModel(data)
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : '读取结构失败。')
    })
    return () => controller.abort()
  }, [record.id, record.revision, record.inlineSdf, generation])

  useEffect(() => {
    const element = host.current
    if (!model || !element) return
    let viewer: GLViewer | undefined
    setReady(false)
    try {
      viewer = createScopedViewer(()=>mol.createViewer(element, { antialias: true, backgroundColor: '#eaf1f1' }))
      const current = viewer
      const structure = model.kind === 'crystal' ? model.structure : undefined
      const mesh = model.kind === 'molecule' ? current.addModel(model.data, model.format) : current.addModel()
      const points: ModelPoint[] = structure
        ? crystalPoints(mesh, structure, activeSize)
        : mesh.selectedAtoms({}).flatMap((atom: AtomSpec, index: number) => {
          const { x, y, z } = atom
          return typeof x === 'number' && typeof y === 'number' && typeof z === 'number' && [x, y, z].every(Number.isFinite)
            ? [{ id: 'atom:' + index, position: [x, y, z], element: atom.elem || '?', index }]
            : []
        })
      const validPoints = new Map(points.map((point) => [point.index, point.id]))
      const bonds: ViewerData['bonds'] = structure ? [] : mesh.selectedAtoms({}).flatMap((atom, index) =>
        (atom.bonds ?? []).filter((other) => other > index && validPoints.has(index) && validPoints.has(other))
          .map((other) => [validPoints.get(index)!, validPoints.get(other)!] as [string, string]))
      if (!points.length) throw new Error('坐标文件中没有可显示的点。')
      if (structure) addCrystalOutline(current, structure, activeSize)
      current.zoomTo().render()
      initialCamera.current = current.getView()
      current.setViewChangeCallback((camera: number[]) => {
        const previous = lastFrame.current
        lastFrame.current = camera
        if (previous && initialCamera.current && element.matches(':hover')
          && camera.slice(3, 8).some((value, index) => Math.abs(value - (previous[index + 3] ?? value)) > 1e-6)) {
          handlers.current.onOrient(camera, camera[3]! - initialCamera.current[3]!)
        }
      })
      const saved = handlers.current.view.camera
      if (Array.isArray(saved)) current.setView(saved, true)
      refreshFrame.set(element, () => current.render())
      rendered.current = { viewer: current, model: mesh, points, leaders: [] }
      handlers.current.onData({ points, bonds, structure })
      handlers.current.onControl({
        canvas: () => element.querySelector('canvas'),
        camera: () => current.getView(),
        restore: (camera) => current.setView(camera, true),
        orient: (camera, delta) => {
          const own = current.getView()
          const base = initialCamera.current
          if (!base) return
          current.setView([...own.slice(0, 3), base[3]! + delta, ...camera.slice(4, 8)], true)
        },
        reset: () => { if (initialCamera.current) current.setView(initialCamera.current, true) },
        focus: (ids) => {
          const selected = new Set(ids)
          if (selected.size) current.zoomTo({ index: points.filter((point) => selected.has(point.id)).map((point) => point.index) }).render()
        },
        image: (transparent) => {
          if (!transparent) return current.pngURI()
          const color = handlers.current.view.background === 'dark' ? '#192b35' : '#eaf1f1'
          try {
            current.setBackgroundColor(color, 0).render()
            return current.pngURI()
          } finally {
            current.setBackgroundColor(color, 1).render()
          }
        },
      })
      // 3Dmol already observes its container and redraws on resize.
      setReady(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法创建三维视图。')
    }
    return () => {
      refreshFrame.delete(element)
      releaseViewer(viewer)
      // Drop the retired view's bitmap without touching 3Dmol's shared GL context.
      const canvas = element.querySelector('canvas')
      if (canvas) canvas.width = 0
      element.replaceChildren()
      rendered.current = null
      lastFrame.current = undefined
      beforePreview.current = undefined
      handlers.current.onControl(null)
      handlers.current.onData(null)
    }
  }, [model, activeSize])

  useEffect(() => {
    const stage = rendered.current
    if (!ready || !stage) return
    if (cameraOverride) {
      beforePreview.current ??= stage.viewer.getView()
      stage.viewer.setView(cameraOverride, true)
    } else if (beforePreview.current) {
      stage.viewer.setView(beforePreview.current, true)
      beforePreview.current = undefined
    } else if (Array.isArray(view.camera)) {
      stage.viewer.setView(view.camera, true)
    }
  }, [ready, cameraOverride, view.camera])

  useEffect(() => {
    const stage = rendered.current
    if (!ready || !stage || !cameraAction) return
    const viewer = stage.viewer
    const previouslyApplied = appliedCameraActions.current.get(cameraAction.id)
    if (previouslyApplied) {
      if (cameraAction.persist && !persistedCameraActions.current.has(cameraAction.id)) {
        viewer.setView(previouslyApplied, true)
        viewer.render()
        persistedCameraActions.current.add(cameraAction.id)
        handlers.current.onCameraActionApplied?.(cameraAction, previouslyApplied)
      }
      return
    }
    const resetFront = () => {
      const base = initialCamera.current ?? viewer.getView()
      if (base.length >= 8) viewer.setView([...base.slice(0, 4), 0, 0, 0, 1], true)
    }
    switch (cameraAction.action) {
      case 'fit': viewer.zoomTo(); break
      case 'front': resetFront(); break
      case 'top': resetFront(); viewer.rotate(90, 'x', 0); break
      case 'side': resetFront(); viewer.rotate(90, 'y', 0); break
      case 'isometric': resetFront(); viewer.rotate(45, 'y', 0); viewer.rotate(35.264, 'x', 0); break
      case 'rotate-left': viewer.rotate(-30, 'y', 0); break
      case 'rotate-right': viewer.rotate(30, 'y', 0); break
      case 'zoom-in': viewer.zoom(1.2, 0); break
      case 'zoom-out': viewer.zoom(0.83, 0); break
    }
    viewer.render()
    const camera = viewer.getView()
    appliedCameraActions.current.set(cameraAction.id, camera)
    if (cameraAction.persist) {
      persistedCameraActions.current.add(cameraAction.id)
      handlers.current.onCameraActionApplied?.(cameraAction, camera)
    }
  }, [ready, cameraAction])

  useEffect(() => {
    const stage = rendered.current
    if (!ready || !stage) return
    const { viewer, model: mesh, points } = stage
    const dark = view.background === 'dark'
    const selected = new Set(view.selection)
    const hidden = new Set(view.hidden)
    const neighbors = new Set(highlights)
    const visible = points.filter((point) => !hidden.has(point.id) && (layer === undefined || !point.fractional
      || Math.abs(point.fractional[2] - layer) < 1e-6))
    const indexByAtom = new Map(visible.map((point) => [point.index, point]))
    viewer.setBackgroundColor(dark ? '#192b35' : '#eaf1f1', 1)
    viewer.removeAllLabels()
    if (crystal) {
      mesh.setStyle({}, {})
      const radius = Math.max(.13, Math.min(.45, Math.min(crystal.cell.a, crystal.cell.b, crystal.cell.c) * .095))
      for (const point of visible) {
        mesh.setStyle({ serial: point.index }, {
          sphere: {
            radius: selected.has(point.id) ? radius * 1.24 : radius,
            color: selected.has(point.id) ? '#1d9c89' : neighbors.has(point.id) ? '#bd7502' : elementColor(point.element),
            opacity: point.occupancy !== undefined && point.occupancy < .999 ? .55 : 1,
          },
        })
      }
    } else {
      mesh.setStyle({}, view.display === 'space-filling'
        ? { sphere: { scale: .9 } }
        : { sphere: { scale: .3 }, stick: { radius: .14 } })
      const concealed = points.filter((point) => hidden.has(point.id)).map((point) => point.index)
      if (concealed.length) mesh.setStyle({ index: concealed }, {})
      const highlighted = points.filter((point) => selected.has(point.id) && !hidden.has(point.id)).map((point) => point.index)
      if (highlighted.length) viewer.addStyle({ index: highlighted },
        { sphere: { color: '#159483', scale: view.display === 'space-filling' ? .98 : .44 } })
    }
    mesh.setClickable({}, true, (atom: AtomSpec) => {
      const index = crystal ? atom.serial : atom.index
      const point = typeof index === 'number' ? indexByAtom.get(index) : undefined
      if (point) handlers.current.onPick(point.id)
    })
    for (const point of visible) {
      if (!selected.has(point.id) && !neighbors.has(point.id) && (!showLabels || visible.length > 160)) continue
      const [x, y, z] = point.position
      viewer.addLabel(point.element + ' ' + (point.index + 1), {
        position: { x, y, z }, fontSize: 12, fontColor: dark ? '#e8f9f7' : '#103a36',
        backgroundColor: dark ? '#253f4c' : '#ffffff', backgroundOpacity: .91, inFront: true,
      })
    }
    for (const line of stage.leaders) viewer.removeShape(line)
    stage.leaders = []
    for (const annotation of annotations) {
      if (!annotation.position) continue
      const [x, y, z] = annotation.position
      const offset = crystal?.cell.unit === 'normalized' ? .24 : .65
      const end = { x: x + offset, y: y + offset, z }
      stage.leaders.push(viewer.addLine({ start: { x, y, z }, end, color: '#60847b' }))
      viewer.addLabel(annotation.text, {
        position: end, fontSize: 14, fontColor: '#ffffff',
        backgroundColor: '#28675f', backgroundOpacity: .93, inFront: true,
      })
    }
    viewer.render()
  }, [annotations, crystal, highlights, layer, ready, showLabels, view.background, view.display, view.hidden, view.selection])

  return (
    <div className="mc-viewport" aria-label={record.name + ' 三维视图'} data-ready={ready && !error ? 'true' : undefined}>
      <div ref={host} className="mc-viewer-host" onPointerDown={props.onActivate} onWheel={props.onActivate} />
      {error ? <div className="mc-viewport-overlay" role="alert">{error}<button onClick={() => reload(generation + 1)}>重新加载</button></div>
        : !ready ? <div className="mc-viewport-overlay" role="status">正在读取本地坐标…</div> : null}
    </div>
  )
}
