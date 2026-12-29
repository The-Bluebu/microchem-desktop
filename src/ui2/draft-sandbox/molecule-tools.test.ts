import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSceneDocument } from '../../scene/core'
import type { PubChemLookupResponse } from '../../scene/ai/policy'
import { editStructure } from '../../chemistry/api'
import type { StructureEditResult } from '../../chemistry/types'
import { buildNativeMolecule, type NativeMoleculeBuild } from './molecule-builder'
import { NativeDraftSandbox } from './tools'

vi.mock('./molecule-builder', () => ({ buildNativeMolecule: vi.fn() }))
vi.mock('../../chemistry/api', () => ({ editStructure: vi.fn() }))

const ethanolRecord: PubChemLookupResponse = { ok: true, value: {
  compound: { cid: 702, formula: 'C2H6O', inchiKey: 'LFQSCWFLJHTTHZ-UHFFFAOYSA-N', smiles: 'CCO', iupacName: 'ethanol' },
  citation: { url: 'https://pubchem.ncbi.nlm.nih.gov/compound/702', title: 'ethanol', provider: 'PubChem', identifier: 'CID 702', retrievedAt: '2026-12-20T00:00:00.000Z', kind: 'record', text: 'C2H6O · LFQSCWFLJHTTHZ-UHFFFAOYSA-N · CCO · ethanol' },
} }

const sdf = [
  'Ethanol', '  Microchem  native fixture', '',
  '  3  2  0  0  0  0            999 V2000',
  '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    1.5000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    2.1000    1.3000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0  0  0  0', '  2  3  1  0  0  0  0', 'M  END', '$$$$', '',
].join('\n')

const build = (): NativeMoleculeBuild => ({
  validation: {
    api_version: 'RDKit local', valid: true,
    normalized: { canonical_smiles: 'CCO', molfile: sdf, inchi_key: 'LFQSCWFLJHTTHZ-UHFFFAOYSA-N' },
    properties: { formula: 'C2H6O', net_charge: 0, atom_count: 3, heavy_atom_count: 3, bond_count: 2, assigned_stereocenters: 0, unassigned_stereocenters: 0, stereochemistry_summary: 'none' },
    diagnostics: [],
  },
  conformer: { index: 0, energy: 1, relative_energy: 0, energy_unit: 'kcal/mol', sdf, method: 'MMFF94s', converged: true },
  selectedConformerIndex: 0,
  job: { job_id: 'local-job', status: 'completed', progress: 100, message: 'done', method: 'MMFF94s', hydrogens_added: true,
    optimized: true, stereochemistry_preserved: true, conformers: [], error_code: null, limitation: 'computed',
    metadata: { embedding_method: 'ETKDGv3', force_field: 'MMFF94s', rdkit_version: 'mock-rdkit', random_seed: 42, max_iterations: 300, stereochemistry_check: 'topology-tags' } },
})

const ctx = { taskId: 'molecule-tool-test', nodeId: 'create', scopeId: 'scope-test', projectId: 'project-test', signal: new AbortController().signal }
const commit = (sandbox: NativeDraftSandbox, outcome: Awaited<ReturnType<NativeDraftSandbox['execute']>>) => {
  sandbox.commit({ document: outcome.document ?? sandbox.snapshot.document, presentation: outcome.presentation ?? sandbox.snapshot.presentation })
}

