import { z } from 'zod'

export const WORKBENCH_SCHEMA_VERSION = '5.0.0' as const
const id = z.string().min(1).max(120).regex(/^[a-z0-9][a-z0-9:_-]*$/i)
const vector3 = z.tuple([z.number(), z.number(), z.number()])

export const WorkbenchModuleSchema = z.enum(['molecular-geometry', 'unit-cell', 'crystal-packing', 'organic-geometry', 'structure-property'])
export const CourseStatusSchema = z.enum(['complete-course', 'exploration-only', 'pending-review', 'out-of-scope'])
export const RendererIdSchema = z.enum(['vsepr-3d', 'unit-cell-3d', 'packing-3d', 'organic-3d', 'water-property', 'ionic-molecular-property'])

export const ModelActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('setVisibility'), target: id, visible: z.boolean() }).strict(),
  z.object({ type: z.literal('highlightAtoms'), atomIds: z.array(id).min(1), style: z.enum(['current', 'evidence', 'warning']).default('current') }).strict(),
  z.object({ type: z.literal('highlightBonds'), bondIds: z.array(id).min(1), style: z.enum(['current', 'evidence', 'warning']).default('current') }).strict(),
  z.object({ type: z.literal('showLonePairs'), atomId: id, count: z.number().int().min(0).max(6) }).strict(),
  z.object({ type: z.literal('showElectronDomains'), count: z.number().int().min(2).max(6), geometry: z.enum(['linear', 'trigonal-planar', 'tetrahedral', 'trigonal-bipyramidal', 'octahedral']) }).strict(),
  z.object({ type: z.literal('showDipoleVectors'), vectors: z.array(vector3).min(1).max(12), showResultant: z.boolean() }).strict(),
  z.object({ type: z.literal('replicateCell'), dimensions: z.tuple([z.number().int().min(1).max(3), z.number().int().min(1).max(3), z.number().int().min(1).max(3)]) }).strict(),
  z.object({ type: z.literal('isolateCell'), isolated: z.boolean() }).strict(),
  z.object({ type: z.literal('showCoordination'), siteId: id, coordinationNumber: z.number().int().min(1).max(16) }).strict(),
  z.object({ type: z.literal('addPackingLayer'), layer: z.enum(['A', 'B', 'C']), index: z.number().int().min(0).max(8) }).strict(),
  z.object({ type: z.literal('rotateBond'), bondId: id, degrees: z.number().min(-180).max(180), locked: z.boolean() }).strict(),
  z.object({ type: z.literal('markPlanarAtoms'), atomIds: z.array(id).min(3), certainty: z.enum(['guaranteed', 'current-only', 'unknown']) }).strict(),
  z.object({ type: z.literal('markCollinearAtoms'), atomIds: z.array(id).min(3), certainty: z.enum(['guaranteed', 'current-only', 'unknown']) }).strict(),
  z.object({ type: z.literal('setCamera'), view: z.enum(['perspective', 'orthographic', 'top', 'side', 'front']), rotation: vector3.optional(), zoom: z.number().positive().max(8).optional() }).strict(),
])

export const CausalNodeSchema = z.object({ id, claim: z.string().min(1), evidence: z.string().min(1), scope: z.string().min(1), linkedModelSelection: z.array(id).default([]) })
export const CausalEdgeSchema = z.object({ id, from: id, to: id, relation: z.enum(['causes', 'supports', 'limits', 'contrasts']), label: z.string().min(1) })
export const CausalGraphSchema = z.object({ nodes: z.array(CausalNodeSchema), edges: z.array(CausalEdgeSchema) }).superRefine((graph, context) => {
  const ids = new Set(graph.nodes.map((node) => node.id))
  graph.edges.forEach((edge, index) => { if (!ids.has(edge.from) || !ids.has(edge.to)) context.addIssue({ code: 'custom', path: ['edges', index], message: '因果边引用了不存在的节点' }) })
  const children = new Map<string, string[]>(); graph.edges.forEach((edge) => children.set(edge.from, [...(children.get(edge.from) ?? []), edge.to]))
  const visiting = new Set<string>(); const visited = new Set<string>()
  const visit = (nodeId: string): boolean => { if (visiting.has(nodeId)) return false; if (visited.has(nodeId)) return true; visiting.add(nodeId); if ((children.get(nodeId) ?? []).some((child) => !visit(child))) return false; visiting.delete(nodeId); visited.add(nodeId); return true }
  if ([...ids].some((nodeId) => !visit(nodeId))) context.addIssue({ code: 'custom', path: ['edges'], message: '因果图必须是有向无环图' })
})

