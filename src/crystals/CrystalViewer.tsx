import {createScopedViewer,releaseViewer} from '../viewerLifetime'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as $3Dmol from '3dmol'
import type { GLViewer } from '3dmol'
import { Download, RotateCcw } from 'lucide-react'
import { allowedSupercells, cellCorners, displaySites, type DisplaySite } from './geometry'
import type { CrystalStructure } from './schema'
import { elementColor, paintAtomLabels } from './atomLabels'
export function CrystalViewer({ structure: s }: { structure: CrystalStructure }) {
  const host = useRef<HTMLDivElement>(null); const viewerRef = useRef<GLViewer | null>(null)
  const labelCanvas=useRef<HTMLCanvasElement>(null);const pointsRef=useRef<DisplaySite[]>([]);const radiusRef=useRef(.3);const labelsEnabled=useRef(true)
  const [size,setSize] = useState(1); const [frame,setFrame] = useState(true); const [legend,setLegend] = useState(true)
  const [labels,setLabels]=useState(true)
  const [selected,setSelected] = useState<DisplaySite | null>(null); const [error,setError] = useState('')
  const allowed = useMemo(() => allowedSupercells(s),[s])
  const elements = useMemo(() => [...new Set(s.basis.map(p => p.element))].sort(),[s])
  useEffect(() => {
    if (!host.current) return
    const element = host.current
    const viewer = createScopedViewer(()=>$3Dmol.createViewer(element,{backgroundColor:'#f6f4ef',antialias:true,minimumZoomToDistance:.1}))
    viewerRef.current=viewer
    viewer.setViewChangeCallback(()=>{if(labelCanvas.current)paintAtomLabels(viewer,element,labelCanvas.current,pointsRef.current,radiusRef.current,labelsEnabled.current)})
    const observer = new ResizeObserver(() => viewer.resize().render()); observer.observe(host.current)
    return () => { observer.disconnect(); releaseViewer(viewer); viewerRef.current=null; element.replaceChildren() }
  },[])
  useEffect(() => { setSize(1); setSelected(null) },[s.id])
  useEffect(() => {
    const viewer=viewerRef.current; if (!viewer) return
    viewer.clear(); setSelected(null); setError('')
    try {
      const points=displaySites(s,allowed.includes(size)?size:1)
      const model=viewer.addModel()
      model.addAtoms(points.map((p,i) => ({serial:i,elem:p.site.element==='A'?'C':p.site.element,x:p.point[0],y:p.point[1],z:p.point[2],bonds:[],bondOrder:[],properties:{siteIndex:i}})))
      const radius = Math.max(.13,Math.min(.45,Math.min(s.cell.a,s.cell.b,s.cell.c)*.095))
      pointsRef.current=points;radiusRef.current=radius
      points.forEach((p,i) => model.setStyle({serial:i},{sphere:{radius,color:elementColor(p.site.element),opacity:p.site.occupancy<.999?.55:1}}))
      model.setClickable({},true,(atom: { serial?: number }) => {
        const p=points[Number(atom.serial)]; if (!p) return
        setSelected(p)
      })
      if(frame){
        const corners=cellCorners(s,size)
        for(let i=0;i<8;i++) for(const bit of [1,2,4]) if((i&bit)===0){const a=corners[i]!; const b=corners[i|bit]!; viewer.addLine({start:{x:a[0],y:a[1],z:a[2]},end:{x:b[0],y:b[1],z:b[2]},color:'#526c62',linewidth:1.4})}
      }
      viewer.zoomTo(); viewer.rotate(25,'x'); viewer.rotate(-25,'y'); viewer.zoom(.85); viewer.render()
      if (host.current) { host.current.dataset.rendered=s.id; host.current.dataset.displayedSites=String(points.length) }
    } catch(e) { setError(e instanceof Error?e.message:'模型显示失败') }
  },[s,size,frame,allowed])
  useEffect(()=>{labelsEnabled.current=labels;viewerRef.current?.render()},[labels])
  useEffect(()=>{const v=viewerRef.current;if(!v)return;v.removeAllLabels();if(selected)v.addLabel(`${selected.site.element} · ${selected.site.id}`,{position:{x:selected.point[0],y:selected.point[1],z:selected.point[2]},fontSize:12,backgroundColor:'#16231f',backgroundOpacity:.9,fontColor:'#ffffff'});v.render()},[selected])
  const reset=()=>{ const v=viewerRef.current; if(v){v.setView([0,0,0,0,0,0,0,1]);v.zoomTo();v.rotate(25,'x');v.rotate(-25,'y');v.zoom(.85);v.render()} }
  const exportPng=async()=>{const v=viewerRef.current,overlay=labelCanvas.current;if(!v||!overlay)return;const image=new Image();image.src=v.pngURI();await image.decode();const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const ctx=canvas.getContext('2d');if(!ctx)return;ctx.drawImage(image,0,0);ctx.drawImage(overlay,0,0,canvas.width,canvas.height);const a=document.createElement('a');a.href=canvas.toDataURL('image/png');a.download=`${s.id}-${size}x${size}x${size}.png`;a.click()}
  return <section className="crystal-viewport-section" aria-label="晶胞三维浏览">
    <div className="crystal-toolbar">
      <label>超胞 <select value={size} onChange={e=>setSize(Number(e.target.value))} aria-label="晶胞超胞"><option value={1}>单胞</option>{[2,3].map(n=><option key={n} value={n} disabled={!allowed.includes(n)}>{n}×{n}×{n}{!allowed.includes(n)?'（超过位点上限）':''}</option>)}</select></label>
      <button onClick={reset}><RotateCcw size={15}/>重置</button>
      <button aria-label="晶胞缩小" onClick={()=>viewerRef.current?.zoom(.8).render()}>−</button><button aria-label="晶胞放大" onClick={()=>viewerRef.current?.zoom(1.2).render()}>＋</button>
      <label><input type="checkbox" checked={frame} onChange={e=>setFrame(e.target.checked)}/>晶胞框</label>
      <label><input type="checkbox" checked={legend} onChange={e=>setLegend(e.target.checked)}/>图例</label>
      <label><input type="checkbox" aria-label="球上元素标记" checked={labels} onChange={e=>setLabels(e.target.checked)}/>元素标记</label>
      <button onClick={exportPng} disabled={!!error}><Download size={15}/>PNG</button>
    </div>
    <div className="crystal-canvas-wrap"><div className="crystal-canvas" ref={host} aria-label={`${s.nameZh} 三维晶胞，拖动旋转、滚轮缩放`} /><canvas className="crystal-atom-labels" ref={labelCanvas} aria-hidden="true"/>{error&&<p role="alert" className="crystal-view-error">{error}</p>}<span className="crystal-view-caption">{s.sourceKind==='ideal'?'归一化理想模型':'真实晶格 · 示意半径'} · 拖动旋转 / 滚轮缩放{labels?' · 密集标记可放大查看':''}</span></div>
    {legend&&<div className="crystal-legend" aria-label="元素图例">{elements.map(e=><span key={e}><i style={{background:elementColor(e)}}/>{e}</span>)}</div>}
    <div className="crystal-site" aria-live="polite"><label>选中位点 <select aria-label="选中晶胞位点" value={selected?.sourceSiteId??''} onChange={e=>{const p=displaySites(s,1,false).find(p=>p.sourceSiteId===e.target.value);setSelected(p??null)}}><option value="">点击原子或选择位点</option>{s.basis.map(p=><option key={p.id} value={p.id}>{p.element} · {p.id}</option>)}</select></label>
      {selected&&<dl><div><dt>位点 / 元素</dt><dd>{selected.site.id} / {selected.site.element}</dd></div><div><dt>分数坐标</dt><dd>{selected.fractional.map(x=>x.toFixed(5)).join(', ')}</dd></div><div><dt>Cartesian ({s.cell.unit==='angstrom'?'Å':'归一化'})</dt><dd>{selected.point.map(x=>x.toFixed(4)).join(', ')}</dd></div><div><dt>占位 / 无序组</dt><dd>{selected.site.occupancy} / {selected.site.disorderGroup??'未标注'}</dd></div><div><dt>展示副本</dt><dd>{selected.boundaryCopy?'边界副本，不重复计数':`周期平移 (${selected.translation.join(', ')})`}</dd></div></dl>}
    </div>
  </section>
}
