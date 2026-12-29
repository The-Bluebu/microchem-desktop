import {createScopedViewer,releaseViewer} from '../../../viewerLifetime'
import { useEffect, useRef, useState } from 'react'
import { createViewer, type AtomSpec, type GLViewer } from '3dmol'
import type { Vec3 } from '../../../scene/science/measurements'
import { measureMolecularAngle, type LocalMolecule } from './molecularShapesModel'

const normalStyle = { sphere: { scale: .32 }, stick: { radius: .12 } }
const highlighted = { sphere: { scale: .43, color: '#b55227' }, stick: { radius: .15 } }
const point = ([x, y, z]: Vec3) => ({ x, y, z })

function angleArc(model: LocalMolecule, selection: readonly number[]) {
  const angle = measureMolecularAngle(model, selection)
  if (angle === undefined) return undefined
  const theta = angle * Math.PI / 180
  if (Math.abs(Math.sin(theta)) < 1e-8) return undefined
  const { position: center } = model.center
  const ligands = selection.map((serial) => model.ligands.find((atom) => atom.serial === serial)!)
  const vectors = ligands.map(({ position }) => position.map((value, axis) => value - center[axis]!))
  const lengths = vectors.map((vector) => Math.hypot(...vector))
  const radius = Math.min(...lengths) * .56
  return Array.from({ length: 13 }, (_, index) => {
    const t = index / 12
    const first = radius * Math.sin((1 - t) * theta) / (Math.sin(theta) * lengths[0]!)
    const second = radius * Math.sin(t * theta) / (Math.sin(theta) * lengths[1]!)
    const xyz = center.map((coordinate, axis) => coordinate + first * vectors[0]![axis]! + second * vectors[1]![axis]!)
    return { x: xyz[0]!, y: xyz[1]!, z: xyz[2]! }
  })
}

export function MolecularShapeViewer({ model, selection, onPick, label }: {
  model: LocalMolecule; selection: readonly number[]; onPick: (serial: number) => void; label: string;
}) {
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<GLViewer | undefined>(undefined)
  const initialView = useRef<number[] | undefined>(undefined)
  const [spinning, setSpinning] = useState(false)
  const [noWebGl, setNoWebGl] = useState(false)

  useEffect(() => {
    const container = host.current
    if (!container) return
    let active: GLViewer
    try {
      active = createScopedViewer(()=>createViewer(container, { backgroundColor: '#edf4f1', antialias: true }))
    } catch {
      setNoWebGl(true)
      return
    }
    viewer.current = active
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => active.resize().render())
    observer?.observe(container)
    return () => {
      observer?.disconnect()
      releaseViewer(active)
      container.replaceChildren()
      viewer.current = undefined
    }
  }, [])

  useEffect(() => {
    const active = viewer.current
    if (!active) return
    active.removeAllModels()
    active.addModel(model.xyz, 'xyz')
    active.setStyle({}, normalStyle)
    active.zoomTo().render()
    initialView.current = active.getView()
  }, [model])

  useEffect(() => {
    const active = viewer.current
    if (!active) return
    active.setStyle({}, normalStyle)
    for (const serial of selection) active.setStyle({ serial }, highlighted)
    active.removeAllLabels()
    active.removeAllShapes()
    for (const [index, atom] of [model.center, ...model.ligands].entries()) {
      active.addLabel(index === 0 ? atom.element : `H${index}`, {
        position: point(atom.position), fontSize: 13, fontColor: '#12292a', backgroundColor: '#ffffff',
        backgroundOpacity: .88, inFront: true, borderThickness: 0,
      })
    }
    const arc = angleArc(model, selection)
    if (arc) active.addCurve({ points: arc, radius: .025, color: '#a43c16' })
    active.setClickable({ elem: 'H' }, true, (atom: AtomSpec) => {
      if (typeof atom.serial === 'number') onPick(atom.serial)
    })
    active.render()
  }, [model, onPick, selection])

  useEffect(() => {
    const active = viewer.current
    if (active) active.spin(spinning ? 'y' : false, .85)
    return () => { active?.spin(false) }
  }, [spinning])

  return <div>
    <div className="rx-molecule-viewport" ref={host} aria-hidden={noWebGl || undefined} aria-label={label} role="img" />
    {noWebGl ? <p role="status">三维画布不可用，仍可用原子按钮测量本地坐标。</p>
      : <div className="chemistry-chart-choices rx-molecule-camera" aria-label="三维观察控制">
        <button type="button" aria-pressed={spinning} onClick={() => setSpinning((previous) => !previous)}>
          {spinning ? '停止旋转' : '自动旋转'}</button>
        <button type="button" onClick={() => viewer.current?.rotate(30, 'y', 250)}>转动 30°</button>
        <button type="button" onClick={() => {
          if (initialView.current) viewer.current?.setView(initialView.current)
        }}>复位视角</button>
      </div>}
  </div>
}
