import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSceneDocument, decodeSceneDocument, encodeSceneDocument, type SceneExperimentClip } from '../../../scene/core'
import { selectiveCheckpointSchema } from './selectiveCheckpoint'
import SelectivePrecipitationWorkbench from './SelectivePrecipitationWorkbench'

beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

function choosePrediction(value: 'AgCl' | 'AgI' | 'simultaneous', reason = 'threshold') {
  fireEvent.change(screen.getByRole('combobox', { name: '预判首个饱和边界' }), { target: { value } })
  fireEvent.change(screen.getByRole('combobox', { name: '预判依据' }), { target: { value: reason } })
  fireEvent.click(screen.getByRole('button', { name: '提交预判并揭示' }))
}

describe('silver-halide classroom prediction', () => {
  it('keeps answers off screen until a prediction and offers the three evidence cases', () => {
    render(<SelectivePrecipitationWorkbench />)
    expect(screen.getByRole('button', { name: /^碘化银先出现$/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '开始沉淀预判' }))
    const samples = within(screen.getByRole('group', { name: '选择课堂样品' }))
    const submit = screen.getByRole('button', { name: '提交预判并揭示' })
    expect(submit).toBeDisabled()
    expect(samples.queryByRole('button', { name: /先出现|同.*饱和/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '沉淀动画和曲线' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '沉淀预判证据' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /定位|导出/ })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: '预判首个饱和边界' }), { target: { value: 'AgCl' } })
    expect(submit).toBeDisabled()
    choosePrediction('AgCl', 'constant')
    let evidence = within(screen.getByRole('region', { name: '沉淀预判证据' }))
    expect(evidence.getByRole('status')).toHaveTextContent('预判与模型有差异。请用 Ksp 和初始浓度共同核查。')
    expect(evidence.getByRole('row', { name: /AgI.*2.5000e-13/ })).toBeInTheDocument()
    expect(evidence.getByRole('row', { name: /AgCl.*1.6000e-7.*6.0016e-4/ })).toBeInTheDocument()

    fireEvent.click(samples.getByRole('button', { name: '样品 B' }))
    expect(screen.queryByRole('region', { name: '沉淀预判证据' })).not.toBeInTheDocument()
    choosePrediction('simultaneous')
    evidence = within(screen.getByRole('region', { name: '沉淀预判证据' }))
    expect(evidence.getByRole('status')).toHaveTextContent('预判与模型一致。')
    expect(evidence.getByRole('row', { name: /^AgI 1.6000e-7 1.6000e-7/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^定位 AgI 饱和点/ }))
    expect(screen.getAllByText('饱和边界', { exact: true })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '步进 1%' }))
    expect(screen.getAllByText('有固相', { exact: true })).toHaveLength(2)

    fireEvent.click(samples.getByRole('button', { name: '样品 C' }))
    choosePrediction('AgCl')
    evidence = within(screen.getByRole('region', { name: '沉淀预判证据' }))
    expect(evidence.getByRole('status')).toHaveTextContent('预判与模型一致。')
    expect(evidence.getByRole('row', { name: /^AgI 1.5000e-6 8.9483e-4/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '导出沉淀曲线 CSV' })).toBeInTheDocument()
  })

  it('blocks stale, out-of-range and single-halide classroom edits and accepts a corrected case', () => {
    render(<SelectivePrecipitationWorkbench />)
    fireEvent.click(screen.getByRole('button', { name: '开始沉淀预判' }))
    const iodide = screen.getByRole('spinbutton', { name: '初始 I⁻（μmol/L）' })
    const apply = screen.getByRole('button', { name: '应用参数' })
    fireEvent.change(iodide, { target: { value: '1e-10' } })
    choosePrediction('AgCl')
    expect(screen.getByRole('status')).toHaveTextContent('请先应用')
    expect(screen.queryByRole('region', { name: '沉淀预判证据' })).not.toBeInTheDocument()
    fireEvent.click(apply)
    expect(screen.getByRole('alert')).toHaveTextContent('1e−15–0.01 mol/L')
    fireEvent.change(iodide, { target: { value: '0' } })
    fireEvent.click(apply)
    expect(screen.getByRole('alert')).toHaveTextContent('Cl⁻ 和 I⁻ 都大于 0')
    fireEvent.change(iodide, { target: { value: '1e-4' } })
    fireEvent.click(apply)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '提交预判并揭示' })).toBeDisabled()
    choosePrediction('AgCl')
    expect(within(screen.getByRole('region', { name: '沉淀预判证据' })).getByRole('status')).toHaveTextContent('预判与模型一致。')
  })

  it('restores both a still-blind lesson and a revealed comparison through the native project codec', () => {
    const onSave = vi.fn<(parameters: SceneExperimentClip['parameters'], progress: number) => void>()
    const clipAt = (index: number) => {
      const [parameters, progress] = onSave.mock.calls[index]!
      const clip = { id: 'selective-evidence', title: '沉淀课例', modelId: 'selective', modelRevision: 1, parameters, progress }
      const restored = decodeSceneDocument(encodeSceneDocument({ ...createSceneDocument(), experimentClips: [clip] }))
      expect(restored.experimentClips).toHaveLength(1)
      return restored.experimentClips![0]!
    }
    const first = render(<SelectivePrecipitationWorkbench onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: '开始沉淀预判' }))
    fireEvent.click(screen.getByRole('button', { name: '样品 C' }))
    fireEvent.change(screen.getByRole('combobox', { name: '预判首个饱和边界' }), { target: { value: 'AgCl' } })
    fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
    const pending = clipAt(0)
    expect(pending.progress).toBe(0)
    first.unmount()

    const second = render(<SelectivePrecipitationWorkbench checkpoint={pending} onSave={onSave} />)
    expect(screen.getByRole('button', { name: '样品 C' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('combobox', { name: '预判首个饱和边界' })).toHaveValue('AgCl')
    expect(screen.queryByRole('region', { name: '沉淀预判证据' })).not.toBeInTheDocument()
    choosePrediction('AgCl')
    fireEvent.click(screen.getByRole('button', { name: '对比 Qsp/Ksp' }))
    fireEvent.change(screen.getByRole('slider', { name: '沉淀扫描进度' }), { target: { value: '423' } })
    fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
    const revealed = clipAt(1)
    expect(revealed.progress).toBe(.423)
    expect(revealed.parameters).toMatchObject({ lessonStage: 'revealed', presetId: 'chloride-first', chart: 'saturation',
      chloride: .001, iodide: 1e-10, reason: 'threshold', prediction: 'AgCl' })
    expect(selectiveCheckpointSchema.safeParse({ ...revealed.parameters, reason: undefined }).success).toBe(false)
    expect(selectiveCheckpointSchema.safeParse({ ...revealed.parameters, chloride: 1e-20 }).success).toBe(false)
    expect(selectiveCheckpointSchema.safeParse({ ...revealed.parameters, presetId: 'iodide-first' }).success).toBe(false)
    second.unmount()

    render(<SelectivePrecipitationWorkbench checkpoint={revealed} />)
    expect(screen.getByRole('button', { name: '对比 Qsp/Ksp' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('slider', { name: '沉淀扫描进度' })).toHaveAttribute('aria-valuetext', '42.3%')
    expect(within(screen.getByRole('region', { name: '沉淀预判证据' })).getByRole('status')).toHaveTextContent('预判与模型一致。')
  })
})
