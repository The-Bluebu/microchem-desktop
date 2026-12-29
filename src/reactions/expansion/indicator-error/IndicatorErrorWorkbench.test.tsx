import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import IndicatorErrorWorkbench from './IndicatorErrorWorkbench'
import {
  boundaryAtPH, defaultIndicatorErrorSettings, defaultIndicatorSetup, endpointPredictionResult, equivalentVolume,
  indicatorBounds, indicatorCurve, indicatorErrorCheckpointSchema, indicatorResultsCsv,
  indicators, indicatorTitrationPoint, type IndicatorTitrationKind,
} from './indicatorModel'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('titration-indicator endpoint calculations', () => {
  it('preserves sourced indicator ranges and distinguishes early, late and mixed transitions', () => {
    const methylOrange = indicators.find(({ id }) => id === 'methyl-orange')!
    const bromothymolBlue = indicators.find(({ id }) => id === 'bromothymol-blue')!
    const phenolphthalein = indicators.find(({ id }) => id === 'phenolphthalein')!
    expect(methylOrange.range).toEqual([3.2, 4.4])
    expect(bromothymolBlue.range).toEqual([6, 7.6])
    expect(phenolphthalein.range).toEqual([8.2, 10])
    expect(equivalentVolume(defaultIndicatorSetup)).toBe(25)
    expect(indicatorBounds(defaultIndicatorSetup, methylOrange)).toMatchObject([
      { status: 'crossed', delta: expect.closeTo(-24.468, 3) },
      { status: 'crossed', delta: expect.closeTo(-22.495, 3) },
      { status: 'crossed', delta: expect.closeTo(-17.232, 3) },
    ])
    expect(indicatorBounds(defaultIndicatorSetup, phenolphthalein)).toMatchObject([
      { status: 'crossed', delta: expect.closeTo(-.00798, 5) },
      { status: 'crossed', delta: expect.closeTo(.00519, 5) },
      { status: 'crossed', delta: expect.closeTo(.04991, 5) },
    ])
    const strong = { ...defaultIndicatorSetup, kind: 'titration' as const }
    expect(indicatorBounds(strong, bromothymolBlue)[0]).toMatchObject({ delta: expect.closeTo(-.000495, 6) })
    expect(indicatorBounds(strong, bromothymolBlue)[2]).toMatchObject({ delta: expect.closeTo(.000186, 6) })
    expect(boundaryAtPH(strong, 7)).toMatchObject({ volume: 25, delta: 0 })
  })

  it('has its inverse crossings independently reproduced by the shared aqueous root solver', () => {
    for (const kind of ['titration', 'weak-titration'] as IndicatorTitrationKind[]) {
      for (const [acid, base] of [[.001, .001], [.025, .07], [.1, .1], [.2, .001]] as const) {
        const setup = { ...defaultIndicatorSetup, kind, acid, base }
        for (const indicator of indicators) {
          for (const boundary of indicatorBounds(setup, indicator)) {
            if (boundary.status !== 'crossed') continue
            const computed = indicatorTitrationPoint(setup, boundary.volume)
            expect(computed.values[0]).toBeCloseTo(boundary.pH, 9)
            expect(Math.abs(computed.diagnostics[2]!)).toBeLessThan(1e-12)
            expect(boundary.relativePercent).toBeCloseTo(100 * boundary.delta / equivalentVolume(setup), 10)
          }
        }
        const expected = indicatorCurve(setup)
        for (const point of [expected.points[0]!, expected.points.at(-1)!]) {
          expect(indicatorTitrationPoint(setup, point.x).values[0]).toBeCloseTo(point.values[0]!, 10)
        }
      }
    }
  })

  it('marks thresholds outside physical reach and retains reachable points beyond the default chart', () => {
    const dilute = { ...defaultIndicatorSetup, acid: .001, base: .001 }
    expect(boundaryAtPH(dilute, 3.2).status).toBe('below-start')
    expect(boundaryAtPH(dilute, 11.1).status).toBe('unreachable')
    const beyond = boundaryAtPH(dilute, 10.6)
    expect(beyond.status).toBe('crossed')
    if (beyond.status === 'crossed') expect(beyond.volume).toBeGreaterThan(2 * equivalentVolume(dilute))
  })

  it('exports an auditable report including model constants, result statuses and source locator', () => {
    const csv = indicatorResultsCsv({ ...defaultIndicatorSetup, acid: .001 })
    expect(csv).toContain('表 6.1-1')
    expect(csv).toContain('https://doi.org/10.1515/pac-2017-0410')
    expect(csv).toContain('25 °C')
    expect(csv).toContain('4.745')
    expect(csv).toContain('起始时已超过')
    expect(csv.trim().split('\r\n')).toHaveLength(3 * indicators.length + 1)
  })
})

