import { z } from 'zod'
import { MolecularGraphSchema } from '../student/schema'

export const CoordinateKindSchema = z.enum(['experimental', 'database-computed', 'locally-generated', 'teaching-idealized'])
export const SupportLevelSchema = z.enum(['supported', 'degraded', 'unsupported'])
export const TeachingSupportSchema = z.enum(['reviewed-teachable', 'reviewed-display-only', 'machine-validated', 'pending-review', 'out-of-scope'])
export const EntityKindSchema = z.enum(['molecule', 'ion', 'crystal', 'biomolecule'])

export const SourceReferenceSchema = z.object({
  sourceDatabase: z.enum(['PubChem', 'ChEBI', 'COD', 'RCSB PDB', 'local-reviewed']),
  sourceRecordId: z.string().min(1), sourceUrl: z.string().url(), sourceLicense: z.string().min(1),
  sourceAttribution: z.string().min(1), retrievedAt: z.string().datetime(), sourceRevision: z.string().min(1),
  rawSha256: z.string().regex(/^[0-9a-f]{64}$/), redistributable: z.boolean(),
})
export const CoordinateProvenanceSchema = z.object({
  kind: CoordinateKindSchema, method: z.string().min(1), toolVersion: z.string().min(1),
  parameters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])), limitation: z.string().min(1),
})
export const RenderSupportSchema = z.object({
  level: SupportLevelSchema, format: z.enum(['sdf', 'cif', 'mmcif', 'pdb', 'xyz']), atomLimit: z.number().int().positive(), reason: z.string().min(1),
})
export const ContentReviewSchema = z.object({
  teacherReviewed: z.boolean(), reviewer: z.string().nullable(), reviewedAt: z.string().datetime().nullable(), notes: z.string(), reviewVersion: z.string(),
})
export const CatalogEntitySchema = z.object({
  schemaVersion: z.literal('1.0.0'), id: z.string().min(2), kind: EntityKindSchema,
  nameZh: z.string(), nameEn: z.string().min(1), formula: z.string().min(1), netCharge: z.number().int(),
  synonyms: z.array(z.string()), topics: z.array(z.string()), elements: z.array(z.string()), structureType: z.string(),
  structurePath: z.string().min(1), structureFormat: z.enum(['sdf', 'cif', 'mmcif', 'pdb', 'xyz']),
  sourceReferences: z.array(SourceReferenceSchema).min(1), coordinateProvenance: CoordinateProvenanceSchema,
  renderSupport: RenderSupportSchema, teachingSupport: TeachingSupportSchema, review: ContentReviewSchema,
  molecularGraph: MolecularGraphSchema.nullable(), inchikey: z.string().nullable(), inchi: z.string().nullable(),
  canonicalSmiles: z.string().nullable(), knownLimitations: z.array(z.string()), offlineAvailable: z.boolean(),
  sourceIds: z.record(z.string(), z.string()),
  conceptKey: z.string().nullable().default(null), category: z.string().default('uncategorized'),
  identityNotes: z.string().default(''), nameZhStatus: z.enum(['verified', 'pending']).default('verified'),
}).superRefine((entity, context) => {
  if (entity.teachingSupport === 'reviewed-teachable' && (!entity.review.teacherReviewed || !entity.molecularGraph)) {
    context.addIssue({ code: 'custom', path: ['teachingSupport'], message: '可教学判定条目必须有教师审核和可靠 MolecularGraph' })
  }
  if (entity.kind === 'biomolecule' && entity.teachingSupport !== 'out-of-scope') {
    context.addIssue({ code: 'custom', path: ['teachingSupport'], message: 'PDB 生物大分子必须在判定范围外' })
  }
})
export const ContentPackManifestSchema = z.object({
  schemaVersion: z.literal('1.0.0'), packId: z.string(), packVersion: z.string(), generatedAt: z.string().datetime(),
  sourceReleases: z.record(z.string(), z.string()), entityIds: z.array(z.string()), assetHashes: z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/)),
    minimumAppVersion: z.string(), licenseSummary: z.record(z.string(), z.string()), tier: z.enum(['core', 'extension']),
    totalBytes: z.number().int().nonnegative(),
})
export const DisplayStylePresetSchema = z.object({
  schemaVersion: z.literal('1.0.0'), id: z.string(), version: z.string(), kind: EntityKindSchema,
  defaultRepresentation: z.enum(['ball-stick', 'stick', 'space-fill', 'crystal-cell', 'cartoon-ligand']),
  background: z.string(), outline: z.boolean(), bondRadius: z.number().positive(), thumbnailSize: z.tuple([z.number().int(), z.number().int()]),
})

export type CatalogEntity = z.infer<typeof CatalogEntitySchema>
export type ContentPackManifest = z.infer<typeof ContentPackManifestSchema>
export type TeachingSupport = z.infer<typeof TeachingSupportSchema>
export type DisplayStylePreset = z.infer<typeof DisplayStylePresetSchema>

export const DISPLAY_STYLE_PRESETS: Record<CatalogEntity['kind'], DisplayStylePreset> = {
  molecule: { schemaVersion: '1.0.0', id: 'molecule-cpk', version: '1.0.0', kind: 'molecule', defaultRepresentation: 'ball-stick', background: '#f3f7f5', outline: true, bondRadius: .14, thumbnailSize: [480, 320] },
  ion: { schemaVersion: '1.0.0', id: 'ion-cpk', version: '1.0.0', kind: 'ion', defaultRepresentation: 'ball-stick', background: '#f3f7f5', outline: true, bondRadius: .14, thumbnailSize: [480, 320] },
  crystal: { schemaVersion: '1.0.0', id: 'crystal-cell', version: '1.0.0', kind: 'crystal', defaultRepresentation: 'crystal-cell', background: '#f6f4ef', outline: true, bondRadius: .1, thumbnailSize: [480, 320] },
  biomolecule: { schemaVersion: '1.0.0', id: 'pdb-cartoon', version: '1.0.0', kind: 'biomolecule', defaultRepresentation: 'cartoon-ligand', background: '#f4f5f8', outline: false, bondRadius: .08, thumbnailSize: [480, 320] },
}
