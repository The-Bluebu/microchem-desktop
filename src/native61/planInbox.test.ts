import { describe, expect, it } from 'vitest'
import type { Plan } from './plan'
import { enqueuePlanInbox, planInboxKey, planInboxLimit, readPlanInbox, removePlanInboxPlan } from './planInbox'

function memoryStorage(initial?: string) {
  const values = new Map<string, string>()
  if (initial !== undefined) values.set(planInboxKey, initial)
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, String(value)) },
    removeItem: (key: string) => { values.delete(key) },
    raw: () => values.get(planInboxKey) ?? null,
  }
}

const plan = (title: string, query = '水分子'): Plan => ({ title, steps: [{ kind: 'molecule', query }] })

describe('plan inbox draft safety', () => {
  it('persists a valid draft, filters invalid rows without rewriting storage, and deduplicates repeats', () => {
    const storage = memoryStorage()
    const first = plan('水分子结构')
    expect(enqueuePlanInbox(first, storage)).toEqual({ ok: true, changed: true, items: [first] })
    const before = storage.raw()
    expect(enqueuePlanInbox(first, storage)).toEqual({ ok: true, changed: false, items: [first] })
    expect(storage.raw()).toBe(before)
    const mixed = JSON.stringify([{}, first, null, { title: 'bad', steps: [] }])
    const dirty = memoryStorage(mixed)
    expect(readPlanInbox(dirty)).toEqual([first])
    expect(dirty.raw()).toBe(mixed)
  })

  it('refuses an additional draft when full and preserves all queued drafts', () => {
    const storage = memoryStorage()
    const entries = Array.from({ length: planInboxLimit }, (_, index) => plan(`计划 ${index}`))
    storage.setItem(planInboxKey, JSON.stringify(entries))
    const before = storage.raw()
    expect(enqueuePlanInbox(plan('新计划'), storage)).toEqual({ ok: false, reason: 'full', items: entries })
    expect(storage.raw()).toBe(before)
    expect(readPlanInbox(storage)).toEqual(entries)
  })

  it('removes only the matching draft and reports storage failures without claiming success', () => {
    const storage = memoryStorage()
    const first = plan('先前草稿')
    const second = plan('新草稿', '二氧化碳')
    storage.setItem(planInboxKey, JSON.stringify([first, second]))
    expect(removePlanInboxPlan(second, storage)).toEqual({ ok: true, changed: true, items: [first] })
    expect(readPlanInbox(storage)).toEqual([first])
    const failing = {
      getItem: (key: string) => key === planInboxKey ? JSON.stringify([first]) : null,
      setItem: () => { throw new Error('quota exceeded') },
      removeItem: () => { throw new Error('quota exceeded') },
    }
    expect(enqueuePlanInbox(second, failing)).toEqual({ ok: false, reason: 'storage', items: [first] })
    expect(readPlanInbox(failing)).toEqual([first])
  })
})
