import { useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { UnitCellStage, PackingStage, OrganicStage } from './FeedbackStages'
import type { TeachingScenario } from './schema'

export interface ModelState {
  domains: number; lonePairs: number; lonePairsVisible: boolean; dimensions: [number, number, number]; isolated: boolean;
  layers: Array<{ layer: 'A' | 'B' | 'C'; index: number }>; selected: string[]; selectedBonds: string[]; dipoles: boolean; resultant: boolean;
  rotation: number; locked: boolean; camera: string; visible: Record<string, boolean>; coordination?: number;
  rotationBond?: string;
  planar?: 'guaranteed' | 'current-only' | 'unknown'; collinear?: 'guaranteed' | 'current-only' | 'unknown';
}

type Vec3 = [number, number, number]
function useSpatialView(initialYaw = -35, initialPitch = 24) {
  const [yaw, setYaw] = useState(initialYaw); const [pitch, setPitch] = useState(initialPitch); const [zoom, setZoom] = useState(1); const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null)
  const pointerDown = (event: ReactPointerEvent<SVGSVGElement>) => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY, yaw, pitch } }
  const pointerMove = (event: ReactPointerEvent<SVGSVGElement>) => { if (!drag.current) return; setYaw(drag.current.yaw + (event.clientX - drag.current.x) * .45); setPitch(Math.max(-85, Math.min(85, drag.current.pitch - (event.clientY - drag.current.y) * .45))) }
  const wheel = (event: ReactWheelEvent<SVGSVGElement>) => { event.preventDefault(); setZoom((value) => Math.max(.55, Math.min(2.4, value * (event.deltaY > 0 ? .9 : 1.1)))) }
  return { yaw, pitch, zoom, setYaw, setPitch, setZoom, events: { onPointerDown: pointerDown, onPointerMove: pointerMove, onPointerUp: () => { drag.current = null }, onPointerCancel: () => { drag.current = null }, onWheel: wheel } }
}
function project(point: Vec3, yaw: number, pitch: number, zoom: number, perspective: boolean, center: Vec3 = [.5, .5, .5]): { x: number; y: number; z: number; scale: number } {
  const x = point[0] - center[0]; const y = point[1] - center[1]; const z = point[2] - center[2]
  const ya = yaw * Math.PI / 180; const pa = pitch * Math.PI / 180
  const x1 = x * Math.cos(ya) - z * Math.sin(ya); const z1 = x * Math.sin(ya) + z * Math.cos(ya)
  const y1 = y * Math.cos(pa) - z1 * Math.sin(pa); const z2 = y * Math.sin(pa) + z1 * Math.cos(pa)
  const depth = perspective ? 1 / Math.max(.5, 1.6 - z2 * .45) : .72
  return { x: 210 + x1 * 215 * zoom * depth, y: 155 - y1 * 215 * zoom * depth, z: z2, scale: perspective ? .72 + (z2 + 1) * .16 : .9 }
}

