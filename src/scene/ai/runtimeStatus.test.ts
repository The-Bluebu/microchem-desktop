import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiBridge, AiReply, AiRequest, AiState } from './policy'
import { clearAiRequestOutcome, completeWithStatus, getAiRequestOutcome, outcomeMatchesState } from './runtimeStatus'

const state: AiState = {
  enabled: true, provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash',
  timeoutSeconds: 30, maxTokens: 800, sessionBudget: 0, tools: false, stream: true,
  configurationRevision: 4, keyStored: true, keyInSession: false, secureStorage: true, sessionSpent: 0,
}
const request: AiRequest = { id: 'request-1', mode: 'ask', text: '公开化学问题', destination: state.baseUrl, context: [], configurationRevision: state.configurationRevision }
const reply: AiReply = { text: '答复', drafts: [], usage: 12, sessionSpent: 12, truncated: false }

describe('AI runtime status metadata', () => {
  afterEach(() => { vi.restoreAllMocks(); clearAiRequestOutcome() })

  it('records a successful model request without retaining its content', async () => {
    const complete = vi.fn<AiBridge['complete']>().mockResolvedValue(reply)
    await expect(completeWithStatus({ complete }, state, request)).resolves.toEqual(reply)
    expect(getAiRequestOutcome()).toEqual({ configurationRevision: 4, provider: 'deepseek', model: 'deepseek-flash', succeeded: true })
    expect(JSON.stringify(getAiRequestOutcome())).not.toContain('公开化学问题')
    expect(JSON.stringify(getAiRequestOutcome())).not.toContain('答复')
    expect(outcomeMatchesState(getAiRequestOutcome(), state)).toBe(true)
    expect(outcomeMatchesState(getAiRequestOutcome(), { ...state, model: 'deepseek-pro' })).toBe(false)
  })

  it('records a failed or truncated request and ignores user cancellation', async () => {
    const complete = vi.fn<AiBridge['complete']>().mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce({ ...reply, truncated: true })
      .mockRejectedValueOnce(new Error('请求已取消'))
    await expect(completeWithStatus({ complete }, state, request)).rejects.toThrow('network unavailable')
    expect(getAiRequestOutcome()?.succeeded).toBe(false)
    await completeWithStatus({ complete }, state, request)
    expect(getAiRequestOutcome()?.succeeded).toBe(false)
    await expect(completeWithStatus({ complete }, state, request)).rejects.toThrow('请求已取消')
    expect(getAiRequestOutcome()?.succeeded).toBe(false)
  })
})
