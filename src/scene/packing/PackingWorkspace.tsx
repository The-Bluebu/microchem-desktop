import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { bounds, directionBasis, fittedScale, spatialProject, type ProjectionBasis } from '../../workbench/geometry'
import { TangentSphereCanvas } from '../../workbench/TangentSphereCanvas'
import { layerColors, packingBasis, type TangentFrame } from '../../workbench/tangentRenderer'
import { PackingCellView } from './PackingCellView'
import { MAX_PACKING_LAYERS, packingSnapshot, type PackingKind } from './packingModel'
import './packing.css'

type Camera = 'spatial' | 'top' | 'side' | 'free'
const cameraButtons = [
  { id: 'spatial', label: '立体' }, { id: 'top', label: '俯视' }, { id: 'side', label: '侧视' },
] as const

function cameraBasis(camera: Camera, yaw: number, pitch: number): ProjectionBasis {
  if (camera === 'top') return directionBasis([0, 0, -1])
  if (camera === 'side') return packingBasis(0, 0)
  return packingBasis(yaw, pitch)
}

function PackingDiagram({ frame, kind }: { frame: TangentFrame; kind: PackingKind }) {
  const project = (position: TangentFrame['center']) =>
    spatialProject(position, frame.basis, frame.center, frame.scale)
  const visible = frame.spheres.map((sphere) => ({ sphere, screen: project(sphere.center) }))
    .sort((a, b) => b.screen.z - a.screen.z)
  return (
    <svg viewBox="0 0 420 310" className="mc-packing-diagram" role="img" aria-label={kind + ' 硬球投影'}>
      {visible.map(({ sphere, screen }) => (
        <circle key={sphere.id} data-pack-layer={sphere.index} cx={screen.x} cy={screen.y}
          r={frame.scale * sphere.radius} fill={layerColors[sphere.layer]} fillOpacity={frame.transparent ? .45 : .96}>
          <title>第 {sphere.index + 1} 层 {sphere.layer} · 半径 r = 1</title>
        </circle>
      ))}
    </svg>
  )
}

