import {
  cancelConformerJob, createConformerJob, getConformerJob, validateStructure,
} from '../../chemistry/api'
import type { ChemistryInput, Conformer, ConformerJob, InputFormat, ValidationResult } from '../../chemistry/types'

export interface NativeMoleculeBuild {
  validation: ValidationResult
  conformer: Conformer
  job: ConformerJob
  selectedConformerIndex: number
}

export interface NativeMoleculeBuilderDependencies {
  validate: (structure: string, format: InputFormat, signal?: AbortSignal) => Promise<ValidationResult>
  create: (canonicalSmiles: string, count: number, input: ChemistryInput, signal?: AbortSignal, maxIterations?: number) => Promise<string>
  read: (jobId: string, signal?: AbortSignal) => Promise<ConformerJob>
  cancel: (jobId: string) => Promise<ConformerJob>
  sleep: (milliseconds: number, signal: AbortSignal) => Promise<void>
  now: () => number
}

const nativeDependencies: NativeMoleculeBuilderDependencies = {
  validate: validateStructure,
  create: createConformerJob,
  read: getConformerJob,
  cancel: cancelConformerJob,
  sleep: (milliseconds, signal) => new Promise((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason ?? new DOMException('Aborted', 'AbortError')); return }
    const timer = window.setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve() }, milliseconds)
    const onAbort = () => {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  }),
  now: () => Date.now(),
}

function validationFailure(result: ValidationResult): string {
  const reason = result.diagnostics.find(item => item.severity === 'error')?.message
  return reason ? `本机结构校验未通过：${reason}` : '本机结构校验未通过，未生成分子对象。'
}

/**
 * Reuses Microchem's local RDKit validation and ETKDG/force-field conformer API.
 * This helper makes no external requests and returns no result until both input
 * and generated SDF have been checked by the local chemistry engine.
 */
export async function buildNativeMolecule(
  input: { structure: string; format: InputFormat; expectedFormula?: string; conformerCount?: number; selectedConformerIndex?: number },
  signal: AbortSignal,
  dependencies: NativeMoleculeBuilderDependencies = nativeDependencies,
): Promise<NativeMoleculeBuild> {
  if (signal.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
  const initial = await dependencies.validate(input.structure, input.format, signal)
  if (!initial.valid || !initial.normalized || !initial.properties) throw new Error(validationFailure(initial))
  if (initial.diagnostics.some(item => item.code === 'SDF_FIRST_RECORD_ONLY')) {
    throw new Error('SDF 含多个分子记录；请拆分并明确选择一个结构，未采用首条记录。')
  }
  if (initial.properties.unassigned_stereocenters > 0) throw new Error('结构包含未指定的立体中心；请补充楔线/虚线或异构 SMILES 后再生成。')
  if (initial.diagnostics.some(item => item.code === 'STEREOBOND_UNASSIGNED')) {
    throw new Error('结构包含未指定顺反/E-Z 构型的双键；请补全立体信息后再生成。')
  }
  if (input.expectedFormula && input.expectedFormula !== initial.properties.formula) {
    throw new Error(`分子式不一致：输入为 ${input.expectedFormula}，本机 RDKit 计算为 ${initial.properties.formula}。`)
  }

  let jobId: string | undefined
  try {
    const conformerCount = input.conformerCount ?? 1
    const selectedConformerIndex = input.selectedConformerIndex ?? 0
    if (!Number.isInteger(conformerCount) || conformerCount < 1 || conformerCount > 5 ||
      !Number.isInteger(selectedConformerIndex) || selectedConformerIndex < 0 || selectedConformerIndex >= conformerCount) {
      throw new Error('构象数量或选择序号超出本机安全范围（1–5 个，序号从 0 开始）。')
    }
    jobId = await dependencies.create(initial.normalized.canonical_smiles, conformerCount,
      { structure: input.structure, format: input.format }, signal)
    const deadline = dependencies.now() + 24_000
    let retried = false
    while (dependencies.now() < deadline) {
      if (signal.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
      const job = await dependencies.read(jobId, signal)
      if (job.status === 'completed') {
        const conformer = job.conformers.find(item => item.index === selectedConformerIndex) ?? job.conformers[selectedConformerIndex]
        if (!conformer?.sdf) throw new Error('本机构象任务完成，但没有返回 SDF 结构。')
        if (job.stereochemistry_preserved !== true) throw new Error('本机未能确认构象生成前后立体化学一致，未创建对象。')
        // Retry only an explicitly non-converged, single conformer. Never
        // replace a selected ensemble member, replay a timeout or extend the deadline.
        if (conformer.converged === false && !retried && conformerCount === 1 && deadline - dependencies.now() > 5000) {
          retried = true
          jobId = await dependencies.create(initial.normalized.canonical_smiles, 1,
            { structure: input.structure, format: input.format }, signal, 2000)
          continue
        }
        const generated = await dependencies.validate(conformer.sdf, 'sdf', signal)
        if (!generated.valid || !generated.normalized || !generated.properties) throw new Error(validationFailure(generated))
        // RDKit writes explicit hydrogens into the optimized SDF, so its canonical
        // SMILES is expected to differ from the heavy-atom input (for example,
        // CCO becomes [H]OC([H])([H])C([H])([H])[H]). Compare chemistry properties
        // here and rely on the backend job's graph/stereo preservation check.
        if (generated.properties.formula !== initial.properties.formula ||
          generated.properties.net_charge !== initial.properties.net_charge ||
          generated.properties.assigned_stereocenters !== initial.properties.assigned_stereocenters ||
          generated.properties.unassigned_stereocenters !== initial.properties.unassigned_stereocenters) {
          throw new Error('构象 SDF 的分子式、电荷或立体中心与通过检查的输入结构不一致，未创建对象。')
        }
        return { validation: initial, conformer, job, selectedConformerIndex }
      }
      if (job.status === 'failed' || job.status === 'cancelled' || job.status === 'timeout') {
        throw new Error(job.message || '本机三维构象生成未完成。')
      }
      await dependencies.sleep(200, signal)
    }
    throw new Error('本机三维构象等待超时；未创建草稿结构。')
  } catch (error) {
    if (jobId && (signal.aborted || error instanceof Error && /等待超时/.test(error.message))) {
      await dependencies.cancel(jobId).catch(() => undefined)
    }
    throw error
  }
}
