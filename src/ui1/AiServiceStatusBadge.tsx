import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AlertCircle, Check, LoaderCircle, Settings2 } from 'lucide-react'
import type { AiState } from '../scene/ai/policy'
import { getAiRequestOutcome, outcomeMatchesState, subscribeAiRequestOutcome } from '../scene/ai/runtimeStatus'

type ProbeState = 'loading' | 'unconfigured' | 'checking' | 'connected' | 'unavailable'

function friendlyModel(state: AiState | null) {
  if (!state) return ''
  if (state.provider === 'deepseek') {
    if (/flash/i.test(state.model)) return 'DeepSeek Flash'
    if (/(?:^|[^a-z])pro(?:$|[^a-z])/i.test(state.model)) return 'DeepSeek Pro'
    if (/reasoner/i.test(state.model)) return 'DeepSeek Reasoner'
    if (/chat/i.test(state.model)) return 'DeepSeek Chat'
    return 'DeepSeek 模型'
  }
  return '兼容模型'
}

function sameConfiguration(left: AiState, right: AiState) {
  return left.enabled === right.enabled && left.provider === right.provider && left.baseUrl === right.baseUrl &&
    left.model === right.model && left.configurationRevision === right.configurationRevision
}

export function AiServiceStatusBadge({ onOpenSettings }: { onOpenSettings: () => void }) {
  const bridge = window.microchemAi
  const [probe, setProbe] = useState<ProbeState>('loading')
  const [current, setCurrent] = useState<AiState | null>(null)
  const [reason, setReason] = useState('正在读取本机 AI 设置。')
  const run = useRef(0)
  const lastProbeAt = useRef(0)
  const outcome = useSyncExternalStore(subscribeAiRequestOutcome, getAiRequestOutcome, getAiRequestOutcome)

  const refresh = useCallback(async (force = false) => {
    const now = Date.now()
    if (!force && now - lastProbeAt.current < 5_000) return
    lastProbeAt.current = now
    const ticket = ++run.current
    if (!bridge) {
      setCurrent(null)
      setProbe('unconfigured')
      setReason('此运行环境没有 AI 服务接口。')
      return
    }

    setProbe('checking')
    setReason('正在检查 AI 服务连接。')
    try {
      const state = await bridge.state()
      if (ticket !== run.current) return
      setCurrent(state)
      const hasCredential = state.provider !== 'deepseek' || state.keyStored || state.keyInSession
      if (!state.enabled || !state.model.trim() || !state.baseUrl.trim() || !hasCredential) {
        setProbe('unconfigured')
        setReason(!state.enabled ? 'AI 服务尚未启用。' : !state.model.trim() ? '尚未选择 AI 模型。' : !hasCredential ? 'DeepSeek 凭据尚未配置。' : 'AI 服务地址尚未配置。')
        return
      }

      const availableModels = await bridge.models(state.baseUrl)
      const latest = await bridge.state()
      if (ticket !== run.current) return
      if (!sameConfiguration(state, latest)) {
        setCurrent(latest)
        setProbe('checking')
        setReason('AI 配置已变化，正在重新检查。')
        lastProbeAt.current = 0
        void refresh(true)
        return
      }
      setCurrent(latest)
      if (state.provider === 'deepseek' && !availableModels.some(model => model.trim().toLowerCase() === state.model.trim().toLowerCase())) {
        setProbe('unavailable')
        setReason('当前选定模型未出现在服务返回的模型列表中。请检查模型配置；本机资源仍可使用。')
        return
      }
      setProbe('connected')
      setReason(state.provider === 'deepseek'
        ? '服务端连接通过，且当前选定模型出现在模型列表中；尚未验证生成请求。'
        : '服务端模型列表连接测试通过。此结果表示连接可用，不代表已经成功生成回复。')
    } catch {
      if (ticket !== run.current) return
      setProbe('unavailable')
      setReason('AI 服务连接测试未通过。请检查网络、服务配置或凭据；本机资源仍可使用。')
    }
  }, [bridge])

  useEffect(() => {
    void refresh(true)
    const onResume = () => { void refresh() }
    const onVisibility = () => { if (document.visibilityState === 'visible') void refresh() }
    window.addEventListener('online', onResume)
    window.addEventListener('focus', onResume)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      run.current += 1
      window.removeEventListener('online', onResume)
      window.removeEventListener('focus', onResume)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refresh])

  const recentRequestFailed = current !== null && outcomeMatchesState(outcome, current) && outcome?.succeeded === false
  const model = friendlyModel(current)
  const effective: ProbeState | 'request-failed' = recentRequestFailed ? 'request-failed' : probe
  const label = effective === 'loading' || effective === 'checking'
    ? '正在连接…'
    : effective === 'unconfigured'
      ? 'AI 未配置'
      : effective === 'unavailable'
        ? model ? `AI 暂不可用 · ${model}` : 'AI 暂不可用'
        : effective === 'request-failed'
          ? probe === 'connected' ? `AI 已连接 · ${model} · 上次请求失败` : model ? `AI 暂不可用 · ${model}` : 'AI 暂不可用'
          : `AI 可用 · ${model}`
  const title = effective === 'request-failed'
    ? `当前选定模型：${model}。最近一次模型请求未成功或回复不完整。${probe === 'connected' ? '服务连接检查已通过，但生成请求仍需重试。' : '点击重新检查连接。'}`
    : effective === 'connected'
      ? `当前选定模型：${model}。${reason}`
      : reason
  const Icon = effective === 'checking' || effective === 'loading'
    ? LoaderCircle
    : effective === 'unconfigured'
      ? Settings2
      : effective === 'unavailable' || effective === 'request-failed'
        ? AlertCircle
        : Check

  return <button
    type="button"
    className={`ui1-ai-status is-${effective}`}
    aria-label={label}
    title={title}
    onClick={() => effective === 'unconfigured' ? onOpenSettings() : void refresh(true)}
  >
    <span className="ui1-ai-status-dot" aria-hidden="true"><Icon size={11} strokeWidth={2.2} /></span>
    <span className="ui1-ai-status-label">{label}</span>
  </button>
}
