import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import ThermalWorkbench from './ThermalWorkbench'

afterEach(cleanup)

it('supports Hess route, changing scale and direction, and revealing the recomputed sum', () => {
  render(<ThermalWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '查看中间态' }))
  expect(screen.getByRole('slider', { name: /图示进度/ })).toHaveValue('50')
  fireEvent.click(screen.getByRole('button', { name: '直接' }))
  expect(screen.getByRole('button', { name: '查看中间态' })).toBeDisabled()
  expect(screen.getByRole('slider', { name: /图示进度/ })).toHaveValue('0')
  fireEvent.change(screen.getByRole('combobox', { name: '整式系数倍数' }), { target: { value: '2' } })
  fireEvent.click(screen.getByRole('checkbox', { name: '反向书写' }))
  fireEvent.click(screen.getByRole('button', { name: '揭示焓变答案' }))
  expect(screen.getByText(/\(\+565\.96\) \+ \(\+221\.06\) = \+787\.02/)).toBeVisible()
})

it('rereads both directions after the catalyst control changes and supports resetting the demonstration', () => {
  render(<ThermalWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '催化与活化能' }))
  fireEvent.click(screen.getByRole('button', { name: '查看峰位' }))
  expect(screen.getByRole('slider', { name: /图示进度/ })).toHaveValue('50')
  fireEvent.change(screen.getByRole('slider', { name: /峰高于较高终态/ }), { target: { value: '55' } })
  fireEvent.click(screen.getByRole('button', { name: '揭示活化能读数' }))
  const catalyzed = screen.getByRole('row', { name: '有催化 55 95' })
  expect(within(catalyzed).getByRole('cell', { name: '95' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '恢复参数' }))
  expect(screen.getByRole('slider', { name: /峰高于较高终态/ })).toHaveValue('35')
  expect(screen.queryByRole('table')).toBeNull()
})
