import { VerdictSchema, ValidationResultSchema, type MolecularGraph, type StudentTask, type ValidationResult, type Verdict } from './schema'
import { apiRequest } from '../chemistry/http'

export interface BackendStudentValidation { apiVersion: string; ruleVersion: string; verdict: Verdict; canonicalSmiles: string | null; results: ValidationResult[] }

export async function validateStudentSubmission(graph: MolecularGraph, task: StudentTask | null): Promise<BackendStudentValidation> {
  const payload = await apiRequest<Record<string, unknown>>('/api/student/validate', { method: 'POST', body: JSON.stringify({ graph, task: task ? { id: task.id, ruleVersion: task.ruleVersion, scope: task.scope, targetFormula: task.targetFormula, targetNetCharge: task.targetNetCharge, targets: task.targets.map((target) => target.graph) } : null }) })
  return { apiVersion: String(payload.apiVersion ?? '3.0'), ruleVersion: String(payload.ruleVersion ?? '3.0.0'), verdict: VerdictSchema.parse(payload.verdict), canonicalSmiles: typeof payload.canonicalSmiles === 'string' ? payload.canonicalSmiles : null, results: Array.isArray(payload.results) ? payload.results.map((item) => ValidationResultSchema.parse(item)) : [] }
}

export function recordValidationConflict(frontend: Verdict, backend: Verdict, taskId: string | null): void {
  if (frontend === backend || (frontend === 'correct-equivalent' && backend === 'correct-exact')) return
  try {
    const key = 'microchem:validation-conflicts:v3'
    const current = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown[]
    current.push({ timestamp: new Date().toISOString(), taskId, ruleVersion: '3.0.0', frontend, backend })
    localStorage.setItem(key, JSON.stringify(current.slice(-100)))
  } catch { /* logging must never block a student submission */ }
}
