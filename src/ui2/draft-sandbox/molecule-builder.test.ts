import { describe, expect, it, vi } from 'vitest'
import type { ConformerJob, ValidationResult } from '../../chemistry/types'
import { buildNativeMolecule, type NativeMoleculeBuilderDependencies } from './molecule-builder'

const inputValidation: ValidationResult = {
  api_version: 'RDKit-test', valid: true, normalized: { canonical_smiles: 'CCO', molfile: 'ethanol molfile' },
  properties: { formula: 'C2H6O', net_charge: 0, atom_count: 3, heavy_atom_count: 3, bond_count: 2, assigned_stereocenters: 0, unassigned_stereocenters: 0, stereochemistry_summary: 'none' }, diagnostics: [],
}
const conformerSdf = [
  'Ethanol', '  Microchem  native fixture', '', '  3  2  0  0  0  0            999 V2000',
  '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    1.5000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    2.1000    1.3000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0  0  0  0', '  2  3  1  0  0  0  0', 'M  END', '$$$$', '',
].join('\n')
const completedJob: ConformerJob = {
  job_id: 'job-1', status: 'completed', progress: 100, message: '构象完成', method: 'MMFF94s', hydrogens_added: true,
  optimized: true, stereochemistry_preserved: true,
  conformers: [{ index: 0, energy: 1, relative_energy: 0, energy_unit: 'kcal/mol', sdf: conformerSdf, method: 'MMFF94s', converged: true }],
  error_code: null, limitation: '计算构象',
  metadata: { embedding_method: 'ETKDGv3', force_field: 'MMFF94s', rdkit_version: '2026.12', random_seed: 17, max_iterations: 300, stereochemistry_check: 'topology-tags' },
}
const dependencies = (overrides: Partial<NativeMoleculeBuilderDependencies> = {}): NativeMoleculeBuilderDependencies => ({
  validate: vi.fn().mockResolvedValue(inputValidation),
  create: vi.fn().mockResolvedValue('job-1'),
  read: vi.fn().mockResolvedValue(completedJob),
  cancel: vi.fn().mockResolvedValue(completedJob),
  sleep: vi.fn().mockResolvedValue(undefined),
  now: vi.fn().mockReturnValue(0),
  ...overrides,
})

