import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import KineticsWorkbench from './KineticsWorkbench'

afterEach(cleanup)

it('varies concentration independently, observes both models and keeps playback separate from the calculation', () => {
  render(<KineticsWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '只增浓度对照' }))
  expect(screen.getByRole('slider', { name: '条件一温度' })).toHaveValue('300')
  expect(screen.getByRole('slider', { name: '条件二温度' })).toHaveValue('300')
  expect(screen.getByRole('slider', { name: '条件一初始浓度' })).toHaveValue('0.4')
  expect(screen.getByRole('slider', { name: '条件二初始浓度' })).toHaveValue('0.8')

  const time = screen.getByRole('slider', { name: '模型时间' })
  fireEvent.change(time, { target: { value: '200' } })
  expect(time).toHaveAttribute('aria-valuetext', '20 秒')
  const first = within(screen.getByRole('region', { name: '条件一当前计算值' }))
  const second = within(screen.getByRole('region', { name: '条件二当前计算值' }))
  expect(first.getByText('0.1472 mol/L')).toBeVisible()
  expect(second.getByText('0.2943 mol/L')).toBeVisible()
  fireEvent.change(screen.getByRole('combobox', { name: '播放倍率' }), { target: { value: '2' } })
  expect(first.getByText('0.1472 mol/L')).toBeVisible()
  expect(time).toHaveAttribute('aria-valuetext', '20 秒')
  fireEvent.click(screen.getByRole('button', { name: '瞬时反应速率' }))
  expect(screen.getByRole('img', { name: /瞬时反应速率/ })).toBeVisible()
})

it('reads a different extent when warming, handles empty initial state and can reset the timeline', () => {
  render(<KineticsWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '只升温对照' }))
  expect(screen.getByRole('slider', { name: '条件二温度' })).toHaveValue('315')
  const time = screen.getByRole('slider', { name: '模型时间' })
  fireEvent.change(time, { target: { value: '300' } })
  expect(time).toHaveAttribute('aria-valuetext', '30 秒')
  const first = within(screen.getByRole('region', { name: '条件一当前计算值' }))
  const second = within(screen.getByRole('region', { name: '条件二当前计算值' }))
  expect(Number(first.getByRole('progressbar').getAttribute('value'))).toBeLessThan(
    Number(second.getByRole('progressbar').getAttribute('value')),
  )
  fireEvent.change(screen.getByRole('slider', { name: '条件二初始浓度' }), { target: { value: '0' } })
  expect(second.getByText(/转化率未定义/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '回到起点' }))
  expect(time).toHaveAttribute('aria-valuetext', '0 秒')
  fireEvent.click(screen.getByRole('button', { name: '揭示对照结论' }))
  expect(screen.getByText(/初始速率增大，k 与半衰期保持不变/)).toBeVisible()
})
