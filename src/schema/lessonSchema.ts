import { z } from 'zod'
import { MolecularGraphSchema } from '../student/schema'

const vector3 = z.tuple([z.number(), z.number(), z.number()])

export const ChemicalEntitySchema = z.object({
  id: z.string().min(1),
  nameZh: z.string().min(1),
  nameEn: z.string().min(1),
  formula: z.string().min(1),
  structurePath: z.string().startsWith('/structures/'),
  format: z.enum(['xyz', 'sdf', 'pdb', 'cif']),
  sourceNote: z.string().min(1),
  reviewStatus: z.enum(['reviewed', 'pending']),
  sourceKind: z.enum(['builtin', 'user']).optional(),
  version: z.string().min(1).optional(),
  notes: z.string().optional(),
  teachingUse: z.string().optional(),
  molecularGraph: MolecularGraphSchema.optional(),
})

const LessonActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('show'), target: z.enum(['labels', 'angles', 'lonePairs', 'comparison']) }),
  z.object({ type: z.literal('hide'), target: z.enum(['labels', 'angles', 'lonePairs', 'comparison']) }),
  z.object({ type: z.literal('highlight'), atomIndices: z.array(z.number().int().nonnegative()).min(1), color: z.string() }),
  z.object({ type: z.literal('unhighlight'), atomIndices: z.array(z.number().int().nonnegative()).optional() }),
  z.object({ type: z.literal('camera'), rotation: vector3, zoom: z.number().positive(), durationMs: z.number().int().nonnegative() }),
  z.object({ type: z.literal('label'), text: z.string().min(1), atomIndex: z.number().int().nonnegative().optional() }),
  z.object({ type: z.literal('measurement'), measurement: z.enum(['angle', 'distance']), atomIndices: z.array(z.number().int().nonnegative()).min(2).max(3), value: z.string() }),
  z.object({ type: z.literal('modelStyle'), style: z.enum(['ball-stick', 'stick', 'space-fill']) }),
  z.object({ type: z.literal('opacity'), target: z.string().min(1), value: z.number().min(0).max(1) }),
  z.object({ type: z.literal('move'), target: z.string().min(1), vector: vector3, durationMs: z.number().int().nonnegative() }),
  z.object({ type: z.literal('rotate'), target: z.string().min(1), axis: vector3, degrees: z.number(), durationMs: z.number().int().nonnegative() }),
  z.object({ type: z.literal('wait'), durationMs: z.number().int().nonnegative() }),
])

export const LessonStepSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  narration: z.string().min(1),
  durationMs: z.number().int().min(500).max(60000),
  pauseOnEnter: z.boolean(),
  camera: z.object({ rotation: vector3, zoom: z.number().positive() }),
  modelState: z.object({
    style: z.enum(['ball-stick', 'stick', 'space-fill']),
    showLabels: z.boolean(),
    showAngles: z.boolean(),
    showLonePairs: z.boolean(),
    background: z.string(),
  }),
  actions: z.array(LessonActionSchema),
})

export const LessonTemplateSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.enum(['分子空间结构', '化学键与电子转移', '杂化轨道', '晶体结构', '有机物结构']),
  gradeChapter: z.string().min(1),
  knowledgePoints: z.array(z.string().min(1)).min(1),
  learningObjectives: z.array(z.string().min(1)).min(1),
  durationMinutes: z.number().positive(),
  entityIds: z.array(z.string().min(1)).min(1),
  steps: z.array(LessonStepSchema).min(2),
  version: z.string().min(1),
  boundaryNote: z.string().min(1),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  contentOrigin: z.enum(['builtin', 'user']).optional(),
})

export const ExportPresetSchema = z.object({
  aspectRatio: z.enum(['16:9', '4:3', '1:1']),
  width: z.number().int().min(320).max(4096),
  height: z.number().int().min(320).max(4096),
  background: z.enum(['white', 'black', 'transparent', 'custom']),
  customBackground: z.string().optional(),
  fps: z.union([z.literal(15), z.literal(24), z.literal(30)]),
  format: z.enum(['png', 'webm', 'gif']),
  includeText: z.boolean(),
  loop: z.boolean(),
}).superRefine((preset, context) => {
  if (preset.background === 'transparent' && preset.format !== 'png') {
    context.addIssue({ code: 'custom', path: ['background'], message: '透明背景仅支持 PNG' })
  }
  if (preset.format === 'gif' && (preset.width > 960 || preset.height > 540 || preset.fps > 15)) {
    context.addIssue({ code: 'custom', path: ['format'], message: 'GIF 限制为 960×540、15 fps，避免页面冻结' })
  }
})

export type ChemicalEntity = z.infer<typeof ChemicalEntitySchema>
export type LessonAction = z.infer<typeof LessonActionSchema>
export type LessonStep = z.infer<typeof LessonStepSchema>
export type LessonTemplate = z.infer<typeof LessonTemplateSchema>
export type ExportPreset = z.infer<typeof ExportPresetSchema>

export interface ValidationDiagnostic {
  templateId: string
  field: string
  message: string
}

export function validateTemplates(input: unknown[]): { templates: LessonTemplate[]; diagnostics: ValidationDiagnostic[] } {
  const templates: LessonTemplate[] = []
  const diagnostics: ValidationDiagnostic[] = []
  input.forEach((candidate, index) => {
    const result = LessonTemplateSchema.safeParse(candidate)
    if (result.success) {
      templates.push(result.data)
      return
    }
    const id = typeof candidate === 'object' && candidate !== null && 'id' in candidate
      ? String((candidate as { id: unknown }).id)
      : `第 ${index + 1} 个模板`
    result.error.issues.forEach((issue) => diagnostics.push({
      templateId: id,
      field: issue.path.join('.') || '(root)',
      message: issue.message,
    }))
  })
  return { templates, diagnostics }
}
