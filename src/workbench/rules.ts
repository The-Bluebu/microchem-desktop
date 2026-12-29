import type { AssessmentRubric, OrganicGeometryScenario, PackingScenario, StructuredAnswer, UnitCellScenario, VseprScenario } from './schema'
import { effectiveCellCounts } from './cells'

export interface VseprInput { centralAtom: string; bondingDomains: number; lonePairs: number; multipleBondDomains?: number; netCharge?: number; unsupportedClass?: 'radical' | 'transition-metal' | 'multicenter' }
export interface VseprResult { supported: boolean; electronDomains: number; electronGeometry?: string; molecularGeometry?: string; idealAngle?: string; note: string }

const geometries: Record<number, { electron: string; angles: string; molecular: Record<number, string> }> = {
  2: { electron: '线形', angles: '180°', molecular: { 0: '线形' } },
  3: { electron: '平面三角形', angles: '120°', molecular: { 0: '平面三角形', 1: 'V 形' } },
  4: { electron: '四面体', angles: '109.5°', molecular: { 0: '正四面体', 1: '三角锥', 2: 'V 形' } },
  5: { electron: '三角双锥', angles: '90°、120°、180°', molecular: { 0: '三角双锥', 1: '变形四面体（跷跷板形）', 2: 'T 形', 3: '线形' } },
  6: { electron: '八面体', angles: '90°、180°', molecular: { 0: '八面体', 1: '四方锥', 2: '平面正方形' } },
}

export function deriveVsepr(input: VseprInput): VseprResult {
  const electronDomains = input.bondingDomains + input.lonePairs
  if (input.bondingDomains < 2 || input.lonePairs < 0 || input.multipleBondDomains && input.multipleBondDomains > input.bondingDomains || input.unsupportedClass || !geometries[electronDomains] || !geometries[electronDomains].molecular[input.lonePairs]) {
    return { supported: false, electronDomains, note: '超出当前推演范围：仅支持明确列出的主族中心原子、2—6 个电子域及常见孤电子对组合。' }
  }
  const model = geometries[electronDomains]
  return { supported: true, electronDomains, electronGeometry: model.electron, molecularGeometry: model.molecular[input.lonePairs], idealAngle: model.angles, note: `${input.multipleBondDomains ? '多键按一个电子域计；其排斥差异仅作定性提示。' : ''} VSEPR 是高中教学模型。`.trim() }
}

export function resultantMagnitude(vectors: Array<[number, number, number]>): number {
  const sum = vectors.reduce((total, vector) => [total[0] + vector[0], total[1] + vector[1], total[2] + vector[2]] as [number, number, number], [0, 0, 0] as [number, number, number])
  return Math.sqrt(sum[0] ** 2 + sum[1] ** 2 + sum[2] ** 2)
}
export function dipoleConclusion(vectors: Array<[number, number, number]>, tolerance = 1e-6): 'cancels' | 'nonzero' { return resultantMagnitude(vectors) <= tolerance ? 'cancels' : 'nonzero' }

export const unitCellContribution = (displayed: number, sharedBy: number): number => displayed / sharedBy
export function unitCellCounts(scenario: UnitCellScenario): Record<string, number> {
  return scenario.particles?.length ? effectiveCellCounts(scenario) : scenario.sites.reduce<Record<string, number>>((counts, site) => { counts[site.element] = (counts[site.element] ?? 0) + unitCellContribution(site.displayed, site.sharedBy); return counts }, {})
}