function PackingExplorer({ active }: { active: boolean }) {
  const [kind, setKind] = useState<PackingKind>('FCC')
  const [layerCount, setLayerCount] = useState(3)
  const [hidden, setHidden] = useState<number[]>([])
  const [mode, setMode] = useState<'solid' | 'diagram'>('solid')
  const [camera, setCamera] = useState<Camera>('spatial')
  const [yaw, setYaw] = useState(-22)
  const [pitch, setPitch] = useState(55)
  const [zoom, setZoom] = useState(1)
  const [transparent, setTransparent] = useState(false)
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null)
  const snapshot = useMemo(() => packingSnapshot(kind, layerCount, hidden), [hidden, kind, layerCount])
  const basis = cameraBasis(camera, yaw, pitch)
  // Include hidden layers when framing so hiding a layer leaves the others in place.
  const builtPoints = snapshot.built.map((sphere) => sphere.center)
  const geometry = bounds(builtPoints, 1)
  const frame: TangentFrame = {
    spheres: snapshot.spheres,
    basis,
    center: geometry.center,
    scale: fittedScale(builtPoints, basis, geometry.center, 1.15) * zoom,
    perspective: mode === 'solid' && (camera === 'spatial' || camera === 'free'),
    transparent,
    representative: null,
    hollows: [],
  }

  function changeZoom(factor: number) {
    setZoom((previous) => Math.min(2, Math.max(.6, previous * factor)))
  }

  function rotate(nextYaw: number, nextPitch: number) {
    setCamera('free')
    setYaw(nextYaw)
    setPitch(Math.max(-88, Math.min(88, nextPitch)))
  }

  const viewYaw = camera === 'side' || camera === 'top' ? 0 : yaw
  const viewPitch = camera === 'top' ? 88 : camera === 'side' ? 0 : pitch

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, yaw: viewYaw, pitch: viewPitch }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (drag.current) rotate(
      drag.current.yaw + (event.clientX - drag.current.x) * .45,
      drag.current.pitch - (event.clientY - drag.current.y) * .45,
    )
  }

  return (
    <div className="mc-packing-explorer">
      <div className="mc-packing-actions">
        <div className="mc-packing-button-group" role="group" aria-label="堆积方式">
          <button type="button" aria-pressed={kind === 'FCC'} onClick={() => setKind('FCC')}>FCC · ABC</button>
          <button type="button" aria-pressed={kind === 'HCP'} onClick={() => setKind('HCP')}>HCP · AB</button>
        </div>
        <div className="mc-packing-button-group" role="group" aria-label="搭建层数">
          <button type="button" disabled={layerCount <= 1} onClick={() => {
            setLayerCount(layerCount - 1)
            setHidden((indices) => indices.filter((index) => index < layerCount - 1))
          }}><ChevronLeft aria-hidden="true" />移除顶层</button>
          <button type="button" disabled={layerCount >= MAX_PACKING_LAYERS}
            onClick={() => setLayerCount(layerCount + 1)}>添加一层<ChevronRight aria-hidden="true" /></button>
        </div>
      </div>
      <div className="mc-packing-actions mc-packing-layerbar" role="group" aria-label="按层显隐">
        {snapshot.layers.map((layer) => (
          <button key={layer.index} type="button" aria-pressed={layer.visible} aria-label={'第 ' + (layer.index + 1) + ' 层 ' + layer.letter}
            onClick={() => setHidden((indices) => layer.visible ? [...indices, layer.index] : indices.filter((index) => index !== layer.index))}>
            <span style={{ background: layerColors[layer.letter] }} className="mc-packing-swatch" aria-hidden="true" />
            {layer.index + 1} · {layer.letter}
          </button>
        ))}
      </div>
      <div className="mc-packing-actions" aria-label="视图控制">
        <div className="mc-packing-button-group" role="group" aria-label="视角">
          {cameraButtons.map(({ id, label }) => <button key={id} type="button" aria-pressed={camera === id} onClick={() => {
            setCamera(id)
            setYaw(-22)
            setPitch(55)
            setZoom(1)
          }}>{label}</button>)}
        </div>
        <button type="button" aria-label="模型缩小" onClick={() => changeZoom(.85)}><Minus aria-hidden="true" /></button>
        <button type="button" aria-label="模型放大" onClick={() => changeZoom(1.175)}><Plus aria-hidden="true" /></button>
        <div className="mc-packing-button-group" role="group" aria-label="显示">
          <button type="button" aria-pressed={mode === 'solid'} onClick={() => setMode('solid')}>实体相切</button>
          <button type="button" aria-pressed={mode === 'diagram'} onClick={() => setMode('diagram')}>简洁示意</button>
          <button type="button" aria-pressed={transparent} onClick={() => setTransparent((value) => !value)}>透明</button>
        </div>
      </div>
      <div className="mc-packing-viewport" tabIndex={0} role="group" aria-label="堆积模型，拖动或使用方向键旋转"
        onPointerDown={pointerDown} onPointerMove={pointerMove}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
          event.preventDefault()
          rotate(viewYaw + (event.key === 'ArrowLeft' ? -10 : event.key === 'ArrowRight' ? 10 : 0),
            viewPitch + (event.key === 'ArrowUp' ? 10 : event.key === 'ArrowDown' ? -10 : 0))
        }}>
        {!active ? null : !frame.spheres.length ? <p>所有层已隐藏。选中上方的层可恢复显示。</p>
          : mode === 'solid'
            ? <TangentSphereCanvas frame={frame} label={kind + ' 理想等半径相切硬球'} events={{}} onZoom={changeZoom} />
            : <PackingDiagram frame={frame} kind={kind} />}
      </div>
      <dl className="mc-packing-figures">
        <div><dt>重复层序</dt><dd>{snapshot.sequence}</dd></div>
        <div><dt>理想球体积占比</dt><dd>{(snapshot.facts.packingFraction * 100).toFixed(2)}%</dd></div>
        <div><dt>无限理想晶格配位数</dt><dd>{snapshot.facts.coordinationNumber}</dd></div>
        <div><dt>可见片段</dt><dd>{snapshot.spheres.length} 球 · {snapshot.contacts.length} 个接触</dd></div>
      </dl>
      <p className="mc-packing-explanation">
        {kind === 'FCC' ? 'FCC（face-centered cubic，面心立方）沿三角密排面依次为 A、B、C。'
          : 'HCP（hexagonal close-packed，六方最密堆积）交替使用 A、B，第三层回到 A。'}
        A、B、C 表示平面内三种落位。相邻层的球心高度差为 √(8/3)r，接触球心距等于 2r。
        可见图形只取各层四个位置，有限片段的边缘球接触数可以小于无限模型的配位数。这里的层序用于比较理想几何结构。
      </p>
    </div>
  )
}

type Display = 'packing' | 'fcc-cell' | 'salt-cell'
export function PackingWorkspace() {
  const [display, setDisplay] = useState<Display>('packing')
  return (
    <section className="mc-packing-workspace" aria-label="理想堆积与晶胞">
      <header className="mc-packing-heading">
        <h2>理想堆积与晶胞</h2>
        <div className="mc-packing-actions" role="group" aria-label="堆积与晶胞视图">
          <button type="button" aria-pressed={display === 'packing'} onClick={() => setDisplay('packing')}>硬球堆积</button>
          <button type="button" aria-pressed={display === 'fcc-cell'} onClick={() => setDisplay('fcc-cell')}>FCC 常规胞</button>
          <button type="button" aria-pressed={display === 'salt-cell'} onClick={() => setDisplay('salt-cell')}>NaCl 常规胞</button>
        </div>
      </header>
      <div hidden={display !== 'packing'}><PackingExplorer active={display === 'packing'} /></div>
      {display !== 'packing' && <PackingCellView key={display} cell={display === 'fcc-cell' ? 'FCC' : 'NaCl'} />}
    </section>
  )
}