const vseprCoords: Record<number, Vec3[]> = {
  2: [[-1, 0, 0], [1, 0, 0]],
  3: [[1, 0, 0], [-.5, .866, 0], [-.5, -.866, 0]],
  4: ([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as Vec3[]).map((point) => [point[0] * .62, point[1] * .62, point[2] * .62]),
  5: [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-.5, 0, .866], [-.5, 0, -.866]],
  6: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
}
export function VseprStage({ scenario, state, sandbox }: { scenario: Extract<TeachingScenario, { type: 'vsepr' }>; state: ModelState; sandbox: boolean }) {
  const view = useSpatialView(); const total = scenario.bondingDomains + scenario.lonePairs; const coords = vseprCoords[total] ?? vseprCoords[4]!
  const center = { x: 210, y: 155, z: 0, scale: 1 }; const points = coords.map((coord) => project([coord[0] + .5, coord[1] + .5, coord[2] + .5], view.yaw, view.pitch, view.zoom, true))
  const atomLabel = scenario.formula.includes('Cl') ? 'Cl' : scenario.formula.includes('F') ? 'F' : scenario.formula.includes('O') ? 'O' : 'H'
  return <div className="spatial-stage" data-renderer="vsepr-3d"><svg className="reasoning-model spatial-svg" data-domains={state.domains} data-polar={scenario.polar} viewBox="0 0 420 310" role="img" aria-label={`${sandbox ? `AX${scenario.bondingDomains}E${scenario.lonePairs}` : scenario.formula} 可旋转三维原子构型`} {...view.events}>
    {points.slice(0, scenario.bondingDomains).map((point, index) => <line key={`bond-${index}`} className="model-bond" x1={center.x} y1={center.y} x2={point.x} y2={point.y} />)}
    {state.domains > 0 && points.slice(0, Math.min(state.domains, points.length)).map((point, index) => <ellipse key={`domain-${index}`} className={`domain-3d ${index >= scenario.bondingDomains ? 'lone-domain' : ''}`} cx={point.x} cy={point.y} rx={28 * point.scale} ry={17 * point.scale} />)}
    {points.slice(0, scenario.bondingDomains).map((point, index) => <g key={`atom-${index}`} className="spatial-atom"><circle className="outer-atom" cx={point.x} cy={point.y} r={18 * point.scale} /><text x={point.x} y={point.y + 5}>{atomLabel}</text>{state.dipoles && <line className="dipole" x1={point.x} y1={point.y} x2={center.x + (point.x - center.x) * .3} y2={center.y + (point.y - center.y) * .3} />}</g>)}
    <circle className="central-atom" cx={center.x} cy={center.y} r="27" /><text className="central-label" x={center.x} y={center.y + 6}>{sandbox ? 'X' : scenario.centralAtom}</text>
    {state.lonePairsVisible && points.slice(scenario.bondingDomains, scenario.bondingDomains + Math.max(state.lonePairs, scenario.lonePairs)).map((point, index) => <g className="lone-pair" key={`lp-${index}`}><circle cx={point.x - 6} cy={point.y} r="5" /><circle cx={point.x + 6} cy={point.y} r="5" /></g>)}
    {state.resultant && <line className="resultant" x1="210" y1="155" x2="210" y2="75" />}

  </svg><p className="vsepr-hint">拖动旋转 · 滚轮缩放 · 电子域示意与原子构型是不同层级</p><div className="spatial-view-buttons"><button onClick={() => { view.setYaw(-35); view.setPitch(24); view.setZoom(1) }}>重置视角</button></div></div>
}

export type CellViewMode = 'complete' | 'internal' | 'position' | 'shared' | 'coordination'

