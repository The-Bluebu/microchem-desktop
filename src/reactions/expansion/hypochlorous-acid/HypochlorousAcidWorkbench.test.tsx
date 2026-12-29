import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadBlob } from '../../../export/exportUtils'
import { createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument, executeSceneCommands } from '../../../scene/core'
import type { CheckpointProps } from '../experimentCheckpoint'
import HypochlorousAcidWorkbench from './HypochlorousAcidWorkbench'
import { hypochlorousAcidId, hypochlorousLastSample, hypochlorousSamples } from './hypochlorousAcidModel'

vi.mock('../../../export/exportUtils', () => ({ downloadBlob: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const button = (name: string) => screen.getByRole('button', { name })
function readings() {
  return Array.from(screen.getByLabelText('次氯酸水相形态比例').querySelectorAll('dd'), (value) => value.textContent)
}

it('reveals the exact pKa tie and grades an unsupported bleaching inference independently', () => {
  render(<HypochlorousAcidWorkbench />)
  fireEvent.click(button('定位 pKₐ'))
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'pH 7.5376')
  expect(button('计算并核对预测')).toBeDisabled()
  expect(button('导出形态曲线 CSV')).toBeDisabled()
  fireEvent.click(button('两种形态比例相等'))
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  fireEvent.click(button('比例足以判定褪色'))
  fireEvent.click(button('计算并核对预测'))
  expect(readings()).toEqual(['50%', '50%', '100%'])
  const result = screen.getByRole('status', { name: '预测核对' })
  expect(result).toHaveTextContent('形态预测与计算相符')
  expect(result).toHaveTextContent('形态比例不足以推出褪色')
  fireEvent.click(button('导出形态曲线 CSV'))
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'microchem-hypochlorous-speciation.csv')
})

it('restores prediction and a later cursor through the project serializer', () => {
  const onSave = vi.fn<NonNullable<CheckpointProps['onSave']>>()
  const view = render(<HypochlorousAcidWorkbench onSave={onSave} />)
  fireEvent.click(button('看 pH 6.5'))
  fireEvent.click(button('HClO 占比更高'))
  fireEvent.click(button('需要独立观测褪色'))
  fireEvent.click(button('计算并核对预测'))
  fireEvent.click(button('看 pH 8.5'))
  expect(readings()).toEqual(['9.8323%', '90.1677%', '100%'])
  expect(screen.getByRole('status', { name: '预测核对' })).toHaveTextContent('在预测样点 pH 6.5')
  fireEvent.click(button('保存实验到课件'))
  const [parameters, progress] = onSave.mock.calls[0]!
  expect(progress).toBe(hypochlorousSamples.indexOf(8.5) / hypochlorousLastSample)
  const history = createSceneHistory(createSceneDocument('次氯酸形态课件'))
  const updated = executeSceneCommands(history, [{
    type: 'experiment.upsert',
    clip: { id: 'hypochlorous-observation', modelId: hypochlorousAcidId, modelRevision: 1,
      title: '次氯酸形态观测', parameters, progress },
  }])
  const checkpoint = decodeSceneDocument(encodeSceneDocument(updated.document)).experimentClips![0]!
  expect(checkpoint.parameters).toMatchObject({ predictedForm: 'acid', predictedEvidence: 'measurement', revealed: true })

  view.unmount()
  render(<HypochlorousAcidWorkbench checkpoint={checkpoint} />)
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'pH 8.5')
  expect(readings()).toEqual(['9.8323%', '90.1677%', '100%'])
  const result = screen.getByRole('status', { name: '预测核对' })
  expect(result).toHaveTextContent('在预测样点 pH 6.5')
  expect(result).toHaveTextContent('对证据的判断正确')
})
