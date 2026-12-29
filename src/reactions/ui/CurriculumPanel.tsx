import { useEffect, useMemo, useState } from 'react'

interface Source { id: string; title: string; url?: string; access?: string }
interface Topic { id: string; title: string; goal?: string; scope?: string[]; evidence?: unknown }
interface Chapter { number?: string | number; title: string; topicIds?: string[]; units?: Array<{ title: string; topicIds?: string[] }> }
interface Textbook { id: string; version?: string; edition?: string; publisher?: string; title: string; chapters: Chapter[] }
interface ExamItem { number?: string | number; question?: string | number; topics?: string[]; topicIds?: string[]; summary?: string; description?: string; label?: string; title?: string }
interface Paper { year: number; status: string; expectedQuestionCount?: number; items: ExamItem[] }
interface Index { topics?: Topic[]; volumes?: Textbook[]; papers?: Paper[]; sources?: Source[] }

const keys = ['curriculum_topics', 'textbook_mappings', 'exam_evidence'] as const
type Key = typeof keys[number]

export function CurriculumPanel({ mode, onTopic, onReadingCase }: {
  mode: 'textbooks' | 'jiangsu'; onTopic: (topicId: string, title: string) => void; onReadingCase?: () => void
}) {
  const [index, setIndex] = useState<Partial<Record<Key, Index>>>({})
  const [errors, setErrors] = useState<Key[]>([])
  const [loading, setLoading] = useState(true)
  const [volumeId, setVolumeId] = useState('')
  const [year, setYear] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void Promise.allSettled(keys.map(async (key) => {
      const response = await fetch('/curriculum/' + key + '.json', { signal: controller.signal })
      if (!response.ok) throw new Error(response.statusText)
      return [key, await response.json() as Index] as const
    })).then((results) => {
      if (controller.signal.aborted) return
      setIndex(Object.fromEntries(results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])))
      setErrors(keys.filter((_, position) => results[position]?.status === 'rejected'))
      setLoading(false)
    })
    return () => controller.abort()
  }, [])
  const topics = index.curriculum_topics?.topics
  const byId = useMemo(() => new Map((topics ?? []).map((topic) => [topic.id, topic])), [topics])
  const volumes = index.textbook_mappings?.volumes || []
  const volume = volumes.find((entry) => entry.id === volumeId) || volumes[0]
  const exams = index.exam_evidence?.papers || []
  const exam = exams.find((entry) => String(entry.year) === year) || exams.at(-1)
  const source = mode === 'textbooks' ? index.textbook_mappings : index.exam_evidence

  function topicButtons(ids: string[] = []) {
    return [...new Set(ids)].map((id) => (
      <button className="rx-tag" key={id} onClick={() => onTopic(id, byId.get(id)?.title || id)}>{byId.get(id)?.title || id}</button>
    ))
  }

  return (
    <section className="rx-panel rx-curriculum" aria-label={mode === 'textbooks' ? '教材章节索引' : '江苏真题索引'}>
      <h2>{mode === 'textbooks' ? '教材章节' : '江苏选择性考试化学'}</h2>
      {loading && <p role="status">正在读取本地索引…</p>}
      {!loading && errors.includes(mode === 'textbooks' ? 'textbook_mappings' : 'exam_evidence') && <p role="alert">该索引未能加载，可从教学主题继续查询。</p>}
      {mode === 'textbooks' && volume && <>
        <label>选择册次 <select value={volume.id} onChange={(event) => setVolumeId(event.target.value)}>{volumes.map((entry) =>
          <option key={entry.id} value={entry.id}>{entry.publisher || entry.edition || entry.version} · {entry.title}</option>)}</select></label>
        <div className="rx-chapter-list">{volume.chapters.map((chapter, index) => (
          <details key={chapter.title + index}><summary>{chapter.title}</summary>
            <div className="rx-actions">{topicButtons(chapter.topicIds)}</div>
            {chapter.units?.map((unit) => <section key={unit.title}><h3>{unit.title}</h3><div className="rx-actions">{topicButtons(unit.topicIds)}</div></section>)}
          </details>
        ))}</div>
      </>}
      {mode === 'jiangsu' && exam && <>
        <label>年份 <select value={String(exam.year)} onChange={(event) => setYear(event.target.value)}>{exams.map((paper) => (
          <option value={paper.year} key={paper.year}>{paper.year}</option>
        ))}</select></label>
        <p>来源状态 {exam.status} · 已列出题号 {exam.items.length}{exam.expectedQuestionCount ? ' / ' + exam.expectedQuestionCount : ''}</p>
        <div className="rx-chapter-list">{exam.items.map((item, index) => (
          <article key={index}><h3>第 {item.number || item.question || index + 1} 题</h3>
            <p>{item.summary || item.description || item.label || item.title}</p>
            {exam.year === 2024 && Number(item.number ?? item.question) === 8 && onReadingCase &&
              <button type="button" onClick={onReadingCase}>打开第 8 题读图专题</button>}
            <div className="rx-actions">{topicButtons(item.topicIds || item.topics)}</div>
          </article>
        ))}</div>
      </>}
      {source?.sources?.length ? <details><summary>课程与题源证据</summary>
        {source.sources.map((entry) => <p key={entry.id}>
          {entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">{entry.title}</a> : entry.title} {entry.access}
        </p>)}</details> : null}
      <h3>按教学主题筛选反应</h3>
      <div className="rx-actions">{topicButtons((topics ?? []).map((topic) => topic.id))}</div>
    </section>
  )
}
