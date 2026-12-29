import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { TangentSphereCanvas } from './TangentSphereCanvas'
import { layerColors, packingBasis } from './tangentRenderer'
import './tangent.css'
import { cellFormula, periodicNeighbors, replicatedCells, uniqueCellParticles } from './cells'
import { add, bounds, cameraBasis, directionBasis, distance, fittedScale, mul, planePatch, selectedGeometry, spatialProject, type Vec3 } from './geometry'
import { organicCoordinates } from './organic'
import { generatePacking, layerHollows, packingContacts } from './packing'
import { analyzeOrganicSelection, unitCellCounts } from './rules'
import type { TeachingScenario } from './schema'
import type { CellViewMode, ModelState } from './WorkbenchModels'

function useView(initialYaw = -30, initialPitch = 22) {
  const [yaw, setYaw] = useState(initialYaw); const [pitch, setPitch] = useState(initialPitch); const [zoom, setZoom] = useState(1)
  const [preset, setPreset] = useState('default'); const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null)
  const events = {
    onPointerDown: (e: PointerEvent<SVGSVGElement | HTMLCanvasElement>) => { if ((e.target as Element).closest('[data-atom-id],.cell-particle')) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, yaw, pitch } },
    onPointerMove: (e: PointerEvent<SVGSVGElement | HTMLCanvasElement>) => { const start = drag.current; if (!start) return; setPreset('free'); setYaw(start.yaw + (e.clientX - start.x) * .45); setPitch(Math.max(-89, Math.min(89, start.pitch - (e.clientY - start.y) * .45))) },
    onPointerUp: () => { drag.current = null }, onPointerCancel: () => { drag.current = null },
  }
  const reset = useCallback(() => { setYaw(initialYaw); setPitch(initialPitch); setZoom(1); setPreset('default') }, [initialYaw, initialPitch])
  const choose = (value: string) => { setPreset(value); setZoom(1); const d = directions[value]; if (d) { const n = Math.hypot(...d); setYaw(Math.atan2(d[0], d[2]) * 180 / Math.PI); setPitch(Math.asin(d[1] / n) * 180 / Math.PI) } }
  return { yaw, pitch, zoom, setZoom, preset, choose, events, reset }
}
function ZoomButtons({ view }: { view: ReturnType<typeof useView> }) {
  return <><button aria-label="模型缩小" onClick={() => view.setZoom(z => Math.max(.55, z * .9))}>−</button><button aria-label="模型放大" onClick={() => view.setZoom(z => Math.min(2, z * 1.1))}>＋</button></>
}
const corners: Vec3[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]
const edges = [[0, 1], [0, 2], [1, 3], [2, 3], [4, 5], [4, 6], [5, 7], [6, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const
const directions: Record<string, Vec3> = { '100': [1, 0, 0], '110': [1, 1, 0], '111': [1, 1, 1], top: [0, 0, 1], side: [1, 0, 0], front: [0, 0, 1] }

export function UnitCellStage({ scenario, state, onSelect, viewMode, transparent, cutaway, projection, onProjection }: { scenario: Extract<TeachingScenario, { type: 'unit-cell' }>; state: ModelState; onSelect: (id: string) => void; viewMode: CellViewMode; transparent: boolean; cutaway: boolean; projection: 'perspective' | 'orthographic'; onProjection: (p: 'perspective' | 'orthographic') => void }) {
  const view = useView(); const [elementFilter, setElementFilter] = useState('all'); const [depthList, setDepthList] = useState(false)
  const dimensions: [number, number, number] = state.isolated ? [1, 1, 1] : state.dimensions
  const cells = replicatedCells(dimensions); const allParticles = uniqueCellParticles(scenario, dimensions)
  const center: Vec3 = mul(dimensions, .5); const scale = 128 * view.zoom / (Math.sqrt(dimensions.reduce((n, x) => n + x * x, 0)) / 2)
  const preset = view.preset === 'default' && directions[state.camera] ? state.camera : view.preset
  const basis = directions[preset] ? directionBasis(directions[preset]!) : cameraBasis(view.yaw, view.pitch)
  const orthographic = projection === 'orthographic' || preset in directions
  const project = (p: Vec3) => spatialProject(p, basis, center, scale, !orthographic)
  const selected = state.selected[0]; const selectedParticle = scenario.particles.find(p => p.id === selected) ?? scenario.particles.find(p => `${p.element.toLowerCase()}-${p.position}` === selected) ?? scenario.particles[0]!
  const particles = allParticles.filter(p => (elementFilter === 'all' || p.element === elementFilter) && (viewMode !== 'internal' || p.position === 'internal' || p.position === 'body') && (!cutaway || p.point[0] <= dimensions[0] / 2 || p.point[1] <= dimensions[1] / 2))
  const projected = particles.map(p => ({ ...p, screen: project(p.point) })).sort((a, b) => b.screen.z - a.screen.z)
  const periodicCenter = scenario.periodicBasis.find(p => p.element === selectedParticle.element && p.fractional.every((x, i) => Math.abs(x - (selectedParticle.fractional[i]! % 1)) < 1e-7)) ?? scenario.periodicBasis.find(p => p.element === selectedParticle.element)!
  const neighbors = periodicNeighbors(scenario, periodicCenter.id)
  const localBounds = bounds([periodicCenter.fractional, ...neighbors.map(n => n.point)], .15)
  const localProject = (p: Vec3) => spatialProject(p, basis, localBounds.center, 100 / localBounds.radius)
  const formula = cellFormula(scenario)
  return <div className="unit-stage spatial-stage feedback-stage" data-renderer="unit-cell-3d" data-replication={dimensions.join('x')} data-cell-count={cells.length} data-particle-count={allParticles.length} data-visible-count={particles.length} data-projection={orthographic ? 'orthographic' : 'perspective'} data-direction={preset}>
    <div className="feedback-view-controls"><button onClick={() => { view.reset(); onProjection('perspective') }}>重置视角</button>{['100', '110', '111'].map(d => <button key={d} className={preset === d ? 'active' : ''} onClick={() => { view.choose(d); onProjection('orthographic') }}>沿 [{d}] {d === '110' ? '面对角线' : d === '111' ? '体对角线' : '晶轴'}</button>)}<button onClick={() => { view.reset(); onProjection('perspective') }}>默认立体</button><button onClick={() => { if (preset in directions) view.choose('free'); onProjection(orthographic ? 'perspective' : 'orthographic') }}>{orthographic ? '切换透视' : '切换正交'}</button><ZoomButtons view={view} /></div>
    <p className="view-status">方向：{['100', '110', '111'].includes(preset) ? `[${preset}]` : preset === 'default' ? '默认立体' : preset === 'free' ? '自由旋转（非精确晶向）' : preset} · {orthographic ? '正交投影' : '透视'}；方向与投影方式独立。</p>
    <div className="feedback-view-controls"><label>子晶格<select aria-label="晶胞子晶格" value={elementFilter} onChange={e => setElementFilter(e.target.value)}><option value="all">完整结构</option>{Object.keys(unitCellCounts(scenario)).map(e => <option key={e} value={e}>{e} 位点 / 子晶格</option>)}</select></label><button onClick={() => setDepthList(v => !v)}>查看投影重叠 / 深度列表</button></div>
    <svg className="reasoning-model spatial-svg unit-cell-svg" viewBox="0 0 420 310" role="img" aria-label={`${scenario.title}，可自由旋转缩放`} {...view.events}>
      {cells.flatMap(c => { const points = corners.map(p => project(add(p, c.offset))); return edges.map(([a, b]) => <line key={`${c.id}-${a}-${b}`} className="cell-edge-3d" x1={points[a]!.x} y1={points[a]!.y} x2={points[b]!.x} y2={points[b]!.y} />) })}
      {projected.map(p => <g key={p.instanceId} className={`cell-particle ${p.aliases.includes(selected ?? '') || `${p.element.toLowerCase()}-${p.position}` === selected ? 'selected' : ''} ${transparent ? 'transparent' : ''} ${viewMode === 'shared' && p.sharedBy > 1 ? 'shared' : ''}`} data-site-id={p.id} data-world={p.point.join(',')} data-position={p.position} data-shared-by={p.sharedBy} data-contribution={p.contribution} onClick={() => onSelect(p.id)}><circle cx={p.screen.x} cy={p.screen.y} r={10 * p.screen.scale} className={`element-${p.element.toLowerCase()}`} /><text x={p.screen.x} y={p.screen.y + 3}>{p.element}</text><title>{p.element} · {p.point.join(',')} · {p.position} · 深度 {p.screen.z.toFixed(3)} · 贡献 1/{p.sharedBy}</title></g>)}
      <g className="crystal-axes">{([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((axis, i) => { const o = spatialProject([0, 0, 0], basis, [0, 0, 0], 34); const end = spatialProject(axis, basis, [0, 0, 0], 34); return <g key={i}><line x1="45" y1="270" x2={45 + end.x - o.x} y2={270 + end.y - o.y} /><text x={45 + (end.x - o.x) * 1.25} y={270 + (end.y - o.y) * 1.25}>{['a', 'b', 'c'][i]}</text></g> })}</g>
    </svg>
    <p className="model-observation">{scenario.latticeParameters}</p>
    <p className="model-observation">示意半径，不代表真实离子尺寸或相切。重叠不是粒子减少。常规晶胞显示 {scenario.particles.length}；共享有效 {Object.entries(unitCellCounts(scenario)).map(([e, n]) => `${e}=${n}`).join('，')}；周期基元 {scenario.periodicBasis.length}；当前复制唯一物理位点 {allParticles.length}（共享边界已去重）。</p>
    {depthList && <label className="depth-list">按深度点选所有投影位点<select aria-label="投影深度位点" value="" onChange={e => onSelect(e.target.value)}><option value="">选择位点（不因重叠删点）</option>{projected.map(p => <option key={p.instanceId} value={p.id}>{p.element} ({p.point.join(',')}) 深度 {p.screen.z.toFixed(3)}</option>)}</select></label>}
    {viewMode === 'coordination' && <section className="coordination-panel" data-coordination={neighbors.length}><b>周期配位：{periodicCenter.element} → {neighbors[0]?.element}，最近邻 {neighbors.length}</b><p>包含晶胞外邻居；以所选元素为中心，距离 {neighbors[0]?.distance.toFixed(5)} a。切换子晶格后请选择该元素位点，可看反向配位。</p><svg viewBox="0 0 420 310" aria-label="包含周期边界外粒子的最近邻配位环境" className="coordination-svg">{neighbors.map(n => { const p = localProject(n.point); const c = localProject(periodicCenter.fractional); return <g key={n.id}><line x1={c.x} y1={c.y} x2={p.x} y2={p.y} className="coordination-link" /><circle cx={p.x} cy={p.y} r="13" /><text x={p.x} y={p.y + 4}>{n.element}</text></g> })}{(() => { const p = localProject(periodicCenter.fractional); return <g><circle cx={p.x} cy={p.y} r="18" className="coordination-center" /><text x={p.x} y={p.y + 4}>{periodicCenter.element}</text></g> })()}</svg></section>}
    <div className="count-table"><table><caption>位点计数（单个常规晶胞；表格与模型双向联动）</caption><thead><tr><th>位置</th><th>显示</th><th>共享</th><th>单个</th><th>有效</th></tr></thead><tbody>{scenario.sites.map(site => <tr key={site.id} className={selected === site.id || selectedParticle.id === selected && selectedParticle.element === site.element && selectedParticle.position === site.position ? 'selected' : ''} onClick={() => onSelect(site.id)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && onSelect(site.id)}><td>{site.element} · {site.position}</td><td>{site.displayed}</td><td>{site.sharedBy}</td><td>1/{site.sharedBy}</td><td>{site.displayed / site.sharedBy}</td></tr>)}</tbody></table><b>约化化学式 {formula.formula} · 常规晶胞化学式单元数 {formula.units}</b></div>
  </div>
}

export function PackingStage({ scenario, state, cameraRevision }: { scenario: Extract<TeachingScenario, { type: 'packing' }>; state: ModelState; cameraRevision?:number }) {
  const view = useView(-20, 55); const [contacts, setContacts] = useState(false); const [transparent, setTransparent] = useState(false); const [hollows, setHollows] = useState(false)
  const [mode,setMode] = useState<'simple'|'solid'>('solid')
  const [perspective,setPerspective] = useState(state.camera==='perspective')
  const resetView = view.reset
  useEffect(() => { resetView();setPerspective(state.camera==='perspective') }, [state.camera,scenario.id,resetView,cameraRevision])
  const count = Math.max(1, state.layers.length); const spheres = useMemo(() => generatePacking(scenario.packing, count, 1), [scenario.packing, count]); const pairs = useMemo(() => packingContacts(spheres), [spheres])
  const bb = bounds(spheres.map(s => s.center), 1); const preset = view.preset === 'default' ? state.camera : view.preset
  const basis = preset === 'top' ? directionBasis([0,0,-1]) : preset === 'side' ? directionBasis([1,0,0]) : packingBasis(view.yaw,view.pitch)
  const scale = fittedScale(spheres.map(s => s.center), basis, bb.center, 1.15) * view.zoom; const project = (p: Vec3) => { const q=spatialProject(p,basis,bb.center,scale);const factor=perspective?40/(40+q.z):1;return {...q,x:210+(q.x-210)*factor,y:150+(q.y-150)*factor,scale:factor} }
  const sorted = spheres.map(s => ({ ...s, screen: project(s.center) })).sort((a, b) => b.screen.z - a.screen.z)
  const central = spheres.filter(s => s.index === Math.floor(count / 2)).sort((a, b) => Math.hypot(a.center[0], a.center[1]) - Math.hypot(b.center[0], b.center[1]))[0]!
  const highlightPairs = pairs.filter(([a, b]) => a.id === central.id || b.id === central.id); const neighbors = highlightPairs.length
  return <div className="packing-stage spatial-stage feedback-stage" data-renderer="packing-3d" data-display-mode={mode} data-model-spheres={JSON.stringify(spheres)} data-layers={Array.from({ length: count }, (_, i) => spheres.find(s => s.index === i)!.layer).join('')} data-contact-count={pairs.length}>
    <div className="feedback-view-controls"><button aria-pressed={mode==='simple'} className={mode==='simple'?'active':''} onClick={()=>setMode('simple')}>简洁示意</button><button aria-pressed={mode==='solid'} className={mode==='solid'?'active':''} onClick={()=>setMode('solid')}>实体相切</button><button aria-pressed={contacts} onClick={() => setContacts(v => !v)}>高亮接触</button><button aria-pressed={transparent} onClick={() => setTransparent(v => !v)}>透明球体</button><button aria-pressed={hollows} onClick={() => setHollows(v => !v)}>显示层间凹位</button><button onClick={() => {view.choose('top');setPerspective(false)}}>层平面俯视</button><button onClick={() => {view.choose('side');setPerspective(false)}}>堆积侧视</button><button onClick={()=>{view.reset();view.choose('perspective');setPerspective(true)}}>立体落位 / 重置立体视角</button><ZoomButtons view={view} /></div>
    <p className="layer-legend">{(['A','B','C'] as const).map(l=><span key={l}><i style={{background:mode==='solid'?layerColors[l]:undefined}} className={`legend-${l.toLowerCase()}`}/>{l} 层 </span>)} · 世界半径 r=1</p>
    {mode==='solid' ? <TangentSphereCanvas frame={{spheres,basis,center:bb.center,scale,transparent,perspective,representative:contacts?central.id:null,hollows:(hollows||state.visible.hollows)?layerHollows(scenario.packing):[]}} label={`${scenario.packing} 真实三维实体相切球面，拖动旋转`} events={view.events} onZoom={factor=>view.setZoom(z=>Math.max(.55,Math.min(2,z*factor)))}/> : <svg className="reasoning-model spatial-svg packing-svg" viewBox="0 0 420 310" role="img" aria-label={`${scenario.packing} 世界坐标等半径硬球简洁示意`} {...view.events}><defs>{['A', 'B', 'C'].map((l, i) => <radialGradient id={`packing-${scenario.id}-${l}`} key={l} cx="30%" cy="25%"><stop offset="0" stopColor="#fff" /><stop offset=".32" stopColor={['#d58a42', '#559fbd', '#9576bc'][i]} /><stop offset="1" stopColor={['#854518', '#215771', '#503473'][i]} /></radialGradient>)}</defs>
      {sorted.map(s => <g key={s.id} data-sphere-id={s.id} data-center={s.center.join(',')} data-radius={s.radius}><circle cx={s.screen.x} cy={s.screen.y} r={s.radius * scale*s.screen.scale} fill={`url(#packing-${scenario.id}-${s.layer})`} fillOpacity={transparent ? .35 : 1} stroke="none" /><title>{s.id} · {s.layer} · ({s.center.join(',')}) · r=1</title></g>)}
      {contacts && highlightPairs.map(([a, b]) => { const p = project(a.center); const q = project(b.center); const touch = project(mul(add(a.center, b.center), .5)); return <g key={`${a.id}:${b.id}`} className="contact-overlay"><line x1={p.x} y1={p.y} x2={q.x} y2={q.y} /><circle cx={touch.x} cy={touch.y} r="3" /><title>代表中心球接触：球心距 {distance(a.center, b.center).toFixed(7)} = r₁+r₂=2</title></g> })}
      {(hollows || state.visible.hollows) && layerHollows(scenario.packing).map((p, i) => { const q = project(p); return <g key={i} className="hollow-mark"><circle cx={q.x} cy={q.y} r="5" /><title>A 层三球之间的二维凹位；下一层球心升高 √(8/3) 后落位，不是四面体空隙中心。</title></g> })}
    </svg>}
    <p className="model-observation">{mode==='solid'?'真实球面求交 · 默认不透明':'原简洁示意'} · {perspective?'透视':'正交'}投影；横向拖动旋转，竖向触摸保留页面滚动；按钮缩放{mode==='solid'?'，也可滚轮缩放':''}。{transparent&&mode==='solid'&&'透明辅助仅合成沿视线最近三个球面，用于辨认落位，不是物理折射。'}</p>
    <p className="model-observation">{scenario.packing === 'SC' ? 'SC：正方层 AA，棱向相切，a=2r。' : scenario.packing === 'BCC' ? 'BCC：正方层 AB，体对角线接触，a=4r/√3；棱向不相切，不是最密堆积。' : `${scenario.packing}：三角密排层，${scenario.packing === 'HCP' ? 'ABA 第三层回 A' : 'ABC 第三层占 C'}；理想层间距 √(8/3)r。`}无限晶体配位 {scenario.coordinationNumber}；占有率 {(100 * scenario.packingFraction).toFixed(2)}%。当前有限片段中心接触 {neighbors}（缺层/边界可少于晶体配位数）。</p>
    <p className="model-observation">三维相切按球心距=半径和验证。投影圆可遮挡或重叠，不能以二维圆外切判断。凹位为二维三球凹位，本轮不声称展示三维空隙。</p>
  </div>
}

export function OrganicStage({ scenario, state, onSelect }: { scenario: Extract<TeachingScenario, { type: 'organic-geometry' }>; state: ModelState; onSelect: (id: string) => void }) {
  const view = useView(-20, 18); const [hydrogens, setHydrogens] = useState(false); const [trans, setTrans] = useState(false)
  const model = scenario.structure; const coords = organicCoordinates(model, state.rotationBond ?? scenario.rotatableBonds[0], state.rotation, trans)
  const bb = bounds(Object.values(coords), .35); const scale = 205 * view.zoom / bb.radius
  const preset = view.preset === 'default' && directions[state.camera] ? state.camera : view.preset
  const basis = preset === 'front' ? directionBasis([0, 0, 1]) : preset === 'side' ? directionBasis([1, 0, 0]) : cameraBasis(view.yaw, view.pitch)
  const project = (p: Vec3) => spatialProject(p, basis, bb.center, scale)
  const points = model.atomData.filter(a => hydrogens || a.element !== 'H').map(a => ({ ...a, screen: project(coords[a.id]!) })).sort((a, b) => b.screen.z - a.screen.z)
  const visibleIds = new Set(points.map(p => p.id)); const selection = state.selected.filter(id => id in coords); const selectedPoints = selection.map(id => coords[id]!); const geometry = selectedGeometry(selectedPoints)
  const allGeometry = selectedGeometry(Object.values(coords)); const conclusion = analyzeOrganicSelection(scenario, selection)
  const patch = planePatch(selectedPoints).map(project)
  const certainty = conclusion === 'guaranteed-collinear' ? '结构保证：所选范围一定共线（因此共面），无唯一平面。' : conclusion === 'guaranteed-planar' ? '结构保证：所选范围在声明模型及允许变化中一定共面。' : '结构规则：所选范围未获得一定共面保证；当前共面不能推出必然。'
  return <div className="spatial-stage feedback-stage" data-renderer="organic-3d" data-conformation={JSON.stringify(coords)} data-current-planar={allGeometry.planar} data-selected-planar={geometry.planar} data-selection-certainty={conclusion}>
    <div className="feedback-view-controls"><button onClick={() => setHydrogens(v => !v)}>{hydrogens ? '隐藏 H' : '显示 H'}</button><button onClick={() => view.choose('front')}>环平面正视 / 平面正视</button><button onClick={() => view.choose('side')}>平面侧视</button><button onClick={view.reset}>默认立体</button><button onClick={view.reset}>重置视角</button><button onClick={() => onSelect('__all__')}>选择全部原子（含 H）</button><ZoomButtons view={view} />{model.stereoAlternative && <button onClick={() => setTrans(v => !v)}>加载{trans ? '顺式' : '反式'}-2-丁烯（另一异构体）</button>}</div>
    <p className="model-observation">当前对象：{scenario.structureName}{model.stereoAlternative ? trans ? ' · 反式' : ' · 顺式' : ''}；拖动空白处只旋转视角，点击原子追加/取消选择。{scenario.rotatableBonds.length ? `可调指定单键 ${state.rotationBond ?? scenario.rotatableBonds[0]} 的相对二面角。` : '该场景没有可自由旋转的单键。'}</p>
    <svg className="reasoning-model spatial-svg organic-model" viewBox="0 0 420 310" role="img" aria-label={`${scenario.structureName}：明确原子和键拓扑的三维教学模型`} data-rotation={state.rotation} data-locked={state.locked} data-view={preset} {...view.events}>
      {patch.length > 0 && <polygon points={patch.map(p => `${p.x},${p.y}`).join(' ')} className="plane-mark" data-geometric-plane="true" />}
      {geometry.collinear && selectedPoints.length >= 3 && (() => { const ends = selectedPoints.map(project).sort((a, b) => a.x - b.x || a.y - b.y); return <line className="collinear-mark" x1={ends[0]!.x} y1={ends[0]!.y} x2={ends.at(-1)!.x} y2={ends.at(-1)!.y} /> })()}
      {model.bondData.filter(b => visibleIds.has(b.from) && visibleIds.has(b.to)).map(b => { const a = project(coords[b.from]!); const c = project(coords[b.to]!); const length = Math.max(1, Math.hypot(c.x - a.x, c.y - a.y)); const ox = -(c.y - a.y) / length * 3.5; const oy = (c.x - a.x) / length * 3.5; const offsets = b.order === 3 ? [-1, 0, 1] : b.order === 2 ? [-.7, .7] : [0]; return <g key={b.id} data-bond-id={b.id} data-from={b.from} data-to={b.to} data-order={b.order} data-aromatic={b.aromatic} className={`organic-bond ${state.selectedBonds.includes(b.id) ? 'selected-bond' : ''}`}>{offsets.map(o => <line key={o} x1={a.x + ox * o} y1={a.y + oy * o} x2={c.x + ox * o} y2={c.y + oy * o} />)}{b.aromatic && (() => { const ringCenter = project([0, 0, 0]); const mid = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }; const v = { x: (ringCenter.x - mid.x) * .13, y: (ringCenter.y - mid.y) * .13 }; return <line x1={a.x * .85 + c.x * .15 + v.x} y1={a.y * .85 + c.y * .15 + v.y} x2={c.x * .85 + a.x * .15 + v.x} y2={c.y * .85 + a.y * .15 + v.y} className="aromatic-line" /> })()}<title>{b.id} · {b.aromatic ? '芳香等价键' : `${b.order} 键`} · {b.from}—{b.to}</title></g> })}
      {points.map(p => <g key={p.id} data-atom-id={p.id} data-element={p.element} data-role={p.role} className={`${state.selected.includes(p.id) ? 'selected' : ''} atom-${p.element.toLowerCase()}`} onClick={() => onSelect(p.id)}><circle cx={p.screen.x} cy={p.screen.y} r={p.element === 'H' ? 9 : 14} /><text x={p.screen.x} y={p.screen.y + 4}>{p.element}</text><title>{p.id} · {p.element} · {p.role} · ({coords[p.id]!.map(n => n.toFixed(3)).join(',')})</title>{p.role === 'methyl-carbon' && <text x={p.screen.x} y={p.screen.y + 30} className="methyl-label">甲基碳</text>}</g>)}
    </svg>
    <section className="organic-observations"><p>当前构象（全部 {model.atomData.length} 原子，含 H）：{allGeometry.collinear ? '共线，因而共面' : allGeometry.planar ? '坐标共面' : '坐标不共面'}。{!hydrogens && 'H 暂时隐藏，仍参与计算。'}</p><p>所选 {selection.length} 个：{selection.join('、') || '尚未选择'}。{geometry.note}</p><p>{selection.length >= 3 ? certainty : '结构结论需先选择至少三个原子，不能混用全部/局部/所选范围。'}</p><p>{model.teachingNote}</p></section>
  </div>
}