export const ErrorCategorySchema = z.enum(['observation', 'model-selection', 'rule-application', 'conclusion'])
export const AnswerFieldSchema = z.object({ id, label: z.string().min(1), type: z.enum(['single', 'multi', 'number', 'boolean', 'evidence-node']), options: z.array(z.object({ value: z.string().min(1), label: z.string().min(1) })).default([]), required: z.boolean().default(true) }).strict()
export const FieldRuleSchema = z.object({ fieldId: id, correctValues: z.array(z.string().min(1)).min(1), equivalentValues: z.array(z.string().min(1)).default([]), partialValues: z.array(z.string().min(1)).default([]) }).strict()
export const AssessmentRubricSchema = z.object({
  version: z.string().min(1), fields: z.array(AnswerFieldSchema).min(1), fieldRules: z.array(FieldRuleSchema).min(1), errorCategory: ErrorCategorySchema, misconceptionId: id,
  feedback: z.object({ correct: z.string().min(1), partial: z.string().min(1), incorrect: z.string().min(1), outOfScope: z.string().min(1) }),
  hints: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]), answerSummary: z.string().min(1),
}).strict().superRefine((rubric, context) => { const fields = new Set(rubric.fields.map((field) => field.id)); rubric.fieldRules.forEach((rule, index) => { if (!fields.has(rule.fieldId)) context.addIssue({ code: 'custom', path: ['fieldRules', index, 'fieldId'], message: '判定规则引用了不存在的结构化字段' }) }) })

export const MisconceptionRuleSchema = z.object({ id, version: z.string().min(1), trigger: z.string().min(1), studentExplanation: z.string().min(1), teacherExplanation: z.string().min(1), hints: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]), reviewScenarioId: id, errorCategory: ErrorCategorySchema }).strict()
export const ReasoningStepSchema = z.object({
  id, title: z.string().min(1), teacherPrompt: z.string().min(1), studentPrompt: z.string().min(1), claim: z.string().min(1), evidence: z.string().min(1), reasoning: z.string().min(1), conclusion: z.string().min(1),
  modelActions: z.array(ModelActionSchema), revealNodes: z.array(id), pausePoint: z.boolean(), expectedObservation: z.string().min(1), misconceptionFeedback: z.array(z.string().min(1)).min(1), assessmentRubric: AssessmentRubricSchema,
  timing: z.object({ lectureMs: z.number().int().min(1000).max(120_000), discussionMs: z.number().int().min(0).max(120_000), revealMs: z.number().int().min(500).max(120_000) }).strict(),
}).strict()

