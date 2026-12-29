import { describe, expect, it } from 'vitest'
import { reactionSignature, validateReaction } from '../core'
import { planOxidation } from '../expansion/ethanol-oxidation/ethanolOxidationModel'
import { createSimulationSampler, defaults } from '../simulation/model'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { ethanalToAceticAcid, ethanolOxidationScene } from './ethanol-oxidation-scene'

describe('ethanol oxidation in the reaction catalogue', () => {
  it('counts the two oxygen-equivalent equations exactly once and leaves them pending teacher review', () => {
    const canonical = [...referenceReactions, ...candidateReactions, ...playableScenes.map(({ reaction }) => reaction)]
    for (const record of [ethanolOxidationScene.reaction, ethanalToAceticAcid]) {
      expect(validateReaction(record)).toMatchObject({ valid: true, complete: true })
      expect(canonical.filter((item) => reactionSignature(item) === reactionSignature(record))).toEqual([record])
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
    }
    expect(candidateReactions.some(({ id }) => ['v3-seed-f-13', 'v3-seed-f-14'].includes(id))).toBe(false)
  })

  it('keeps the existing aldehyde route and both formal electron accounts at each sampled position', () => {
    for (const oxygen of [0, 1, 2, 3]) {
      const example = planOxidation({ ethanol: 4, oxygen }, 'aldehyde')
      const player = createSimulationSampler(ethanolOxidationScene, { ...defaults, first: 4, second: oxygen })
      for (const time of [0, .25, .5, .75, 1]) {
        const sample = player(time)
        const lesson = example.at(sample.fraction)
        for (const id of ['ethanol', 'ethanal', 'oxygen', 'water'] as const) {
          expect(sample.amounts[id]! * 1e6).toBeCloseTo(lesson.amounts[id], 10)
        }
        expect(sample.electronMol! * 1e6).toBeCloseTo(lesson.gainedElectrons, 10)
      }
    }
  })
})
