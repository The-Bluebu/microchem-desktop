import { useEffect, useRef, useState } from 'react'
import { deepSeekEndpoint, type AiSettings, type AiState, type KeyMode } from './policy'
import './ai.css'

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'AI 设置暂不可用。'
}

function settingsFrom(state: AiState): AiSettings {
  const { enabled, provider, baseUrl, model, timeoutSeconds, maxTokens, sessionBudget, tools, stream } = state
  return { enabled, provider, baseUrl, model, timeoutSeconds, maxTokens, sessionBudget, tools, stream }
}

export function AiSettingsPanel() {
  const bridge = window.microchemAi
  const [state, setState] = useState<AiState | null>(null)
  const [settings, setSettings] = useState<AiSettings | null>(null)
  const [key, setKey] = useState('')
  const [remember, setRemember] = useState(false)
  const [custom, setCustom] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [status, setStatus] = useState('')
  const generation = useRef(0)
  useEffect(() => {
    if (!bridge) return
    let mounted = true
    void bridge.state().then((latest) => {
      if (!mounted) return
      setState(latest)
      setSettings(settingsFrom(latest))
    }).catch((error: unknown) => {
      if (mounted) setFailure(errorText(error))
    })
    return () => { mounted = false }
  }, [bridge])
  if (!bridge) return null
  const api = bridge
  function update<K extends keyof AiSettings>(field: K, value: AiSettings[K]) {
    setSettings((previous) => previous && { ...previous, [field]: value })
  }

  async function configure(next: AiSettings, keyMode: KeyMode) {
    setFailure('')
    setStatus('')
    try {
      const saved = await api.configure({ settings: next, keyMode, ...(keyMode === 'keep' || keyMode === 'remove' ? {} : { key }) })
      generation.current++
      setBusy(false)
      setState(saved)
      window.dispatchEvent(new Event('microchem:ai-settings-saved'))
      setSettings(settingsFrom(saved))
      setModels([])
      setStatus(saved.enabled ? 'AI 设置已保存。' : 'AI 已关闭。')
    } catch (error) {
      setFailure(errorText(error))
    } finally {
      setKey('')
    }
  }

  async function refreshModels() {
    if (!state) return
    const run = ++generation.current
    setBusy(true)
    setFailure('')
    setStatus('')
    try {
      const result = await api.models(state.baseUrl)
      if (run !== generation.current) return
      setModels(result)
      setStatus(result.length ? `连接成功，找到 ${result.length} 个模型。` : '连接成功。可手工填写模型 ID。')
    } catch (error) {
      if (run === generation.current) setFailure(errorText(error))
    } finally {
      if (run === generation.current) setBusy(false)
    }
  }
  return <section className="optional-ai" aria-label="AI 服务">
    <div className="optional-ai-body">
      {!settings && !failure && <p role="status">正在读取本地 AI 设置…</p>}
      {settings && state && <details open>
        <summary>AI 设置{state.enabled ? '' : ' · 已关闭'}</summary>
        <form className="optional-ai-settings" onSubmit={(event) => {
          event.preventDefault()
          void configure(settings, key ? (remember ? 'persist' : 'session') : 'keep')
        }}>
          <label><input type="checkbox" checked={settings.enabled}
            onChange={(event) => update('enabled', event.target.checked)} />启用 AI 服务</label>
          <label>服务商 <select value={settings.provider} onChange={(event) => {
            const provider = event.target.value === 'deepseek' ? 'deepseek' : 'compatible'
            setCustom(false)
            setSettings({ ...settings, provider, baseUrl: provider === 'deepseek' ? deepSeekEndpoint : '', model: '', tools: false })
          }}>
            <option value="deepseek">DeepSeek</option><option value="compatible">兼容 API</option>
          </select></label>
          {settings.provider === 'compatible' && <label>服务地址 <input type="url" value={settings.baseUrl}
            placeholder="例如 http://127.0.0.1:1234/v1"
            onChange={(event) => update('baseUrl', event.target.value)} /></label>}
          {settings.provider === 'deepseek' && <label>教学模型
            <select value={custom || (settings.model && !['deepseek-flash','deepseek-pro'].includes(settings.model)) ? 'custom' : settings.model}
              onChange={e => {
                const id = e.target.value
                setCustom(id === 'custom')
                if (id !== 'custom') update('model', id)
              }}>
              <option disabled value="">请选择模型</option>
              <option value="deepseek-flash">DeepSeek Flash</option>
              <option value="deepseek-pro">DeepSeek Pro</option>
              <option value="custom">自定义模型 ID</option>
            </select>
          </label>}
          {(settings.provider !== 'deepseek' || custom || (settings.model && !['deepseek-flash','deepseek-pro'].includes(settings.model))) && <>
          <label>模型 ID <input list="microchem-ai-models" maxLength={100} value={settings.model}
            onChange={(event) => update('model', event.target.value)} /></label>
          <datalist id="microchem-ai-models">{models.map((id) => <option key={id} value={id} />)}</datalist>
          </>}
          <label>API Key <input type="password" autoComplete="new-password" maxLength={512} value={key}
            placeholder={state.keyStored || state.keyInSession ? '已配置，保留可留空' : '可填写服务商凭据'}
            onChange={(event) => setKey(event.target.value)} /></label>
          <label><input type="checkbox" disabled={!state.secureStorage} checked={remember}
            onChange={(event) => setRemember(event.target.checked)} />使用系统保护保存凭据</label>
          <details className="ai-advanced"><summary>高级设置</summary><div>
          <label>超时秒数 <input type="number" min={5} max={120} value={settings.timeoutSeconds}
            onChange={(event) => update('timeoutSeconds', event.target.valueAsNumber || 5)} /></label>
          <label>输出令牌上限 <input type="number" min={64} max={8192} value={settings.maxTokens}
            onChange={(event) => update('maxTokens', event.target.valueAsNumber || 64)} /><small>建议 4096。设为 8192 时，教学助手可在输出截断后提高重试上限。</small></label>
          <label>会话预算令牌 <input type="number" min={0} max={1_000_000} value={settings.sessionBudget}
            onChange={(event) => update('sessionBudget', event.target.valueAsNumber || 0)} />
            <small>0 为不限。预算为本机估算。</small></label>
          <label><input type="checkbox" checked={settings.tools}
            onChange={(event) => update('tools', event.target.checked)} />该模型支持工具调用</label>
          <label><input type="checkbox" checked={settings.stream}
            onChange={(event) => update('stream', event.target.checked)} />使用流式输出</label>
          </div></details>
          <div className="optional-ai-actions">
            <button type="submit">应用设置</button>
            {state.enabled && <button type="button" disabled={busy} onClick={() => void refreshModels()}>连接测试与刷新模型</button>}
            {(state.keyStored || state.keyInSession) && <button type="button"
              onClick={() => void configure(settingsFrom(state), 'remove')}>删除凭据</button>}
            {state.enabled && <button type="button" onClick={() => void configure({ ...settingsFrom(state), enabled: false }, 'keep')}>关闭 AI</button>}
          </div>
        </form>
      </details>}
      {failure && <p role="alert">{failure}</p>}
      {status && <p role="status">{status}</p>}
    </div>
  </section>
}
