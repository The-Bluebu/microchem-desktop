import { coordinateLabels, useDisplayDraft } from '../displayDraft'
import { DisplayDraft } from './DisplayDraft'
import { ArrowLeft, Atom, Database, HardDrive, Search, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { loadCatalog, previewUrl, type CatalogLoadResult, type CatalogRecord } from '../api'
import { localizedCategory, localizedName, localizationLabels } from '../localization'
import { searchCatalog, type CatalogFilters } from '../search'
import { CatalogDetail } from './CatalogDetail'
import { ContentPackManager } from './ContentPackManager'
import { ReviewQueue } from './ReviewQueue'
import { bindingForEntity } from '../../workbench/bindings'
import { CrystalBrowser } from '../../crystals/CrystalBrowser'

const supportLabels = { 'reviewed-teachable': '已审核，可判题', 'reviewed-display-only': '已审核，仅展示', 'machine-validated': '机器校验通过', 'pending-review': '待教师审核', 'out-of-scope': '展示用，判定范围外' } as const
const kindLabels = { molecule: '小分子', ion: '离子', crystal: '晶体', biomolecule: '生物大分子' } as const
const PAGE_SIZE = 60
const initialFilters: CatalogFilters = { kind: 'all', source: 'all', teaching: 'all', offline: 'all', topic: 'all', category: 'all', scope: 'default' }

export function CatalogPage({ onBack }: { onBack: () => void }) {
  const [result, setResult] = useState<CatalogLoadResult>({ records: [], packs: [], issues: [] })
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [showEnglish, setShowEnglish] = useState(true)
  const [filters, setFilters] = useState(initialFilters)
  const [selected, setSelected] = useState<CatalogRecord | null>(null)
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE)
  const [reviewQueueCount, setReviewQueueCount] = useState(0)
  const draft = useDisplayDraft()
  const getView = () => new URLSearchParams(window.location.hash.split('?')[1]).get('view')
  const [view, setView] = useState(getView)
  const cellView = view === 'cells'
  const draftView = view === 'draft'
  useEffect(() => { const changed = () => { setView(getView()); if (window.location.hash === '#/catalog' || window.location.hash.startsWith('#/catalog?')) setSelected(null) }; window.addEventListener('hashchange', changed); return () => window.removeEventListener('hashchange', changed) }, [])
  const reload = () => { setLoading(true); loadCatalog().then(setResult).finally(() => setLoading(false)) }
  useEffect(reload, [])
  useEffect(() => {
    const restore = () => {
      const match = window.location.hash.match(/^#\/catalog\/([^?]+)$/)
      if (!match?.[1]) { setSelected(null); return }
      let entityId: string
      try { entityId = decodeURIComponent(match[1]) } catch { setSelected(null); return }
      setSelected(result.records.find(({ entity }) => entity.id === entityId) ?? null)
    }
    restore(); window.addEventListener('hashchange', restore)
    return () => window.removeEventListener('hashchange', restore)
  }, [result.records])
  const topics = useMemo(() => [...new Set(result.records.flatMap(({ entity }) => entity.topics))].sort(), [result.records])
  const categories = useMemo(() => [...new Set(result.records.map(({ entity }) => entity.category))].sort(), [result.records])
  const visible = useMemo(() => searchCatalog(result.records, query, filters), [filters, query, result.records])
  useEffect(() => setVisibleLimit(PAGE_SIZE), [filters, query])
  const elements = useMemo(() => [...new Set(result.records.flatMap(({ entity }) => entity.elements))].sort(), [result.records])
  const openRecord = (record: CatalogRecord) => { setSelected(record); window.location.hash = `#/catalog/${encodeURIComponent(record.entity.id)}` }
  const closeRecord = () => { setSelected(null); window.location.hash = '#/catalog' }

  return <main className="catalog-page">
    <header className="catalog-header"><button onClick={onBack}><ArrowLeft size={18} /> 返回模板库</button><a href="#/catalog" className="brand" aria-label="结构资料库首页"><span className="brand-mark"><i /><i /><i /></span><span><b>结构资料库</b></span></a><span><HardDrive size={15} /> 核心内容离线可用</span></header>
    <nav className="catalog-view-tabs" aria-label="资料库视图"><a href="#/catalog" aria-current={!draftView && !cellView ? 'page' : undefined}>全部结构</a><a href="#/catalog?view=cells" aria-current={cellView ? 'page' : undefined}>晶胞浏览</a>
      <a href="#/catalog?view=draft" aria-current={draftView?'page':undefined}>课程草稿（{draft.items.length}）</a>
    </nav>
    {draft.error && !selected && <p role="alert">{draft.error}</p>}
    {draftView ? <DisplayDraft records={result.records} items={draft.items} save={draft.save} loading={loading}/> : cellView ? <CrystalBrowser /> : <>
    <section className="catalog-hero"><div><span><ShieldCheck size={16} /> 结构来源可追溯</span><p>可展示的结构可加入课程草稿。机器校验、教师审核和自动判题资格分别标明。</p></div><dl><div><dt>已加载</dt><dd>{result.records.length}</dd></div><div><dt>来源</dt><dd>{new Set(result.records.flatMap(({ entity }) => entity.sourceReferences.map((ref) => ref.sourceDatabase))).size}</dd></div><div><dt>待审核</dt><dd>{reviewQueueCount}</dd></div></dl></section>
    <section className="catalog-browser" aria-labelledby="catalog-heading">
      <div className="catalog-section-heading"><div><h2 id="catalog-heading">浏览结构</h2></div><p>{visible.length} 个结果</p></div>
      <label className="catalog-search"><Search size={19} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="中文、拼音、英文、化学式或来源编号" aria-label="搜索结构资料库" /></label>
      <div className="catalog-filters" aria-label="结构筛选">
        <select aria-label="教学范围" value={filters.scope} onChange={(event) => setFilters({ ...filters, scope: event.target.value as CatalogFilters['scope'] })}>
          <option value="default">高中常用优先</option><option value="classroom">仅高中常用</option><option value="advanced">拓展库</option><option value="all">全部条目</option>
        </select>
        <select aria-label="包含元素" value={filters.element || ''} onChange={(event) => setFilters({ ...filters, element: event.target.value })}>
          <option value="">任意元素</option>{elements.map((element) => <option key={element}>{element}</option>)}
        </select>
        <label className="catalog-toggle"><input role="switch" type="checkbox" checked={showEnglish} onChange={(event) => setShowEnglish(event.target.checked)} /><span>显示英文别名</span></label>
        <select aria-label="结构类型" value={filters.kind} onChange={(event) => setFilters({ ...filters, kind: event.target.value })}><option value="all">全部结构类型</option>{Object.entries(kindLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
        <select aria-label="数据来源" value={filters.source} onChange={(event) => setFilters({ ...filters, source: event.target.value })}><option value="all">全部来源</option>{['PubChem', 'ChEBI', 'COD', 'RCSB PDB'].map((value) => <option key={value}>{value}</option>)}</select>
        <select aria-label="教学支持" value={filters.teaching} onChange={(event) => setFilters({ ...filters, teaching: event.target.value })}><option value="all">全部教学状态</option>{Object.entries(supportLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
        <select aria-label="课程主题" value={filters.topic} onChange={(event) => setFilters({ ...filters, topic: event.target.value })}><option value="all">全部课程主题</option>{topics.map((value) => <option key={value} value={value}>{localizedCategory(value)}</option>)}</select>
        <select aria-label="课程类别" value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}><option value="all">全部课程类别</option>{categories.map((value) => <option key={value} value={value}>{localizedCategory(value)}</option>)}</select>
        <select aria-label="离线状态" value={filters.offline} onChange={(event) => setFilters({ ...filters, offline: event.target.value })}><option value="all">全部离线状态</option><option value="offline">离线可用</option></select>
      </div>
      {result.issues.length > 0 && <div className="catalog-issues" role="alert"><b>部分条目未加载</b>{result.issues.slice(0, 5).map((issue) => <span key={`${issue.packId}-${issue.field}`}>{issue.packId} · {issue.field}：{issue.message}</span>)}</div>}
      {loading ? <div className="catalog-empty">正在校验本地内容包…</div> : visible.length === 0 ? <div className="catalog-empty">没有符合当前搜索与筛选条件的条目。</div> : <><div className="catalog-grid">{visible.slice(0, visibleLimit).map((record) => {
        const name = localizedName(record.entity)
        return <article key={record.entity.id}>
        <div className={`catalog-preview ${record.entity.kind}`}><img src={previewUrl(record)} alt={`${name.title} 确定性结构预览`} loading="lazy" /><span>{record.entity.kind === 'crystal' ? <Database /> : <Atom />}</span></div>
        <div className="catalog-source-row">{record.entity.sourceReferences.map((ref) => <span key={`${ref.sourceDatabase}-${ref.sourceRecordId}`}>{ref.sourceDatabase}</span>)}<span>{coordinateLabels[record.entity.coordinateProvenance.kind]}</span></div>
        <h3>{name.title}</h3>
        {showEnglish && name.englishName !== name.title && <p lang="en">{name.englishName}</p>}
        <strong>{name.formula}</strong>
        <small>{localizationLabels[name.state]}{name.classroom ? ' · 高中常用' : ' · 拓展'}</small>
        <div className={`support-line ${record.entity.teachingSupport}`}>{supportLabels[record.entity.teachingSupport]}</div>
        {bindingForEntity(record.entity) && <div className="teaching-module-tags" aria-label="可用于教学模块">{bindingForEntity(record.entity)!.modules.map((module) => <span key={module}>{module === 'molecular-geometry' ? '分子构型' : module === 'unit-cell' ? '晶胞拆解' : module === 'crystal-packing' ? '晶体堆积' : module === 'organic-geometry' ? '共面分析' : '性质因果'}</span>)}</div>}
        <small>{kindLabels[record.entity.kind]} · {record.entity.offlineAvailable ? '离线可用' : '需联网'}</small>
        <button onClick={() => openRecord(record)} aria-label={`查看 ${name.title} 结构详情`}>查看详情与三维结构</button>
      </article> })}</div>{visibleLimit < visible.length && <button className="catalog-load-more" onClick={() => setVisibleLimit((value) => value + PAGE_SIZE)}>加载更多（已显示 {Math.min(visibleLimit, visible.length)} / {visible.length}）</button>}</>}
    </section>
    <ContentPackManager packs={result.packs} onChanged={reload} />
    <ReviewQueue records={result.records} onOpen={openRecord} onQueueCount={setReviewQueueCount} />
    </>}
    <footer><span>数据来源与许可均在条目详情和 THIRD_PARTY_DATA_NOTICES.md 中保留。</span><span>外部数据库内容不冒充本站原创。</span></footer>
    {selected && <CatalogDetail record={selected} onClose={closeRecord} showEnglish={showEnglish}
      draft={draft} />}
  </main>
}