const scenarioMeta = { schemaVersion: z.literal(WORKBENCH_SCHEMA_VERSION), id, title: z.string().min(1), version: z.string().min(1), rendererId: RendererIdSchema, courseStatus: CourseStatusSchema, lessonId: id.nullable(), assessmentId: id.nullable(), sourceNotes: z.array(z.string().min(1)).min(1), boundaryNotes: z.array(z.string().min(1)).min(1), reviewStatus: z.enum(['reviewed', 'pending-review']) }
export const VseprScenarioSchema = z.object({ ...scenarioMeta, type: z.literal('vsepr'), formula: z.string().min(1), centralAtom: z.string().min(1), valenceElectrons: z.number().int().positive(), bondingDomains: z.number().int().min(2).max(6), lonePairs: z.number().int().min(0).max(4), multipleBondDomains: z.number().int().min(0).max(3), netCharge: z.number().int().min(-4).max(4), electronGeometry: z.string().min(1), molecularGeometry: z.string().min(1), idealAngle: z.string().min(1), polar: z.boolean(), atomIds: z.array(id).min(2), bondIds: z.array(id).min(1), structureRef: z.string().min(1) }).strict()
export const CellParticleSchema = z.object({ id, element: z.string().min(1), fractional: vector3, position: z.enum(['corner', 'edge', 'face', 'body', 'internal']), sharedBy: z.number().int().min(1).max(8), contribution: z.number().positive().max(1) }).strict()
export const CellSiteGroupSchema = z.object({ id, element: z.string().min(1), position: z.enum(['corner', 'edge', 'face', 'body', 'internal']), displayed: z.number().int().nonnegative(), sharedBy: z.number().int().min(1).max(8) }).strict()
export const CellBasisSiteSchema = z.object({ id, element: z.string().min(1), fractional: vector3 }).strict()
export const UnitCellScenarioSchema = z.object({ ...scenarioMeta, type: z.literal('unit-cell'), lattice: z.enum(['SC', 'BCC', 'FCC', 'CsCl', 'NaCl', 'diamond', 'CaF2', 'ZnS']), formula: z.string().min(1), coordinationNumbers: z.record(z.string(), z.number().int().min(1).max(16)), sites: z.array(CellSiteGroupSchema).min(1), particles: z.array(CellParticleSchema).min(1), periodicBasis: z.array(CellBasisSiteSchema).min(1), latticeParameters: z.string().min(1), modelKind: z.enum(['deterministic-teaching', 'database-coordinate']), structureSourceVersion: z.string().min(1) }).strict().superRefine((scenario, context) => {
  scenario.sites.forEach((site, index) => { const actual = scenario.particles.filter((particle) => particle.element === site.element && particle.position === site.position).length; if (actual !== site.displayed) context.addIssue({ code: 'custom', path: ['sites', index, 'displayed'], message: `位点表 ${site.displayed} 与三维粒子集合 ${actual} 不一致` }) })
  scenario.particles.forEach((particle, index) => { if (Math.abs(particle.contribution - 1 / particle.sharedBy) > 1e-9) context.addIssue({ code: 'custom', path: ['particles', index, 'contribution'], message: '粒子贡献必须等于 1/sharedBy' }) })
})
export const PackingScenarioSchema = z.object({ ...scenarioMeta, type: z.literal('packing'), packing: z.enum(['SC', 'BCC', 'FCC', 'HCP']), sequence: z.array(z.enum(['A', 'B', 'C'])).min(2), coordinationNumber: z.number().int().positive(), packingFraction: z.number().positive().max(1), closePacked: z.boolean() }).strict()
export const OrganicAtomSchema = z.object({ id, element: z.enum(['C', 'H']), position: vector3, role: z.enum(['ring', 'backbone', 'hydrogen', 'methyl-carbon', 'methyl-hydrogen']) }).strict()
export const OrganicBondSchema = z.object({ id, from: id, to: id, order: z.union([z.literal(1), z.literal(2), z.literal(3)]), aromatic: z.boolean(), rotatable: z.boolean() }).strict()
export const OrganicStructureSchema = z.object({
  version: z.literal('feedback-1'), atomData: z.array(OrganicAtomSchema).min(2), bondData: z.array(OrganicBondSchema).min(1),
  planarGroups: z.array(z.array(id).min(3)), collinearGroups: z.array(z.array(id).min(3)),
  coordinateSource: z.string().min(1), teachingNote: z.string().min(1),
  stereoAlternative: z.array(z.object({ id, position: vector3 }).strict()).optional(),
}).strict().superRefine((model, ctx) => {
  const ids = new Set(model.atomData.map(a => a.id)); const bonds = new Set(model.bondData.map(b => b.id)); const pairs = new Set<string>()
  if (ids.size !== model.atomData.length || bonds.size !== model.bondData.length) ctx.addIssue({ code: 'custom', message: '原子/键 ID 必须唯一' })
  model.bondData.forEach((b, i) => {
    const pair = [b.from, b.to].sort().join(':')
    if (!ids.has(b.from) || !ids.has(b.to) || b.from === b.to || pairs.has(pair)) ctx.addIssue({ code: 'custom', path: ['bondData', i], message: '键端点缺失、自键或重复连接' })
    pairs.add(pair)
    if (b.rotatable && (b.order !== 1 || b.aromatic)) ctx.addIssue({ code: 'custom', path: ['bondData', i], message: '多键或芳香键不可自由旋转' })
  })
  ;[...model.planarGroups, ...model.collinearGroups].forEach(group => { if (group.some(a => !ids.has(a))) ctx.addIssue({ code: 'custom', message: '几何约束引用不存在的原子' }) })
  if (model.stereoAlternative && (model.stereoAlternative.length !== ids.size || new Set(model.stereoAlternative.map(a => a.id)).size !== ids.size || model.stereoAlternative.some(a => !ids.has(a.id)))) ctx.addIssue({ code: 'custom', path: ['stereoAlternative'], message: '异构体坐标必须覆盖同一原子集合' })
})
export const OrganicGeometryScenarioSchema = z.object({ ...scenarioMeta, type: z.literal('organic-geometry'), formula: z.string().min(1), structureName: z.string().min(1), atoms: z.array(id).min(2), bonds: z.array(id).min(1), guaranteedPlanar: z.array(id), guaranteedCollinear: z.array(id), rotatableBonds: z.array(id), lockedBonds: z.array(id), ruleResult: z.enum(['guaranteed', 'current-only', 'not-guaranteed', 'unknown']), structureRef: z.string().min(1), structure: OrganicStructureSchema }).strict().superRefine((scene, ctx) => {
  const atoms = scene.structure.atomData.map(a => a.id); const bonds = scene.structure.bondData.map(b => b.id)
  if (JSON.stringify(scene.atoms) !== JSON.stringify(atoms) || JSON.stringify(scene.bonds) !== JSON.stringify(bonds)) ctx.addIssue({ code: 'custom', message: '选择 ID 列表必须来自同一结构' })
  if (JSON.stringify(scene.rotatableBonds) !== JSON.stringify(scene.structure.bondData.filter(b => b.rotatable).map(b => b.id))) ctx.addIssue({ code: 'custom', message: '可旋转键列表与拓扑不一致' })
  if (scene.lockedBonds.some(b => !bonds.includes(b)) || scene.guaranteedPlanar.some(a => !atoms.includes(a)) || scene.guaranteedCollinear.some(a => !atoms.includes(a))) ctx.addIssue({ code: 'custom', message: '规则引用必须存在' })
})
export const StructurePropertyScenarioSchema = z.object({ ...scenarioMeta, type: z.literal('structure-property'), comparisonConditions: z.array(z.string().min(1)).min(1), graph: CausalGraphSchema, atomIds: z.array(id), bondIds: z.array(id) }).strict()
export const TeachingScenarioSchema = z.discriminatedUnion('type', [VseprScenarioSchema, UnitCellScenarioSchema, PackingScenarioSchema, OrganicGeometryScenarioSchema, StructurePropertyScenarioSchema])

