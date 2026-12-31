import { useEffect, useState } from 'react'
import { apiRequest } from '../../chemistry/http'
import type { SceneDocument } from '../../scene/core'

// Session-only, keyed by the exact SDF submitted to the local depiction endpoint.
// Cap both count and combined string length, including the keys.
const diagrams = new Map<string, string>()
const maxChars = 512 * 1024

function rememberDiagram(data: string, png: string) {
  if (!png || data.length + png.length > maxChars) return
  diagrams.delete(data)
  diagrams.set(data, png)
  let size = 0
  for (const [key, value] of diagrams) size += key.length + value.length
  for (const [key, value] of diagrams) {
    if (diagrams.size <= 8 && size <= maxChars) break
    diagrams.delete(key)
    size -= key.length + value.length
  }
}

export function StructureDiagram({ doc }: { doc: SceneDocument | null }) {
  const structures = doc?.views.flatMap(v=>{
    const s = doc.structures.find(item=>item.id===v.structureId)
    return s?.snapshot?.format==='sdf' && s.provenance?.origin==='computed' ? [s] : []
  }) ?? []
  const [chosen, setChosen] = useState('')
  const current = structures.find(s=>s.id===chosen) ?? structures.at(-1)
  const [expanded, setExpanded] = useState(true)
  const data = current?.snapshot?.data
  const [image, setImage] = useState<{data:string; png?:string}>()
  useEffect(()=>{
    if (!data || !expanded) return
    const cached = diagrams.get(data)
    if (cached) {
      rememberDiagram(data, cached)
      setImage({data, png: cached})
      return
    }
    const controller = new AbortController()
    void apiRequest<{png:string}>('/api/chem/depiction',{
      method:'POST',body:JSON.stringify({structure:data,format:'sdf'}),signal:controller.signal,
    }).then(({png})=>{
      if (controller.signal.aborted) return
      rememberDiagram(data, png)
      setImage({data,png})
    }).catch(()=>{ if (!controller.signal.aborted) setImage({data}) })
    return ()=>controller.abort()
  },[data,expanded])
  if (!data || !current) return null
  return <aside className="ui2-molecule-diagram" aria-label="二维结构">
    <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>二维结构 {expanded?'−':'+'}</button>
    {expanded && <>
      {structures.length>1 && <select aria-label="二维结构对象" value={current.id} onChange={e=>setChosen(e.target.value)}>
        {structures.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}
      </select>}
      {image?.data!==data ? <small>正在计算二维布局…</small> : image.png ?
        <img alt={current.title+' 二维结构'} src={'data:image/png;base64,'+image.png} /> : <small>本机未能生成结构图</small>}
      <small>{current.title} · {current.snapshot?.formula} · RDKit</small>
    </>}
  </aside>
}
