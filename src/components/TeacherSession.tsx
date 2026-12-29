import { useEffect, useState } from 'react'
import { apiRequest } from '../chemistry/http'

export function TeacherSession() {
  const [trial, setTrial] = useState(false)
  const [expired, setExpired] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    const expire = () => { setTrial(true); setExpired(true) }
    window.addEventListener('chem-session-expired', expire)
    void fetch('/api/trial/session', { cache: 'no-store' }).then((response) => {
      if (response.headers.get('X-Chem-Trial') === '1') { setTrial(true); setExpired(false) }
      if (response.status === 401) expire()
    }).catch(() => undefined)
    return () => window.removeEventListener('chem-session-expired', expire)
  }, [])
  if (!trial) return null
  const logout = async () => {
    try {
      await apiRequest('/api/trial/logout', { method: 'POST', body: '{}' })
      if ('caches' in window) {
        const keys = await caches.keys()
        await Promise.all(keys.filter((key) => key.startsWith('micro-chemistry-')).map((key) => caches.delete(key)))
      }
      navigator.serviceWorker?.controller?.postMessage({ type: 'CHEM_LOGOUT' })
      window.location.replace('/teacher-login')
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : '退出失败，请重试') }
  }
  return <aside style={{ position: 'relative', padding: '6px 16px', background: '#fff9ee', color: '#173f37', borderBottom: '1px solid #bda46e' }} aria-live="polite">
    {expired ? <>会话已失效，当前输入保留。<a href="/teacher-login" target="_blank" rel="noreferrer">在新标签页重新登录</a>后可回到此页重试。</> : <>教师试用 · <button onClick={() => void logout()}>退出并清理本站离线缓存</button></>}
    {message && <p>{message}</p>}
  </aside>
}
