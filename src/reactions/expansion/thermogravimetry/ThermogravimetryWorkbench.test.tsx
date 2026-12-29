import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import ThermogravimetryWorkbench from './ThermogravimetryWorkbench'

afterEach(cleanup)

it('compares sample mass, inert fraction and the theoretical end state without changing total mass', () => {
  render(<ThermogravimetryWorkbench />)
  fireEvent.change(screen.getByRole('slider', { name: '初始样品质量' }), { target: { value: '80' } })
  fireEvent.change(screen.getByRole('slider', { name: '惰性杂质质量分数' }), { target: { value: '25' } })
  const table = within(screen.getByRole('table', { name: '初态、当前与终态质量' }))
  const loss = within(table.getByRole('row', { name: /^相对失重/ }))
  expect(loss.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['0.00%', '0.00%', '32.98%'])
  fireEvent.click(screen.getByRole('button', { name: '中点' }))
  expect(screen.getByRole('slider', { name: '理想分解进度' })).toHaveAttribute('aria-valuetext', '50%')
  expect(loss.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['0.00%', '16.49%', '32.98%'])
  const total = within(table.getByRole('row', { name: /^固体与气体合计/ }))
  expect(total.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['80 mg', '80 mg', '80 mg'])
  fireEvent.click(screen.getByRole('button', { name: '揭示计算' }))
  expect(screen.getByText(/32\.98% ÷ 43\.97% ≈ 75\.00%/)).toBeVisible()
  expect(screen.getByText(/Kemp 等报告方解石标准样品热重失重约 43\.97%/)).toBeVisible()
})

it('shows no mass loss at full inert mass, can scrub to the endpoint and resets the authored sample', () => {
  render(<ThermogravimetryWorkbench />)
  fireEvent.change(screen.getByRole('slider', { name: '惰性杂质质量分数' }), { target: { value: '100' } })
  fireEvent.click(screen.getByRole('button', { name: '理想终态' }))
  expect(screen.getByRole('slider', { name: '理想分解进度' })).toHaveAttribute('aria-valuetext', '100%')
  expect(screen.getByText(/样品只有惰性物质/)).toBeVisible()
  const loss = within(screen.getByRole('row', { name: /^相对失重/ }))
  expect(loss.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['0.00%', '0.00%', '0.00%'])
  fireEvent.click(screen.getByRole('button', { name: '恢复样品' }))
  expect(screen.getByRole('slider', { name: '初始样品质量' })).toHaveValue('50')
  expect(screen.getByRole('slider', { name: '惰性杂质质量分数' })).toHaveValue('0')
  expect(screen.getByRole('slider', { name: '理想分解进度' })).toHaveValue('0')
})