export type AssessmentVerdict = 'correct' | 'partial' | 'incorrect' | 'out-of-scope'
export interface AssessmentResult { verdict: AssessmentVerdict; score: number; errorCategory: AssessmentRubric['errorCategory']; misconceptionId: string; feedback: string }
const normalizedValues = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : value === undefined ? [] : [value]).map((item) => item.trim().toLowerCase()).filter(Boolean)
export function assessStructuredAnswer(rubric: AssessmentRubric, answer: StructuredAnswer): AssessmentResult {
  let earned = 0; let possible = 0; let outOfScope = false
  for (const rule of rubric.fieldRules) {
    possible += 1
    const values = normalizedValues(answer[rule.fieldId]); const correct = [...rule.correctValues, ...rule.equivalentValues].map((item) => item.toLowerCase())
    if (values.some((value) => ['out-of-scope', '超出范围'].includes(value))) outOfScope = true
    else if (values.length && values.every((value) => correct.includes(value)) && rule.correctValues.every((value) => values.includes(value.toLowerCase()) || rule.equivalentValues.some((equivalent) => equivalent.toLowerCase() === values[0]))) earned += 1
    else if (values.some((value) => rule.partialValues.map((item) => item.toLowerCase()).includes(value)) || values.some((value) => correct.includes(value))) earned += .5
  }
  const score = possible ? earned / possible : 0
  const verdict: AssessmentVerdict = outOfScope ? 'out-of-scope' : score === 1 ? 'correct' : score > 0 ? 'partial' : 'incorrect'
  const feedback = verdict === 'correct' ? rubric.feedback.correct : verdict === 'partial' ? rubric.feedback.partial : verdict === 'out-of-scope' ? rubric.feedback.outOfScope : rubric.feedback.incorrect
  return { verdict, score, errorCategory: rubric.errorCategory, misconceptionId: rubric.misconceptionId, feedback }
}

export const packingFacts: Record<PackingScenario['packing'], Pick<PackingScenario, 'sequence' | 'coordinationNumber' | 'packingFraction' | 'closePacked'>> = {
  SC: { sequence: ['A', 'A'], coordinationNumber: 6, packingFraction: Math.PI / 6, closePacked: false },
  BCC: { sequence: ['A', 'B'], coordinationNumber: 8, packingFraction: Math.sqrt(3) * Math.PI / 8, closePacked: false },
  FCC: { sequence: ['A', 'B', 'C'], coordinationNumber: 12, packingFraction: Math.PI / (3 * Math.sqrt(2)), closePacked: true },
  HCP: { sequence: ['A', 'B', 'A'], coordinationNumber: 12, packingFraction: Math.PI / (3 * Math.sqrt(2)), closePacked: true },
}

export type OrganicConclusion = 'guaranteed-planar' | 'guaranteed-collinear' | 'rotatable-not-guaranteed' | 'locked' | 'unknown'
export function analyzeOrganicSelection(scenario: OrganicGeometryScenario, atomIds: string[], bondId?: string): OrganicConclusion {
  if (bondId && scenario.lockedBonds.includes(bondId)) return 'locked'
  if (bondId && scenario.rotatableBonds.includes(bondId)) return 'rotatable-not-guaranteed'
  const lines = scenario.structure?.collinearGroups ?? [scenario.guaranteedCollinear]
  const planes = scenario.structure?.planarGroups ?? [scenario.guaranteedPlanar]
  if (atomIds.length >= 3 && lines.some(group => atomIds.every(atom => group.includes(atom)))) return 'guaranteed-collinear'
  if (atomIds.length >= 3 && planes.some(group => atomIds.every(atom => group.includes(atom)))) return 'guaranteed-planar'
  return 'unknown'
}

export function cloneBuiltinAsDraft<T extends { id: string; version: string; contentOrigin: string; reviewStatus: string; reviewer: unknown; reviewedAt: unknown }>(lesson: T): T {
  const copy = structuredClone(lesson)
  return { ...copy, id: `${lesson.id}-draft-${Date.now()}`, version: `${lesson.version}-draft.1`, contentOrigin: 'teacher-draft', reviewStatus: 'pending-review', reviewer: null, reviewedAt: null }
}

export const scenarioToVseprInput = (scenario: VseprScenario): VseprInput => ({ centralAtom: scenario.centralAtom, bondingDomains: scenario.bondingDomains, lonePairs: scenario.lonePairs, multipleBondDomains: scenario.multipleBondDomains, netCharge: scenario.netCharge })
