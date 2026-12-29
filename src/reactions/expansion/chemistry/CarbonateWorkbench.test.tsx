import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chartCsv } from '../../charts/chartData'
import CarbonateWorkbench from './CarbonateWorkbench'
import { carbonateConstants, carbonateDefaultInput, carbonateState } from './carbonate'
import { carbonateCurves } from './carbonateCurves'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('stepwise carbonate equilibrium', () => {
  it('changes the dominant species at the two analytical equivalences under closed water conditions', () => {
    const states = [0, 1, 2].map((acidEquivalents) => carbonateState({ ...carbonateDefaultInput, acidEquivalents }))
    expect(states[0]!.carbonate).toBeGreaterThan(states[0]!.bicarbonate)
    expect(states[1]!.bicarbonate).toBeGreaterThan(.009)
    expect(states[2]!.neutral).toBeGreaterThan(.009)
    const { ka1, ka2 } = carbonateConstants
    // Independent dilute amphiprotic approximation, then a monoprotic quadratic near the second equivalence.
    expect(states[1]!.pH).toBeCloseTo(-Math.log10(ka1 * ka2) / 2, 1)
    const hydrogenQuadratic = (Math.sqrt(ka1 ** 2 + 4 * ka1 * .01) - ka1) / 2
    expect(states[2]!.pH).toBeCloseTo(-Math.log10(hydrogenQuadratic), 3)
  })

  it('balances atoms and charge and respects mass action at system limits throughout both curves', () => {
    const { ka1, ka2, kw } = carbonateConstants
    for (const boundary of ['retained', 'external'] as const) {
      for (const initialMmolPerL of [1, 20]) {
        for (const co2Microbar of [10, 20_000]) {
          let previous = Infinity
          for (const acidEquivalents of [0, .25, .5, .75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5]) {
            const state = carbonateState({ boundary, initialMmolPerL, co2Microbar, acidEquivalents })
            expect(state.pH).toBeLessThan(previous)
            previous = state.pH
            expect(Math.abs(state.chargeResidual)).toBeLessThan(1e-12)
            expect(Math.abs(state.carbonResidual)).toBeLessThan(1e-12)
            expect(state.hydrogen * state.hydroxide / kw).toBeCloseTo(1, 10)
            expect(state.hydrogen * state.bicarbonate / state.neutral / ka1).toBeCloseTo(1, 10)
            expect(state.hydrogen * state.carbonate / state.bicarbonate / ka2).toBeCloseTo(1, 10)
            expect(state.sodium).toBeCloseTo(2 * state.initial, 12)
            expect(state.counterion).toBeCloseTo(state.initial * acidEquivalents, 12)
            if (boundary === 'retained') {
              expect(state.netOut).toBe(0)
              expect(state.dissolved).toBeCloseTo(state.initial, 12)
            } else {
              expect(state.neutral).toBeCloseTo(carbonateConstants.henryMolPerLBar * co2Microbar / 1e6, 12)
            }
          }
        }
      }
    }
  })

  it('computes both atmospheric carbon uptake and net escape without using playback time', () => {
    const setup = { ...carbonateDefaultInput, boundary: 'external' } as const
    const atStart = carbonateState(setup)
    const afterAcid = carbonateState({ ...setup, acidEquivalents: 2 })
    expect(atStart.netOut).toBeLessThan(0)
    expect(afterAcid.netOut).toBeGreaterThan(.0099)
    expect(afterAcid).toEqual(carbonateState({ ...setup, acidEquivalents: 2 }))
    const raisedPressure = carbonateState({ ...setup, acidEquivalents: 2, co2Microbar: 1000 })
    expect(raisedPressure.neutral).toBeCloseTo(afterAcid.neutral * 2.5, 12)
    expect(raisedPressure.pH).toBeLessThan(afterAcid.pH)
  })

  it('rejects an out-of-range analytical composition and produces an auditable curve export', () => {
    expect(() => carbonateState({ ...carbonateDefaultInput, initialMmolPerL: NaN })).toThrow('起始碳酸盐')
    expect(() => carbonateState({ ...carbonateDefaultInput, acidEquivalents: 2.6 })).toThrow('加酸当量')
    expect(() => carbonateState({ ...carbonateDefaultInput, boundary: 'external', co2Microbar: 0 })).toThrow('二氧化碳分压')
    const data = carbonateCurves({ boundary: 'external', initialMmolPerL: 10, co2Microbar: 400 })
    const csv = chartCsv(data.species)
    expect(csv).toContain('ideal-carbonate-stepwise-v1')
    expect(csv).toContain('净逸出碳，负值为吸收')
    expect(csv).toContain('气相达到平衡')
    expect(csv.trim().split('\r\n')).toHaveLength(data.samples.length + 1)
    expect(data.pH.points.every(({ x }, index) => x === data.species.points[index]?.x)).toBe(true)
  })
})

describe('carbonate workbench', () => {
  it('scrubs a finite scan, switches between charts, and gives gas boundaries observable outcomes', () => {
    render(<CarbonateWorkbench />)
    const dose = screen.getByRole('slider', { name: '加入酸量' })
    fireEvent.click(screen.getByRole('button', { name: '1 当量' }))
    expect(dose).toHaveAttribute('aria-valuetext', '1 当量')
    const composition = within(screen.getByRole('group', { name: '当前物种组成' }))
    expect(composition.getByText('HCO₃⁻')).toBeInTheDocument()
    const firstPh = document.querySelector('[data-carbonate-ph]')?.textContent
    fireEvent.change(dose, { target: { value: '2' } })
    expect(dose).toHaveAttribute('aria-valuetext', '2 当量')
    const closedPh = document.querySelector('[data-carbonate-ph]')?.textContent
    expect(Number(closedPh)).toBeLessThan(Number(firstPh))
    fireEvent.click(screen.getByRole('button', { name: 'pH 曲线' }))
    expect(screen.getByRole('img', { name: /^pH随加酸当量/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '与外界气相平衡' }))
    expect(screen.getByRole('slider', { name: /外界 CO₂ 分压/ })).toBeInTheDocument()
    expect(screen.getByText('相对起始碳净逸出')).toBeInTheDocument()
    expect(Number(document.querySelector('[data-carbonate-ph]')?.textContent)).toBeGreaterThan(Number(closedPh))
    fireEvent.click(screen.getByRole('button', { name: '0 当量' }))
    expect(screen.getByText('相对起始碳净吸收')).toBeInTheDocument()
  })

  it('advances on the shared frame clock and freezes the selected chemistry when paused', () => {
    let frame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined })
    render(<CarbonateWorkbench />)
    const dose = screen.getByRole('slider', { name: '加入酸量' })
    fireEvent.click(screen.getByRole('button', { name: '播放扫描' }))
    fireEvent.change(screen.getByRole('combobox', { name: '扫描速度' }), { target: { value: '2' } })
    act(() => { frame?.(0); frame?.(2750) })
    expect(dose).toHaveAttribute('aria-valuetext', '1.25 当量')
    fireEvent.click(screen.getByRole('button', { name: '暂停扫描' }))
    expect(frame).toBeUndefined()
    expect(dose).toHaveAttribute('aria-valuetext', '1.25 当量')
    fireEvent.click(screen.getByRole('button', { name: '单步' }))
    expect(dose).toHaveAttribute('aria-valuetext', '1.26 当量')
  })
})
