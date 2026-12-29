/** Isolated runtime switch for the P2 workspace. Default is OFF; UI.1.5 remains the normal path. */
export const UI2_P2_ENABLED_KEY = 'microchem.ui2.p2.enabled'
export const UI2_P3_ENABLED_KEY = 'microchem.ui2.p3.enabled'
export const UI2_P4_ENABLED_KEY = 'microchem.ui2.p4.enabled'
export const UI2_P5_ENABLED_KEY = 'microchem.ui2.p5.enabled'
/** P6 classic-workbench handoff pilot; default OFF keeps the P1–P5 route unchanged. */
export const UI2_P6_ENABLED_KEY = 'microchem.ui2.p6.classic-handoff.enabled'
/** P6 classic navigation-shell styling; independent from the state handoff. */
export const UI2_P6_CLASSIC_SHELL_ENABLED_KEY = 'microchem.ui2.p6.classic-shell.enabled'

export function isUi2P2Enabled(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
  storage: Pick<Storage, 'getItem'> | undefined = typeof window === 'undefined' ? undefined : window.localStorage,
): boolean {
  try {
    const query = new URLSearchParams(search).get('ui2')
    if (query === '1') return true
    if (query === '0') return false
    return storage?.getItem(UI2_P2_ENABLED_KEY) === '1'
  } catch {
    return false
  }
}

export function setUi2P2Enabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) window.localStorage.setItem(UI2_P2_ENABLED_KEY, '1')
    else window.localStorage.removeItem(UI2_P2_ENABLED_KEY)
  } catch { /* feature flag storage unavailable: default-off */ }
}

/** Isolated P3 orchestration switch. Requires P2 and P1; default OFF keeps the P2 assistant. */
export function isUi2P3Enabled(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
  storage: Pick<Storage, 'getItem'> | undefined = typeof window === 'undefined' ? undefined : window.localStorage,
): boolean {
  try {
    const query = new URLSearchParams(search).get('p3')
    if (query === '1') return true
    if (query === '0') return false
    return storage?.getItem(UI2_P3_ENABLED_KEY) === '1'
  } catch { return false }
}

export function setUi2P3Enabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) window.localStorage.setItem(UI2_P3_ENABLED_KEY, '1')
    else window.localStorage.removeItem(UI2_P3_ENABLED_KEY)
  } catch { /* default-off */ }
}

/** P4 evidence/review switch; requires P3+P2+P1 and defaults OFF. */
export function isUi2P4Enabled(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
  storage: Pick<Storage, 'getItem'> | undefined = typeof window === 'undefined' ? undefined : window.localStorage,
): boolean {
  try {
    const query = new URLSearchParams(search).get('p4')
    if (query === '1') return true
    if (query === '0') return false
    return storage?.getItem(UI2_P4_ENABLED_KEY) === '1'
  } catch { return false }
}

export function setUi2P4Enabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) window.localStorage.setItem(UI2_P4_ENABLED_KEY, '1')
    else window.localStorage.removeItem(UI2_P4_ENABLED_KEY)
  } catch { /* default-off */ }
}

/** P5 confirmed-content classroom mode; requires P4 and defaults OFF. */
export function isUi2P5Enabled(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
  storage: Pick<Storage, 'getItem'> | undefined = typeof window === 'undefined' ? undefined : window.localStorage,
): boolean {
  try {
    const query = new URLSearchParams(search).get('p5')
    if (query === '1') return true
    if (query === '0') return false
    return storage?.getItem(UI2_P5_ENABLED_KEY) === '1'
  } catch { return false }
}

export function setUi2P5Enabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) window.localStorage.setItem(UI2_P5_ENABLED_KEY, '1')
    else window.localStorage.removeItem(UI2_P5_ENABLED_KEY)
  } catch { /* default-off */ }
}

/** P6 is an isolated navigation/handoff pilot. It does not grant new Agent or file permissions. */
export function isUi2P6Enabled(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
  storage: Pick<Storage, 'getItem'> | undefined = typeof window === 'undefined' ? undefined : window.localStorage,
): boolean {
  try {
    const query = new URLSearchParams(search).get('p6')
    if (query === '1') return true
    if (query === '0') return false
    return storage?.getItem(UI2_P6_ENABLED_KEY) === '1'
  } catch { return false }
}

export function setUi2P6Enabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) window.localStorage.setItem(UI2_P6_ENABLED_KEY, '1')
    else window.localStorage.removeItem(UI2_P6_ENABLED_KEY)
  } catch { /* default-off */ }
}

export function isUi2P6ClassicShellEnabled(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
  storage: Pick<Storage, 'getItem'> | undefined = typeof window === 'undefined' ? undefined : window.localStorage,
): boolean {
  try {
    const query = new URLSearchParams(search).get('p6-shell')
    if (query === '1') return true
    if (query === '0') return false
    return storage?.getItem(UI2_P6_CLASSIC_SHELL_ENABLED_KEY) === '1'
  } catch { return false }
}

export function setUi2P6ClassicShellEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) window.localStorage.setItem(UI2_P6_CLASSIC_SHELL_ENABLED_KEY, '1')
    else window.localStorage.removeItem(UI2_P6_CLASSIC_SHELL_ENABLED_KEY)
  } catch { /* default-off */ }
}
