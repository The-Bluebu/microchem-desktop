import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import BariumSulfateWorkbench from './BariumSulfateWorkbench'

afterEach(cleanup)

it('scans from no solid to precipitation and displays the calculated saturation diagram', () => {
  render(<BariumSulfateWorkbench />)
  const readout = within(screen.getByRole('region', { name: '当前平衡读数' }))
  expect(readout.getByRole('heading', { name: '未析出固体' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '终点' }))
  expect(screen.getByRole('slider', { name: '扫描位置' })).toHaveAttribute('aria-valuetext', '100%')
  expect(readout.getByRole('heading', { name: '析出 BaSO₄ 固体' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '过饱和与饱和' }))
  expect(screen.getByRole('img', { name: /投料扫描的过饱和与饱和计算图/ })).toBeVisible()
  fireEvent.change(screen.getByRole('slider', { name: '钡总分析量' }), { target: { value: '0' } })
  expect(readout.getByRole('heading', { name: '未析出固体' })).toBeVisible()
})

it('shows partial and full redissolution at accessible scrub positions', () => {
  render(<BariumSulfateWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '稀释扫描' }))
  const readout = within(screen.getByRole('region', { name: '当前平衡读数' }))
  const scrub = screen.getByRole('slider', { name: '扫描位置' })
  expect(scrub).toHaveAttribute('aria-valuetext', '1 倍')
  expect(readout.getByRole('heading', { name: '维持已有固体' })).toBeVisible()
  fireEvent.change(scrub, { target: { value: '46' } })
  expect(readout.getByRole('heading', { name: '部分 BaSO₄ 再溶解' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '终点' }))
  expect(scrub).toHaveAttribute('aria-valuetext', '12 倍')
  expect(readout.getByRole('heading', { name: 'BaSO₄ 固体全部再溶解' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '揭示判断依据' }))
  expect(screen.getByText(/若固体用完，溶液仍可低于饱和/)).toBeVisible()
})
