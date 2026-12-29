import { describe, expect, it } from 'vitest'
import { CatalogEntitySchema, ContentPackManifestSchema } from './schema'
import { normalizeQuery, searchCatalog } from './search'

const source = { sourceDatabase: 'PubChem' as const, sourceRecordId: '702', sourceUrl: 'https://pubchem.ncbi.nlm.nih.gov/compound/702', sourceLicense: 'source-specific', sourceAttribution: 'PubChem CID 702', retrievedAt: '2026-09-08T00:00:00Z', sourceRevision: '702', rawSha256: 'a'.repeat(64), redistributable: true }
const entity = CatalogEntitySchema.parse({ schemaVersion: '1.0.0', id: 'mol-test', kind: 'molecule', nameZh: '乙醇', nameEn: 'Ethanol', formula: 'C2H6O', netCharge: 0, synonyms: [], topics: ['有机物结构'], elements: ['C', 'H', 'O'], structureType: 'small-molecule', structurePath: 'assets/test.sdf', structureFormat: 'sdf', sourceReferences: [source], coordinateProvenance: { kind: 'database-computed', method: 'source', toolVersion: 'source', parameters: {}, limitation: 'not an experimental truth' }, renderSupport: { level: 'supported', format: 'sdf', atomLimit: 150, reason: 'ok' }, teachingSupport: 'pending-review', review: { teacherReviewed: false, reviewer: null, reviewedAt: null, notes: 'pending', reviewVersion: 'unreviewed' }, molecularGraph: null, inchikey: null, inchi: null, canonicalSmiles: 'CCO', knownLimitations: [], offlineAvailable: true, sourceIds: { PubChem: '702' } })
const pack = ContentPackManifestSchema.parse({ schemaVersion: '1.0.0', packId: 'core-molecules', packVersion: '1', generatedAt: '2026-09-08T00:00:00Z', sourceReleases: { pubchem: 'x' }, entityIds: ['mol-test'], assetHashes: { 'entities.json': 'b'.repeat(64) }, minimumAppVersion: '3.0.0', licenseSummary: { PubChem: 'x' }, tier: 'core', totalBytes: 42 })

describe('authority catalog', () => {
  it('normalizes subscript formulas', () => expect(normalizeQuery('C₂H₆O')).toBe('c2h6o'))
  it('searches source IDs and applies teaching filter', () => {
    const records = [{ entity, pack }]
    expect(searchCatalog(records, '702', { kind: 'all', source: 'all', teaching: 'pending-review', offline: 'all', topic: 'all', category: 'all' })).toHaveLength(1)
    expect(searchCatalog(records, '702', { kind: 'all', source: 'all', teaching: 'reviewed-teachable', offline: 'all', topic: 'all', category: 'all' })).toHaveLength(0)
  })
  it('rejects unsupported biomolecule teaching state', () => {
    expect(CatalogEntitySchema.safeParse({ ...entity, kind: 'biomolecule', teachingSupport: 'pending-review' }).success).toBe(false)
  })
})
