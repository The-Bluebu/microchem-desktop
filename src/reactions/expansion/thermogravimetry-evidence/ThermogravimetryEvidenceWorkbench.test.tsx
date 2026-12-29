import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ThermogravimetryEvidenceWorkbench from './ThermogravimetryEvidenceWorkbench'

afterEach(cleanup)

it('reads the real curve at the source peak and keeps the published endpoint independent', () => {
  render(<ThermogravimetryEvidenceWorkbench />)
  const reading = within(screen.getByLabelText('当前热重图读值'))
  expect(reading.getByText('100.0%')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '定位 CO₂ 峰温' }))
  expect(reading.getByText('805 °C')).toBeVisible()
  expect(reading.getByText('67.5%')).toBeVisible()
  expect(reading.getByText('32.5%')).toBeVisible()
  expect(reading.getByText('49.90 min')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '查看图示终点' }))
  expect(reading.getByText('1000 °C')).toBeVisible()
  expect(reading.getByText('56.0%')).toBeVisible()
  expect(screen.getByText(/第 5.1 节报告全程失重 43.97%/)).toBeVisible()
})

it('saves and restores the selected figure point through the experiment checkpoint', () => {
  const onSave = vi.fn()
  const initial = render(<ThermogravimetryEvidenceWorkbench onSave={onSave} />)
  fireEvent.click(screen.getByRole('button', { name: '定位 CO₂ 峰温' }))
  fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
  expect(onSave).toHaveBeenCalledWith({ sample: 'kemp-calcite-2022' }, 22 / 33)
  initial.unmount()
  render(<ThermogravimetryEvidenceWorkbench checkpoint={{
    id: 'figure-reading', title: '方解石热重实测读图', modelId: 'thermogravimetryEvidence', modelRevision: 1,
    parameters: { sample: 'kemp-calcite-2022' }, progress: 22 / 33,
  }} />)
  expect(screen.getByRole('slider', { name: '热重图读取样点' })).toHaveAttribute('aria-valuetext', '805 °C')
})
