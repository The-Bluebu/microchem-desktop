import { z } from 'zod'
import type { SceneCommand, SceneDocument } from '../core'

export const deepSeekEndpoint = 'https://api.deepseek.com'
export const aiModes = { ask: '问答', check: '校验', challenge: '质疑', action: '执行草稿', route: '任务路由' } as const
export type AiMode = keyof typeof aiModes

export interface AiSettings {
  enabled: boolean
  provider: 'deepseek' | 'compatible'
  baseUrl: string
  model: string
  timeoutSeconds: number
  maxTokens: number
  sessionBudget: number
  tools: boolean
  stream: boolean
}

export interface AiState extends AiSettings {
  configurationRevision?: number
  keyStored: boolean
  keyInSession: boolean
  secureStorage: boolean
  sessionSpent: number
}

export type KeyMode = 'persist' | 'session' | 'keep' | 'remove'

export function selectedContext(
  scene: SceneDocument, structureIds: readonly string[], formulaBySource?: ReadonlyMap<string, string>,
) {
  return scene.structures.filter((structure) => structureIds.includes(structure.id)).slice(0, 2).map((structure) => ({
    id: structure.id,
    sourceId: structure.sourceId,
    kind: structure.kind,
    ...(formulaBySource?.get(structure.sourceId) ? { formula: formulaBySource.get(structure.sourceId)?.slice(0, 64) } : {}),
    selection: [...new Set(scene.views.filter((view) => view.structureId === structure.id)
      .flatMap((view) => view.selection))].slice(0, 12),
    measurements: scene.measurements.filter((item) =>
      item.structureId === structure.id && item.structureRevision === structure.revision).slice(0, 6)
      .map(({ kind, unit, value, method }) => ({ kind, unit, value, method: method.slice(0, 120) })),
    limitations: (structure.provenance?.limitations ?? []).slice(0, 4).map((value) => value.slice(0, 200)),
  }))
}

export interface AiRequest {
  recoverOutput?: boolean
  configurationRevision?: number
  id: string
  mode: AiMode
  text: string
  context: ReturnType<typeof selectedContext>
  destination: string
}

export interface AiReply {
  text: string
  drafts: unknown[]
  usage: number | null
  sessionSpent: number
  truncated: boolean
}

export interface AiBridge {
  state(): Promise<AiState>
  configure(input: { settings: AiSettings; key?: string; keyMode: KeyMode }): Promise<AiState>
  models(destination: string): Promise<string[]>
  complete(input: AiRequest): Promise<AiReply>
  cancel(): Promise<void>
  onChunk(callback: (chunk: { id: string; text: string }) => void): () => void
}

export interface PubChemLookupResult {
  compound: { cid: number; formula: string; inchiKey: string; smiles: string; iupacName: string; matchedSynonym?: string }
  citation: { url: string; title: string; provider: 'PubChem'; identifier: string; retrievedAt: string; kind: 'record'; text: string }
}

export type PubChemLookupResponse =
  | { ok: true; value: PubChemLookupResult }
  | { ok: false; code: string; message: string }

export interface ResearchBridge {
  pubchemLookup(input: { kind: 'name' | 'cid' | 'inchikey'; value: string }): Promise<PubChemLookupResponse>
}

declare global {
  interface Window {
    microchemAi?: AiBridge
    microchemResearch?: ResearchBridge
  }
}

const objectId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/)
const nonemptyText = (max: number) => z.string().trim().min(1).max(max)
const draftSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('comparison'), leftId: objectId, rightId: objectId }),
  z.strictObject({ type: z.literal('annotation'), structureId: objectId, text: nonemptyText(500) }),
  z.strictObject({ type: z.literal('step'), title: nonemptyText(100), description: z.string().max(800),
    structureIds: z.array(objectId).max(2) }),
])

export type AiDraft = z.output<typeof draftSchema>
export type DraftPlan = {
  sceneId: string
  revision: number
  allowedIds: readonly string[]
  drafts: AiDraft[]
  fingerprint: string
}

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))
async function fingerprint(value: Omit<DraftPlan, 'fingerprint'>) {
  const hash = await globalThis.crypto.subtle.digest('SHA-256', encode(value))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function createDraftPlan(
  scene: SceneDocument, allowedIds: readonly string[], incoming: unknown,
): Promise<DraftPlan> {
  const parsed = z.array(draftSchema).min(1).max(3).safeParse(incoming)
  if (!parsed.success) throw new Error('AI 草稿格式无效。')
  const allowed = new Set(allowedIds.filter((id) => scene.structures.some((structure) => structure.id === id)))
  let comparisons = 0
  for (const draft of parsed.data) {
    const ids = draft.type === 'comparison' ? [draft.leftId, draft.rightId] :
      draft.type === 'annotation' ? [draft.structureId] : draft.structureIds
    if (draft.type === 'comparison') comparisons += 1
    if (ids.some((id) => !allowed.has(id)) || ids.length !== new Set(ids).size || comparisons > 1) {
      throw new Error('AI 草稿含有未授权对象或重复操作。')
    }
  }
  const plan = { sceneId: scene.id, revision: scene.revision, allowedIds: [...allowed], drafts: parsed.data }
  return { ...plan, fingerprint: await fingerprint(plan) }
}

export async function confirmPlan(plan: DraftPlan, scene: SceneDocument): Promise<SceneCommand[]> {
  if (plan.sceneId !== scene.id || plan.revision !== scene.revision) throw new Error('工程已变动，请重新获取草稿。')
  const validated = await createDraftPlan(scene, plan.allowedIds, plan.drafts)
  if (validated.fingerprint !== plan.fingerprint) throw new Error('草稿与预览不一致，请重新预览。')
  const commands: SceneCommand[] = []
  for (const draft of validated.drafts) {
    switch (draft.type) {
      case 'comparison':
        commands.push(
          { type: 'view.set', view: { id: 'left', structureId: draft.leftId } },
          { type: 'view.set', view: { id: 'right', structureId: draft.rightId } },
        )
        break
      case 'annotation':
        commands.push({ type: 'annotation.upsert', annotation: {
          id: 'ai-' + globalThis.crypto.randomUUID(), structureId: draft.structureId,
          text: draft.text, origin: 'ai',
        } })
        break
      case 'step':
        commands.push({ type: 'step.upsert', step: {
          id: 'ai-' + globalThis.crypto.randomUUID(), title: draft.title, description: draft.description,
          visibleStructureIds: draft.structureIds, origin: 'ai',
        } })
        break
    }
  }
  return commands
}
