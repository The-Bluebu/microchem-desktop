import { useEffect, useRef, useState } from 'react'
import { resultSchema, type AgentResult, type Preview } from '../agent/result'
import type { SceneReactionClip } from '../../scene/core'
import type { AiState } from '../../scene/ai/policy'

declare global {
  interface Window {
    microchemReactionAgent?: {
      run(input: Preview): Promise<unknown>
      cancel(): Promise<void>
      setSearchKey(key: string): Promise<boolean>
      hasSearchKey(): Promise<boolean>
    }
  }
}

const toolNames: Record<string, string> = {
  reaction_search: '查询本地反应', reaction_check: '本地守恒与资料检查', equation_balance: '整数配平',
  weak_acid: '本地酸碱平衡计算', scene_draft: '编译反应场景草稿', read_citation: '读取权威来源',
  pubchem_lookup: '读取 PubChem 结构记录', public_search: 'Brave 公开检索',
}

export function ReactionAgentPanel({ active, onPreview }: { active: boolean; onPreview: (clip: SceneReactionClip) => void }) {
  const [settings, setSettings] = useState<AiState | null>(null)
  const [prompt, setPrompt] = useState('')
  const [publicQuery, setPublicQuery] = useState('')
  const [allowResearch, setAllowResearch] = useState(false)
  const [searchKey, setSearchKey] = useState('')
  const [keyReady, setKeyReady] = useState(false)
  const [review, setReview] = useState<Preview | null>(null)
  const [result, setResult] = useState<AgentResult | null>(null)
  const lastDraft = useRef<NonNullable<AgentResult['draft']> | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const generation = useRef(0)

  useEffect(() => {
    if (!active) {
      generation.current += 1
      void window.microchemReactionAgent?.cancel().catch(() => undefined)
      setRunning(false)
      setReview(null)
      return
    }
    let mounted = true
    void Promise.all([window.microchemAi?.state(), window.microchemReactionAgent?.hasSearchKey()]).then(([ai, key]) => {
      if (mounted) { setSettings(ai || null); setKeyReady(Boolean(key)) }
    }).catch(() => { if (mounted) setError('读取 AI 设置失败。') })
    return () => {
      mounted = false
      void window.microchemReactionAgent?.cancel().catch(() => undefined)
    }
  }, [active])

  function preview() {
    if (!settings?.baseUrl || prompt.trim().length < 3) return
    const before = lastDraft.current
    setReview({
      prompt: prompt.trim(), destination: settings.baseUrl, allowResearch, publicQuery: publicQuery.trim() || undefined,
      previous: before && {
        reactionId: before.reactionId, ...before.parameters, progress: before.progress, speed: before.speed, microOnly: !before.layers.macro,
      } || undefined,
    })
    setError('')
  }

  async function start() {
    if (!review || !window.microchemReactionAgent) return
    const id = ++generation.current
    setRunning(true); setReview(null); setResult(null); setError('')
    try {
      const response = resultSchema.parse(await window.microchemReactionAgent.run(review))
      if (generation.current !== id) return
      if (response.draft) lastDraft.current = response.draft
      setResult(response)
    } catch (failure) {
      if (generation.current === id) setError(failure instanceof Error ? failure.message : '反应代理任务未完成。')
    } finally {
      if (generation.current === id) setRunning(false)
    }
  }

  return (
    <section className="rx-panel rx-agent" aria-label="反应场景 AI 代理">
      <h2>反应草稿代理</h2>
      {(!settings?.enabled || !settings.tools || !settings.model) && <p>可在教学助手的 AI 模型设置中设置模型并启用工具调用。</p>}
      <label>教学问题<textarea maxLength={1600} value={prompt} onChange={(event) => { setPrompt(event.target.value); setReview(null) }}
        placeholder="例如，演示锌铜原电池中电子和盐桥离子的方向。" /></label>
      <label><input type="checkbox" checked={allowResearch} onChange={(event) => {
        setAllowResearch(event.target.checked); setReview(null); if (!event.target.checked) setPublicQuery('')
      }} /> 允许读取公开的权威化学资料</label>
      {allowResearch && <details>
        <summary>可选 Brave 通用搜索</summary>
        <p>搜索服务单独计费，检索词发往 Brave；此处的 Key 只保留在本次运行期间。</p>
        <label>Brave Search Key <input type="password" autoComplete="off" maxLength={400} value={searchKey} onChange={(event) => setSearchKey(event.target.value)} /></label>
        <button onClick={async () => {
          const bridge = window.microchemReactionAgent
          if (!bridge) return
          try { setKeyReady(await bridge.setSearchKey(searchKey)); setSearchKey(''); setReview(null) }
          catch (failure) { setError(String(failure)) }
        }}>{searchKey ? '启用搜索 Key' : keyReady ? '移除搜索 Key' : '应用搜索 Key'}</button>
        {keyReady && <label>要公开发往 Brave 的检索词<input value={publicQuery} maxLength={160}
          onChange={(event) => { setPublicQuery(event.target.value); setReview(null) }} /></label>}
      </details>}
      <div className="rx-actions">
        <button className="rx-primary" disabled={running || !settings?.enabled || !settings.tools || !settings.model || prompt.trim().length < 3} onClick={preview}>预览外发与工具范围</button>
        {running && <button onClick={() => {
          generation.current += 1
          void window.microchemReactionAgent?.cancel().catch(() => undefined)
          setRunning(false); setError('任务已取消。')
        }}>取消</button>}
      </div>
      {review && <section className="rx-panel" aria-label="AI 外发预览">
        <h3>本次将发送</h3><p>{review.destination} · {review.prompt}</p>
        {review.previous && <p>附带上一临时草稿中的本地反应 ID 与数值参数。</p>}
        <p>{review.allowResearch ? '允许读取白名单内的公开来源。' : '检索仅使用本地反应资料。'}{review.publicQuery ? ' Brave 查询：' + review.publicQuery : ''}</p>
        <button className="rx-primary" onClick={() => void start()}>确认并运行代理</button>
      </section>}
      {running && <p role="status">代理正在处理此任务…</p>}
      {error && <p role="alert">{error}</p>}
      {result && <section className="rx-panel">
        <h3>模型返回</h3>
        <p className="rx-agent-text">{result.text || '模型未提供额外说明。'}</p>
        <p>模型用量 {result.usage ?? '服务未报告'}{result.usage !== null ? ' tokens' : ''}</p>
        <details open><summary>实际工具调用记录</summary>
          <ol>{result.toolLog.map((entry, index) => <li key={index}>{toolNames[entry.tool] || '未授权或未知工具'} · {entry.ok ? '已完成' : '未完成'}</li>)}</ol>
        </details>
        {result.evidence.map((source, index) => <p key={index}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
          {' · '}{source.kind === 'search-result' ? '搜索结果，原文仍待核查' : '已访问公开来源'}
          {source.locator ? ' · ' + source.locator : ''} · {source.retrievedAt}</p>)}
        {result.draft && <><h3>{result.draft.title}</h3>
          {result.draft.sources.map((source, index) => <p key={index}>{source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a> : source.title}
            {source.locator ? ' · ' + source.locator : ''}</p>)}
          {result.draft.limitations.map((limit) => <p key={limit}>{limit}</p>)}
          <button onClick={() => {
            const draft = result.draft
            if (!draft) return
            const { reactionId, reactionRevision, title, origin, parameters, progress, speed, layers: visible } = draft
            onPreview({ id: crypto.randomUUID(), reactionId, reactionRevision, title, origin, parameters, progress, speed, layers: visible })
          }}>预览可操作草稿</button>
        </>}
      </section>}
    </section>
  )
}
