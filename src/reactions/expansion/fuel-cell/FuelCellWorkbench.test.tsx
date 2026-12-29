import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FuelCellWorkbench from './FuelCellWorkbench'

describe('fuel-cell classroom controls', () => {
  afterEach(cleanup)
  it('routes separately labeled carriers along the two paths and exposes the actual ledger', () => {
    render(<FuelCellWorkbench />)
    fireEvent.click(screen.getByRole('button', { name: '氧受限' }))
    fireEvent.click(screen.getByRole('button', { name: '中点' }))
    const circuit = screen.getByRole('group', { name: '外电路电子流' })
    const membrane = screen.getByRole('group', { name: '膜内质子流' })
    expect([...circuit.querySelectorAll('.fuel-cell-carrier')].map(({ textContent }) => textContent)).toEqual(['e⁻', 'e⁻', 'e⁻'])
    expect([...membrane.querySelectorAll('.fuel-cell-carrier')].map(({ textContent }) => textContent)).toEqual(['H⁺', 'H⁺', 'H⁺'])
    fireEvent.click(screen.getByRole('button', { name: '计量终态' }))
    const ledger = within(screen.getByLabelText('燃料电池物料账目'))
    const readout = (label: string) => ledger.getByText(label, { exact: true }).nextElementSibling
    expect(readout('余下 O₂(g)')).toHaveTextContent('0 mmol')
    expect(readout('余下 H₂(g)')).toHaveTextContent('2 mmol')
    expect(readout('生成 H₂O(l)')).toHaveTextContent('2 mmol')
    expect(readout('外路输送 e⁻')).toHaveTextContent('4 mmol')
    expect(readout('膜内迁移 H⁺')).toHaveTextContent('4 mmol')
    expect(membrane.querySelectorAll('.fuel-cell-carrier')).toHaveLength(0)
  })

  it('updates a manual inventory without leaving stale calculated transfer or an active playback button', () => {
    render(<FuelCellWorkbench />)
    fireEvent.click(screen.getByRole('button', { name: '计量终态' }))
    fireEvent.change(screen.getByRole('slider', { name: '虚拟 H₂ 库存' }), { target: { value: '0' } })
    expect(screen.getByRole('slider', { name: '燃料电池模型进度' })).toHaveAttribute('aria-valuetext', '0%')
    expect(screen.getByRole('button', { name: '播放计量' })).toBeDisabled()
    fireEvent.click(screen.getByText('核对限量', { exact: true }))
    expect(screen.getByText(/当前库存不能推进净反应/)).toBeVisible()
  })

  it('restores the precise paused progress and records the teaching answer state in a snapshot', () => {
    const save = vi.fn()
    render(<FuelCellWorkbench checkpoint={{ id: 'fuel-sample', title: '燃料电池观察', modelId: 'fuelCell', modelRevision: 1,
      progress: .625, parameters: { hydrogen: 8, oxygen: 3, showLimit: true } }} onSave={save} />)
    expect(screen.getByRole('slider', { name: '燃料电池模型进度' })).toHaveAttribute('aria-valuetext', '62.5%')
    expect(screen.getByRole('slider', { name: '虚拟 H₂ 库存' })).toHaveValue('8')
    fireEvent.click(screen.getByRole('button', { name: '收起限量核对' }))
    fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
    expect(save).toHaveBeenCalledExactlyOnceWith({ hydrogen: 8, oxygen: 3, showLimit: false }, .625)
  })
})
