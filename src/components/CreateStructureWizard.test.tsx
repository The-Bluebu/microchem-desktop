import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { createConformerJob, getConformerJob, validateStructure } from '../chemistry/api'
import type { ConformerJob } from '../chemistry/types'
import { CreateStructureWizard } from './CreateStructureWizard'

vi.mock('../chemistry/api', () => ({
  createConformerJob: vi.fn(),
  getConformerJob: vi.fn(),
  validateStructure: vi.fn(),
}))
vi.mock('./ConformerViewer', () => ({ ConformerViewer: () => null }))

it('uses a compact scrollable layout when embedded in the Agent workspace and retains structure provenance', () => {
  const view=render(<CreateStructureWizard embedded proposal={{name:'paclitaxel',smiles:'C[C@H](O)C',sourceNote:'PubChem CID 36314; RDKit checked.'}} onBack={vi.fn()} />)
  try {
    expect(screen.getByRole('main')).toHaveClass('create-page-embedded')
    expect(screen.getByRole('status')).toHaveTextContent('PubChem CID 36314')
  } finally { view.unmount() }
})

it('hands a validated conformer to the scene without saving a legacy record', async () => {
  vi.mocked(validateStructure).mockResolvedValue({
    api_version: '2.0', valid: true, normalized: { canonical_smiles: 'O', molfile: '' }, diagnostics: [],
    properties: {
      formula: 'H2O', net_charge: 0, atom_count: 1, heavy_atom_count: 1, bond_count: 0, assigned_stereocenters: 0,
      unassigned_stereocenters: 0, stereochemistry_summary: '',
    },
  })
  const conformer: ConformerJob['conformers'][number] = {
    index: 0, energy: 0, relative_energy: 0, energy_unit: 'kcal/mol', sdf: 'SDF payload', method: 'MMFF94s', converged: true,
  }
  vi.mocked(createConformerJob).mockResolvedValue('job-1')
  vi.mocked(getConformerJob).mockResolvedValue({
    job_id: 'job-1', status: 'completed', progress: 100, message: '', method: 'MMFF94s', hydrogens_added: true,
    optimized: true, stereochemistry_preserved: true, conformers: [conformer], error_code: null, limitation: '',
    metadata: { embedding_method: 'ETKDGv3', force_field: 'MMFF94s', rdkit_version: '2025.09.6', random_seed: 61453,
      max_iterations: 300, stereochemistry_check: 'topology-tags' },
  })
  const onAddToScene = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  const onBack = vi.fn()
  const onOpenLesson = vi.fn()
  const existingEntities = localStorage.getItem('microchem:user-entities:v2')
  const view = render(<CreateStructureWizard onBack={onBack} onAddToScene={onAddToScene} onOpenLesson={onOpenLesson} />)
  try {
    expect(screen.getByRole('button', { name: '返回工程' })).toBeInTheDocument()
    expect(screen.queryByRole('main')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('SMILES 输入'), { target: { value: 'O' } })
    fireEvent.click(screen.getByRole('button', { name: '检查结构' }))
    fireEvent.click(await screen.findByRole('button', { name: '生成三维构象' }))
    await screen.findByText('构象 1', {}, { timeout: 3000 })
    expect(createConformerJob).toHaveBeenCalledWith('O', 3, { format: 'smiles', structure: 'O' })
    fireEvent.click(screen.getByRole('button', { name: '使用所选构象' }))
    fireEvent.change(screen.getByLabelText('中文名 *'), { target: { value: '计算水分子' } })
    fireEvent.click(screen.getByRole('button', { name: '加入当前工程' }))
    expect(screen.getByRole('alert')).toHaveTextContent('当前工程未接收该构象')
    expect(onBack).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '加入当前工程' }))
    expect(onAddToScene).toHaveBeenLastCalledWith({
      title: '计算水分子', formula: 'H2O', sdf: 'SDF payload', normalizedSmiles: 'O',
      provenance: expect.stringContaining('RDKit 2025.09.6 · 随机种子 61453'),
    })
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(onOpenLesson).not.toHaveBeenCalled()
    expect(localStorage.getItem('microchem:user-entities:v2')).toBe(existingEntities)
  } finally {
    view.unmount()
  }
})
