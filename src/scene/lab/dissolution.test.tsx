import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DissolutionLab } from './DissolutionLab'
import { modelDissolution, PAIR_OPTIONS } from './dissolution'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('NaCl dissolution teaching model', () => {
  it('conserves both ions and reproduces every frame in forward or reverse order', () => {
    for (const pairCount of PAIR_OPTIONS) {
      for (let position = 100; position >= 0; position -= 1) {
        const state = modelDissolution(position, pairCount)
        expect(state).toEqual(modelDissolution(position, pairCount))
        expect(state.crystal + state.hydrated).toBe(pairCount)
        expect(new Set(state.ions.map((ion) => ion.id)).size).toBe(pairCount * 2)
        for (const symbol of ['Na⁺', 'Cl⁻']) {
          const fromSpecies = state.ions.filter((ion) => ion.symbol === symbol)
          expect(fromSpecies.filter((ion) => !ion.inSolution)).toHaveLength(state.crystal)
          expect(fromSpecies.filter((ion) => ion.inSolution)).toHaveLength(state.hydrated)
        }
      }
    }
  })

  it('synchronizes the three representations and records the entered observation and frame', () => {
    const onRecord = vi.fn()
    render(<DissolutionLab onRecord={onRecord} />)
    const progress = screen.getByRole('slider', { name: '示意进度' })
    fireEvent.change(progress, { target: { value: '50' } })
    expect(screen.getByRole('img', { name: /杯底剩余晶格份数 3/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /水中分别有 3 个/ })).toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: '水中 3 3' })).getAllByRole('cell')).toHaveLength(2)
    expect(screen.getAllByText('Na⁺', { selector: 'text' })).toHaveLength(6)
    fireEvent.click(screen.getByRole('checkbox', { name: '标签' }))
    expect(screen.queryAllByText('Na⁺', { selector: 'text' })).toHaveLength(0)

    fireEvent.change(screen.getByLabelText('观察记录'), { target: { value: '烧杯底部仍有晶体。' } })
    fireEvent.click(screen.getByRole('button', { name: '添加到探究笔记' }))
    expect(onRecord).toHaveBeenCalledWith(expect.stringContaining('烧杯底部仍有晶体。'))
    expect(onRecord).toHaveBeenCalledWith(expect.stringContaining('过程 50%'))
    expect(onRecord).toHaveBeenCalledTimes(1)
  })

  it('keeps the exact observation when the project rejects the recording', () => {
    const onRecord = vi.fn(() => false)
    render(<DissolutionLab onRecord={onRecord} />)
    const value = '  杯底有晶体。\n复核第一步。  '
    fireEvent.change(screen.getByLabelText('观察记录'), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: '添加到探究笔记' }))
    expect(onRecord).toHaveBeenCalledWith(expect.stringContaining(value))
    expect(screen.getByRole('alert')).toHaveTextContent('观察文字已保留')
    expect(screen.getByLabelText('观察记录')).toHaveValue(value)
  })
  it('supports play, pause, step, reset, speed, and particle count without advancing other state', () => {
    vi.useFakeTimers()
    render(<DissolutionLab onRecord={() => {}} />)
    const progress = screen.getByRole('slider', { name: '示意进度' })
    fireEvent.change(screen.getByLabelText('播放速度'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: '播放' }))
    act(() => { vi.advanceTimersByTime(600) })
    expect(progress).toHaveValue('10')
    fireEvent.click(screen.getByRole('button', { name: '暂停' }))
    act(() => { vi.advanceTimersByTime(600) })
    expect(progress).toHaveValue('10')
    fireEvent.click(screen.getByRole('button', { name: '单步' }))
    expect(progress).toHaveValue('20')
    fireEvent.change(screen.getByLabelText('粒子份数'), { target: { value: '8' } })
    expect(progress).toHaveValue('20')
    expect(screen.getByRole('row', { name: '总计 8 8' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重置' }))
    expect(progress).toHaveValue('0')
    expect(screen.getByRole('row', { name: '晶格 8 8' })).toBeInTheDocument()
  })
})