export const TransferQuestionSchema = z.object({ id, prompt: z.string().min(1), targetScenarioId: id, targetParameter: z.string().min(1), assessmentRubric: AssessmentRubricSchema }).strict()
export const ReasoningLessonSchema = z.object({
  schemaVersion: z.literal(WORKBENCH_SCHEMA_VERSION), id, version: z.string().min(1), title: z.string().min(1), module: WorkbenchModuleSchema, scenarioId: id, rendererId: RendererIdSchema, assessmentId: id,
  gradeChapter: z.string().min(1), learningObjectives: z.array(z.string().min(1)).min(1), prerequisites: z.array(z.string()), misconceptions: z.array(MisconceptionRuleSchema).min(1), stepIds: z.array(id).min(2), steps: z.array(ReasoningStepSchema).min(2), transferQuestions: z.array(TransferQuestionSchema).min(1),
  reviewStatus: z.enum(['reviewed', 'pending-review']), reviewer: z.string().nullable(), reviewedAt: z.string().datetime().nullable(), reviewedVersion: z.string().nullable(), contentOrigin: z.enum(['builtin', 'teacher-draft']), sourceNotes: z.array(z.string().min(1)).min(1), boundaryNotes: z.array(z.string().min(1)).min(1), causalGraph: CausalGraphSchema,
}).strict().superRefine((lesson, context) => {
  const stepIds = new Set(lesson.steps.map((step) => step.id)); lesson.stepIds.forEach((stepId, index) => { if (!stepIds.has(stepId)) context.addIssue({ code: 'custom', path: ['stepIds', index], message: '步骤引用不存在' }) })
  const nodeIds = new Set(lesson.causalGraph.nodes.map((node) => node.id)); lesson.steps.forEach((step, index) => step.revealNodes.forEach((nodeId) => { if (!nodeIds.has(nodeId)) context.addIssue({ code: 'custom', path: ['steps', index, 'revealNodes'], message: '揭示节点不存在' }) }))
  if (lesson.reviewStatus === 'reviewed' && (!lesson.reviewer?.trim() || !lesson.reviewedAt || !lesson.reviewedVersion?.trim())) context.addIssue({ code: 'custom', path: ['reviewStatus'], message: '已审核课程必须记录真实审核人、时间和审核版本' })
  if (lesson.contentOrigin === 'teacher-draft' && lesson.reviewStatus === 'reviewed') context.addIssue({ code: 'custom', path: ['reviewStatus'], message: '本地教师草稿不能直接标记为平台已审核' })
  if (lesson.contentOrigin === 'builtin' && lesson.version.includes('draft')) context.addIssue({ code: 'custom', path: ['version'], message: '内置课版本不能标记为草稿' })
})
export const TeachingScenarioBindingSchema = z.object({ schemaVersion: z.literal(WORKBENCH_SCHEMA_VERSION), moduleId: WorkbenchModuleSchema, scenarioId: id, lessonId: id.nullable(), rendererId: RendererIdSchema, assessmentId: id.nullable(), courseStatus: CourseStatusSchema }).strict()

