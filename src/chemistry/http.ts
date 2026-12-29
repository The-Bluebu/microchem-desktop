export class ApiRequestError extends Error {
  constructor(message: string, public status = 0, public retryAfter = 1) { super(message) }
}

export async function apiRequest<T>(path: string, options: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, { ...options, cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Chem-CSRF': '1', ...options.headers } })
  } catch {
    throw new ApiRequestError('服务暂不可用，请稍后重试或联系提供者。当前输入已保留，静态模板仍可离线使用。')
  }
  const payload = await response.json().catch(() => ({})) as T & { error?: { message?: string } }
  if (response.status === 401) window.dispatchEvent(new Event('chem-session-expired'))
  if (!response.ok) {
    const retry = Math.max(1, Number(response.headers.get('Retry-After')) || 1)
    const message = payload.error?.message ?? `请求失败（HTTP ${response.status}），请稍后重试。`
    throw new ApiRequestError(response.status === 429 ? `${message} 建议等待 ${retry} 秒。` : message, response.status, retry)
  }
  return payload
}
