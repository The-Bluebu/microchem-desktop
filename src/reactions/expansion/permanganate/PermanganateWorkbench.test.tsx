import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import PermanganateWorkbench from './PermanganateWorkbench'

afterEach(cleanup)

it('moves the model readout through the time axis and updates both electron accounts and the graph selection', () => {
  render(<PermanganateWorkbench />)
  const slider = screen.getByRole('slider', { name: '理想计量进度' })
  fireEvent.click(screen.getByRole('button', { name: '中点' }))
  expect(slider).toHaveAttribute('aria-valuetext', '50%')
  const account = within(screen.getByRole('region', { name: '电子和电荷账目' }))
  expect(account.getAllByText('2.5 mmol e⁻')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '目标计量终点' }))
  expect(slider).toHaveAttribute('aria-valuetext', '100%')
  expect(account.getAllByText('5 mmol e⁻')).toHaveLength(2)
  expect(account.getByText('0 mmol 单位电荷')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '目标通道产物' }))
  expect(screen.getByRole('img', { name: '目标通道产物随理想计量进度变化' })).toBeVisible()
})

it('handles acid limits and an empty inventory while preserving the theoretical-only boundary', () => {
  render(<PermanganateWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '查看酸量受限示例' }))
  expect(screen.getByRole('slider', { name: '可用酸当量 H⁺初始量' })).toHaveValue('4')
  expect(screen.getByText(/实际酸度变化和竞争反应可能改变锰产物/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '揭示计量结论' }))
  expect(screen.getByText(/目标通道计量上限 0\.5 mmol/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '目标计量终点' }))
  const account = within(screen.getByRole('region', { name: '电子和电荷账目' }))
  expect(account.getAllByText('2.5 mmol e⁻')).toHaveLength(2)
  fireEvent.change(screen.getByRole('slider', { name: '亚铁离子 Fe²⁺初始量' }), { target: { value: '0' } })
  expect(screen.getByText('当前库存下目标通道的计量上限为零。', { exact: true })).toBeVisible()
  expect(account.getAllByText('0 mmol e⁻')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '恢复默认投料' }))
  expect(screen.getByRole('slider', { name: '理想计量进度' })).toHaveValue('0')
})
