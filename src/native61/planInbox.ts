import { planSchema, type Plan } from './plan'

export const planInboxKey = 'microchem:plan-inbox:61:v1'
export const planInboxLimit = 32

type InboxStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export type PlanInboxWrite =
  | { ok: true; changed: boolean; items: Plan[] }
  | { ok: false; reason: 'full' | 'storage'; items: Plan[] }

export function readPlanInbox(storage: Pick<Storage, 'getItem'> = window.localStorage): Plan[] {
  try {
    const raw: unknown = JSON.parse(storage.getItem(planInboxKey) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw.flatMap((item) => {
      const parsed = planSchema.safeParse(item)
      return parsed.success ? [parsed.data] : []
    })
  } catch {
    return []
  }
}

export function enqueuePlanInbox(value: Plan, storage: InboxStorage = window.localStorage): PlanInboxWrite {
  const items = readPlanInbox(storage)
  const serialized = JSON.stringify(value)
  if (items.some((item) => JSON.stringify(item) === serialized)) return { ok: true, changed: false, items }
  if (items.length >= planInboxLimit) return { ok: false, reason: 'full', items }
  const next = [...items, value]
  try {
    storage.setItem(planInboxKey, JSON.stringify(next))
    return { ok: true, changed: true, items: next }
  } catch {
    return { ok: false, reason: 'storage', items }
  }
}

export function removePlanInboxItem(index: number, storage: InboxStorage = window.localStorage): PlanInboxWrite {
  const items = readPlanInbox(storage)
  if (!Number.isInteger(index) || index < 0 || index >= items.length) return { ok: true, changed: false, items }
  const next = items.filter((_, itemIndex) => itemIndex !== index)
  try {
    if (next.length) storage.setItem(planInboxKey, JSON.stringify(next))
    else storage.removeItem(planInboxKey)
    return { ok: true, changed: true, items: next }
  } catch {
    return { ok: false, reason: 'storage', items }
  }
}

export function removePlanInboxPlan(value: Plan, storage: InboxStorage = window.localStorage): PlanInboxWrite {
  const items = readPlanInbox(storage)
  const serialized = JSON.stringify(value)
  const index = items.findIndex((item) => JSON.stringify(item) === serialized)
  if (index < 0) return { ok: true, changed: false, items }
  const next = items.filter((_, itemIndex) => itemIndex !== index)
  try {
    if (next.length) storage.setItem(planInboxKey, JSON.stringify(next))
    else storage.removeItem(planInboxKey)
    return { ok: true, changed: true, items: next }
  } catch {
    return { ok: false, reason: 'storage', items }
  }
}
