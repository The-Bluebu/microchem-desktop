import { appendMaterial, materialRef, useDisplayDraft, canDisplay, canGrade, renderingLabels } from '../displayDraft'
import { ExternalLink, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { CatalogRecord } from '../api'
import { localizedCategory, localizedName, localizationLabels } from '../localization'
import { downloadBlob } from '../../export/exportUtils'
import { CatalogViewer } from './CatalogViewer'
import { bindingForEntity } from '../../workbench/bindings'
import { lessonByModule } from '../../workbench/lessons'
import { cloneBuiltinAsDraft } from '../../workbench/rules'

const supportLabels = { 'reviewed-teachable': '已审核，可教学判定', 'reviewed-display-only': '已审核，仅展示', 'machine-validated': '机器校验通过', 'pending-review': '待教师审核', 'out-of-scope': '展示用，当前判定范围外' } as const

export function CatalogDetail({record,onClose,showEnglish=true,draft}:{
  record:CatalogRecord; onClose:()=>void; showEnglish?:boolean; draft?:ReturnType<typeof useDisplayDraft>
}) {
  if (draft) return <Detail record={record} onClose={onClose} showEnglish={showEnglish} draft={draft} />
  return <StandaloneDetail record={record} onClose={onClose} />
}

function StandaloneDetail({record,onClose}:{record:CatalogRecord;onClose:()=>void}) {
  const draft = useDisplayDraft()
  return <Detail record={record} onClose={onClose} showEnglish draft={draft} standalone />
}

function Detail({ record, onClose, showEnglish, draft, standalone }: {
  record: CatalogRecord; onClose: () => void; showEnglish:boolean
  draft: ReturnType<typeof useDisplayDraft>; standalone?:boolean
}) {
  const { entity, pack } = record
  const {error, locked} = draft
  const added = draft.items.some(item=>item.ref===materialRef(record))
  const onAdd = () => draft.save(appendMaterial(draft.items,record))
  const cardRef = useRef<HTMLDivElement>(null)
  const canTask = canGrade(record)
  const name = localizedName(entity)
  const displayName = name.title
  const binding = bindingForEntity(entity)
  const canCourse = canDisplay(record)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null; const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'
    cardRef.current?.querySelector<HTMLElement>('button')?.focus()
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key !== 'Tab' || !cardRef.current) return
      const focusable = [...cardRef.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],select,input')]
      if (!focusable.length) return
      const first = focusable[0]!; const last = focusable[focusable.length - 1]!
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', keyboard)
    return () => { document.removeEventListener('keydown', keyboard); document.body.style.overflow = overflow; previous?.focus() }
  }, [onClose])
  const exportRecord = () => {
    const details = {
      id: entity.id, title: name.title, englishName: name.englishName, aliases: name.aliases, originalAliases: entity.synonyms,
      systematicName: name.systematic, formula: name.formula, originalFormula: entity.formula,
      netCharge: entity.netCharge, structureFormat: entity.structureFormat, sourceIds: entity.sourceIds,
      inchikey: entity.inchikey, canonicalSmiles: entity.canonicalSmiles, localizationState: name.state,
      localizationNote: name.note, chineseNameSource: name.chineseNameSource,
      identityEvidence: name.identityEvidence, sources: entity.sourceReferences,
      coordinateProvenance: entity.coordinateProvenance, teachingSupport: entity.teachingSupport, review: entity.review,
    }
    downloadBlob(new Blob([JSON.stringify(details, null, 2)], { type: 'application/json;charset=utf-8' }), entity.id + '.json')
  }
  const createReasoningDraft = () => {
    if (!binding) return
    const base = lessonByModule.get(binding.modules[0]!); if (!base) return
    const draft = { ...cloneBuiltinAsDraft(base), title: `${displayName} · 结构素材课程草稿`, scenarioId: binding.scenarioId, sourceNotes: [...base.sourceNotes, `结构素材：${entity.id}（${entity.sourceReferences.map((ref) => `${ref.sourceDatabase} ${ref.sourceRecordId}`).join(' / ')}）`] }
    localStorage.setItem('microchem:active-reasoning-draft:v1', JSON.stringify(draft))
    const drafts = JSON.parse(localStorage.getItem('microchem:reasoning-lesson-drafts:v1') ?? '[]') as unknown[]
    localStorage.setItem('microchem:reasoning-lesson-drafts:v1', JSON.stringify([...drafts, draft]))
    window.location.hash = `#/workbench/${draft.module}/${draft.scenarioId}/edit`
  }
  return <div className="catalog-modal" role="dialog" aria-modal="true" aria-labelledby="catalog-detail-title">
    <div className="catalog-modal-card" ref={cardRef}>
      <button className="catalog-close" onClick={onClose} aria-label="关闭结构详情"><X /></button>
      {entity.kind === 'crystal' && <p><a href={`#/catalog?view=cells&q=${encodeURIComponent(entity.formula === 'formula unavailable' ? entity.nameZh || entity.nameEn : entity.formula)}`} onClick={onClose}>在晶胞结构库中浏览同组成结构</a></p>}
      <div className="catalog-detail-hero">
        <CatalogViewer record={record} />
        <div><span className={`support-pill ${entity.teachingSupport}`}>{supportLabels[entity.teachingSupport]}</span><h2 id="catalog-detail-title">{displayName}</h2>{showEnglish && name.englishName!==displayName && <p className="catalog-english" lang="en">{name.englishName}</p>}<strong>{name.formula}{entity.netCharge ? ` · 净电荷 ${entity.netCharge > 0 ? '+' : ''}${entity.netCharge}` : ''}</strong><p>{entity.coordinateProvenance.limitation}</p>
          <p>{localizationLabels[name.state]}{name.classroom ? ' · 高中常用' : ''}</p>
          {name.systematic && <p>系统名 {name.systematic}</p>}
          {name.aliases.length > 0 && <p>中文名与旧别名 {name.aliases.join('、')}</p>}
          {entity.synonyms.length > 0 && <details><summary>原始数据库别名</summary><p>{entity.synonyms.join(' · ')}</p></details>}
          {name.note && <p className="boundary-note">{name.note}</p>}
          {name.chineseNameSource && <p>
            <a href={name.chineseNameSource.url} target="_blank" rel="noreferrer">查看中文命名来源 <ExternalLink size={14} /></a>
            {' · '}{name.chineseNameSource.recordId}
            {name.chineseNameSource.cas && ' · CAS ' + name.chineseNameSource.cas}
          </p>}
          {name.identityEvidence && <p><a href={name.identityEvidence} target="_blank" rel="noreferrer">查看原始结构身份核对 <ExternalLink size={14} /></a></p>}
          <div className="catalog-actions">
            {added ? standalone ? <button disabled>已加入课程草稿</button> : <a className="catalog-open-draft" href="#/catalog?view=draft">查看课程草稿</a> :
              <button disabled={!canCourse || locked} onClick={onAdd}>添加到课程草稿</button>}
            {binding && canCourse && <button onClick={createReasoningDraft}>创建推演课草稿</button>}
            <button disabled={!canTask} title={canTask ? '' : '需要通过教学审核并具备可靠的分子连接信息'}>创建学生任务</button>
            <button onClick={exportRecord}>导出结构资料</button>
          </div>
          {error && <p role="alert">{error}</p>}
          {added && <p role="status">已加入本机课程草稿，可调整展示顺序并添加教学提示。</p>}
          {!canCourse && <small className="action-reason">此结构暂不支持三维展示，无法加入展示草稿。</small>}
          {!canTask && <small className="action-reason">{entity.kind==='crystal' ? '晶体可用于结构观察，不支持分子自动判题。' :
            !entity.review.teacherReviewed ? '自动判题需要先通过教师审核。' :
            !entity.molecularGraph ? '缺少可靠的分子连接信息，暂不支持自动判题。' : '该结构尚未获准用于自动判题。'}</small>}
        </div>
      </div>
      <div className="catalog-detail-grid">
        <section><h3>来源与许可</h3>{entity.sourceReferences.map((ref) => <article key={`${ref.sourceDatabase}-${ref.sourceRecordId}`}><b>{ref.sourceDatabase} · {ref.sourceRecordId}</b><p>{ref.sourceLicense}</p><p>{ref.sourceAttribution}</p><a href={ref.sourceUrl} target="_blank" rel="noreferrer">打开数据库记录 <ExternalLink size={14} /></a><small>修订：{ref.sourceRevision} · 获取：{new Date(ref.retrievedAt).toLocaleDateString()} · SHA-256 {ref.rawSha256.slice(0, 12)}…</small></article>)}</section>
        <section><h3>结构标识</h3><dl>
          <div><dt>结构 ID</dt><dd><code>{entity.id}</code></dd></div>
          {entity.inchikey && <div><dt>InChIKey</dt><dd><code>{entity.inchikey}</code></dd></div>}
          {entity.canonicalSmiles && <div><dt>SMILES</dt><dd><code>{entity.canonicalSmiles}</code></dd></div>}
        </dl></section>
        <section><h3>审核与边界</h3><dl><div><dt>课程类别</dt><dd>{localizedCategory(entity.category)}</dd></div><div><dt>渲染支持</dt><dd>{renderingLabels[entity.renderSupport.level]}</dd></div><div><dt>教学支持</dt><dd>{supportLabels[entity.teachingSupport]}</dd></div><div><dt>审核</dt><dd>{entity.review.teacherReviewed ? '教师已审核' : '尚未教师审核'}</dd></div><div><dt>内容包</dt><dd>{pack.packId} {pack.packVersion}</dd></div><div><dt>离线</dt><dd>{entity.offlineAvailable ? '可用' : '需联网'}</dd></div></dl><p>{entity.review.notes}</p>{entity.identityNotes && <p>{entity.identityNotes}</p>}{entity.knownLimitations.map((note) => <p className="boundary-note" key={note}>{note}</p>)}</section>
      </div>
    </div>
  </div>
}
