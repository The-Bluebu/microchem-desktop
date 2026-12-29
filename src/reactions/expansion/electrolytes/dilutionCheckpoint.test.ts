import { expect, it } from 'vitest'
import { readCheckpoint, type ExperimentParameters } from '../experimentCheckpoint'

function clip(modelId: string, parameters: ExperimentParameters) {
  return { id: 'dilution-example', title: '稀释对照', modelId, modelRevision: 1, progress: .5, parameters }
}

it('retains both electrolyte modes and rejects controls outside the displayed options', () => {
  const settings = { mode: 'dilution', initial: .001, decades: 6, plot: 'anion' }
  for (const mode of ['comparison', 'dilution']) {
    const parameters = { ...settings, mode }
    expect(readCheckpoint('electrolytes', clip('electrolytes', parameters))).toEqual(parameters)
  }
  for (const override of [{ initial: .005 }, { decades: 0 }, { decades: 1.5 }, { decades: 7 }, { plot: 'unknown' }]) {
    expect(() => readCheckpoint('electrolytes', clip('electrolytes', { ...settings, ...override }))).toThrow()
  }
})

it('keeps predictions distinct from model outcomes and rejects an invalid choice', () => {
  for (const prediction of ['unset', 'closer', 'farther', 'same']) {
    expect(readCheckpoint('hydrolysis', clip('hydrolysis', { prediction }))).toEqual({ prediction })
  }
  expect(() => readCheckpoint('hydrolysis', clip('hydrolysis', { prediction: 'unknown' }))).toThrow()
  expect(() => readCheckpoint('hydrolysis', clip('hydrolysis', { prediction: 'same', pH: 8 }))).toThrow()
})
