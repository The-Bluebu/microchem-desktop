import { useState } from 'react'
import { downloadBlob } from '../../export/exportUtils'
import { encodeSceneDocument, isSafeNotebookScreenshot, type SceneCommand, type SceneDocument, type SceneNote, type SceneStep, type SceneViewEvidence } from '../core'
import { notebookJson, notebookMarkdown, noteKinds, provenanceLabel, sameProvenance } from './notebookExport'

type ApplyCommand = (command: SceneCommand) => boolean | void

export function StepEditor({ step, index, total, change, reorder, capture, play }: {
  step: SceneStep
  index: number
  total: number
  change: ApplyCommand
  reorder: (index: number, target: number) => void
  capture: (step: SceneStep) => void
  play: () => void
}) {
  const [fieldError, setFieldError] = useState('')
  function savePause(input: HTMLInputElement) {
    const seconds = input.value === '' ? undefined : input.valueAsNumber
    if (input.validity.badInput || seconds !== undefined && (!Number.isFinite(seconds) || seconds < 0 || seconds > 3600)) {
      setFieldError('停留秒数需在 0 到 3600 之间。留空可手动继续。')
      return
    }
    if (seconds === step.pauseSeconds || change({ type: 'step.upsert', step: { ...step, pauseSeconds: seconds } }) !== false) {
      setFieldError('')
    }
  }

  return (
    <article className="mc-record">
      <input aria-label={'第 ' + (index + 1) + ' 步标题'} defaultValue={step.title} maxLength={160}
        key={step.title} onBlur={(event) => {
          const title = event.currentTarget.value
          if (title.trim() && title !== step.title) change({ type: 'step.upsert', step: { ...step, title } })
          if (!title.trim()) event.currentTarget.value = step.title
        }} />
      <textarea aria-label="步骤讲解" defaultValue={step.description} maxLength={16384}
        key={step.description} onBlur={(event) => {
          const description = event.currentTarget.value
          if (description !== step.description) change({ type: 'step.upsert', step: { ...step, description } })
        }} />
      <div className="mc-toolbar">
        <label>
          停留秒数 <input type="number" min={0} max={3600} step="any" defaultValue={step.pauseSeconds ?? ''}
            placeholder="手动继续" key={step.pauseSeconds ?? 'manual'} aria-invalid={Boolean(fieldError)}
            onBlur={(event) => savePause(event.currentTarget)}
            onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} />
        </label>
        {fieldError && <span role="alert">{fieldError}</span>}
      </div>
      <div className="mc-toolbar">
        <button onClick={play}>播放此步</button>
        <button onClick={() => capture(step)}>记录当前画面</button>
        <button disabled={index === 0} aria-label="向前移动步骤" onClick={() => reorder(index, index - 1)}>↑</button>
        <button disabled={index === total - 1} aria-label="向后移动步骤" onClick={() => reorder(index, index + 1)}>↓</button>
        <button onClick={() => change({ type: 'step.upsert', step: { ...step, id: crypto.randomUUID(), title: (step.title + '（副本）').slice(0, 160) } })}>复制</button>
        <button onClick={() => change({ type: 'step.remove', id: step.id })}>删除</button>
      </div>
    </article>
  )
}

function emptyNote(): SceneNote {
  return { id: crypto.randomUUID(), title: '', text: '', kind: 'freeform', evidence: [], references: [], revisions: [] }
}

const MAX_NOTE_EVIDENCE = 30
const MAX_NOTE_REFERENCES = 30
const MAX_NOTE_REVISIONS = 100

type NoteDraft = { original?: SceneNote; value: SceneNote }

