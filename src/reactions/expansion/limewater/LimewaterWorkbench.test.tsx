import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { solveAqueousAcidBase } from '../../core/aqueous'
import { chartCsv } from '../../charts/chartData'
import LimewaterWorkbench from './LimewaterWorkbench'
import { limewaterCurves } from './limewaterCurves'
import { defaultLimewater, limewaterConstants, limewaterState } from './limewaterModel'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('single-solid coupled limewater model', () => {
  it('predicts a clear–solid–clear sequence at documented default conditions', () => {
    const dry = limewaterState(defaultLimewater, 0)
    const rising = limewaterState(defaultLimewater, 1)
    const nearPeak = limewaterState(defaultLimewater, 2)
    const excess = limewaterState(defaultLimewater, 3.5)
    const farther = limewaterState(defaultLimewater, 6)
    expect(dry.solid).toBe(0)
    expect(dry.pH).toBeCloseTo(14 + Math.log10(.004), 8)
    expect(rising.solid * 1000).toBeCloseTo(.996, 3)
    expect(nearPeak.solid * 1000).toBeCloseTo(1.890, 3)
    expect(excess.solid).toBeLessThan(nearPeak.solid)
    expect(excess.solid).toBeGreaterThan(0)
    expect(farther.solid).toBe(0)
    expect(farther.calcium * 1000).toBeCloseTo(2, 10)
    expect(farther.pH).toBeCloseTo(6.653, 3)
  })

  it('satisfies Ca, C, charge, alkalinity and calcite complementarity across the supported limits', () => {
    const { ka1, ka2, kw } = limewaterConstants
    for (const calciumMmolPerL of [.5, 2, 4]) {
      for (const alkalinityOffsetMmolPerL of [-1, 0, 1]) {
        const setup = { calciumMmolPerL, alkalinityOffsetMmolPerL, carbonMaximumMmolPerL: 26 }
        for (const carbon of [0, .001, .1, .5, 1, 2, 3, 4, 6, 10, 18, 26]) {
          const state = limewaterState(setup, carbon)
          expect(Math.abs(state.charge)).toBeLessThan(1e-12)
          expect(Math.abs(state.carbonResidual)).toBeLessThan(1e-12)
          expect(Math.abs(state.calciumResidual)).toBeLessThan(1e-12)
          expect(Math.abs(state.alkalinityResidual)).toBeLessThan(1e-12)
          expect(state.solid).toBeGreaterThanOrEqual(0)
          expect(state.solid).toBeLessThanOrEqual(Math.min(calciumMmolPerL, carbon) / 1000)
          expect(state.hydrogen * state.hydroxide / kw).toBeCloseTo(1, 9)
          if (state.solid > 0) expect(state.saturationRatio).toBeCloseTo(1, 8)
          else expect(state.saturationRatio).toBeLessThanOrEqual(1)
          if (carbon > 0) {
            expect(state.hydrogen * state.bicarbonate / state.neutral / ka1).toBeCloseTo(1, 9)
            expect(state.hydrogen * state.carbonate / state.bicarbonate / ka2).toBeCloseTo(1, 9)
          }
        }
      }
    }
  })

  it('independently re-solves aqueous mass and charge at its selected phase amount', () => {
    const state = limewaterState({ ...defaultLimewater, alkalinityOffsetMmolPerL: -.5 }, 2.25)
    const { ka1, ka2, kw } = limewaterConstants
    const waterOnly = solveAqueousAcidBase({
      kw,
      families: [{ id: 'carbonate-family', total: 2.25 / 1000 - state.solid, fullyProtonatedCharge: 0, ka: [ka1, ka2] }],
      spectators: [
        { id: 'calcium', concentration: state.calcium, charge: 2 },
        { id: 'added-anion', concentration: .0005, charge: -1 },
      ],
    })
    expect(waterOnly.pH).toBeCloseTo(state.pH, 10)
    expect(waterOnly.distributions[0]!.states[2]!.concentration).toBeCloseTo(state.carbonate, 12)
    expect(() => limewaterState({ ...defaultLimewater, calciumMmolPerL: 10 }, 1)).toThrow('起始钙')
    expect(() => limewaterState(defaultLimewater, -1)).toThrow('总投碳')
  })

  it('exports the same calculated phase curve and model options shown on screen', () => {
    const { samples, calciums, peakIndex } = limewaterCurves(defaultLimewater)
    expect(samples[peakIndex]!.carbonMmolPerL).toBe(2)
    expect(calciums.marker).toEqual({ x: 2, label: '峰值' })
    const csv = chartCsv(calciums)
    expect(csv).toContain('closed-limewater-calcite-v1')
    expect(csv).toContain('起始碱度偏移')
    expect(csv).toContain('电荷残差')
    expect(csv).toContain('pp/1273f/report.pdf#page=27')
    expect(csv.trim().split('\r\n')).toHaveLength(samples.length + 1)
  })
})

describe('limewater workbench controls', () => {
  it('moves between the solids peak and the excess-carbon endpoint without changing total calcium', () => {
    render(<LimewaterWorkbench />)
    const slider = screen.getByRole('slider', { name: '石灰水总投碳' })
    expect(screen.getByText('未形成固相')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '查看固相峰值' }))
    expect(slider).toHaveAttribute('aria-valuetext', '2 mmol/L')
    expect(screen.getByText('当前扫描的固相峰值')).toBeInTheDocument()
    expect(screen.getByText('固体碳酸钙折算量')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '终点' }))
    expect(slider).toHaveAttribute('aria-valuetext', '12 mmol/L')
    expect(screen.getByText('固相已消失')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('slider', { name: '总投碳上限' }), { target: { value: '1' } })
    expect(slider).toHaveAttribute('aria-valuetext', '1 mmol/L')
    expect(screen.getByText('当前扫描的固相峰值')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'pH 曲线' }))
    expect(screen.getByRole('img', { name: 'pH 随总投碳变化' })).toBeInTheDocument()
  })

  it('plays from the shared frame clock, freezes on pause and supports a single step', () => {
    let frame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined })
    render(<LimewaterWorkbench />)
    const slider = screen.getByRole('slider', { name: '石灰水总投碳' })
    fireEvent.click(screen.getByRole('button', { name: '播放扫描' }))
    act(() => { frame?.(0); frame?.(5500) })
    expect(slider).toHaveAttribute('aria-valuetext', '6 mmol/L')
    fireEvent.click(screen.getByRole('button', { name: '暂停扫描' }))
    expect(frame).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: '单步' }))
    expect(slider).toHaveAttribute('aria-valuetext', '6.05 mmol/L')
  })
})
