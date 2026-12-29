import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadBlob } from '../../../export/exportUtils'
import type { SceneExperimentClip } from '../../../scene/core'
import EthanolOxidationWorkbench from './EthanolOxidationWorkbench'

vi.mock('../../../export/exportUtils', () => ({ downloadBlob: vi.fn() }))
vi.mock('../../charts/chartCanvas', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../charts/chartCanvas')>(),
  drawChemistryChart: vi.fn(),
}))
afterEach(() => { cleanup(); vi.clearAllMocks() })

function readValue(name: string) {
  const ledger = within(screen.getByLabelText('氧化物料与电子账目'))
  return ledger.getByText(name, { exact: true }).nextElementSibling
}

it('compares both inventory paths and recovers the intermediate aldehyde', () => {
  render(<EthanolOxidationWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '乙醛阶段终点' }))
  expect(readValue('乙醛 CH₃CHO')).toHaveTextContent('4 份')
  expect(readValue('乙酸 CH₃COOH')).toHaveTextContent('0 份')
  fireEvent.click(screen.getByRole('button', { name: '所选路线终点' }))
  expect(readValue('乙醛 CH₃CHO')).toHaveTextContent('2 份')
  expect(readValue('乙酸 CH₃COOH')).toHaveTextContent('2 份')
  expect(readValue('碳累计失电子')).toHaveTextContent('12 份')
  fireEvent.click(screen.getByRole('button', { name: '停在乙醛' }))
  fireEvent.click(screen.getByRole('button', { name: '所选路线终点' }))
  expect(readValue('乙醛 CH₃CHO')).toHaveTextContent('4 份')
  expect(readValue('剩余 O₂ 当量')).toHaveTextContent('1 份')
})

it('changes carbon identity, reveals a real prediction result, and invokes CSV export', () => {
  render(<EthanolOxidationWorkbench />)
  const table = within(screen.getByRole('table', { name: '同一碳原子的三个端点' }))
  const row = () => within(table.getByRole('rowheader', { name: /乙酸/ }).closest('tr')!)
  expect(row().getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['0', '3', '+3'])
  fireEvent.click(screen.getByRole('button', { name: 'C1' }))
  expect(row().getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['3', '0', '−3'])
  fireEvent.change(screen.getByRole('slider', { name: '起始 O₂ 当量' }), { target: { value: '4' } })
  fireEvent.change(screen.getByRole('combobox', { name: '预测所选路线的终点' }), { target: { value: 'acid' } })
  fireEvent.click(screen.getByRole('button', { name: '核对预测' }))
  expect(screen.getByRole('status', { name: '预测核对结果' })).toHaveTextContent('预测与模型一致。 当前终点乙酸较多。')
  fireEvent.click(screen.getByRole('button', { name: '导出氧化物料 CSV' }))
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'microchem-ethanol-oxidation.csv')
})

it('restores the saved carbon, route, prediction and paused inspection point', () => {
  const checkpoint: SceneExperimentClip = {
    id: 'ethanol-checkpoint', title: '乙醇观察', modelId: 'ethanolOxidation', modelRevision: 1, progress: .625,
    parameters: { ethanol: 5, oxygen: 4, route: 'acid', selectedCarbon: 'C1', prediction: 'aldehyde', revealed: true },
  }
  const save = vi.fn()
  render(<EthanolOxidationWorkbench checkpoint={checkpoint} onSave={save} />)
  expect(screen.getByRole('button', { name: 'C1' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: '继续氧化为乙酸' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: '收起计量解释' })).toBeVisible()
  expect(screen.getByRole('slider', { name: '乙醇氧化模型进度' })).toHaveValue('625')
  fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
  expect(save).toHaveBeenCalledExactlyOnceWith(checkpoint.parameters, .625)
})
