import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { TeacherSession } from './components/TeacherSession'
import './styles/global.css'
import './styles/catalog.css'
import './styles/catalog-stage4.css'
import './styles/home-stage4.css'
import './ui1/ui1.css'
import './workbench/workbench.css'
import './workbench/interactions.css'
import './workbench/visual-fixes.css'
import './workbench/feedback.css'
import './styles/desktop-interaction.css'

createRoot(document.getElementById('root')!).render(<StrictMode><AppErrorBoundary><TeacherSession /><App /></AppErrorBoundary></StrictMode>)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (import.meta.env.PROD && import.meta.env.MODE !== 'desktop') {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
      return
    }
    // Production preview and the Vite development server share localhost:4173.
    // Remove a persistent production worker before it can serve stale hashed chunks to dev.
    void (async () => {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.filter((registration) => registration.scope.startsWith(window.location.origin)).map((registration) => registration.unregister()))
      const keys = await caches.keys()
      await Promise.all(keys.filter((key) => key.startsWith('micro-chemistry-')).map((key) => caches.delete(key)))
    })().catch(() => undefined)
  })
}
