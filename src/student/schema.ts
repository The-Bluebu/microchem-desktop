import { z } from 'zod'

export const RULE_VERSION = '3.0.0'
export const TASK_SCHEMA_VERSION = '1.0.0'
export const GRAPH_SCHEMA_VERSION = '1.0.0'

export const ElementSchema = z.enum(['H', 'C', 'N', 'O', 'F', 'P', 'S', 'Cl'])
export const BondOrderSchema = z.union([z.literal(1), z.literal(2), z.literal(3)])

export const MolecularAtomSchema = z.object({
  id: z.string().min(1),
  element: ElementSchema,
  x: z.number().finite(),
  y: z.number().finite(),
  lonePairs: z.number().int().min(0).max(6),
  formalCharge: z.number().int().min(-3).max(3),
})

export const MolecularBondSchema = z.object({
  id: z.string().min(1),
  atom1Id: z.string().min(1),
  atom2Id: z.string().min(1),
  order: BondOrderSchema,
})

export const MolecularGraphSchema = z.object({
  schemaVersion: z.literal(GRAPH_SCHEMA_VERSION),
  atoms: z.array(MolecularAtomSchema).max(100),
  bonds: z.array(MolecularBondSchema).max(200),
}).superRefine((graph, context) => {
  const atomIds = new Set(graph.atoms.map((atom) => atom.id))
  const bondIds = new Set<string>()
  const pairs = new Set<string>()
  graph.atoms.forEach((atom, index) => {
    if (graph.atoms.findIndex((item) => item.id === atom.id) !== index) {
      context.addIssue({ code: 'custom', path: ['atoms', index, 'id'], message: '原子 id 必须唯一' })
    }
  })
  graph.bonds.forEach((bond, index) => {
    if (bondIds.has(bond.id)) context.addIssue({ code: 'custom', path: ['bonds', index, 'id'], message: '化学键 id 必须唯一' })
    bondIds.add(bond.id)
    if (!atomIds.has(bond.atom1Id) || !atomIds.has(bond.atom2Id)) context.addIssue({ code: 'custom', path: ['bonds', index], message: '化学键引用了不存在的原子' })
    if (bond.atom1Id === bond.atom2Id) context.addIssue({ code: 'custom', path: ['bonds', index], message: '不允许原子与自身成键' })
    const pair = [bond.atom1Id, bond.atom2Id].sort().join('|')
    if (pairs.has(pair)) context.addIssue({ code: 'custom', path: ['bonds', index], message: '同一对原子只能有一条键，请改变键级' })
    pairs.add(pair)
  })
})

export const ValidationSeveritySchema = z.enum(['success', 'info', 'warning', 'error'])
export const VerdictSchema = z.enum(['invalid', 'valid-non-target', 'correct-exact', 'correct-equivalent', 'out-of-scope'])

export const ValidationResultSchema = z.object({
  ruleId: z.string().min(1),
  severity: ValidationSeveritySchema,
  atomIds: z.array(z.string()),
  bondIds: z.array(z.string()),
  studentMessage: z.string().min(1),
  teacherMessage: z.string().min(1),
  hints: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]).optional(),
})

export const RuleIdSchema = z.enum([
  'graph.integrity', 'valence.common', 'charge.formal', 'electrons.octet', 'lone-pairs.count',
  'vsepr.geometry', 'formula.match', 'graph.target', 'scope.supported',
])

export const TaskTargetSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  graph: MolecularGraphSchema,
  note: z.string().min(1),
})

export const StudentTaskSchema = z.object({
  schemaVersion: z.literal(TASK_SCHEMA_VERSION),
  taskVersion: z.string().min(1),
  ruleVersion: z.string().min(1),
  id: z.string().min(1),
  title: z.string().min(1),
  prompt: z.string().min(1),
  learningObjectives: z.array(z.string().min(1)).min(1),
  allowedElements: z.array(ElementSchema).min(1),
  targetFormula: z.string().min(1).nullable(),
  targetNetCharge: z.number().int().nullable(),
  maxAttempts: z.number().int().min(1).max(20),
  hintLimit: z.number().int().min(0).max(20),
  strictness: z.enum(['guided', 'standard', 'strict']),
  enabledRuleIds: z.array(RuleIdSchema).min(1),
  targets: z.array(TaskTargetSchema),
  initialGraph: MolecularGraphSchema.optional(),
  allowMultipleAnswers: z.boolean(),
  acceptedRelationship: z.enum(['exact', 'substructure', 'any-valid']),
  scope: z.enum(['supported', 'out-of-scope']),
  scopeNote: z.string().min(1),
  hints: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]),
  answerExplanation: z.string().min(1),
  typicalErrors: z.array(z.string().min(1)).min(1),
  reviewStatus: z.enum(['reviewed', 'pending']),
  contentOrigin: z.enum(['builtin', 'user']),
  sourceEntityId: z.string().optional(),
})

export const HintEventSchema = z.object({
  id: z.string().min(1),
  timestamp: z.string().datetime(),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  ruleId: z.string().min(1),
  message: z.string().min(1),
})

export const HistoryEntrySchema = z.object({
  id: z.string().min(1),
  timestamp: z.string().datetime(),
  label: z.string().min(1),
  graph: MolecularGraphSchema,
})

export const AttemptSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  id: z.string().min(1),
  taskId: z.string().min(1).nullable(),
  taskVersion: z.string().min(1).nullable(),
  ruleVersion: z.string().min(1),
  startedAt: z.string().datetime(),
  submittedAt: z.string().datetime().nullable(),
  graph: MolecularGraphSchema,
  history: z.array(HistoryEntrySchema),
  hintEvents: z.array(HintEventSchema),
  submissionCount: z.number().int().nonnegative(),
  verdict: VerdictSchema.nullable(),
  results: z.array(ValidationResultSchema),
  backendVerdict: VerdictSchema.nullable(),
  frontendBackendConflict: z.boolean(),
})

export const BuilderStateSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  graph: MolecularGraphSchema,
  selectedAtomIds: z.array(z.string()).max(2),
  selectedBondId: z.string().nullable(),
  rotationDegrees: z.number().finite(),
  pendingLayout: MolecularGraphSchema.nullable(),
})

export type ElementSymbol = z.infer<typeof ElementSchema>
export type BondOrder = z.infer<typeof BondOrderSchema>
export type MolecularAtom = z.infer<typeof MolecularAtomSchema>
export type MolecularBond = z.infer<typeof MolecularBondSchema>
export type MolecularGraph = z.infer<typeof MolecularGraphSchema>
export type ValidationSeverity = z.infer<typeof ValidationSeveritySchema>
export type ValidationResult = z.infer<typeof ValidationResultSchema>
export type RuleId = z.infer<typeof RuleIdSchema>
export type StudentTask = z.infer<typeof StudentTaskSchema>
export type HintEvent = z.infer<typeof HintEventSchema>
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>
export type Attempt = z.infer<typeof AttemptSchema>
export type BuilderState = z.infer<typeof BuilderStateSchema>
export type Verdict = z.infer<typeof VerdictSchema>

export const EMPTY_GRAPH: MolecularGraph = { schemaVersion: GRAPH_SCHEMA_VERSION, atoms: [], bonds: [] }