export type WorkbenchModule = z.infer<typeof WorkbenchModuleSchema>
export type ModelAction = z.infer<typeof ModelActionSchema>
export type AssessmentRubric = z.infer<typeof AssessmentRubricSchema>
export type StructuredAnswer = Record<string, string | string[]>
export type ReasoningStep = z.infer<typeof ReasoningStepSchema>
export type ReasoningLesson = z.infer<typeof ReasoningLessonSchema>
export type TeachingScenario = z.infer<typeof TeachingScenarioSchema>
export type VseprScenario = z.infer<typeof VseprScenarioSchema>
export type UnitCellScenario = z.infer<typeof UnitCellScenarioSchema>
export type PackingScenario = z.infer<typeof PackingScenarioSchema>
export type OrganicGeometryScenario = z.infer<typeof OrganicGeometryScenarioSchema>
export type OrganicStructure = z.infer<typeof OrganicStructureSchema>
export type StructurePropertyScenario = z.infer<typeof StructurePropertyScenarioSchema>
export type TeachingScenarioBinding = z.infer<typeof TeachingScenarioBindingSchema>

export interface SchemaDiagnostic { field: string; message: string }
export function parseReasoningLesson(input: unknown): { lesson?: ReasoningLesson; diagnostics: SchemaDiagnostic[] } {
  const result = ReasoningLessonSchema.safeParse(input)
  return result.success ? { lesson: result.data, diagnostics: [] } : { diagnostics: result.error.issues.map((issue) => ({ field: issue.path.join('.') || '(root)', message: issue.message })) }
}
