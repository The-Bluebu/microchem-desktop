import { useEffect, useRef, useState } from 'react'

// Bind Escape only to the stage that owns this control. Native popups and
// composing input get the first chance to handle it.
export function useStageFullscreen() {
  const control = useRef<HTMLButtonElement>(null)
  const [active, setActive] = useState(false)
  useEffect(() => {
    let owned = false
    const sync = () => {
      const button = control.current
      const next = !!button && !!document.fullscreenElement?.contains(button)
      if (owned && !next && !document.fullscreenElement) button?.focus({preventScroll:true})
      owned = next
      setActive(next)
    }
    const exit = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
          !owned || !document.fullscreenElement || document.querySelector('dialog[open],select:open')) return
      event.preventDefault()
      void document.exitFullscreen().catch(sync)
    }
    sync()
    document.addEventListener('fullscreenchange', sync)
    window.addEventListener('keydown', exit)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      window.removeEventListener('keydown', exit)
    }
  }, [])
  return { control, active }
}
