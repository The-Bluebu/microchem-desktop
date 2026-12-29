import { describe, expect, it } from 'vitest'
import { solveCoordinationOxidation, solveOxidationNumbers, type DeclaredOxidationState } from './oxidation'

const assigned = (
  element: string, value: DeclaredOxidationState['value'], evidenceId: string,
): DeclaredOxidationState => ({ element, value, evidenceId, appliesTo: 'equivalent-atoms' })

describe('evidence-bounded oxidation arithmetic', () => {
  it('identifies elemental and monatomic cases and declines to infer missing context', () => {
    expect(solveOxidationNumbers('O₃')).toMatchObject({ status: 'resolved', states: [{ kind: 'elemental', value: { numerator: 0, denominator: 1 } }] })
    expect(solveOxidationNumbers('Fe³⁺')).toMatchObject({ status: 'resolved', states: [{ kind: 'monatomic', value: { numerator: 3, denominator: 1 } }] })
    expect(solveOxidationNumbers('e⁻').status).toBe('unknown')
    expect(solveOxidationNumbers('OF₂')).toMatchObject({ status: 'unknown', unresolved: ['O', 'F'] })
    expect(solveOxidationNumbers('[Fe(CN)₆]⁴⁻').status).toBe('unknown')
  })

  it('derives peroxide, superoxide and metal hydride values only from the supplied applicable assignments', () => {
    expect(solveOxidationNumbers('H₂O₂').status).toBe('unknown')
    const peroxide = solveOxidationNumbers('H₂O₂', [assigned('H', 1, 'fixture-hydrogen-peroxide-context')])
    expect(peroxide.states[1]).toMatchObject({ element: 'O', kind: 'mean', value: { numerator: -1, denominator: 1 } })

    const superoxide = solveOxidationNumbers('KO₂', [assigned('K', 1, 'fixture-potassium-superoxide-context')])
    expect(superoxide.states[1]).toMatchObject({ element: 'O', kind: 'mean', value: { numerator: -1, denominator: 2 } })
    expect(solveOxidationNumbers('NaH', [assigned('Na', 1, 'fixture-sodium-hydride-context')]).states[1])
      .toMatchObject({ element: 'H', kind: 'derived', value: { numerator: -1, denominator: 1 } })
    expect(solveOxidationNumbers('OF₂', [assigned('F', -1, 'fixture-oxygen-difluoride-context')]).states[1])
      .toMatchObject({ element: 'O', kind: 'derived', value: { numerator: 2, denominator: 1 } })
  })

  it('keeps mixed sites as a weighted mean and rejects inconsistent or unsupported declarations', () => {
    const mixed = solveOxidationNumbers('Fe₃O₄', [assigned('O', -2, 'fixture-confirmed-oxide-context')])
    expect(mixed.states[1]).toMatchObject({ element: 'Fe', kind: 'mean', value: { numerator: 8, denominator: 3 } })
    expect(solveOxidationNumbers('H₂O₂', [assigned('H', 1, 'first'), assigned('O', -2, 'second')]).status).toBe('inconsistent')
    expect(() => solveOxidationNumbers('H₂O₂', [assigned('H', 1, '')])).toThrow(/证据/)
    expect(() => solveOxidationNumbers('H₂O₂', [assigned('H', 1, 'first'), assigned('H', 1, 'second')])).toThrow(/重复/)
    expect(solveOxidationNumbers('¹³CO₂', [assigned('O', -2, 'fixture-oxide-context')]).states[1]?.element).toBe('C')
  })

  it('uses only explicitly declared ligand groups and keeps multisite formal values averaged', () => {
    expect(solveCoordinationOxidation(-4, 1, [{ count: 6, charge: -1, evidenceId: 'fixture-cyanide-charge' }]))
      .toEqual({ value: { numerator: 2, denominator: 1 }, kind: 'derived', evidenceIds: ['fixture-cyanide-charge'] })
    expect(solveCoordinationOxidation(-3, 2, [{ count: 8, charge: -1, evidenceId: 'fixture-anionic-ligand' }]))
      .toMatchObject({ value: { numerator: 5, denominator: 2 }, kind: 'mean' })
    expect(() => solveCoordinationOxidation(-4, 1, [{ count: 6, charge: -1, evidenceId: ' ' }])).toThrow(/证据/)
  })
})