function WaterPropertyStage({ state }: { scenario: Extract<TeachingScenario, { type: 'structure-property' }>; state: ModelState }) {
  const active = new Set(state.selected); const bondActive = new Set(state.selectedBonds)
  return <svg className="reasoning-model property-model" data-renderer="water-property" viewBox="0 0 500 310" role="img" aria-label="两个水分子、孤电子对、分子内 O—H 共价键与分子间氢键模型"><g className={active.has('o1') ? 'selected' : ''}><circle className="oxygen" cx="145" cy="155" r="30" /><text x="145" y="162">O</text></g><circle className="hydrogen" cx="82" cy="105" r="20" /><circle className="hydrogen" cx="205" cy="105" r="20" /><line className={`covalent ${bondActive.has('bond-o1-h1a') ? 'active' : ''}`} x1="126" y1="136" x2="94" y2="116" /><line className={`covalent ${bondActive.has('bond-o1-h1b') ? 'active' : ''}`} x1="164" y1="136" x2="193" y2="116" /><g className={active.has('o2') ? 'selected' : ''}><circle className="oxygen" cx="345" cy="155" r="30" /><text x="345" y="162">O</text></g><circle className="hydrogen" cx="405" cy="105" r="20" /><circle className="hydrogen" cx="405" cy="205" r="20" /><line className="covalent" x1="365" y1="136" x2="393" y2="116" /><line className="covalent" x1="365" y1="174" x2="393" y2="194" /><g className={`acceptor-pairs ${active.has('lp-o2') ? 'active' : ''}`}><circle cx="320" cy="130" r="4" /><circle cx="328" cy="123" r="4" /><circle cx="320" cy="180" r="4" /><circle cx="328" cy="187" r="4" /></g><line className={`hydrogen-bond ${active.has('hydrogen-bond') ? 'active' : ''}`} x1="225" y1="112" x2="315" y2="143" /><text x="270" y="95" className="inter-label">分子间氢键 ···</text><text x="125" y="230" className="bond-label">分子内 O—H 共价键</text>{state.dipoles && <><line className="dipole" x1="90" y1="110" x2="135" y2="145" /><line className="dipole" x1="195" y1="110" x2="155" y2="145" /></>}</svg>
}
function IonicMolecularStage({ state }: { state: ModelState }) {
  const active = new Set(state.selected)
  return <svg className="reasoning-model property-model" data-renderer="ionic-molecular-property" viewBox="0 0 500 310" role="img" aria-label="NaCl 离子晶格与分子晶体结构单元对比模型"><text x="120" y="35">NaCl 离子晶格</text>{Array.from({ length: 12 }).map((_, index) => { const x = 55 + (index % 4) * 48; const y = 75 + Math.floor(index / 4) * 55; const na = index % 2 === Math.floor(index / 4) % 2; return <g key={index} className={active.has('nacl-lattice') ? 'selected' : ''}><circle cx={x} cy={y} r="17" className={na ? 'sodium' : 'chloride'} /><text x={x} y={y + 4}>{na ? 'Na⁺' : 'Cl⁻'}</text></g> })}<text x="378" y="35">典型分子晶体</text>{([[330, 100], [415, 100], [372, 178]] as Array<[number, number]>).map((point, index) => <g key={index} className={active.has('molecular-units') ? 'selected' : ''}><ellipse cx={point[0]} cy={point[1]} rx="43" ry="25" className="molecule-unit" /><text x={point[0]} y={point[1] + 4}>分子 {index + 1}</text></g>)}<line x1="345" y1="125" x2="360" y2="155" className="intermolecular" /><line x1="400" y1="125" x2="384" y2="155" className="intermolecular" /><text x="250" y="265" className="stage-caption">固态 NaCl：离子受晶格约束；熔融态/水溶液：需在对应条件下讨论可移动离子与导电</text></svg>
}

export function ModelCanvas({ scenario, state, onSelect, sandbox = false, cellOptions, packingCameraRevision }: { scenario: TeachingScenario; state: ModelState; onSelect: (id: string) => void; sandbox?: boolean; packingCameraRevision?:number; cellOptions: { viewMode: CellViewMode; transparent: boolean; cutaway: boolean; projection: 'perspective' | 'orthographic'; onProjection: (value: 'perspective' | 'orthographic') => void } }) {
  if (scenario.rendererId === 'vsepr-3d' && scenario.type === 'vsepr') return <VseprStage scenario={scenario} state={state} sandbox={sandbox} />
  if (scenario.rendererId === 'unit-cell-3d' && scenario.type === 'unit-cell') return <UnitCellStage scenario={scenario} state={state} onSelect={onSelect} {...cellOptions} />
  if (scenario.rendererId === 'packing-3d' && scenario.type === 'packing') return <PackingStage scenario={scenario} state={state} cameraRevision={packingCameraRevision} />
  if (scenario.rendererId === 'organic-3d' && scenario.type === 'organic-geometry') return <OrganicStage scenario={scenario} state={state} onSelect={onSelect} />
  if (scenario.rendererId === 'water-property' && scenario.type === 'structure-property') return <WaterPropertyStage scenario={scenario} state={state} />
  if (scenario.rendererId === 'ionic-molecular-property' && scenario.type === 'structure-property') return <IonicMolecularStage state={state} />
  return <div className="safe-model-error" role="alert"><b>课程数据暂不可用</b><p>当前场景没有匹配的安全 renderer，系统不会借用其他物质模型。</p></div>
}
