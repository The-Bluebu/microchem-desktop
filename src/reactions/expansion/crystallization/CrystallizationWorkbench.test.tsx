import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSceneDocument, decodeSceneDocument, encodeSceneDocument, type SceneExperimentClip } from '../../../scene/core'
import { chartCsv } from '../../charts/chartData'
import CrystallizationWorkbench from './CrystallizationWorkbench'
import { comparePaths, measurementCsv } from './crystalCharts'
import { crystallizationAt, gramsPer100Water, initialCrystallization, interpolationNodes, kclMeasurements, kclSolubility } from './crystallization'
import { crystallizationCheckpointSchema } from './crystallizationCheckpoint'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('reviewed KCl measurements and equilibrium balances', () => {
  it('keeps the outlier visible but uses the two verified adjoining nodes for interpolation', () => {
    expect(kclMeasurements).toHaveLength(12)
    expect(interpolationNodes).toHaveLength(11)
    expect(kclMeasurements.find(({ temperatureC }) => temperatureC === 39.94)).toEqual({
      temperatureC: 39.94, massPercent: 25.5, used: false,
    })
    expect(kclSolubility(30.06)).toMatchObject({ massPercent: 27.03, basis: 'measured' })
    expect(kclSolubility(93.40)).toMatchObject({ massPercent: 34.99, basis: 'measured' })
    expect(kclSolubility(39.94).basis).toBe('interpolated')
    expect(kclSolubility(39.94).massPercent).toBeCloseTo(27.03 + (28.61 - 27.03) * (39.94 - 30.06) / (40.98 - 30.06), 11)
    expect(gramsPer100Water(30)).toBeCloseTo(300 / 7, 11)
    expect(() => kclSolubility(20)).toThrow('温度')
  })

  it('matches measured-mass conversion, subtracts starting solids and conserves solute', () => {
    const example = { ...initialCrystallization, startC: 50.49, endCoolingC: 50.49 }
    const end = crystallizationAt(example, 1)
    expect(end.startingSolidG).toBeCloseTo(45 - 100 * 3 / 7, 10)
    expect(end.cooling.gainedSolidG).toBe(0)
    expect(end.evaporation.dissolvedG).toBeCloseTo(60 * 3 / 7, 10)
    expect(end.evaporation.gainedSolidG).toBeCloseTo(40 * 3 / 7, 10)
    expect(end.evaporation.liquidMassPercent).toBeCloseTo(30, 10)

    const { samples } = comparePaths(initialCrystallization)
    for (const sample of samples) {
      expect(sample.cooling.waterG).toBe(100)
      expect(sample.evaporation.temperatureC).toBe(75)
      expect(sample.evaporation.waterG + sample.evaporation.removedWaterG).toBeCloseTo(100, 10)
      for (const phase of [sample.cooling, sample.evaporation]) {
        expect(phase.waterResidualG).toBeCloseTo(0, 10)
        expect(phase.soluteResidualG).toBeCloseTo(0, 10)
        expect(phase.dissolvedG).toBeLessThanOrEqual(phase.capacity)
      }
    }
    expect(samples.at(-1)!.cooling.gainedSolidG).toBeCloseTo(7.9824160767, 9)
    expect(samples.at(-1)!.evaporation.gainedSolidG).toBeCloseTo(15.4530624803, 9)
    expect(crystallizationAt({ ...example, soluteG: 0 }, 1).evaporation.solidG).toBe(0)
    expect(() => crystallizationAt({ ...example, endWaterPercent: 0 }, 1)).toThrow('剩余水')
  })

  it('exports the original records and numbered independent calculated values', () => {
    const raw = measurementCsv()
    expect(raw).toContain('39.94,25.50')
    expect(raw).toContain('异常原值保留')
    expect(raw.trim().split('\r\n')).toHaveLength(13)
    const result = comparePaths(initialCrystallization)
    const calculated = chartCsv(result.comparison)
    expect(calculated).toContain('equilibrium-kcl-crystallization-v1')
    expect(calculated).toContain('冷却终点温度')
    expect(calculated).toContain('恒温蒸发新析晶')
    expect(calculated.trim().split('\r\n')).toHaveLength(result.samples.length + 1)
  })
})

