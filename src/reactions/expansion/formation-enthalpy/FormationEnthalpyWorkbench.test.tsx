import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadBlob } from '../../../export/exportUtils'
import {
  createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument, executeSceneCommands,
  type SceneExperimentClip,
} from '../../../scene/core'
import type { CheckpointProps } from '../experimentCheckpoint'
import FormationEnthalpyWorkbench from './FormationEnthalpyWorkbench'
import { formationEnthalpyModelId } from './formationEnthalpyModel'

vi.mock('../../../export/exportUtils', () => ({ downloadBlob: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function readings(label: string) {
  return [...screen.getByLabelText(label).querySelectorAll('dd')].map((item) => item.textContent)
}

it('demonstrates the eightfold change of reaction extent and exposes phase-specific source rows', () => {
  render(<FormationEnthalpyWorkbench />)
  expect(readings('当前计算结果')).toEqual(['1 mol', '8 mol', '−11785.6 kJ'])
  fireEvent.click(screen.getByRole('button', { name: '生成 1 mol 指定产物' }))
  expect(screen.getByRole('slider', { name: '反应进度' })).toHaveValue('0.125')
  expect(readings('当前计算结果')).toEqual(['0.125 mol', '1 mol', '−1473.2 kJ'])
  expect(readings('焓变计量基准')).toEqual(['−1473.2 kJ/mol 物质', '−11785.6 kJ/mol 反应', '−1473.2 kJ/mol 产物'])
  fireEvent.click(screen.getByText('逐项计算、适用条件与来源'))
  const contributionTable = screen.getByRole('table', { name: '按物种核对生成焓和贡献' })
  expect(within(contributionTable).getByRole('row', { name: /产物 BaSO₄\(s\)/ })).toHaveTextContent('−11785.6')
  expect(screen.getByRole('link', { name: 'OpenStax Chemistry 2e · 附录 G' })).toHaveAttribute('href',
    'https://openstax.org/books/chemistry-2e/pages/g-standard-thermodynamic-properties-for-selected-substances')
})

it('round-trips the liquid-water product and extent through encoded project data and exports CSV', () => {
  const onSave = vi.fn<NonNullable<CheckpointProps['onSave']>>()
  const rendered = render(<FormationEnthalpyWorkbench onSave={onSave} />)
  fireEvent.change(screen.getByRole('combobox', { name: '热化学算例' }), { target: { value: 'gypsum-water' } })
  fireEvent.change(screen.getByRole('combobox', { name: '指定产物' }), { target: { value: 'water' } })
  fireEvent.click(screen.getByRole('button', { name: '生成 1 mol 指定产物' }))
  expect(readings('当前计算结果')).toEqual(['0.5 mol', '1 mol', '+8.235 kJ'])

  fireEvent.click(screen.getByRole('button', { name: '导出生成焓计算 CSV' }))
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'microchem-formation-enthalpy-gypsum-water.csv')
  fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
  const [parameters, progress] = onSave.mock.calls[0]!
  expect(progress).toBe(0.25)
  const clip: SceneExperimentClip = {
    id: 'formation-calculation', title: '生成焓计算', modelId: formationEnthalpyModelId,
    modelRevision: 1, progress, parameters,
  }
  const project = createSceneHistory(createSceneDocument('热化学课件'))
  const withClip = executeSceneCommands(project, [{ type: 'experiment.upsert', clip }])
  const restored = decodeSceneDocument(encodeSceneDocument(withClip.document)).experimentClips![0]!

  rendered.unmount()
  render(<FormationEnthalpyWorkbench checkpoint={restored} />)
  expect(screen.getByRole('combobox', { name: '指定产物' })).toHaveValue('water')
  expect(readings('当前计算结果')).toEqual(['0.5 mol', '1 mol', '+8.235 kJ'])
  expect(readings('焓变计量基准')).toEqual(['−285.83 kJ/mol 物质', '+16.47 kJ/mol 反应', '+8.235 kJ/mol 产物'])
})
