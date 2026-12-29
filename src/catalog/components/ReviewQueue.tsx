import { useEffect, useMemo, useState } from 'react'
import type { CatalogRecord } from '../api'
import { catalogSearchTerms, localizedName, localizationLabels } from '../localization'
import { normalizeQuery } from '../search'

const REVIEW_KEY = 'microchem:catalog-review-drafts:v1'
const PAGE_SIZE = 20
function loadReviewDrafts(): Record<string, string> { try { return JSON.parse(localStorage.getItem(REVIEW_KEY) ?? '{}') as Record<string, string> } catch { return {} } }

export function ReviewQueue({ records, onOpen, onQueueCount }: { records: CatalogRecord[]; onOpen: (record: CatalogRecord) => void; onQueueCount: (count: number) => void }) {
  const [drafts, setDrafts] = useState(loadReviewDrafts); const [query, setQuery] = useState(''); const [sourceStatus, setSourceStatus] = useState('all'); const [page, setPage] = useState(0)
  const candidates = useMemo(() => records.filter(({ entity }) => entity.teachingSupport === 'pending-review' || entity.teachingSupport === 'machine-validated'), [records])
  const pendingCount = candidates.filter(({ entity }) => (drafts[entity.id] ?? 'pending') === 'pending').length
  const queue = useMemo(() => candidates.filter(({ entity }) => {
    const needle = normalizeQuery(query); const decision = drafts[entity.id] ?? 'pending'
    return (!needle || catalogSearchTerms(entity).some((value) => normalizeQuery(value).includes(needle))) && (sourceStatus === 'all' || sourceStatus === entity.teachingSupport || sourceStatus === decision)
  }), [candidates, drafts, query, sourceStatus])
  useEffect(() => { onQueueCount(pendingCount) }, [onQueueCount, pendingCount]); useEffect(() => setPage(0), [query, sourceStatus])
  const decide = (id: string, value: string) => { const next = { ...drafts, [id]: value }; setDrafts(next); localStorage.setItem(REVIEW_KEY, JSON.stringify(next)) }
  const pages = Math.max(1, Math.ceil(queue.length / PAGE_SIZE)); const visible = queue.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  return <section className="review-queue" aria-labelledby="review-heading"><div className="catalog-section-heading"><div><span>TEACHER REVIEW</span><h2 id="review-heading">待教师审核</h2></div><p>{pendingCount} 条仍待决定；本机决定为草稿，不会篡改已签名内容包。</p></div>
    <div className="review-controls"><input aria-label="搜索审核队列" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="名称、分子式或 ID" /><select aria-label="筛选审核队列" value={sourceStatus} onChange={(event) => setSourceStatus(event.target.value)}><option value="all">全部候选与草稿状态</option><option value="machine-validated">机器校验通过（未教师审核）</option><option value="pending-review">内容包待教师审核</option><option value="pending">草稿仍待决定</option><option value="display-only">草稿：仅展示</option><option value="rejected">草稿：拒绝</option></select></div>
    <div className="review-list">{visible.map((record) => { const name = localizedName(record.entity); return <article key={record.entity.id}><div><b>{name.title}</b><span>{name.formula} · {localizationLabels[name.state]} · {record.entity.teachingSupport === 'machine-validated' ? '机器校验通过，尚未教师审核' : '内容包待教师审核'} · {record.entity.sourceReferences.map((ref) => `${ref.sourceDatabase} ${ref.sourceRecordId}`).join(' / ')}</span></div><button onClick={() => onOpen(record)}>来源与结构对照</button><select aria-label={`${name.title} 审核草稿`} value={drafts[record.entity.id] ?? 'pending'} onChange={(event) => decide(record.entity.id, event.target.value)}><option value="pending">保持待审核</option><option value="display-only">审核草稿：仅展示</option><option value="rejected">审核草稿：拒绝</option></select></article> })}</div>
    <div className="review-pagination"><button disabled={page === 0} onClick={() => setPage((value) => value - 1)}>上一页</button><span>第 {page + 1} / {pages} 页 · 共 {queue.length} 条</span><button disabled={page + 1 >= pages} onClick={() => setPage((value) => value + 1)}>下一页</button></div>
  </section>
}
