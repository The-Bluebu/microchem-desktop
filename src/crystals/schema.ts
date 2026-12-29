import { z } from 'zod'

export const Vec3Schema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()])
const SiteSchema = z.object({ id: z.string(), sourceSiteId: z.string().optional(), element: z.string(), fractional: Vec3Schema, occupancy: z.number().positive().max(1.00001), disorderGroup: z.string().nullable() })
export const CrystalStructureSchema = z.object({
  schemaVersion: z.literal('1.0.0'), id: z.string(), conceptId: z.string(), nameZh: z.string(), nameEn: z.string(), formula: z.string(), aliases: z.array(z.string()), sourceNumbers: z.array(z.number().int()), category: z.string(), phase: z.string(), hydrate: z.string(), prototype: z.string(), crystalSystem: z.string(),
  cell: z.object({ convention: z.enum(['primitive', 'conventional', 'source-setting']), setting: z.string(), origin: z.string(), a: z.number().positive(), b: z.number().positive(), c: z.number().positive(), alpha: z.number().positive().lt(180), beta: z.number().positive().lt(180), gamma: z.number().positive().lt(180), unit: z.enum(['angstrom', 'normalized']), matrix: z.tuple([Vec3Schema, Vec3Schema, Vec3Schema]), volume: z.number().positive(), spaceGroupNumber: z.number().int().min(1).max(230), spaceGroup: z.string(), symmetryOperations: z.array(z.string()) }),
  asymmetricUnit: z.array(SiteSchema), basis: z.array(SiteSchema).min(1), counts: z.record(z.string(), z.number().nonnegative()), originalComposition: z.string().nullable(), z: z.number().nullable(), connections: z.array(z.unknown()).max(0), sourceKind: z.enum(['experimental', 'computed', 'ideal']), validation: z.enum(['validated', 'limited', 'ideal']), limits: z.array(z.string()),
  capabilities: z.object({ view: z.boolean(), supercell: z.boolean(), selection: z.boolean(), exportPng: z.boolean(), bonds: z.literal(false), hydrogenBonds: z.literal(false), coordination: z.literal(false), molecularGroups: z.literal(false), atomLimit: z.number().int().positive().max(4000) }),
  conditions: z.object({ temperatureK: z.number().nullable(), cellTemperatureK: z.number().nullable(), pressureKPa: z.number().nullable() }),
  source: z.object({ database: z.literal('COD'), recordId: z.string(), url: z.string().url(), license: z.string(), revision: z.string().nullable(), rawSha256: z.string().regex(/^[a-f0-9]{64}$/), inputSha256: z.string().regex(/^[a-f0-9]{64}$/), normalizedCifSha256: z.string().regex(/^[a-f0-9]{64}$/), authors: z.array(z.string()), title: z.string(), doi: z.string().nullable(), year: z.string().nullable(), reportedZ: z.number().nullable().optional() }).nullable(),
}).superRefine((s, ctx) => {
  const m = s.cell.matrix
  const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  if (det <= 0 || Math.abs(det / s.cell.volume - 1) > 1e-5) ctx.addIssue({ code: 'custom', message: '晶格矩阵与体积不一致', path: ['cell'] })
  const columns=[0,1,2].map(i=>[m[0][i]!,m[1][i]!,m[2][i]!])
  const lengths=columns.map(v=>Math.hypot(...v))
  const expectedLengths=[s.cell.a,s.cell.b,s.cell.c]
  const angles=[[1,2],[0,2],[0,1]].map(([i,j])=>Math.acos(Math.max(-1,Math.min(1,columns[i!]!.reduce((sum,x,k)=>sum+x*columns[j!]![k]!,0)/(lengths[i!]!*lengths[j!]!))))*180/Math.PI)
  if(lengths.some((v,i)=>Math.abs(v/expectedLengths[i]!-1)>1e-5)||angles.some((v,i)=>Math.abs(v-[s.cell.alpha,s.cell.beta,s.cell.gamma][i]!)>1e-4))ctx.addIssue({code:'custom',message:'晶格矩阵与长度/夹角不一致',path:['cell']})
  if (new Set(s.basis.map(p => p.id)).size !== s.basis.length || s.basis.some(p => p.fractional.some(x => x < 0 || x >= 1))) ctx.addIssue({ code: 'custom', message: 'basis 必须具有唯一 ID，且在半开晶胞 [0,1) 内', path: ['basis'] })
  if (s.sourceKind !== 'ideal' && !s.source) ctx.addIssue({ code: 'custom', message: '真实材料必须具有来源记录', path: ['source'] })
})
export const CrystalCandidateSchema = z.object({ conceptId: z.string(), sourceNumbers: z.array(z.number()), nameZh: z.string(), nameEn: z.string(), formula: z.string(), phase: z.string(), category: z.string(), aliases: z.array(z.string()), hydrate: z.string(), status: z.enum(['pending', 'validated', 'limited', 'ideal']), action: z.enum(['pending', 'reuse', 'correct', 'add']), reason: z.string(), structureId: z.string().nullable(), assetPath: z.string().nullable(), assetSha256: z.string().optional(), legacyIds: z.array(z.string()), crystalSystem: z.string(), prototype: z.string() })
export type CrystalStructure = z.infer<typeof CrystalStructureSchema>
export type CrystalCandidate = z.infer<typeof CrystalCandidateSchema>
export type Vec3 = z.infer<typeof Vec3Schema>
export type CrystalSite = CrystalStructure['basis'][number]
