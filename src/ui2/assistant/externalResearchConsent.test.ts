import { describe, expect, it } from 'vitest'
import { readExternalChemistryConsent, writeExternalChemistryConsent } from './externalResearchConsent'

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
}

describe('public chemistry source consent', () => {
  it('defaults closed and persists an explicit opt-in', () => {
    const storage = memoryStorage()
    expect(readExternalChemistryConsent(storage)).toBe(false)
    expect(writeExternalChemistryConsent(true, storage)).toBe(true)
    expect(readExternalChemistryConsent(storage)).toBe(true)
  })

  it('revokes consent and fails closed when storage is unavailable', () => {
    const storage = memoryStorage()
    writeExternalChemistryConsent(true, storage)
    expect(writeExternalChemistryConsent(false, storage)).toBe(true)
    expect(readExternalChemistryConsent(storage)).toBe(false)
    expect(readExternalChemistryConsent(null)).toBe(false)
    expect(writeExternalChemistryConsent(true, null)).toBe(false)
  })
})
