document.querySelector('#login')?.addEventListener('submit', async (event) => {
  event.preventDefault()
  const button = document.querySelector('button')
  const input = document.querySelector('#code')
  const message = document.querySelector('#message')
  button.disabled = true
  try {
    const response = await fetch('/api/trial/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chem-CSRF': '1' }, body: JSON.stringify({ code: input.value }), cache: 'no-store' })
    input.value = ''
    if (!response.ok) {
      const payload = await response.json()
      message.textContent = payload.error?.message || '登录失败，请稍后重试。'
      return
    }
    window.location.replace('/')
  } catch {
    input.value = ''
    message.textContent = '服务暂不可用，请稍后重试或联系提供者。'
  } finally { button.disabled = false }
})
