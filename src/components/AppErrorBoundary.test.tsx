import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppErrorBoundary } from './AppErrorBoundary'

function BrokenRoute(): never { throw new Error('lazy route failed') }

describe('AppErrorBoundary', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows an actionable recovery surface instead of an empty root', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(<AppErrorBoundary><BrokenRoute /></AppErrorBoundary>)
    expect(screen.getByRole('alert')).toHaveTextContent('页面暂时未能加载')
    expect(screen.getByRole('button', { name: '重新加载' })).toBeVisible()
    expect(screen.getByRole('button', { name: '清理离线缓存并恢复' })).toBeVisible()
  })
})
