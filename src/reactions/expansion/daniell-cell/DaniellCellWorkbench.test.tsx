import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DaniellCellWorkbench from './DaniellCellWorkbench'

const button = (name: string) => screen.getByRole('button', { name })

function readout(label: string) {
  const ledger = within(screen.getByLabelText('原电池物料账目'))
  return ledger.getByText(label, { exact: true }).nextElementSibling
}

describe('Daniell cell classroom workbench', () => {
  afterEach(cleanup)

  it('uses the separate electron, nitrate, and potassium tracks and reduces transfer when the bridge is limiting', () => {
    render(<DaniellCellWorkbench />)
    fireEvent.click(button('盐桥库存受限'))
    fireEvent.click(button('中点'))
    const diagram = screen.getByRole('region', { name: '外回路与盐桥迁移示意' })
    const markers = Array.from(diagram.querySelectorAll('i'), ({ textContent }) => textContent)
    expect(markers).toEqual(['e⁻', 'e⁻', 'e⁻', 'NO₃⁻', 'NO₃⁻', 'NO₃⁻', 'K⁺', 'K⁺', 'K⁺'])
    expect(readout('迁往锌槽 NO₃⁻')).toHaveTextContent('2 mmol')
    fireEvent.click(button('计量终态'))
    expect(readout('铜片新增 Cu(s)')).toHaveTextContent('2 mmol')
    expect(readout('外路输送 e⁻')).toHaveTextContent('4 mmol')
    expect(readout('迁往锌槽 NO₃⁻')).toHaveTextContent('4 mmol')
    expect(readout('迁往铜槽 K⁺')).toHaveTextContent('4 mmol')
    expect(readout('桥内剩余离子对')).toHaveTextContent('0 mmol')
    expect(diagram.querySelectorAll('i')).toHaveLength(0)
  })

  it('updates each switch independently, resets playback, and leaves the zero-flow terminal state inspectable', () => {
    render(<DaniellCellWorkbench />)
    fireEvent.click(button('中点'))
    fireEvent.click(button('盐桥连通'))
    expect(button('外电路闭合')).toHaveAttribute('aria-pressed', 'true')
    expect(button('播放计量')).toBeDisabled()
    const progress = screen.getByRole('slider', { name: '原电池模型进度' })
    expect(progress).toHaveValue('0')
    fireEvent.click(button('计量终态'))
    expect(progress).toHaveValue('1000')
    expect(readout('外路输送 e⁻')).toHaveTextContent('0 mmol')
    expect(readout('铜槽剩余 Cu²⁺(aq)')).toHaveTextContent('4 mmol')
    fireEvent.click(button('盐桥连通'))
    expect(button('播放计量')).toBeEnabled()
    fireEvent.click(button('外电路闭合'))
    expect(button('盐桥连通')).toHaveAttribute('aria-pressed', 'true')
    expect(button('播放计量')).toBeDisabled()
  })

  it('restores a paused comparison and saves just the registered parameters', () => {
    const onSave = vi.fn()
    const parameters = { zinc: 7, copper: 3, bridge: 5, circuitClosed: true, bridgeConnected: true, revealLimit: true }
    render(<DaniellCellWorkbench onSave={onSave} checkpoint={{
      id: 'checkpoint-demo', title: '盐桥对照', modelId: 'daniellCell', modelRevision: 1, progress: .625, parameters,
    }} />)
    expect(screen.getByRole('slider', { name: '原电池模型进度' })).toHaveAttribute('aria-valuetext', '62.5%')
    expect(screen.getByRole('slider', { name: '起始 Zn(s)' })).toHaveValue('7')
    expect(within(screen.getByRole('region', { name: '原电池教学任务' })).getByRole('status')).toHaveTextContent('净反应上限 2.5 mmol')
    fireEvent.click(button('保存实验到课件'))
    expect(onSave).toHaveBeenCalledExactlyOnceWith(parameters, .625)
  })
})
