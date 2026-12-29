import { describe, expect, it } from 'vitest'
import { parseFormula } from '../core'
import { elementBySymbol, electronicStructure, halogenRadii, matchElements, periodicElements, reactionsForElement } from './periodicData'

describe('periodic table data', () => {
  it('covers every recognised atomic number and reserves separate f-series cells', () => {
    expect(periodicElements.map(({ number }) => number)).toEqual(Array.from({ length: 118 }, (_, index) => index + 1))
    expect(new Set(periodicElements.map(({ row, column }) => row + ':' + column)).size).toBe(118)
    expect(new Set(periodicElements.map(({ symbol }) => symbol)).size).toBe(118)
    for (const { symbol } of periodicElements) expect(parseFormula(symbol)).toEqual({ atoms: { [symbol]: 1 }, charge: 0 })
    expect(elementBySymbol.get('He')).toMatchObject({ group: 18, period: 1 })
    expect(elementBySymbol.get('Fe')).toMatchObject({ group: 8, period: 4, number: 26 })
    expect(elementBySymbol.get('La')).toMatchObject({ group: undefined, period: 6, row: 8 })
    expect(elementBySymbol.get('Lr')).toMatchObject({ group: undefined, period: 7, row: 9 })
    expect(elementBySymbol.get('Hf')).toMatchObject({ group: 4, period: 6 })
    expect(elementBySymbol.get('Og')).toMatchObject({ group: 18, period: 7, number: 118 })
  })

  it('finds a symbol, translated name, alternate spelling and atomic number', () => {
    expect(matchElements('co').map(({ symbol }) => symbol)).toEqual(['Co'])
    expect(matchElements('氯').map(({ symbol }) => symbol)).toEqual(['Cl'])
    expect(matchElements('Aluminum').map(({ symbol }) => symbol)).toEqual(['Al'])
    expect(matchElements('１２').map(({ symbol }) => symbol)).toEqual(['Mg'])
    expect(matchElements('Gibberish')).toEqual([])
  })

  it('groups ground-state electrons by principal shell and preserves known filling exceptions', () => {
    const capacities: Record<string, number> = { s: 2, p: 6, d: 10, f: 14 }
    for (const { number, symbol } of periodicElements) {
      const state = electronicStructure(symbol)
      if (number <= 36) expect(state).toBeDefined()
      if (!state) continue
      expect(state.shells.reduce((sum, count) => sum + count, 0)).toBe(number)
      expect(new Set(state.orbitals.map(({ level, kind }) => level + kind)).size).toBe(state.orbitals.length)
      for (const orbital of state.orbitals) expect(orbital.electrons).toBeLessThanOrEqual(capacities[orbital.kind]!)
    }
    expect(electronicStructure('Na')?.shells).toEqual([2, 8, 1])
    expect(electronicStructure('Fe')?.shells).toEqual([2, 8, 14, 2])
    expect(electronicStructure('Cr')?.shells).toEqual([2, 8, 13, 1])
    expect(electronicStructure('Cu')?.shells).toEqual([2, 8, 18, 1])
    expect(electronicStructure('I')?.shells).toEqual([2, 8, 18, 18, 7])
    expect(electronicStructure('Og')).toBeUndefined()
  })

  it('associates only exact constituent symbols and preserves evidence/playback differences', () => {
    const iron = reactionsForElement('Fe')
    expect(iron.some(({ reaction, playable }) => reaction.id === 'rx-iron-comproportionation' && playable)).toBe(true)
    expect(iron.some(({ playable }) => !playable)).toBe(true)
    expect(reactionsForElement('F').some(({ reaction }) => reaction.id === 'rx-iron-comproportionation')).toBe(false)
    for (const { reaction } of iron) expect(reaction.reviewState?.evidence).toBe('source-reviewed')
  })

  it('preserves the sourced halogen covalent radius comparison in picometres', () => {
    expect(halogenRadii.map(({ symbol, radius }) => [symbol, radius])).toEqual([
      ['F', 64], ['Cl', 99], ['Br', 114], ['I', 133],
    ])
  })
})