export function Notebook({ scene, change, structureId, viewEvidence }: {
  scene: SceneDocument
  change: ApplyCommand
  structureId?: string
  viewEvidence?: SceneViewEvidence
}) {
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<NoteDraft | null>(null)
  const [draftError, setDraftError] = useState('')
  const draft = editing?.value
  const structures = new Map(scene.structures.map((structure) => [structure.id, structure]))
  const origin = structureId ? structures.get(structureId)?.provenance : undefined
  const filter = query.toLowerCase()
  const visible = scene.notes.filter((note) => [
    note.title, note.text,
    ...note.revisions.flatMap((revision) => [revision.title, revision.text]),
    ...note.references.map(provenanceLabel),
  ].some((content) => content.toLowerCase().includes(filter)))

  function exportNotes(format: 'md' | 'json') {
    const content = format === 'json' ? notebookJson(scene) : notebookMarkdown(scene)
    const mime = format === 'json' ? 'application/json' : 'text/markdown'
    downloadBlob(new Blob([content], { type: mime + ';charset=utf-8' }), 'microchem-notebook.' + format)
  }

  function updateDraft(patch: Partial<SceneNote>) {
    setEditing((previous) => previous ? { ...previous, value: { ...previous.value, ...patch } } : previous)
    setDraftError('')
  }

  function submitDraft() {
    if (!editing) return
    const { original, value } = editing
    const current = scene.notes.find((note) => note.id === value.id)
    if (JSON.stringify(original) !== JSON.stringify(current)) {
      setDraftError('这条笔记在编辑期间已发生变化。草稿已保留，可另存为新笔记。')
      return
    }
    const title = value.title.trim() ? value.title : '未命名笔记'
    const revised = original && (original.title !== title || original.text !== value.text)
    if (revised && value.revisions.length >= MAX_NOTE_REVISIONS) {
      setDraftError('这条笔记已保留 100 次修订。草稿已保留，可另存为新笔记。')
      return
    }
    const note: SceneNote = {
      ...value, title,
      revisions: revised
        ? [...value.revisions, { title: original.title, text: original.text, revisedAt: new Date().toISOString() }]
        : value.revisions,
    }
    try {
      // Check the full document budget as well as note limits before handing off the transaction.
      const notes = current ? scene.notes.map((item) => item.id === note.id ? note : item) : [...scene.notes, note]
      encodeSceneDocument({ ...scene, notes })
      if (change({ type: 'note.upsert', note }) === false) {
        setDraftError('保存失败，当前草稿已保留。')
        return
      }
      setEditing(null)
      setDraftError('')
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : '保存失败，当前草稿已保留。')
    }
  }

  return (
    <section aria-label="探究笔记" className="mc-records">
      <div className="mc-toolbar">
        <input aria-label="搜索笔记" placeholder="搜索笔记和历史" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button disabled={Boolean(draft)} onClick={() => setEditing({ value: emptyNote() })}>新建笔记</button>
        <button onClick={() => exportNotes('md')}>导出 Markdown</button>
        <button onClick={() => exportNotes('json')}>导出 JSON</button>
      </div>
      {draft && (
        <form className="mc-record" onSubmit={(event) => { event.preventDefault(); submitDraft() }}>
          <div className="mc-toolbar">
            <input aria-label="笔记标题" value={draft.title} maxLength={160} onChange={(event) => updateDraft({ title: event.target.value })} placeholder="标题" />
            <select aria-label="笔记类型" value={draft.kind} onChange={(event) => updateDraft({ kind: event.target.value as SceneNote['kind'] })}>
              {Object.entries(noteKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <textarea aria-label="笔记正文" value={draft.text} maxLength={16384} onChange={(event) => updateDraft({ text: event.target.value })} />
          <div className="mc-toolbar">
            <select aria-label="附加测量快照" value="" disabled={draft.evidence.length >= MAX_NOTE_EVIDENCE} onChange={(event) => {
              const evidence = scene.measurements.find((measurement) => measurement.id === event.target.value)
              if (!evidence || draft.evidence.some((item) => item.id === evidence.id)) return
              const provenance = structures.get(evidence.structureId)?.provenance
              const references = provenance && draft.references.length < MAX_NOTE_REFERENCES &&
                !draft.references.some((source) => sameProvenance(source, provenance))
                ? [...draft.references, provenance]
                : draft.references
              updateDraft({ evidence: [...draft.evidence, evidence], references })
            }}>
              <option value="">{draft.evidence.length >= MAX_NOTE_EVIDENCE ? '已达 30 项快照' : '附加测量快照'}</option>
              {scene.measurements.map((measurement) => <option key={measurement.id} value={measurement.id}
                disabled={draft.evidence.some((item) => item.id === measurement.id)}>
                {structures.get(measurement.structureId)?.title || measurement.structureId} · {measurement.value.toFixed(4)} {measurement.unit}
              </option>)}
            </select>
            {origin && <button type="button" disabled={draft.references.length >= MAX_NOTE_REFERENCES ||
              draft.references.some((reference) => sameProvenance(reference, origin))}
              onClick={() => updateDraft({ references: [...draft.references, origin] })}>附加结构来源</button>}
            {viewEvidence && (
              <button type="button" onClick={() => {
                const png = viewEvidence.png && isSafeNotebookScreenshot(viewEvidence.png) ? viewEvidence.png : undefined
                updateDraft({ viewEvidence: { ...viewEvidence, camera: [...viewEvidence.camera], png } })
              }}>{draft.viewEvidence ? '替换视角快照' : '附加当前视角'}</button>
            )}
            <span>{draft.evidence.length} 项测量 · {draft.references.length} 条来源</span>
          </div>
          {draft.evidence.length > 0 && <ul aria-label="草稿的测量快照">{draft.evidence.map((measurement) => <li key={measurement.id}>
            {measurement.value.toFixed(4)} {measurement.unit} · {measurement.pointIds.join(' → ')}
            <button type="button" onClick={() => updateDraft({ evidence: draft.evidence.filter((item) => item.id !== measurement.id) })}>移除此测量</button>
          </li>)}</ul>}
          {draft.viewEvidence && <div>
            <ViewEvidence evidence={draft.viewEvidence} />
            <button type="button" onClick={() => updateDraft({ viewEvidence: undefined })}>移除视角快照</button>
          </div>}
          {draft.references.length > 0 && <ul aria-label="草稿的来源">{draft.references.map((source, index) => <li key={index}>
            {provenanceLabel(source)}
            <button type="button" onClick={() => updateDraft({ references: draft.references.filter((_, at) => at !== index) })}>移除此来源</button>
          </li>)}</ul>}
          {draftError && <p role="alert">{draftError}</p>}
          <div className="mc-toolbar">
            <button type="submit">保存笔记</button>
            {draftError && editing.original && <button type="button" onClick={() => {
              setEditing({ value: { ...draft, id: crypto.randomUUID() } })
              setDraftError('')
            }}>另存为新笔记</button>}
            <button type="button" onClick={() => { setEditing(null); setDraftError('') }}>取消</button>
          </div>
        </form>
      )}
      {visible.map((note) => (
        <article className="mc-record" key={note.id}>
          <div className="mc-toolbar"><strong>{note.title}</strong><span>{noteKinds[note.kind]}</span>
            <button disabled={Boolean(draft)} onClick={() => setEditing({ original: note, value: note })}>编辑笔记</button>
            <button disabled={Boolean(draft)} onClick={() => change({ type: 'note.remove', id: note.id })}>删除笔记</button>
          </div>
          <p className="mc-note-text">{note.text}</p>
          {note.evidence.map((measurement) => (
            <details key={measurement.id}>
              <summary>{measurement.value.toFixed(4)} {measurement.unit} · {measurement.method}</summary>
              <p>模型修订 {measurement.structureRevision} · 结构 {measurement.structureId}</p>
              <ul>{measurement.coordinates.map((point, index) => (
                <li key={measurement.pointIds[index]}>{measurement.pointIds[index]} ({point.join(', ')})</li>
              ))}</ul>
            </details>
          ))}
          {note.viewEvidence && <ViewEvidence evidence={note.viewEvidence} />}
          {note.references.map((source, index) => <details key={index}>
            <summary>{provenanceLabel(source)}</summary>
            <p>{[source.sourceId, source.sourceUrl, source.method, source.conditions, source.license, ...source.limitations].filter(Boolean).join(' · ')}</p>
          </details>)}
          {note.revisions.length > 0 && (
            <details><summary>{note.revisions.length} 次修订</summary>
              {note.revisions.map((revision, index) => <p className="mc-note-text" key={index}>{revision.title} · {new Date(revision.revisedAt).toLocaleString()}<br />{revision.text}</p>)}
            </details>
          )}
        </article>
      ))}
      {!draft && visible.length === 0 && <p className="mc-muted">{query ? '没有匹配的笔记。' : '从一条假设或观察开始。'}</p>}
    </section>
  )
}

function ViewEvidence({ evidence }: { evidence: SceneViewEvidence }) {
  return (
    <details>
      <summary>视角快照 · {evidence.title}</summary>
      <p>结构来源 {evidence.sourceId} · 修订 {evidence.sourceRevision}</p>
      <p>相机参数 ({evidence.camera.join(', ')})</p>
      {evidence.png && isSafeNotebookScreenshot(evidence.png) &&
        <img src={evidence.png} alt={evidence.title + ' 的视角截图'} style={{ maxInlineSize: '100%', maxBlockSize: 240, objectFit: 'contain' }} />}
    </details>
  )
}