import {createScopedViewer,releaseViewer} from '../viewerLifetime'
import { useEffect, useRef } from 'react'
import * as $3Dmol from '3dmol'
import type { AtomSpec, GLViewer } from '3dmol'

interface ConformerViewerProps {
  sdf: string
  label: string
  selectedSerial?: number
  onAtomSelect?: (serial: number) => void
}

const normalStyle = { sphere: { scale: 0.3 }, stick: { radius: 0.14 } }

export function ConformerViewer({ sdf, label, selectedSerial, onAtomSelect }: ConformerViewerProps) {
  const host = useRef<HTMLDivElement>(null)
  const activeViewer = useRef<GLViewer | null>(null)
  useEffect(() => {
    const container = host.current
    if (!container) return
    const viewer = createScopedViewer(()=>$3Dmol.createViewer(container, { backgroundColor: '#f7faf8', antialias: true }))
    activeViewer.current = viewer
    const observer = new ResizeObserver(() => viewer.resize().render())
    observer.observe(container)
    return () => {
      observer.disconnect()
      releaseViewer(viewer)
      container.replaceChildren()
      activeViewer.current = null
    }
  }, [])
  useEffect(() => {
    const viewer = activeViewer.current
    if (!viewer) return
    viewer.removeAllModels()
    viewer.addModel(sdf, 'sdf', { keepH: true })
    viewer.setStyle({}, normalStyle)
    viewer.zoomTo().render()
  }, [sdf])
  useEffect(() => {
    const viewer = activeViewer.current
    if (!viewer) return
    viewer.setClickable({}, Boolean(onAtomSelect), (atom: AtomSpec) => {
      if (typeof atom.serial === 'number') onAtomSelect?.(atom.serial)
    })
    viewer.render()
  }, [onAtomSelect, sdf])
  useEffect(() => {
    const viewer = activeViewer.current
    if (!viewer) return
    viewer.setStyle({}, normalStyle)
    if (selectedSerial !== undefined) {
      viewer.setStyle({ serial: selectedSerial }, { sphere: { color: '#d28608', scale: .44 }, stick: { radius: .14 } })
    }
    viewer.render()
  }, [sdf, selectedSerial])
  return <div ref={host} className="conformer-viewer" aria-label={label} />
}
