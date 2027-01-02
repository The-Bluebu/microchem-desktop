import { useLayoutEffect, forwardRef, useEffect, useImperativeHandle, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { AlertTriangle, ArrowUp, Check, ChevronDown, CircleStop, FileText, FlaskConical, RotateCcw, ShieldCheck, Sparkles, Wrench } from 'lucide-react'
import { AiP3ModelPort, type P3ModelAvailability } from '../orchestration/model'
import { P3Orchestrator } from '../orchestration/engine'
import type { P3Preview, P3Snapshot } from '../orchestration/types'
import type { DraftArtifact, DraftPresentation } from '../draft-sandbox/types'
import { NativeDraftSandbox } from '../draft-sandbox/tools'
import type { Ui2P2Bridge } from '../shell/p1Bridge'
import { isReviewOpenForTask } from '../lifecycle/taskMachine'
import { P4ReviewSection, TaskInbox } from './P4ReviewSection'
import type { P4CanvasState, P4Companion } from '../evidence/types'
import type { SceneDocument } from '../../scene/core'
import type { ReactionPlaybackRuntime } from '../../reactions/agent/runtime'
import './p3-assistant.css'

export interface P3AssistantHandle { newChat(): void; manual(): void; handoverScope(nextScopeId: string, lineageId?: string | null): Promise<void> }
export interface P3AssistantPanelProps {
  bridge: Ui2P2Bridge
  identity: { scopeId: string; projectId: string; lineageId?: string | null }
  initialGoal?: string
  workingSceneText?: string
  p4Enabled?: boolean
  /** Explicit host opt-in; external chemistry lookup remains unavailable by default. */
  allowExternalChemistryResearch?: boolean
  ownerId?: string
  workingCompanion?: P4Companion
  onP4Apply?: (result: { document: SceneDocument; companion: P4Companion; taskId: string }) => void
  onP4CanvasState?: (state: P4CanvasState | null) => void
  onPreviewChange: (preview: P3Preview | null) => void
  onAdoptScience: (result: { sceneText: string; presentation: DraftPresentation; teachingPending: number }) => void
  onRunningChange: (running: boolean) => void
  onAvailability: (availability: P3ModelAvailability | null) => void
  onManualTakeover: () => void
  onOpenSettings?: () => void
  reactionRuntime?: ReactionPlaybackRuntime
  reactionRuntimeScopeId?: string
}

const statusText: Record<string, string> = {
  created: '已建立任务草稿', planning: '正在生成依赖计划', running: '正在连续准备真实草稿',
  waiting_teacher: '等待教师决定', paused: '已暂停', succeeded: '科学成果已准备完成',
  partially_completed: '部分完成，已保留有效草稿', failed: '任务未完成',
  cancelled: '已停止，已完成的草稿保留', interrupted: '上次执行中断，草稿已恢复',
  handed_off: '已交由教师手动完成', closed: '任务已结束',
}

const resumable = new Set(['failed', 'partially_completed', 'cancelled', 'interrupted', 'waiting_teacher'])

function artifactIcon(kind: DraftArtifact['kind']) {
  if (kind === 'measurement') return <Wrench size={14} />
  if (kind === 'reaction' || kind === 'experiment') return <FlaskConical size={14} />
  if (kind === 'note') return <FileText size={14} />
  return <Check size={14} />
}

export const P3AssistantPanel = forwardRef<P3AssistantHandle, P3AssistantPanelProps>(function P3AssistantPanel({
  bridge, identity, initialGoal, workingSceneText, p4Enabled = false, allowExternalChemistryResearch = false, ownerId, workingCompanion, onP4Apply, onP4CanvasState,
  onPreviewChange, onAdoptScience, onRunningChange, onAvailability, onManualTakeover, onOpenSettings, reactionRuntime, reactionRuntimeScopeId,
}, ref) {
  const [snapshot, setSnapshot] = useState<P3Snapshot>({ task: null, preview: null, running: false, thoughts: [] })
  const [availability, setAvailability] = useState<P3ModelAvailability | null>(null)
  const [goal, setGoal] = useState(initialGoal ?? '')
  const [loaded, setLoaded] = useState(false)
  const [actionError, setActionError] = useState('')
  const [reviewBusy,setReviewBusy]=useState(false)
  const [busy, setBusy] = useState<'start' | 'resume' | 'accept' | 'reject' | 'handoff' | 'stop' | 'load' | null>(null)
  const engineRef = useRef<P3Orchestrator | null>(null)
  const startedRef = useRef(false)
  const workingRef = useRef(workingSceneText)
  const previewRef = useRef(onPreviewChange); previewRef.current = onPreviewChange
  const runningRef = useRef(onRunningChange); runningRef.current = onRunningChange
  const availabilityRef = useRef(onAvailability); availabilityRef.current = onAvailability
  const initialIdentity = useRef(identity)
  initialIdentity.current = identity
  const migration = useRef<Promise<void> | undefined>(undefined)
  const externalResearchEnabled = useRef(allowExternalChemistryResearch); externalResearchEnabled.current = allowExternalChemistryResearch
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const detached = useRef<string | undefined>(undefined)
  const [previous, setPrevious] = useState<{ id: string; input: string }>()
  const fresh = Boolean(previous && previous.id === snapshot.task?.taskId)
  const composingTeacherAnswer = snapshot.task?.status === 'waiting_teacher' && !fresh

  useEffect(() => { workingRef.current = workingSceneText }, [workingSceneText])
  useEffect(() => {
    if (!bridge) return
    const model = new AiP3ModelPort()
    const engine = new P3Orchestrator({
      bridge, model, identity: { ...initialIdentity.current }, ...(ownerId ? { ownerId } : {}),
      sandboxFactory: state => new NativeDraftSandbox({
        initialDocument: state.document, initialPresentation: state.presentation,
        ...(reactionRuntime ? { reactionRuntime } : {}),
        ...(reactionRuntimeScopeId ? { reactionRuntimeScopeId } : {}),
        ...(window.microchemResearch ? {
          allowExternalResearch: () => externalResearchEnabled.current,
          pubchemLookup: window.microchemResearch.pubchemLookup,
        } : {}),
      }),
      onChange: next => {
        if (cancelled) return
        setSnapshot(next)
        if (detached.current && detached.current === next.task?.taskId) {
          runningRef.current(next.running)
          return
        }
        previewRef.current(next.preview)
        runningRef.current(next.running)
      },
    })
    engineRef.current = engine
    let cancelled = false
    const refresh = () => {
      void engine.modelAvailability().then(status => {
        if (!cancelled) { setAvailability(status); availabilityRef.current(status) }
      }).catch(() => { if (!cancelled) setActionError('无法更新模型状态，请检查 AI 设置。') })
    }
    window.addEventListener('microchem:ai-settings-saved', refresh)
    void (async () => {
      setBusy('load')
      try {
        const status = await engine.modelAvailability()
        if (!cancelled) { setAvailability(status); availabilityRef.current(status) }
        await migration.current
        if (cancelled) return
        await bridge.recoverTasksAfterRestart()
        if (!cancelled) await engine.loadLatestTask()
      } catch (error) {
        if (!cancelled) setActionError(error instanceof Error ? error.message : '无法读取上次任务；不会自动开始模型调用。')
      } finally {
        if (!cancelled) { setLoaded(true); setBusy(null) }
      }
    })()
    return () => {
      cancelled = true
      window.removeEventListener('microchem:ai-settings-saved', refresh)
      runningRef.current(false)
      previewRef.current(null)
      engine.dispose()
      engineRef.current = null
    }
  }, [bridge, ownerId, reactionRuntime, reactionRuntimeScopeId])

  useImperativeHandle(ref, () => ({
    newChat() {
      if (busy && !snapshot.running) return
      follow.current = true
      if (!fresh && snapshot.task) {
        detached.current = snapshot.task.taskId
        if (snapshot.running) engineRef.current?.cancel()
        setPrevious({ id: snapshot.task.taskId, input: goal })
        setGoal('')
      }
      setActionError('')
      document.getElementById('ui2-p3-goal')?.focus()
    },
    manual: () => { if (!busy && !snapshot.running && snapshot.task) void handleHandoff() },
    handoverScope: async (nextScopeId, lineageId) => {
      const pending = engineRef.current?.handoverScope(nextScopeId, lineageId)
      migration.current = pending
      try { await pending }
      catch { setActionError('会话迁移未完成，请保留原工程及本机草稿。') }
      finally { if (migration.current === pending) migration.current = undefined }
    },
  }))

  // A homepage-submitted goal is started once, only for this new task and only
  // after the teacher's working scene is available. Restored tasks are never
  // auto-run: they appear as interrupted and require an explicit Continue.
  useEffect(() => {
    if (!initialGoal?.trim() || startedRef.current || !loaded) return
    if (!workingSceneText) return
    startedRef.current = true
    void submitGoal(initialGoal)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workingSceneText, initialGoal, loaded])

  const runAction = async <T,>(kind: NonNullable<typeof busy>, action: () => Promise<T>): Promise<T | undefined> => {
    setBusy(kind); setActionError('')
    try { return await action() }
    catch (error) { setActionError(error instanceof Error ? error.message : '操作未完成。'); return undefined }
    finally { setBusy(null) }
  }

  async function submitGoal(text: string) {
    const engine = engineRef.current
    const clean = text.trim()
    if (!engine || !clean) return
    if (snapshot.running) { setActionError('当前任务正在执行；请先停止或等待完成。'); return }
    const availabilityNow = await engine.modelAvailability()
    setAvailability(availabilityNow); availabilityRef.current(availabilityNow)
    if (!availabilityNow.available) {
      setActionError(availabilityNow.reason ?? 'AI 暂不可用；未开始任务，也不会用离线结果冒充成功。')
      return
    }
    await runAction('start', async () => {
      const base = fresh || p4Enabled ? workingRef.current : snapshot.preview?.sceneText ?? workingRef.current
      await engine.startTask(clean, {
        newThread: fresh,
        ...(base ? { baseSceneText: base } : {}),
        ...(fresh ? {} : p4Enabled ? (snapshot.task?.taskId ? { parentTaskId: snapshot.task.taskId } : {}) : snapshot.preview ? { parentTaskId: snapshot.task?.taskId } : {}),
      })
      setGoal(value=>value.trim()===clean?'':value)
    })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (reviewBusy || busy || snapshot.running) return
    const engine = engineRef.current
    if (!engine) return
    const text = goal.trim()
    if (!text) return
    if (composingTeacherAnswer) {
      await runAction('resume', async () => {
        await engine.resume(text, workingRef.current)
        setGoal(value=>value.trim()===text?'':value)
      })
      return
    }
    await submitGoal(text)
  }

  async function handleResume() {
    const engine = engineRef.current; if (!engine || busy || snapshot.running) return
    await runAction('resume', async () => { await engine.resume(undefined, workingRef.current) })
  }
  async function openReviewTask(taskId: string) {
    const engine = engineRef.current
    if (!engine || snapshot.running) throw new Error('当前任务正在执行，不能同时打开旧任务审核。')
    await runAction('load', async () => { await engine.loadTask(taskId) })
  }
  async function handleStop() {
    const engine = engineRef.current; if (!engine) return
    setBusy('stop')
    engine.cancel()
    window.setTimeout(() => setBusy(null), 350)
  }
  async function handleReject() {
    const engine = engineRef.current; if (!engine || busy) return
    if (!window.confirm('拒绝这份 AI 草稿？工作副本和项目文件不会改变，AI 不会自动重建。')) return
    await runAction('reject', async () => { await engine.reject() })
  }
  async function handleAccept() {
    const engine = engineRef.current; if (!engine || busy) return
    if (!window.confirm('将 AI 准备的科学成果整体采用到工作副本？\n\n• 只改工作副本，尚未保存项目文件；\n• AI 讲解草稿不会随科学成果采用，仍保持待审；\n• 采用后首步可撤销。')) return
    const accepted = await runAction('accept', async () => engine.acceptScience())
    if (accepted) {
      onAdoptScience(accepted)
    }
  }
  async function handleHandoff() {
    const engine = engineRef.current; if (!engine || busy) return
    await runAction('handoff', async () => {
      if (snapshot.running) engine.cancel()
      else await engine.handoff()
    })
    if (!snapshot.running) onManualTakeover()
    else {
      // Cancel requested; teacher can click manual takeover again once frozen.
      setActionError('已请求停止自动执行；等待当前安全边界结束后，可再次点击“由我手动完成”。')
    }
  }
  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit() }
  }

  const task = fresh ? undefined : snapshot.task
  const chat = engineRef.current?.conversation.view(task?.taskId ?? '')
  useLayoutEffect(() => {
    const el = scroll.current
    if (el && follow.current) el.scrollTop = el.scrollHeight
  }, [snapshot, fresh, busy])
  const preview = snapshot.preview
  const tStatus = task?.status
  const running = snapshot.running
  const planned = task?.execution?.plan ?? []
  const activeCount = planned.filter(node => node.status !== 'skipped').length
  const doneCount = planned.filter(node => node.status === 'done').length
  const openForReview = Boolean(preview && preview.reviewAccess === 'open_for_review' && tStatus && isReviewOpenForTask(tStatus))
  const pendingQuestion = task?.execution?.pendingQuestion
  const canResume = Boolean(tStatus && resumable.has(tStatus))
  const artifacts = task?.execution?.artifacts ?? []
  const evidence = task?.execution?.artifacts?.flatMap(item => item.evidence) ?? []
  const notes = artifacts.filter(item => item.kind === 'note')
  const recovery = !running && tStatus && ['partially_completed', 'failed', 'cancelled', 'interrupted'].includes(tStatus)
  const message = running || pendingQuestion ? snapshot.thoughts.at(-1) || '正在准备下一步…'
    : task?.execution?.resultMessage || snapshot.thoughts.at(-1) || '草稿会自动暂存在本机，不会改动正式项目。'
  const reason = task?.execution?.lastError?.message
  const scienceArtifacts = artifacts.filter(item => item.kind !== 'note')

  return <div className="ui2-p3-panel">
    <div className="ui2-p3-scroll" aria-live="polite" ref={scroll} data-thread={chat?.thread} onScroll={({ currentTarget: el }) => {
      follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32
    }}>
      {engineRef.current?.conversation.before && <button type="button" disabled={!!busy || running} onClick={() => {
        follow.current = false
        void runAction('load', async () => engineRef.current?.olderMessages())
      }}>查看更早的对话</button>}
      {chat && chat.archives.size > 0 && <details style={{ flexShrink: 0 }}>
        <summary>以往对话（只读）</summary>
        {[...chat.archives].map(([id, items]) => <details key={id}>
          <summary>{items[0]?.text}</summary>
          {items.map(item => <p key={item.id}>{item.role === 'user' ? '你' : '助手'} · {item.text}</p>)}
        </details>)}
      </details>}
      {!task && <section className="ui2-p3-welcome">
        <span className="ui2-p3-welcome-mark"><Sparkles size={18} /></span>
        {fresh && previous && <button type="button" disabled={!!busy} onClick={() => {
          detached.current = undefined
          setGoal(previous.input)
          setPrevious(undefined)
          setActionError('')
        }}>返回上一段对话</button>}
        <h2>告诉我一个教学目标</h2>
        <p>我可以查找资源、调整模型和运行实验。通过校验的操作会直接显示在画布上，可以撤销。</p>
        <div className="ui2-p3-examples">
          <button type="button" onClick={() => setGoal('并排展示氨和甲烷，分别测量键角，并生成讲解草稿。')}>并排展示 NH₃ 与 CH₄，测键角并生成讲解草稿</button>
          <button type="button" onClick={() => setGoal('在当前项目基础上调整为空间填充、深色背景并打开元素标记。')}>在当前成果上调整显示、背景与元素标记</button>
        </div>
        <p className="ui2-p3-boundary"><ShieldCheck size={13} /> 文件由你保存。遇到影响科学结果的歧义，我会先向你确认。</p>
      </section>}

      {task && <section className="ui2-p3-task" style={{ flexShrink: 0 }}>
        {chat && [...chat.past, ...chat.current.filter(item => !item.id.endsWith(':reply') && item.id !== task.taskId + ':q' + (task.execution?.clarifications?.length ?? 0))].map(item =>
          item.role === 'user'
            ? <div key={item.id} data-message-id={item.id} className="ui2-p3-user-goal"><span>你</span><p>{item.text}</p></div>
            : <p key={item.id} data-message-id={item.id} className="ui2-p3-clarification">{item.text}</p>)}
        {(!pendingQuestion || running) && <div data-message-id={task.taskId + ":reply"} className={`ui2-p3-status-card ui2-p3-status-${tStatus}`}>
          <div className="ui2-p3-status-top"><span className="ui2-p3-status-dot" /><strong>{tStatus === 'succeeded' && !artifacts.length && !planned.length ? '已回答' : statusText[tStatus ?? ''] ?? '准备中'}</strong>{activeCount > 0 && <small>{doneCount}/{activeCount} 项已准备</small>}</div>
          {(!pendingQuestion || message !== pendingQuestion.question) && <p>{message}</p>}
          {recovery && reason && !message.includes(reason) && !reason.includes(message) && <p className="ui2-p3-result-message">{reason}</p>}
          {recovery && <small>{doneCount ? '已保留完成的步骤。' : ''}未自动保存文件。</small>}
          {running && <div className="ui2-p3-progress" role="progressbar" aria-valuemin={0} aria-valuemax={Math.max(1, activeCount)} aria-valuenow={doneCount}><span style={{ width: `${activeCount ? Math.max(6, (doneCount / activeCount) * 100) : 8}%` }} /></div>}
        </div>}

        {pendingQuestion && <div data-message-id={task.taskId + ":q" + (task.execution?.clarifications?.length ?? 0)} className="ui2-p3-question" role="alert">

          <p>{pendingQuestion.question}</p>
          {pendingQuestion.options?.length ? <div className="ui2-p3-options">{pendingQuestion.options.map(option => <button type="button" key={option} onClick={() => { setGoal(option); window.setTimeout(() => { void submitTeacherAnswer(option) }, 0) }}>{option}</button>)}</div> : null}
        </div>}

        {p4Enabled && !openForReview && !running && !pendingQuestion &&
          <TaskInbox key={task.taskId} bridge={bridge} identity={identity} task={task} busy={busy} onOpenTask={openReviewTask} />}
        {openForReview && p4Enabled && workingCompanion && onP4Apply && onP4CanvasState && task && preview ? <P4ReviewSection onReviewBusy={setReviewBusy}
          bridge={bridge} identity={{ scopeId: identity.scopeId, projectId: identity.projectId, lineageId: identity.lineageId }} ownerId={ownerId ?? 'local-window'}
          task={task} preview={preview} workingSceneText={workingSceneText ?? ''} workingCompanion={workingCompanion}
          onOpenTask={openReviewTask} onP4Apply={onP4Apply} onCanvasState={onP4CanvasState} />
          : openForReview && <section className="ui2-p3-review" aria-label="待教师审核的 AI 草稿">
          <div className="ui2-p3-review-head"><span className="ui2-p3-review-badge"><ShieldCheck size={14} /> 待教师审核</span><small>尚未应用到工作副本</small></div>
          <h3>真实科学成果</h3>
          <div className="ui2-p3-artifacts">
            {scienceArtifacts.length === 0 ? <p className="ui2-p3-muted">本任务没有已准备的科学项。</p> : scienceArtifacts.map(item => <div key={item.id} className={`ui2-p3-artifact ui2-p3-artifact-${item.kind}`}><span>{artifactIcon(item.kind)}</span><div><strong>{item.title}</strong><small>{item.summary}</small></div></div>)}
          </div>
          {notes.length > 0 && <div className="ui2-p3-teaching">
            <strong>AI 讲解草稿 · 独立待审（{notes.length}）</strong>
            {notes.map(note => <p key={note.id}>{note.summary}</p>)}
            <small>讲解是教学内容，不是测量证据；它不会随“采用科学成果”自动进入工作副本。</small>
          </div>}
          <div className="ui2-p3-review-actions">
            <button type="button" className="ui2-p3-primary" disabled={busy !== null || scienceArtifacts.length === 0} onClick={() => void handleAccept()}><ShieldCheck size={14} /> 采用科学成果到工作副本</button>
            <button type="button" className="ui2-p3-secondary danger" disabled={busy !== null} onClick={() => void handleReject()}>拒绝这份草稿</button>
          </div>
          <p className="ui2-p3-review-note">采用≠保存：仅改工作副本且可撤销，仍需你点击顶栏“保存”。</p>
        </section>}

        {preview && !openForReview && running && <div className="ui2-p3-live-preview"><span className="ui2-p3-premark"><Sparkles size={13} /> AI 草稿预览</span><p>正在预览，校验通过后将更新工作副本。</p></div>}

        {canResume && !pendingQuestion && <div className="ui2-p3-actions">
          <button type="button" className="ui2-p3-primary" disabled={busy !== null} onClick={() => void handleResume()}><RotateCcw size={14} /> 继续任务</button>
          <small>会再次请求模型，保留已完成的步骤。</small>
        </div>}
        {running && <div className="ui2-p3-actions"><button type="button" className="ui2-p3-secondary stop" disabled={busy === 'stop'} onClick={() => void handleStop()}><CircleStop size={14} /> {busy === 'stop' ? '正在停止…' : '停止任务'}</button><small>停止后不再派发后续工具；迟到的响应会丢弃。已完成草稿保留。</small></div>}

        {!p4Enabled && <details className="ui2-p3-details"><summary><span><ChevronDown size={14} /> 科学证据与来源</span><small>{evidence.length} 条 · 默认收起</small></summary>
          <div className="ui2-p3-evidence">{evidence.map(item => <div key={item.id}><strong>{item.title}</strong><p>{item.summary}</p></div>)}<p className="ui2-p3-muted">证据为本机工具结果与待审记录；完整证据卡与独立证据账本属于 P4，本轮不声称已审计有效。</p></div>
        </details>}
      </section>}

      {!availability?.available && availability && <div className="ui2-p3-availability" role="status">
        <AlertTriangle size={14} /><div><strong>{availability.code === 'offline' ? '当前为教师选择的离线模式' : 'AI 连续执行尚不可用'}</strong><p>{availability.reason ?? '请先在经典工作台中启用并配置模型。'}</p></div>
        {onOpenSettings && <button type="button" onClick={onOpenSettings}>AI 设置</button>}
      </div>}
      {actionError && <div className="ui2-p3-error" role="alert"><AlertTriangle size={14} /><div><strong>这次操作未完成</strong><p>{actionError}</p></div><button type="button" onClick={() => setActionError('')} aria-label="关闭错误">×</button></div>}
    </div>

    <form className="ui2-p3-composer" onSubmit={event => void handleSubmit(event)}>
      <label htmlFor="ui2-p3-goal" className="ui2-p3-sr-only">{composingTeacherAnswer ? '回答助手的问题' : '新的教学目标或继续调整要求'}</label>
      <textarea id="ui2-p3-goal" rows={2} maxLength={2000} value={goal} onChange={event => setGoal(event.target.value)} onKeyDown={onComposerKeyDown}
        placeholder={composingTeacherAnswer ? '回答助手刚才的具体问题…' : task ? '在当前草稿基础上继续调整，或输入新的教学目标…' : '描述你想展示、比较或测量的化学内容…'}
        disabled={running || busy === 'load'} />
      <div className="ui2-p3-composer-row">
        <span className="ui2-p3-scope-chip"><ShieldCheck size={12} /> {composingTeacherAnswer ? '正在回答上面的问题' : running ? '正在处理' : p4Enabled ? '可撤销 · 文件由你保存' : '仅在草稿中操作'}</span>
        <button className="ui2-p3-send" type="submit" aria-label={composingTeacherAnswer ? '提交回答并继续' : running ? '任务执行中' : '发送教学目标'} title={reviewBusy?'正在同步课件，请稍候':undefined} disabled={reviewBusy || !goal.trim() || running || busy !== null}>
          {running ? <span className="ui2-p3-send-wait"><span />执行中</span> : <ArrowUp size={16} />}
        </button>
      </div>
    </form>
  </div>

  async function submitTeacherAnswer(answer: string) {
    const engine = engineRef.current
    if (!engine) return
    setGoal('')
    await runAction('resume', async () => { await engine.resume(answer, workingRef.current) })
  }
})
