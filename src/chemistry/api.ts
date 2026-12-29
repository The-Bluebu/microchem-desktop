import type { ChemistryInput, ConformerJob, InputFormat, SearchResult, StructureEditOperation, StructureEditResult, ValidationResult } from './types'
import { apiRequest as request } from './http'

export function validateStructure(structure: string, format: InputFormat, signal?: AbortSignal): Promise<ValidationResult> {
  return request('/api/chem/validate', { signal, method: 'POST', body: JSON.stringify({ structure, format }) })
}

export function editStructure(input: ChemistryInput, operations: StructureEditOperation[], signal?: AbortSignal): Promise<StructureEditResult> {
  return request('/api/chem/edit', { signal, method: 'POST', body: JSON.stringify({ input, operations }) })
}

export function searchSubstances(query: string, includeExternal = false): Promise<SearchResult> {
  return request('/api/chem/search', { method: 'POST', body: JSON.stringify({ query, include_external: includeExternal, limit: 12 }) })
}

export async function createConformerJob(canonicalSmiles: string, count = 3, input?: ChemistryInput, signal?: AbortSignal, maxIterations?: number): Promise<string> {
  const result = await request<{ job_id: string }>('/api/chem/conformers', {
    signal,
    method: 'POST', body: JSON.stringify({ canonical_smiles: canonicalSmiles, input, parameters: { count, timeout_seconds: 20, max_iterations: maxIterations } }),
  })
  return result.job_id
}

export function getConformerJob(jobId: string, signal?: AbortSignal): Promise<ConformerJob> {
  return request(`/api/chem/jobs/${encodeURIComponent(jobId)}`, { method: 'GET', signal })
}

export function cancelConformerJob(jobId: string): Promise<ConformerJob> {
  return request(`/api/chem/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' })
}