describe('crystallization workspace', () => {
  it('changes equilibrium results at the real controls and shows the original exception', () => {
    render(<CrystallizationWorkbench />)
    const cooling = within(screen.getByRole('region', { name: '定水量冷却' }))
    const evaporation = within(screen.getByRole('region', { name: '恒温蒸发' }))
    expect(cooling.getAllByText('0.00 g')).not.toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '终点' }))
    expect(screen.getByRole('slider', { name: '结晶路径进度' })).toHaveAttribute('aria-valuetext', '100.0%')
    expect(evaporation.getByText('60.00 g')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('slider', { name: '蒸发终点剩余水' }), { target: { value: '80' } })
    expect(evaporation.getByText('80.00 g')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '溶解度实测表与插值' }))
    const data = within(screen.getByRole('table', { name: 'USGS 原表 KCl 实验列' }))
    expect(data.getByRole('row', { name: /39.94.*25.50.*异常原值保留/ })).toBeInTheDocument()
    expect(screen.getByText(/课堂插值跨过该点/)).toBeInTheDocument()
  })

  it('plays and pauses the same deterministically controlled scan', () => {
    let frame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined })
    render(<CrystallizationWorkbench />)
    const progress = screen.getByRole('slider', { name: '结晶路径进度' })
    fireEvent.click(screen.getByRole('button', { name: '播放对比' }))
    act(() => { frame?.(0); frame?.(5000) })
    expect(progress).toHaveAttribute('aria-valuetext', '50.0%')
    fireEvent.click(screen.getByRole('button', { name: '暂停对比' }))
    expect(frame).toBeUndefined()
    expect(progress).toHaveAttribute('aria-valuetext', '50.0%')
  })

  it('hides the results until a prediction with a reason and evaluates a changed endpoint', () => {
    render(<CrystallizationWorkbench />)
    fireEvent.click(screen.getByRole('button', { name: '开始课堂预判' }))
    const submit = screen.getByRole('button', { name: '提交预判并观察' })
    expect(submit).toBeDisabled()
    expect(screen.queryByRole('slider', { name: '结晶路径进度' })).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /新析晶量/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /导出|溶解度实测表与插值/ })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: '预测哪条路径在终点新析晶更多' }), { target: { value: 'cooling' } })
    expect(submit).toBeDisabled()
    fireEvent.change(screen.getByRole('combobox', { name: '预测理由' }), { target: { value: 'heat' } })
    fireEvent.click(submit)
    const review = within(screen.getByRole('region', { name: '预判对照' }))
    expect(review.queryByRole('status')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '终点' }))
    expect(review.getByRole('status')).toHaveTextContent('恒温蒸发更多。新析晶量相差 7.47 g。预判与观察有差异。')

    fireEvent.change(screen.getByRole('slider', { name: '蒸发终点剩余水' }), { target: { value: '100' } })
    expect(screen.queryByRole('region', { name: '预判对照' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: '预测哪条路径在终点新析晶更多' }), { target: { value: 'cooling' } })
    fireEvent.change(screen.getByRole('combobox', { name: '预测理由' }), { target: { value: 'capacity' } })
    fireEvent.click(screen.getByRole('button', { name: '提交预判并观察' }))
    expect(screen.getByRole('slider', { name: '结晶路径进度' })).toHaveAttribute('aria-valuetext', '0.0%')
    fireEvent.click(screen.getByRole('button', { name: '终点' }))
    expect(within(screen.getByRole('region', { name: '预判对照' })).getByRole('status'))
      .toHaveTextContent('定水量冷却更多。新析晶量相差 7.98 g。预判与观察一致。')
  })

  it('distinguishes the three evidence values and restores a validated project checkpoint', () => {
    const onSave = vi.fn<(parameters: SceneExperimentClip['parameters'], progress: number) => void>()
    const { unmount } = render(<CrystallizationWorkbench onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: '开始课堂预判' }))
    fireEvent.change(screen.getByRole('combobox', { name: '预测哪条路径在终点新析晶更多' }), { target: { value: 'evaporation' } })
    fireEvent.change(screen.getByRole('combobox', { name: '预测理由' }), { target: { value: 'capacity' } })
    fireEvent.click(screen.getByRole('button', { name: '提交预判并观察' }))
    fireEvent.change(screen.getByRole('slider', { name: '结晶路径进度' }), { target: { value: '48' } })
    fireEvent.click(screen.getByRole('button', { name: '溶解度实测表与插值' }))
    fireEvent.change(screen.getByRole('slider', { name: '实测节点' }), { target: { value: '4' } })
    const evidence = within(screen.getByRole('region', { name: '区分实测与插值' }))
    expect(evidence.queryByText('28.46%')).not.toBeInTheDocument()
    fireEvent.change(evidence.getByRole('spinbutton', { name: /课堂插值/ }), { target: { value: '28.46' } })
    fireEvent.change(evidence.getByRole('combobox', { name: /25.50% 属于哪种证据/ }), { target: { value: 'measured' } })
    fireEvent.click(evidence.getByRole('button', { name: '核对实测与插值' }))
    expect(evidence.getByRole('status')).toHaveTextContent(/插值核对正确。证据类型判断正确。/)
    expect(evidence.getByRole('status')).toHaveTextContent(/原表实测25.50%原论文拟合28.48%课堂插值28.46%/)
    fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))

    const [parameters, progress] = onSave.mock.calls[0]!
    const clip = { id: 'kcl-checkpoint', title: '结晶课例', modelId: 'crystallization', modelRevision: 1, parameters, progress }
    const restored = decodeSceneDocument(encodeSceneDocument({ ...createSceneDocument(), experimentClips: [clip] }))
    expect(restored.experimentClips).toHaveLength(1)
    const saved = restored.experimentClips![0]!
    expect(saved.progress).toBe(.4)
    expect(saved.parameters).toMatchObject({ lessonStage: 'revealed', mode: 'measurements', measurementIndex: 4,
      prediction: 'evaporation', reason: 'capacity', evidenceChoice: 'measured', evidenceChecked: true, interpolationAnswer: 28.46 })
    expect(crystallizationCheckpointSchema.safeParse({ ...parameters, evidenceChoice: undefined }).success).toBe(false)
    expect(crystallizationCheckpointSchema.safeParse({ ...parameters, endCoolingC: 94 }).success).toBe(false)
    unmount()
    render(<CrystallizationWorkbench checkpoint={saved} />)
    expect(screen.getByRole('slider', { name: '实测节点' })).toHaveAttribute('aria-valuetext', '30.06 °C')
    expect(within(screen.getByRole('region', { name: '区分实测与插值' })).getByRole('status')).toHaveTextContent('28.46%')
    fireEvent.click(screen.getByRole('button', { name: '冷却／蒸发对比' }))
    expect(screen.getByRole('slider', { name: '结晶路径进度' })).toHaveAttribute('aria-valuetext', '40.0%')
    expect(screen.getByRole('region', { name: '预判对照' })).toHaveTextContent('预判：恒温蒸发更多')
  })
})
