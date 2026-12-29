import type { AiBridge, AiReply, AiRequest, AiState } from './policy'

export interface AiRequestOutcome {
  configurationRevision?: number
  provider: AiState['provider']
  model: string
  succeeded: boolean
}

let latestOutcome: AiRequestOutcome | null = null
const listeners = new Set<() => void>()

export function subscribeAiRequestOutcome(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getAiRequestOutcome() {
  return latestOutcome
}

export function reportAiRequestOutcome(state: Pick<AiState, 'configurationRevision' | 'provider' | 'model'>, succeeded: boolean) {
  latestOutcome = {
    configurationRevision: state.configurationRevision,
    provider: state.provider,
    model: state.model,
    succeeded,
  }
  for (const listener of listeners) listener()
}

export function outcomeMatchesState(outcome: AiRequestOutcome | null, state: AiState) {
  return outcome !== null && outcome.configurationRevision === state.configurationRevision &&
    outcome.provider === state.provider && outcome.model === state.model
}

function isCancellation(error: unknown) {
  if (!(error instanceof Error)) return false
  return error.name === 'AbortError' || /cancel(?:led|ed)|取消/i.test(error.message)
}

/** Track only request outcome metadata. Prompt, response, endpoint and credentials are never retained. */
export async function completeWithStatus(
  bridge: Pick<AiBridge, 'complete'>,
  state: Pick<AiState, 'configurationRevision' | 'provider' | 'model'>,
  request: AiRequest,
): Promise<AiReply> {
  try {
    const reply = await bridge.complete(request)
    reportAiRequestOutcome(state, !reply.truncated)
    return reply
  } catch (error) {
    if (!isCancellation(error)) reportAiRequestOutcome(state, false)
    throw error
  }
}

export function clearAiRequestOutcome() {
  if (latestOutcome === null) return
  latestOutcome = null
  for (const listener of listeners) listener()
}
