import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { downloadBlob } from '../../../export/exportUtils'
import CopperRefiningWorkbench from './CopperRefiningWorkbench'

vi.mock('../../../export/exportUtils', () => ({ downloadBlob: vi.fn() }))

const painter = {
  save: vi.fn(), restore: vi.fn(), setTransform: vi.fn(), fillRect: vi.fn(), roundRect: vi.fn(),
  beginPath: vi.fn(), fill: vi.fn(), stroke: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), fillText: vi.fn(),
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(painter as unknown as CanvasRenderingContext2D)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

it('updates the drawing and metal ledgers from independently editable impurity stocks', () => {
  render(<CopperRefiningWorkbench />)
  expect(screen.getByRole('img', { name: /铜电解精炼示意/ })).toBeVisible()
  expect(painter.fillText).toHaveBeenCalledWith('阴极铜净增 0 mmol', 890, 357)
  fireEvent.click(screen.getByRole('button', { name: '计量终态' }))
  expect(painter.fillText).toHaveBeenCalledWith('阴极铜净增 5 mmol', 890, 357)
  expect(painter.fillText).toHaveBeenCalledWith('阳极泥中 Ag  0.5 mmol', 186, 391)
  expect(screen.getByRole('slider', { name: '理想计量进度' })).toHaveAttribute('aria-valuetext', '10 mmol e⁻')
  const electrons = within(screen.getByRole('article', { name: '两极电子账目' }))
  expect(electrons.getAllByText('10 mmol e⁻')).toHaveLength(2)
  fireEvent.change(screen.getByRole('slider', { name: '阳极银杂质初始量' }), { target: { value: '1.5' } })
  expect(painter.fillText).toHaveBeenCalledWith('阳极泥中 Ag  1.5 mmol', 186, 391)
  expect(electrons.getAllByText('10 mmol e⁻')).toHaveLength(2)
  fireEvent.change(screen.getByRole('slider', { name: '阳极铁杂质初始量' }), { target: { value: '0' } })
  expect(painter.fillText).toHaveBeenCalledWith('Fe²⁺  0 mmol', 540, 275)
  expect(painter.fillText).toHaveBeenCalledWith('Cu²⁺  2 mmol', 540, 241)
})

it('wires PNG and CSV export and exposes charge capping when soluble Cu is exhausted', () => {
  render(<CopperRefiningWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '查看水相铜受限示例' }))
  expect(screen.getByText(/上限 3 mmol e⁻/)).toBeVisible()
  expect(screen.getByText(/模型水相的可用 Cu²⁺ 已耗尽/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '计量终态' }))
  const fragment = new Blob(['encoded image'], { type: 'image/png' })
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => { cb(fragment) })
  fireEvent.click(screen.getByRole('button', { name: '导出当前示意 PNG' }))
  expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png')
  expect(downloadBlob).toHaveBeenCalledWith(fragment, 'microchem-copper-refining.png')
  fireEvent.click(screen.getByRole('button', { name: '导出物料账目 CSV' }))
  expect(downloadBlob).toHaveBeenCalledWith(expect.objectContaining({ type: 'text/csv; charset=utf-8' }), 'microchem-copper-refining.csv')
})
