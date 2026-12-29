import { useEffect, useReducer, useRef } from 'react'
import type { LessonTemplate } from '../schema/lessonSchema'
import { initialPlaybackState, playbackReducer, templateDuration } from '../engine/playbackMachine'

export function usePlayback(template: LessonTemplate) {
  const [state, dispatch] = useReducer(playbackReducer, initialPlaybackState)
  const lastFrame = useRef<number | null>(null)

  useEffect(() => {
    dispatch({ type: 'LOAD' })
  }, [template.id])

  useEffect(() => {
    if (state.status !== 'playing') {
      lastFrame.current = null
      return
    }
    let frame = 0
    const tick = (time: number) => {
      if (lastFrame.current === null) lastFrame.current = time
      const delta = Math.min(100, time - lastFrame.current)
      lastFrame.current = time
      dispatch({ type: 'TICK', deltaMs: delta, template })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [state.status, template])

  useEffect(() => {
    const handleVisibility = () => {
      lastFrame.current = null
      if (document.hidden && state.status === 'playing') dispatch({ type: 'PAUSE' })
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [state.status])

  return {
    state,
    duration: templateDuration(template),
    play: () => dispatch({ type: 'PLAY' }),
    pause: () => dispatch({ type: 'PAUSE' }),
    toggle: () => dispatch({ type: state.status === 'playing' ? 'PAUSE' : 'PLAY' }),
    next: () => dispatch({ type: 'NEXT', template }),
    previous: () => dispatch({ type: 'PREVIOUS', template }),
    goTo: (stepIndex: number) => dispatch({ type: 'GOTO', stepIndex, template }),
    seek: (timeMs: number) => dispatch({ type: 'SEEK', timeMs, template }),
  }
}