describe('P3 native molecule creation and typed edit tools', () => {
  beforeEach(() => { vi.mocked(buildNativeMolecule).mockReset().mockResolvedValue(build()); vi.mocked(editStructure).mockReset() })

  it('creates a validated embedded SDF snapshot and a pending review item without writing the formal project', async () => {
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('molecule draft') })
    const outcome = await sandbox.execute('molecule.create_from_structure', { name: '乙醇候选', structure: 'CCO', format: 'smiles', expectedFormula: 'C2H6O', slot: 'left' }, ctx)

    expect(outcome.reviewItems).toHaveLength(1)
    expect(outcome.reviewItems[0]?.state).toBe('pending')
    expect(outcome.output).toMatchObject({ formula: 'C2H6O', canonicalSmiles: 'CCO', sourceRecordResolved: false, requestedNameAliasVerified: false, reviewStatus: 'unreviewed' })
    expect(outcome.document?.structures[0]?.snapshot).toMatchObject({ format: 'sdf', formula: 'C2H6O', normalizedSmiles: 'CCO' })
    expect(outcome.document?.views).toHaveLength(1)
    expect(sandbox.snapshot.document.structures).toHaveLength(0)

    commit(sandbox, outcome)
    const retry = await sandbox.execute('molecule.create_from_structure', { name: '另一显示名称', structure: 'CCO', format: 'smiles', slot: 'left' }, { ...ctx, nodeId: 'retry' })
    expect(retry.output.reused).toBe(true)
    expect(retry.reviewItems).toHaveLength(0)
    commit(sandbox, retry)
    expect(sandbox.snapshot.document.structures).toHaveLength(1)
  })

  it('denies PubChem by default and does not call a resolver', async () => {
    const lookup = vi.fn().mockResolvedValue(ethanolRecord)
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('offline draft'), pubchemLookup: lookup })
    expect(sandbox.catalogTools.some(tool => tool.name === 'molecule.create_from_pubchem')).toBe(false)
    await expect(sandbox.execute('molecule.create_from_pubchem', { queryKind: 'name', query: 'ethanol' }, ctx)).rejects.toMatchObject({ code: 'permission' })
    expect(lookup).not.toHaveBeenCalled()
    expect(buildNativeMolecule).not.toHaveBeenCalled()
    expect(sandbox.snapshot.document.structures).toHaveLength(0)
  })

  it('uses only an explicitly allowed fixed resolver, verifies an exact IUPAC-name query, and keeps source evidence pending review', async () => {
    const lookup = vi.fn().mockResolvedValue(ethanolRecord)
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('public structure draft'), allowExternalResearch: true, pubchemLookup: lookup })
    expect(sandbox.catalogTools.some(tool => tool.name === 'molecule.create_from_pubchem')).toBe(true)
    const outcome = await sandbox.execute('molecule.create_from_pubchem', { queryKind: 'name', query: 'ethanol', name: '乙醇' }, ctx)
    expect(lookup).toHaveBeenCalledExactlyOnceWith({ kind: 'name', value: 'ethanol' })
    expect(buildNativeMolecule).toHaveBeenCalledWith(expect.objectContaining({ structure: 'CCO', format: 'smiles', expectedFormula: 'C2H6O' }), ctx.signal)
    expect(outcome.output).toMatchObject({ formula: 'C2H6O', sourceRecordResolved: true, identityVerified: true, identityVerificationBasis: '检索名称与 PubChem IUPAC 名称规范化后完全匹配', requestedNameAliasVerified: true, reviewStatus: 'unreviewed', pubchem: { cid: 702, url: ethanolRecord.ok && ethanolRecord.value.citation.url } })
    expect(outcome.document?.structures[0]?.provenance).toMatchObject({ origin: 'computed', reviewStatus: 'unreviewed', sourceId: 'pubchem-cid-702', sourceUrl: 'https://pubchem.ncbi.nlm.nih.gov/compound/702' })
    expect(outcome.evidence.some(item => item.title === 'PubChem · CID 702')).toBe(true)
  })

  it('marks exact CID and case-insensitive InChIKey queries as identified by their database identifiers', async () => {
    const lookup = vi.fn().mockResolvedValue(ethanolRecord)
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('identifier identity check'), allowExternalResearch: true, pubchemLookup: lookup })

    const cid = await sandbox.execute('molecule.create_from_pubchem', { queryKind: 'cid', query: '702' }, ctx)
    expect(cid.output).toMatchObject({ identityVerified: true, identityVerificationBasis: 'PubChem CID 精确匹配', sourceRecordResolved: true, requestedNameAliasVerified: false })

    const key = await sandbox.execute('molecule.create_from_pubchem', { queryKind: 'inchikey', query: ethanolRecord.ok ? ethanolRecord.value.compound.inchiKey.toLowerCase() : '' }, { ...ctx, nodeId: 'inchikey' })
    expect(key.output).toMatchObject({ identityVerified: true, identityVerificationBasis: 'PubChem InChIKey 精确匹配', sourceRecordResolved: true, requestedNameAliasVerified: false })
    expect(lookup).toHaveBeenNthCalledWith(1, { kind: 'cid', value: '702' })
    expect(lookup).toHaveBeenNthCalledWith(2, { kind: 'inchikey', value: ethanolRecord.ok ? ethanolRecord.value.compound.inchiKey.toLowerCase() : '' })
  })

  it('keeps a single name-query hit from being treated as a verified name alias when the names differ', async () => {
    const lookup = vi.fn().mockResolvedValue(ethanolRecord)
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('unverified alias check'), allowExternalResearch: true, pubchemLookup: lookup })
    const outcome = await sandbox.execute('molecule.create_from_pubchem', { queryKind: 'name', query: 'ethyl alcohol' }, ctx)
    expect(outcome.output).toMatchObject({ sourceRecordResolved: true, identityVerified: false, requestedNameAliasVerified: false })
    expect(outcome.output.identityVerificationBasis).toContain('名称返回单条记录')
  })

  it('checks localized names, same-record aliases and the proposed display name independently', async () => {
    if (!ethanolRecord.ok) throw Error('fixture')
    const lookup = vi.fn().mockResolvedValue(ethanolRecord)
    const sandbox = new NativeDraftSandbox({initialDocument:createSceneDocument('identity'),allowExternalResearch:true,pubchemLookup:lookup})
    const query = (query: string, name?: string) => sandbox.execute('molecule.create_from_pubchem',
      {queryKind:'name',query,...(name ? {name} : {})},ctx)
    expect((await query('乙醇')).output.identityVerified).toBe(true)
    expect((await query('酒精')).output.identityVerified).toBe(true)
    const wrong = await query('ethanol','甲醇')
    expect(wrong.output.identityVerified).toBe(false)
    expect(wrong.document!.structures[0]!.title).not.toBe('甲醇')
    lookup.mockResolvedValue({ok:true,value:{...ethanolRecord.value,
      compound:{...ethanolRecord.value.compound,matchedSynonym:'ethyl alcohol'}}})
    expect((await query('ethyl alcohol')).output.identityVerified).toBe(true)
    expect((await query('unrelated')).output.identityVerified).toBe(false)
  })

  it('rejects ambiguous source records and invalid input without draft mutation', async () => {
    const lookup = vi.fn().mockResolvedValue({ ok: false, code: 'ambiguous', message: '多个候选。' } satisfies PubChemLookupResponse)
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('ambiguous draft'), allowExternalResearch: true, pubchemLookup: lookup })
    await expect(sandbox.execute('molecule.create_from_pubchem', { queryKind: 'name', query: 'ambiguous' }, ctx)).rejects.toMatchObject({ code: 'ambiguous' })
    expect(buildNativeMolecule).not.toHaveBeenCalled()
    await expect(sandbox.execute('molecule.create_from_structure', { name: '乙醇', structure: 'CCO', format: 'smiles', unexpected: true }, ctx)).rejects.toMatchObject({ code: 'invalid-argument' })
    expect(sandbox.snapshot.document.structures).toHaveLength(0)
  })

  it('does not accept a fixed-source record that disagrees with an exact CID or InChIKey query', async () => {
    const lookup = vi.fn().mockResolvedValue(ethanolRecord)
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('identity check'), allowExternalResearch: true, pubchemLookup: lookup })
    await expect(sandbox.execute('molecule.create_from_pubchem', { queryKind: 'cid', query: '703' }, ctx)).rejects.toMatchObject({ code: 'unavailable' })
    await expect(sandbox.execute('molecule.create_from_pubchem', { queryKind: 'inchikey', query: 'AAAAAAAAAAAAAA-BBBBBBBBBB-C' }, ctx)).rejects.toMatchObject({ code: 'unavailable' })
    expect(buildNativeMolecule).not.toHaveBeenCalled()
    expect(sandbox.snapshot.document.structures).toHaveLength(0)
  })

  it('revalidates an edit, keeps stable object identity, and marks prior measurements for evidence invalidation', async () => {
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('structure edit') })
    const created = await sandbox.execute('molecule.create_from_structure', { name: '乙醇结构', structure: 'CCO', format: 'smiles', expectedFormula: 'C2H6O', slot: 'left' }, ctx)
    sandbox.commit({ document: created.document!, presentation: created.presentation! })
    const structureId = String(created.output.structureId)
    const measured = await sandbox.execute('measurement.angle', { structureId, points: ['C 1', 'C 2', 'O 3'] }, { ...ctx, nodeId: 'before-edit-measure' })
    sandbox.commit({ document: measured.document!, presentation: measured.presentation! })
    const before = sandbox.snapshot.document
    const validated = build()
    vi.mocked(editStructure).mockResolvedValue({
      validation: validated.validation,
      source_to_edited: [0, 1, 2],
    } satisfies StructureEditResult)

    const edited = await sandbox.execute('molecule.edit_structure', {
      structureRef: structureId, operations: [{ op: 'bond.set', atom_a: 1, atom_b: 2, order: 'single' }],
    }, { ...ctx, nodeId: 'edit-ethanol' })
    const next = edited.document!.structures.find(item => item.id === structureId)!
    expect(editStructure).toHaveBeenCalledExactlyOnceWith({ structure: before.structures[0]!.snapshot!.data, format: 'sdf' }, [{ op: 'bond.set', atom_a: 1, atom_b: 2, order: 'single' }], ctx.signal)
    expect(next.id).toBe(structureId)
    expect(next.revision).toBe(1)
    expect(next.sourceId).toContain('local-agent-edit:')
    expect(edited.output.staleMeasurementIds).toEqual([measured.output.measurementId])
    expect(edited.reviewItems[0]?.changes[0]).toMatchObject({ collection: 'structures', id: structureId, replaceExisting: true })
    expect(sandbox.snapshot.document).toBe(before)
  })
})
