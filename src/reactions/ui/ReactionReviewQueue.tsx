import { useMemo, useState } from 'react'
import { downloadBlob } from '../../export/exportUtils'
import { validateReaction, type ReactionRecord } from '../core'
import { candidateReactions, referenceReactions } from '../data/library'
import { playableScenes } from '../data/playable-scenes'
import { equationText } from './equationText'
import { matchesReactionQuery } from './reactionSearch'
import { reactionReviewText } from './reviewText'

const scopes = {
  'awaiting-teacher': '来源已复核，待教师审核',
  'awaiting-source': '来源待复核或有争议',
  'changes-requested': '教师要求修改',
  all: '全部反应',
} as const
type Filter = keyof typeof scopes

const fallbackReview = { evidence: 'unreviewed', teacher: 'unreviewed' } as const
const records: readonly ReactionRecord[] = [
  ...playableScenes.map(({ reaction }) => reaction),
  ...referenceReactions,
  ...candidateReactions,
]
const pageSize = 16

function includesFilter(record: ReactionRecord, filter: Filter) {
  const { evidence, teacher } = record.reviewState ?? fallbackReview
  switch (filter) {
    case 'awaiting-teacher': return evidence === 'source-reviewed' && teacher === 'unreviewed'
    case 'awaiting-source': return evidence !== 'source-reviewed'
    case 'changes-requested': return teacher === 'changes-requested'
    case 'all': return true
  }
}

export default function ReactionReviewQueue() {
  const [filter, setFilter] = useState<Filter>('awaiting-teacher')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const matching = useMemo(() => records.filter((record) => includesFilter(record, filter) &&
    matchesReactionQuery(record, query)), [filter, query])
  const pages = Math.max(1, Math.ceil(matching.length / pageSize))
  const visible = matching.slice(page * pageSize, (page + 1) * pageSize)

  function exportReview() {
    const rows = matching.map((record) => ({
      id: record.id,
      revision: record.revision,
      title: record.titleZh,
      equation: equationText(record),
      reactants: record.reactants,
      products: record.products,
      scope: record.scope ?? null,
      conditions: record.conditions ?? [],
      limitations: record.limitations ?? [],
      sources: record.sources ?? [],
      reviewState: record.reviewState ?? fallbackReview,
      conservation: validateReaction(record),
    }))
    downloadBlob(new Blob([JSON.stringify({ schemaVersion: 1, filter, query, records: rows }, null, 2)], {
      type: 'application/json;charset=utf-8',
    }), 'microchem-reaction-review.json')
  }

  return <section className="rx-library rx-review-queue" aria-labelledby="reaction-review-heading">
    <div className="rx-panel">
      <h2 id="reaction-review-heading">反应审核清单</h2>
      <p>对照原始来源、元素和电荷校验及教师审核状态。可以导出当前筛选结果供复核。</p>
      <div className="rx-actions">
        <label>搜索反应 <input aria-label="搜索反应审核清单" placeholder="名称、化学式" type="search" value={query} onChange={(event) => {
          setQuery(event.currentTarget.value)
          setPage(0)
        }} /></label>
        <label>审核状态 <select value={filter} onChange={(event) => {
          setFilter(event.currentTarget.value as Filter)
          setPage(0)
        }}>
          {Object.entries(scopes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <button type="button" onClick={exportReview} disabled={!matching.length}>导出审核清单</button>
      </div>
      <p role="status">共 {matching.length} 条 · 第 {page + 1} / {pages} 页</p>
    </div>
    <div className="rx-panel rx-candidate-list">
      {visible.map((record) => {
        const validation = validateReaction(record)
        return <article key={record.id}>
          <details>
            <summary>
              <span>{record.titleZh}</span>
              <span className="rx-review-equation">{equationText(record).split(/( [→⇌+] )/u).map((part, i) =>
                i % 2 ? part : <span className="rx-formula-unit" key={i}>{part}</span>)}</span>
              <span className="rx-review-state">{reactionReviewText(record.reviewState)}</span>
            </summary>
            <p>{validation.valid ? '守恒校验通过' : '守恒校验待处理'}</p>
            {(record.conditions ?? []).map((item) => <p key={item}>{item}</p>)}
            {(record.limitations ?? []).map((item) => <p key={item}>{item}</p>)}
            {(record.sources ?? []).map(({ id, title, url, locator }) => <p key={id}>
              {url ? <a href={url} target="_blank" rel="noreferrer">{title}</a> : title}{locator && ' · ' + locator}
            </p>)}
            {validation.issues.map(({ code, message }, index) => <p key={code + index}>{message}</p>)}
          </details>
        </article>
      })}
      {!visible.length && <p>当前筛选没有反应。</p>}
      <div className="rx-actions">
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>上一页</button>
        <button type="button" disabled={page + 1 === pages} onClick={() => setPage(page + 1)}>下一页</button>
      </div>
    </div>
  </section>
}
