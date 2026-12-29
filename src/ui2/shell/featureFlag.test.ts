import { describe, expect, it } from 'vitest'
import { isUi2P6ClassicShellEnabled, isUi2P6Enabled, UI2_P6_CLASSIC_SHELL_ENABLED_KEY, UI2_P6_ENABLED_KEY } from './featureFlag'

describe('UI.2 P6 classic handoff feature flag', () => {
  it('defaults off, supports explicit opt-in, and lets URL 0 override stored state', () => {
    const storage = { getItem: (key: string) => key === UI2_P6_ENABLED_KEY ? '1' : null }
    expect(isUi2P6Enabled('', undefined)).toBe(false)
    expect(isUi2P6Enabled('', storage)).toBe(true)
    expect(isUi2P6Enabled('?p6=0', storage)).toBe(false)
    expect(isUi2P6Enabled('?p6=1', undefined)).toBe(true)
  })

  it('keeps classic-shell styling independently reversible from the project-state handoff', () => {
    const storage = { getItem: (key: string) => key === UI2_P6_CLASSIC_SHELL_ENABLED_KEY ? '1' : null }
    expect(isUi2P6ClassicShellEnabled('', undefined)).toBe(false)
    expect(isUi2P6ClassicShellEnabled('', storage)).toBe(true)
    expect(isUi2P6ClassicShellEnabled('?p6-shell=0', storage)).toBe(false)
    expect(isUi2P6ClassicShellEnabled('?p6-shell=1', undefined)).toBe(true)
  })
})
