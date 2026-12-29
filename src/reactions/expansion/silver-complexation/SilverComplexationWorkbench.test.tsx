import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadBlob } from '../../../export/exportUtils'
import type { SceneExperimentClip } from '../../../scene/core'
import SilverComplexationWorkbench from './SilverComplexationWorkbench'

vi.mock('../../../export/exportUtils', () => ({ downloadBlob: vi.fn() }))
vi.mock('../../charts/chartCanvas', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../charts/chartCanvas')>(),
  drawChemistryChart: vi.fn(),
}))
afterEach(() => { cleanup(); vi.clearAllMocks() })

function readValue(name: string) {
  const ledger = within(screen.getByLabelText('银盐平衡读数'))
  return ledger.getByText(name, { exact: true }).nextElementSibling
}

it('compares closed silver inventories with and without the second chloride coordination', () => {
  render(<SilverComplexationWorkbench />)
  expect(readValue('相态判断')).toHaveTextContent('存在 AgCl 固相')
  expect(readValue('Qsp/Ksp')).toHaveTextContent('1')
  fireEvent.click(screen.getByRole('button', { name: '终点' }))
  expect(readValue('相态判断')).toHaveTextContent('未达饱和')
  expect(readValue('AgCl(s)')).toHaveTextContent('0 μmol/L')
  fireEvent.click(screen.getByRole('button', { name: '计入二氯合银' }))
  expect(readValue('相态判断')).toHaveTextContent('存在 AgCl 固相')
  expect(readValue('[AgCl₂]⁻')).toHaveTextContent('0 μmol/L')
})

it('switches to the finite ammonia scan and exports its chart', () => {
  render(<SilverComplexationWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '扫总氨配体' }))
  expect(screen.getByRole('slider', { name: '银形态扫描样点' })).toHaveAttribute('aria-valuetext', '0 mmol/L')
  fireEvent.change(screen.getByRole('slider', { name: '总氨配体库存' }), { target: { value: '4' } })
  expect(screen.getByRole('slider', { name: '银形态扫描样点' })).toHaveAttribute('aria-valuetext', '4 mmol/L')
  expect(readValue('AgCl(s)')).toHaveTextContent('0 μmol/L')
  expect(readValue('[Ag(NH₃)₂]⁺')).toHaveTextContent('0.9859 μmol/L')
  fireEvent.click(screen.getByRole('button', { name: '导出银形态扫描 CSV' }))
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'microchem-silver-complexation.csv')
})

it('restores the exact inventory, model option and sample location from a checkpoint', () => {
  const checkpoint: SceneExperimentClip = {
    id: 'silver-checkpoint', title: '银盐观察', modelId: 'silverComplexation', modelRevision: 1,
    progress: .05,
    parameters: { silverMicromolar: 1, chlorideMillimolar: 4, ammoniaMillimolar: 5, includeChlorideComplex: false, scan: 'ammonia' },
  }
  const save = vi.fn()
  render(<SilverComplexationWorkbench checkpoint={checkpoint} onSave={save} />)
  expect(screen.getByRole('button', { name: '扫总氨配体' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: '计入二氯合银' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByRole('slider', { name: '总氨配体库存' })).toHaveValue('5')
  expect(screen.getByRole('slider', { name: '银形态扫描样点' })).toHaveAttribute('aria-valuetext', '4 mmol/L')
  fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
  expect(save).toHaveBeenCalledExactlyOnceWith(checkpoint.parameters, .05)
})
