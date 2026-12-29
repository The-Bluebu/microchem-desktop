import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadBlob } from '../../../export/exportUtils'
import { createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument, executeSceneCommands, type SceneExperimentClip } from '../../../scene/core'
import SulfurAqueousWorkbench from './SulfurAqueousWorkbench'
import type { CheckpointProps } from '../experimentCheckpoint'
import { sulfurAqueousId } from './sulfurAqueousModel'

vi.mock('../../../export/exportUtils', () => ({ downloadBlob: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const button = (name: string) => screen.getByRole('button', { name })

function readings(label: string) {
  return [...screen.getByLabelText(label).querySelectorAll('dd')].map((item) => item.textContent)
}

function serializeCheckpoint(parameters: SceneExperimentClip['parameters'], progress: number) {
  const history = createSceneHistory(createSceneDocument('水相硫课件'))
  const checkpoint = {
    id: 'sulfur-reading', title: '水相硫', modelId: sulfurAqueousId, modelRevision: 1, parameters, progress,
  }
  const next = executeSceneCommands(history, [{ type: 'experiment.upsert', clip: checkpoint }])
  return decodeSceneDocument(encodeSceneDocument(next.document)).experimentClips![0]!
}

it('lets the student predict at a pKa before exposing the two equal values and data export', () => {
  const onSave = vi.fn<NonNullable<CheckpointProps['onSave']>>()
  render(<SulfurAqueousWorkbench onSave={onSave} />)
  expect(button('计算并核对预测')).toBeDisabled()
  expect(button('导出硫的模型数据 CSV')).toBeDisabled()
  fireEvent.click(button('第 2 级 pKₐ'))
  fireEvent.click(button('HSO₃⁻'))
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  fireEvent.click(button('计算并核对预测'))
  expect(screen.getByRole('status')).toHaveTextContent('最高占比形态为 HSO₃⁻、SO₃²⁻')
  const result = readings('水相硫形态占比')
  expect(result).toHaveLength(3)
  expect(result[1]).toBe(result[2])
  fireEvent.click(button('导出硫的模型数据 CSV'))
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'microchem-sulfur-aqueous-distribution.csv')
  fireEvent.click(button('保存实验到课件'))
  const [parameters, progress] = onSave.mock.calls[0]!
  expect(serializeCheckpoint(parameters, progress).parameters).toMatchObject({
    predictedForm: 'hydrogen-sulfite', predictedEnd: 'none', revealed: true,
  })
})

it('reveals the electron bound and restores a saved intermediate cursor, answer and inventory', () => {
  const onSave = vi.fn<NonNullable<CheckpointProps['onSave']>>()
  const initial = render(<SulfurAqueousWorkbench onSave={onSave} />)
  fireEvent.click(button('形式电子计数'))
  fireEvent.click(button('全部 S(IV) 可转化'))
  fireEvent.click(button('计算并核对预测'))
  expect(screen.getByText(/模型在请求全部转化时/)).toHaveTextContent('仍有 S(IV) 剩余')
  expect(readings('硫和电子计数')).toEqual(['2', '4', '8', '1'])

  fireEvent.change(screen.getByRole('slider', { name: '请求转化的硫原子数' }), { target: { value: 2 } })
  fireEvent.click(button('保存实验到课件'))
  const [parameters, progress] = onSave.mock.calls[0]!
  expect(progress).toBe(2 / 6)
  initial.unmount()
  render(<SulfurAqueousWorkbench checkpoint={serializeCheckpoint(parameters, progress)} />)
  expect(screen.getByRole('slider', { name: '请求转化的硫原子数' })).toHaveValue('2')
  expect(readings('硫和电子计数')).toEqual(['4', '2', '4', '5'])
  fireEvent.change(screen.getByRole('slider', { name: '电子受入名额' }), { target: { value: 12 } })
  expect(button('计算并核对预测')).toBeDisabled()
  fireEvent.click(button('全部 S(IV) 可转化'))
  fireEvent.click(button('计算并核对预测'))
  expect(readings('硫和电子计数')).toEqual(['0', '6', '12', '0'])
})