describe('indicator workbench', () => {
  it('finds an indicator in English, jumps to a real crossing, and resets the zoom for a distant value', () => {
    render(<IndicatorErrorWorkbench />)
    fireEvent.click(screen.getByRole('button', { name: '计量点附近' }))
    expect(screen.getByRole('button', { name: '计量点附近' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByRole('searchbox', { name: '查找指示剂' }), { target: { value: 'methyl orange' } })
    const results = within(screen.getByRole('group', { name: '指示剂查找结果' }))
    expect(results.queryByRole('button', { name: '酚酞' })).toBeNull()
    fireEvent.click(results.getByRole('button', { name: '甲基橙' }))
    const levels = screen.getByRole('table', { name: '甲基橙参考区间 pH 3.2–4.4' })
    fireEvent.click(within(levels).getByRole('button', { name: '查看区间下界' }))
    const volume = screen.getByRole('slider', { name: '模型滴定体积' })
    expect(volume).toHaveAttribute('aria-valuetext', '0.5319 mL')
    expect(screen.getByRole('button', { name: '全程' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('3.200')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '回到计量点' }))
    expect(volume).toHaveAttribute('aria-valuetext', '25 mL')
    fireEvent.change(volume, { target: { value: '1.5' } })
    expect(volume).toHaveAttribute('aria-valuetext', '37.5 mL')
  })
})


describe('indicator model prediction and playback', () => {
  it('separates earlier, coincident, later and unavailable crossings', () => {
    expect(endpointPredictionResult(boundaryAtPH(defaultIndicatorSetup, 3.2))).toBe('early')
    expect(endpointPredictionResult(boundaryAtPH({ ...defaultIndicatorSetup, kind: 'titration' }, 7))).toBe('at')
    expect(endpointPredictionResult(boundaryAtPH(defaultIndicatorSetup, 10))).toBe('late')
    const dilute = { ...defaultIndicatorSetup, acid: .001, base: .001 }
    expect(endpointPredictionResult(boundaryAtPH(dilute, 3.2))).toBe('outside')
    expect(endpointPredictionResult(boundaryAtPH(dilute, 11.1))).toBe('outside')
    // A crossing outside the default plot may still occur at a larger modeled volume.
    expect(endpointPredictionResult(boundaryAtPH(dilute, 10.6))).toBe('late')
    expect(indicatorErrorCheckpointSchema.safeParse({ ...defaultIndicatorErrorSettings, stage: 'revealed' }).success).toBe(false)
    expect(indicatorErrorCheckpointSchema.safeParse({ ...defaultIndicatorErrorSettings, indicator: '编造的指示剂' }).success).toBe(false)
  })

  it('animates along the same equilibrium curve, pauses, and seeks the same frame exactly', () => {
    let frame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined })
    render(<IndicatorErrorWorkbench />)
    const position = screen.getByRole('slider', { name: '模型滴定体积' })
    fireEvent.click(screen.getByRole('button', { name: '回到滴定起点' }))
    fireEvent.click(screen.getByRole('button', { name: '播放滴定过程' }))
    act(() => { frame?.(10); frame?.(3010) })
    expect(position).toHaveAttribute('aria-valuetext', '12.5 mL')
    const expectedPH = indicatorTitrationPoint(defaultIndicatorSetup, 12.5).values[0]!.toFixed(3)
    expect(within(screen.getByText('当前 pH', { exact: true }).parentElement!).getByText(expectedPH, { exact: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '暂停滴定过程' }))
    expect(frame).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: '前进一步' }))
    expect(position).toHaveAttribute('aria-valuetext', '12.525 mL')
    fireEvent.change(position, { target: { value: '.5' } })
    expect(position).toHaveAttribute('aria-valuetext', '12.5 mL')
    expect(within(screen.getByText('当前 pH', { exact: true }).parentElement!).getByText(expectedPH, { exact: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '播放滴定过程' }))
    act(() => { frame?.(4010); frame?.(22010) })
    expect(position).toHaveAttribute('aria-valuetext', '50 mL')
    expect(screen.getByRole('button', { name: '播放滴定过程' })).toBeInTheDocument()
  })

  it('reveals signed volume error for a selected criterion and restores the checked prediction and cursor', () => {
    const onSave = vi.fn()
    const { unmount } = render(<IndicatorErrorWorkbench onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: '甲基橙' }))
    fireEvent.change(screen.getByRole('combobox', { name: '模型终点判据' }), { target: { value: 'start' } })
    fireEvent.click(screen.getByRole('button', { name: '开始终点预测' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '验证预测' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '早于计量点' }))
    fireEvent.click(screen.getByRole('button', { name: '验证预测' }))
    const result = screen.getByRole('status', { name: '终点预测核对' })
    expect(result).toHaveTextContent('预测与计算相符。')
    expect(result).toHaveTextContent('模型终点 0.5319 mL，计量体积 25 mL，ΔV -24.4681 mL')
    fireEvent.click(screen.getByRole('button', { name: '查看区间下界' }))
    fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
    const [parameters, progress] = onSave.mock.calls[0]!
    expect(indicatorErrorCheckpointSchema.parse(parameters)).toMatchObject({
      indicator: 'methyl-orange', criterion: 'start', stage: 'revealed', prediction: 'early',
    })
    expect(progress).toBeCloseTo(.5319 / 50, 5)
    unmount()
    render(<IndicatorErrorWorkbench checkpoint={{
      id: 'indicator-example', modelId: 'indicatorError', modelRevision: 1, title: '课堂对照', parameters, progress,
    }} />)
    expect(screen.getByRole('slider', { name: '模型滴定体积' })).toHaveAttribute('aria-valuetext', '0.5319 mL')
    expect(screen.getByRole('status', { name: '终点预测核对' })).toHaveTextContent('预测与计算相符。')
    fireEvent.change(screen.getByRole('combobox', { name: '模型终点判据' }), { target: { value: 'end' } })
    expect(screen.queryByRole('status', { name: '终点预测核对' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '验证预测' })).toBeDisabled()
  })
})
