import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import IronHydroxideWorkbench from './IronHydroxideWorkbench'

afterEach(cleanup)

it('scrubs the default oxygen-limited model and synchronizes proportions, electron counts, and the limit', () => {
  render(<IronHydroxideWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '中点' }))
  const position = screen.getByRole('slider', { name: '理想计量进度' })
  expect(position).toHaveAttribute('aria-valuetext', '50%')
  expect(screen.getByRole('img', { name: '理想铁(Ⅲ)占起始铁的 37.5%' })).toBeVisible()
  const electrons = within(screen.getByRole('region', { name: '铁氧化与氧还原的电子账目' }))
  expect(electrons.getAllByText('1.5 mmol e⁻')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '理想终态' }))
  expect(screen.getByRole('img', { name: '理想铁(Ⅲ)占起始铁的 75%' })).toBeVisible()
  expect(electrons.getAllByText('3 mmol e⁻')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '揭示计量结论' }))
  expect(screen.getByText('计量上限 0.75 mmol。限制项 O₂。')).toBeVisible()
})

it('updates the ideal outcome when oxygen changes and handles zero iron without drawing a material proportion', () => {
  render(<IronHydroxideWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '理想终态' }))
  fireEvent.change(screen.getByRole('slider', { name: '可用氧起始量' }), { target: { value: '1.5' } })
  expect(screen.getByRole('img', { name: '理想铁(Ⅲ)占起始铁的 100%' })).toBeVisible()
  fireEvent.change(screen.getByRole('slider', { name: '氢氧化亚铁起始量' }), { target: { value: '0' } })
  expect(screen.getByText(/没有铁的起始投料/)).toBeVisible()
  expect(screen.queryByRole('img', { name: /理想铁\(Ⅲ\)占起始铁/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '恢复默认投料' }))
  expect(screen.getByRole('slider', { name: '可用氧起始量' })).toHaveValue('0.75')
  expect(screen.getByRole('slider', { name: '理想计量进度' })).toHaveValue('0')
})
