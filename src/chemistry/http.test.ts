import { afterEach, expect, it, vi } from 'vitest'
import { apiRequest, ApiRequestError } from './http'

afterEach(() => vi.restoreAllMocks())

it('adds CSRF header and excludes dynamic API cache', async () => {
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
  expect(await apiRequest('/api/synthetic', { method: 'POST', body: '{}' })).toEqual({ ok: true })
  const options = fetcher.mock.calls[0]?.[1]
  expect(options?.cache).toBe('no-store')
  expect(options?.headers).toMatchObject({ 'X-Chem-CSRF': '1' })
})

it.each([401, 403, 413, 429, 503])('reports HTTP %i without silently retrying or dropping input', async (status) => {
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"error":{"message":"synthetic failure"}}', { status, headers: { 'Retry-After': '7' } }))
  const dispatch = vi.spyOn(window, 'dispatchEvent')
  await expect(apiRequest('/api/synthetic', { method: 'POST', body: 'keep-input' })).rejects.toMatchObject({ status, retryAfter: 7 })
  expect(fetcher).toHaveBeenCalledTimes(1)
  if (status === 401) expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'chem-session-expired' }))
})

it('describes disconnected service without developer commands', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'))
  try { await apiRequest('/api/synthetic', { method: 'POST' }) } catch (cause) {
    expect(cause).toBeInstanceOf(ApiRequestError)
    expect((cause as Error).message).not.toContain('npm')
    expect((cause as Error).message).toContain('当前输入已保留')
  }
})
