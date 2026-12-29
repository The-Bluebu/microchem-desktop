import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiState } from '../scene/ai/policy'
import { clearAiRequestOutcome, reportAiRequestOutcome } from '../scene/ai/runtimeStatus'
import { AiServiceStatusBadge } from './AiServiceStatusBadge'

const baseState: AiState = {
  enabled: true, provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash',
  timeoutSeconds: 30, maxTokens: 800, sessionBudget: 0, tools: false, stream: true,
  configurationRevision: 4, keyStored: true, keyInSession: false, secureStorage: true, sessionSpent: 0,
}

let configuredState = { ...baseState }
let models: ReturnType<typeof vi.fn>
let openSettings: ReturnType<typeof vi.fn>

function installBridge() {
  Object.defineProperty(window, 'microchemAi', {
    configurable: true,
    value: { state: vi.fn(async () => ({ ...configuredState })), models, configure: vi.fn(), complete: vi.fn(), cancel: vi.fn(), onChunk: vi.fn() },
  })
}

describe('new home AI service status badge', () => {
  afterEach(() => { cleanup(); clearAiRequestOutcome(); delete (window as Window & { microchemAi?: unknown }).microchemAi })
  beforeEach(() => {
    configuredState = { ...baseState }
    models = vi.fn().mockResolvedValue(['deepseek-flash', 'deepseek-pro'])
    openSettings = vi.fn()
    clearAiRequestOutcome()
    installBridge()
  })

  it('shows an unconfigured state and opens existing settings without probing', async () => {
    configuredState = { ...baseState, enabled: false }
    render(<AiServiceStatusBadge onOpenSettings={openSettings} />)
    const badge = await screen.findByRole('button', { name: 'AI 未配置' })
    expect(models).not.toHaveBeenCalled()
    fireEvent.click(badge)
    expect(openSettings).toHaveBeenCalledOnce()
  })

  it('does not label an enabled DeepSeek configuration available when no credential is stored', async () => {
    configuredState = { ...baseState, keyStored: false, keyInSession: false }
    render(<AiServiceStatusBadge onOpenSettings={openSettings} />)
    const badge = await screen.findByRole('button', { name: 'AI 未配置' })
    expect(badge.title).toContain('DeepSeek 凭据尚未配置')
    expect(models).not.toHaveBeenCalled()
  })

  it('shows the selected Flash and Pro names only after the existing connection probe succeeds', async () => {
    const view = render(<AiServiceStatusBadge onOpenSettings={openSettings} />)
    expect(await screen.findByRole('button', { name: 'AI 可用 · DeepSeek Flash' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AI 可用 · DeepSeek Flash' })).toHaveAttribute('title', expect.stringContaining('当前选定模型'))
    expect(screen.getByRole('button', { name: 'AI 可用 · DeepSeek Flash' }).title).toContain('尚未验证生成请求')

    configuredState = { ...baseState, model: 'deepseek-pro', configurationRevision: 5 }
    view.unmount()
    installBridge()
    render(<AiServiceStatusBadge onOpenSettings={openSettings} />)
    expect(await screen.findByRole('button', { name: 'AI 可用 · DeepSeek Pro' })).toBeInTheDocument()
  })

  it('does not expose an unrecognized internal model ID in the badge', async () => {
    configuredState = { ...baseState, model: 'internal-provider-snapshot-17', configurationRevision: 6 }
    models.mockResolvedValueOnce(['internal-provider-snapshot-17'])
    render(<AiServiceStatusBadge onOpenSettings={openSettings} />)
    expect(await screen.findByRole('button', { name: 'AI 可用 · DeepSeek 模型' })).toBeInTheDocument()
    expect(screen.queryByText('internal-provider-snapshot-17')).not.toBeInTheDocument()
  })

  it('reports the service unavailable when the selected DeepSeek model is absent from the model list', async () => {
    models.mockResolvedValueOnce(['deepseek-chat', 'deepseek-reasoner'])
    render(<AiServiceStatusBadge onOpenSettings={openSettings} />)
    const badge = await screen.findByRole('button', { name: 'AI 暂不可用 · DeepSeek Flash' })
    expect(badge.title).toContain('当前选定模型未出现在服务返回的模型列表中')
  })

  it('exposes checking, connection failure and recovery states', async () => {
    let resolveProbe: ((value: string[]) => void) | undefined
    models.mockImplementationOnce(() => new Promise(resolve => { resolveProbe = resolve }))
    render(<AiServiceStatusBadge onOpenSettings={openSettings} />)
    expect(await screen.findByRole('button', { name: '正在连接…' })).toBeInTheDocument()
    await act(async () => { resolveProbe?.(['deepseek-flash']) })
    const ready = await screen.findByRole('button', { name: 'AI 可用 · DeepSeek Flash' })
    expect(ready).toBeInTheDocument()

    models.mockRejectedValueOnce(new Error('raw provider response must not be shown'))
    fireEvent.click(ready)
    const unavailable = await screen.findByRole('button', { name: 'AI 暂不可用 · DeepSeek Flash' })
    expect(unavailable.title).not.toContain('raw provider response')
    fireEvent.click(unavailable)
    expect(await screen.findByRole('button', { name: 'AI 可用 · DeepSeek Flash' })).toBeInTheDocument()
  })

  it('shows a failed latest generation and clears it after a later successful request', async () => {
    render(<AiServiceStatusBadge onOpenSettings={openSettings} />)
    await screen.findByRole('button', { name: 'AI 可用 · DeepSeek Flash' })
    act(() => { reportAiRequestOutcome(configuredState, false) })
    const failed = await screen.findByRole('button', { name: 'AI 已连接 · DeepSeek Flash · 上次请求失败' })
    expect(failed.title).toContain('最近一次模型请求未成功')
    act(() => { reportAiRequestOutcome(configuredState, true) })
    await waitFor(() => expect(screen.getByRole('button', { name: 'AI 可用 · DeepSeek Flash' })).toBeInTheDocument())
  })

  it('rechecks after network recovery while keeping the previous failed generation visible', async () => {
    let now = 10_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    models.mockRejectedValueOnce(new Error('offline'))
    render(<AiServiceStatusBadge onOpenSettings={openSettings} />)
    await screen.findByRole('button', { name: 'AI 暂不可用 · DeepSeek Flash' })
    act(() => { reportAiRequestOutcome(configuredState, false) })

    now += 6_000
    fireEvent(window, new Event('online'))
    expect(await screen.findByRole('button', { name: 'AI 已连接 · DeepSeek Flash · 上次请求失败' })).toBeInTheDocument()
    act(() => { reportAiRequestOutcome(configuredState, true) })
    expect(await screen.findByRole('button', { name: 'AI 可用 · DeepSeek Flash' })).toBeInTheDocument()
  })
})
