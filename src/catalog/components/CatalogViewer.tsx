import { coordinateLabels } from '../displayDraft'
import {createScopedViewer,releaseViewer} from '../../viewerLifetime'
import { useEffect, useRef, useState } from 'react'
import * as $3Dmol from '3dmol'
import type { GLViewer } from '3dmol'
import type { CatalogRecord } from '../api'
import { structureUrl } from '../api'
import { DISPLAY_STYLE_PRESETS } from '../schema'

type ModelStyle = 'ball-stick' | 'stick' | 'space-fill' | 'surface'

export function CatalogViewer({ record }: { record: CatalogRecord }) {
  const host = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<GLViewer | null>(null)
  const [style, setStyle] = useState<ModelStyle>(record.entity.kind === 'biomolecule' ? 'surface' : 'ball-stick')
  const [state, setState] = useState('正在读取离线结构…')
  const preset = DISPLAY_STYLE_PRESETS[record.entity.kind]
  const displayName = record.entity.nameZhStatus === 'pending' || !record.entity.nameZh ? record.entity.nameEn : record.entity.nameZh

  useEffect(() => {
    if (!host.current) return
    const viewer = createScopedViewer(()=>$3Dmol.createViewer(host.current!, { backgroundColor: preset.background, antialias: true }))
    viewerRef.current = viewer
    const observer = new ResizeObserver(() => viewer.resize().render())
    observer.observe(host.current)
    return () => { observer.disconnect(); releaseViewer(viewer); viewerRef.current = null }
  }, [preset.background])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    const controller = new AbortController()
    setState('正在读取离线结构…')
    viewer.clear()
    fetch(structureUrl(record), { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error(`结构文件读取失败（HTTP ${response.status}）`)
      const content = await response.text()
      const format = record.entity.structureFormat === 'mmcif' ? 'cif' : record.entity.structureFormat
      const model = viewer.addModel(content, format)
      if (record.entity.kind === 'biomolecule') {
        viewer.setStyle({ hetflag: false }, { cartoon: { color: 'spectrum' } })
        viewer.setStyle({ hetflag: true }, { stick: { radius: .12 }, sphere: { scale: .28 } })
      } else {
        viewer.setStyle({}, { stick: { radius: preset.bondRadius }, sphere: { scale: .3 } })
      }
      if (record.entity.kind === 'crystal') viewer.addUnitCell(model)
      viewer.zoomTo().render()
      setState('')
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState(error instanceof Error ? error.message : '结构读取失败')
    })
    return () => controller.abort()
  }, [preset.bondRadius, record])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || state) return
    if (record.entity.kind === 'biomolecule') {
      if (style === 'surface') {
        viewer.setStyle({ hetflag: false }, { cartoon: { color: 'spectrum' } })
      } else {
        viewer.setStyle({}, style === 'space-fill' ? { sphere: { scale: .9 } } : { stick: { radius: style === 'stick' ? .18 : .12 }, sphere: style === 'ball-stick' ? { scale: .25 } : {} })
      }
    } else {
      viewer.setStyle({}, style === 'space-fill' ? { sphere: { scale: .92 } } : style === 'stick' ? { stick: { radius: .2 } } : { stick: { radius: .14 }, sphere: { scale: .31 } })
    }
    viewer.render()
  }, [record.entity.kind, state, style])

  return <div className="catalog-viewer-wrap">
    <div className="catalog-viewer" ref={host} aria-label={`${displayName} 三维结构，可拖动旋转和滚轮缩放`} />
    {state && <div className="catalog-viewer-state" role="status">{state}</div>}
    <div className="catalog-style-switch" aria-label="结构显示方式">
      {(['ball-stick', 'stick', 'space-fill'] as ModelStyle[]).map((value) => <button className={style === value ? 'active' : ''} onClick={() => setStyle(value)} key={value}>{value === 'ball-stick' ? '球棍' : value === 'stick' ? '棍状' : '空间填充'}</button>)}
      {record.entity.kind === 'biomolecule' && <button className={style === 'surface' ? 'active' : ''} onClick={() => setStyle('surface')}>卡通+配体</button>}
    </div>
    <span className="catalog-coordinate-badge">坐标：{coordinateLabels[record.entity.coordinateProvenance.kind]}</span>
  </div>
}
