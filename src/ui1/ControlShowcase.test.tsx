import { fireEvent, render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ControlShowcase } from './ControlShowcase'

describe('UI.1 control specimen', () => {
  afterEach(cleanup)

  it('keeps the demo interactive and exposes keyboard-accessible state', () => {
    render(<ControlShowcase />)
    expect(screen.getByRole('button', { name: /禁用示例/ })).toBeDisabled()
    expect(screen.getByRole('switch', { name: /减少动态效果/ })).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(screen.getByRole('switch', { name: /减少动态效果/ }))
    expect(screen.getByRole('switch', { name: /减少动态效果/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('region', { name: /操作控件/ })).toHaveClass('ui1-demo-reduced-motion')
    fireEvent.change(screen.getByRole('slider', { name: /透明度/ }), { target: { value: '43' } })
    expect(screen.getByText('43%')).toBeInTheDocument()
  })
})