describe('local RDKit-backed molecule build contract', () => {
  it('validates then generates one bounded conformer and revalidates the SDF', async () => {
    const validate = vi.fn().mockResolvedValueOnce(inputValidation).mockResolvedValueOnce(inputValidation)
    const deps = dependencies({ validate })
    const signal = new AbortController().signal
    const result = await buildNativeMolecule({ structure: 'CCO', format: 'smiles', expectedFormula: 'C2H6O' }, signal, deps)
    expect(deps.create).toHaveBeenCalledExactlyOnceWith('CCO', 1, { structure: 'CCO', format: 'smiles' }, signal)
    expect(deps.read).toHaveBeenCalledExactlyOnceWith('job-1', signal)
    expect(validate.mock.calls).toEqual([['CCO', 'smiles', signal], [conformerSdf, 'sdf', signal]])
    expect(result.conformer.method).toBe('MMFF94s')
    expect(result.job.metadata?.rdkit_version).toBe('2026.12')
  })

  it('refuses formula mismatch and unassigned stereochemistry before generating a job', async () => {
    const deps = dependencies({ validate: vi.fn().mockResolvedValue({ ...inputValidation, properties: { ...inputValidation.properties!, unassigned_stereocenters: 1 } }) })
    await expect(buildNativeMolecule({ structure: 'CCO', format: 'smiles' }, new AbortController().signal, deps)).rejects.toThrow('未指定的立体中心')
    expect(deps.create).not.toHaveBeenCalled()
    const formulaDeps = dependencies()
    await expect(buildNativeMolecule({ structure: 'CCO', format: 'smiles', expectedFormula: 'C3H8O' }, new AbortController().signal, formulaDeps)).rejects.toThrow('分子式不一致')
    expect(formulaDeps.create).not.toHaveBeenCalled()
    const alkeneStereo = dependencies({ validate: vi.fn().mockResolvedValue({
      ...inputValidation, diagnostics: [{ code: 'STEREOBOND_UNASSIGNED', severity: 'warning', message: 'E/Z 未指定', atom_indices: [], bond_indices: [0] }],
    }) })
    await expect(buildNativeMolecule({ structure: 'CC=CC', format: 'smiles' }, new AbortController().signal, alkeneStereo)).rejects.toThrow('未指定顺反/E-Z')
    expect(alkeneStereo.create).not.toHaveBeenCalled()
  })

  it('refuses stereo loss or generated SDF chemistry-property mismatch', async () => {
    const stereo = dependencies({ read: vi.fn().mockResolvedValue({ ...completedJob, stereochemistry_preserved: false }) })
    await expect(buildNativeMolecule({ structure: 'CCO', format: 'smiles' }, new AbortController().signal, stereo)).rejects.toThrow('立体化学一致')
    expect(stereo.validate).toHaveBeenCalledTimes(1)
    const changed = dependencies({ validate: vi.fn().mockResolvedValueOnce(inputValidation).mockResolvedValueOnce({ ...inputValidation, properties: { ...inputValidation.properties!, formula: 'C2H5O' } }) })
    await expect(buildNativeMolecule({ structure: 'CCO', format: 'smiles' }, new AbortController().signal, changed)).rejects.toThrow('分子式、电荷或立体中心')
  })

  it('bounds conformer generation and returns the explicitly selected candidate', async () => {
    const secondSdf = conformerSdf.replace('1.5000    0.0000', '1.2000    0.6000')
    const job = { ...completedJob, conformers: [
      { ...completedJob.conformers[0]!, index: 0, energy: 1, relative_energy: 0, sdf: conformerSdf },
      { ...completedJob.conformers[0]!, index: 1, energy: 2, relative_energy: 1, sdf: secondSdf },
    ] }
    const validate = vi.fn().mockResolvedValueOnce(inputValidation).mockResolvedValueOnce(inputValidation)
    const deps = dependencies({ read: vi.fn().mockResolvedValue(job), validate })
    const result = await buildNativeMolecule({ structure: 'CCO', format: 'smiles', conformerCount: 2, selectedConformerIndex: 1 }, new AbortController().signal, deps)
    expect(deps.create).toHaveBeenCalledWith('CCO', 2, { structure: 'CCO', format: 'smiles' }, expect.any(AbortSignal))
    expect(result.selectedConformerIndex).toBe(1)
    expect(result.conformer.index).toBe(1)
    const invalid = dependencies()
    await expect(buildNativeMolecule({ structure: 'CCO', format: 'smiles', conformerCount: 1, selectedConformerIndex: 1 }, new AbortController().signal, invalid)).rejects.toThrow('构象数量或选择序号')
    expect(invalid.create).not.toHaveBeenCalled()
  })

  it('cancels a running local conformer job on task cancellation', async () => {
    const controller = new AbortController()
    const deps = dependencies({
      read: vi.fn().mockResolvedValue({ ...completedJob, status: 'running', conformers: [] }),
      sleep: vi.fn().mockImplementation(async () => { controller.abort(new DOMException('stop', 'AbortError')) }),
    })
    await expect(buildNativeMolecule({ structure: 'CCO', format: 'smiles' }, controller.signal, deps)).rejects.toThrow()
    expect(deps.cancel).toHaveBeenCalledExactlyOnceWith('job-1')
  })
})

it('retries a non-converged single conformer only once within the same deadline', async () => {
  const unconverged = { ...completedJob, conformers: completedJob.conformers.map(c=>({...c,converged:false})) }
  const deps = dependencies({read:vi.fn().mockResolvedValueOnce(unconverged).mockResolvedValue(completedJob)})
  const signal = new AbortController().signal
  const result = await buildNativeMolecule({structure:'CCO',format:'smiles'},signal,deps)
  expect(result.conformer.converged).toBe(true)
  expect(deps.create).toHaveBeenCalledTimes(2)
  expect(deps.create).toHaveBeenLastCalledWith('CCO',1,{structure:'CCO',format:'smiles'},signal,2000)
})
