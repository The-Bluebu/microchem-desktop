import { useEffect, useState } from 'react'
import { z } from 'zod'
import type { CatalogRecord } from './api'
import { localizedName } from './localization'

export const coordinateLabels = {
  experimental: '实验测定', 'database-computed': '数据库计算',
  'locally-generated': '本机生成', 'teaching-idealized': '理想教学模型',
}
export const renderingLabels = { supported: '可正常展示', degraded: '部分支持', unsupported: '暂不支持' }
export const canDisplay = ({entity}: CatalogRecord) => entity.renderSupport.level !== 'unsupported'
export const canGrade = ({entity}: CatalogRecord) =>
  entity.teachingSupport === 'reviewed-teachable' && entity.review.teacherReviewed && Boolean(entity.molecularGraph)

const key = 'microchem:catalog-presentation-draft:v1'
const schema = z.array(z.object({ ref:z.string(), title:z.string(), note:z.string().max(2000) }).strict())
export type Material = z.infer<typeof schema>[number]

// Do not remap a missing record by title, translated synonym or formula.
export function materialRef({entity,pack}:CatalogRecord) {
  return JSON.stringify([pack.packId, pack.packVersion, entity.id, entity.structurePath,
    pack.assetHashes[entity.structurePath], entity.sourceReferences.map(r=>r.rawSha256)])
}

export function appendMaterial(items:Material[], record:CatalogRecord) {
  if (!canDisplay(record)) throw Error('当前结构不支持展示。')
  const ref = materialRef(record)
  if (items.some(item=>item.ref===ref)) return items
  return [...items,{ref,title:localizedName(record.entity).title,note:''}]
}

function load() {
  try {
    const raw = localStorage.getItem(key)
    return {raw,items:schema.parse(JSON.parse(raw ?? '[]'))}
  } catch { return null }
}

export function useDisplayDraft() {
  const [draft,setDraft] = useState(load)
  const [error,setError] = useState('')
  useEffect(()=>{
    const update = (event:StorageEvent) => {
      if (event.key===key || event.key===null) { setDraft(load()); setError('') }
    }
    window.addEventListener('storage',update)
    return ()=>window.removeEventListener('storage',update)
  },[])
  function save(items:Material[]) {
    if (!draft) return
    try {
      if (localStorage.getItem(key)!==draft.raw) {
        setDraft(load())
        setError('另一窗口已更新草稿，本次更改未保存。请检查后重试。')
        return
      }
      const raw = JSON.stringify(schema.parse(items))
      localStorage.setItem(key, raw)
      setDraft({items,raw})
      setError('')
    } catch { setError('本机未能保存本次更改，请检查存储空间后重试。') }
  }
  return { items:draft?.items ?? [], save, error:draft ? error : '无法读取本机课程草稿，已保护原数据。', locked:!draft }
}
