export type InputFormat = 'smiles' | 'molfile' | 'sdf'
export interface ChemistryInput { structure: string; format: InputFormat }
export type DiagnosticSeverity = 'error' | 'warning' | 'info'

export interface ChemistryDiagnostic {
  code: string
  severity: DiagnosticSeverity
  message: string
  atom_indices: number[]
  bond_indices: number[]
}

export interface ValidationResult {
  api_version: string
  valid: boolean
  normalized: { inchi_key?: string | null; canonical_smiles: string; molfile: string } | null
  properties: {
    formula: string
    net_charge: number
    atom_count: number
    heavy_atom_count: number
    bond_count: number
    assigned_stereocenters: number
    unassigned_stereocenters: number
    stereochemistry_summary: string
  } | null
  diagnostics: ChemistryDiagnostic[]
}

export type StructureEditOperation =
  | { op: 'atom.set'; index: number; element?: string; formal_charge?: number; chirality?: 'retain' | 'cw' | 'ccw' | 'unspecified' }
  | { op: 'bond.set'; atom_a: number; atom_b: number; order: 'none' | 'single' | 'double' | 'triple' | 'aromatic' }
  | { op: 'atom.add'; element: string; attach_to: number; bond_order?: 'single' | 'double' | 'triple' | 'aromatic'; formal_charge?: number }
  | { op: 'atom.remove'; index: number }

export interface StructureEditResult {
  validation: ValidationResult
  source_to_edited: Array<number | null>
}

export interface SearchCandidate {
  id: string
  name_zh: string
  name_en: string
  formula: string
  smiles: string
  source: 'local-reviewed' | 'pubchem'
  review_status: 'reviewed' | 'external-unreviewed'
}

export interface SearchResult {
  query: string
  candidates: SearchCandidate[]
  source_used: 'local' | 'pubchem' | 'none'
  external_status: 'not-requested' | 'not-needed' | 'ok' | 'unavailable'
  ambiguity_notice: string | null
}

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'timeout'
export type ForceField = 'MMFF94s' | 'UFF'

export interface Conformer {
  index: number
  energy: number
  relative_energy: number
  energy_unit: string
  sdf: string
  method: ForceField
  converged?: boolean
}

export interface ConformerJob {
  job_id: string
  status: JobStatus
  progress: number
  message: string
  method: ForceField | null
  hydrogens_added: boolean
  optimized: boolean
  stereochemistry_preserved: boolean | null
  conformers: Conformer[]
  error_code: string | null
  limitation: string
  metadata?: {
    embedding_method: 'ETKDGv3'
    force_field: ForceField
    rdkit_version: string
    random_seed: number
    max_iterations: number
    stereochemistry_check: 'topology-tags'
  } | null
  atom_mapping?: {
    source_format: InputFormat
    /** At each parsed input atom index, the corresponding zero-based atom index in the SDF. */
    source_to_sdf: number[]
  } | null
}
