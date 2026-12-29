import { describe, expect, it } from 'vitest'
import { P3_TOOL_DEFINITIONS } from './tools'
import type { P3ToolName } from './types'

function schema(name: P3ToolName) {
  const definition = P3_TOOL_DEFINITIONS.find(tool => tool.name === name)
  if (!definition) throw new Error(`Missing P3 tool contract: ${name}`)
  return definition.schema
}

describe('P3 native tool input contracts', () => {
  it('accepts the resource search result kind contract without broadening to unknown kinds', () => {
    expect(schema('resource.search').safeParse({ query: 'NH3', kind: 'molecule' }).success).toBe(true)
    expect(schema('resource.search').safeParse({ query: 'NaCl', kind: 'crystal' }).success).toBe(true)
    expect(schema('resource.search').safeParse({ query: 'HCN', kind: 'any' }).success).toBe(true)
    expect(schema('resource.search').safeParse({ query: 'NaCl', kind: 'compound' }).success).toBe(false)
    expect(schema('resource.search').safeParse({ query: 'NH3', unexpected: true }).success).toBe(false)
  })

  it('requires a structure query or source ID and an explicit view ID for display changes', () => {
    expect(schema('scene.add_structure').safeParse({ query: 'water', slot: 'left' }).success).toBe(true)
    expect(schema('scene.add_structure').safeParse({}).success).toBe(false)
    expect(schema('view.update').safeParse({ viewRef: 'left', display: 'space-filling' }).success).toBe(true)
    expect(schema('view.update').safeParse({ viewRef: 'left' }).success).toBe(false)
    expect(schema('view.update').safeParse({ labels: true }).success).toBe(false)
  })

  it('requires exact point counts and a real structure reference for measurements', () => {
    expect(schema('measurement.angle').safeParse({ structureRef: 'water', points: ['H 2', 'O 1', 'H 3'] }).success).toBe(true)
    expect(schema('measurement.angle').safeParse({ structureId: 's1', points: ['H 2', 'O 1'] }).success).toBe(false)
    expect(schema('measurement.distance').safeParse({ structureId: 'c1', points: ['Na 1', 'Cl 1'], periodic: true }).success).toBe(true)
    expect(schema('measurement.distance').safeParse({ points: ['Na 1', 'Cl 1'], periodic: true }).success).toBe(false)
  })

  it('requires an explicit parameters record for experiment preparation', () => {
    expect(schema('experiment.prepare').safeParse({ modelId: 'molecularShapes', parameters: { active: 'nh3', left: 1, right: 2 } }).success).toBe(true)
    expect(schema('experiment.prepare').safeParse({ modelId: 'molecularShapes' }).success).toBe(false)
    expect(schema('experiment.prepare').safeParse({ modelId: 'molecularShapes', parameters: { count: null } }).success).toBe(false)
  })

  it('strictly scopes reaction playback and experiment control commands', () => {
    expect(schema('reaction.control').safeParse({ reactionId: 'rx-1', action: 'seek', value: .5 }).success).toBe(true)
    expect(schema('reaction.control').safeParse({ reactionId: 'rx-1', action: 'seek' }).success).toBe(false)
    expect(schema('reaction.control').safeParse({ reactionId: 'rx-1', action: 'pause', value: .5 }).success).toBe(false)
    expect(schema('reaction.compare').safeParse({ primaryReactionId: 'rx-a', secondaryReactionId: 'rx-b' }).success).toBe(true)
    expect(schema('reaction.compare').safeParse({ primaryReactionId: 'rx-a', secondaryReactionId: 'rx-a' }).success).toBe(false)
    expect(schema('experiment.control').safeParse({ modelId: 'limewater', action: 'step', clipId: 'clip-1' }).success).toBe(true)
    expect(schema('experiment.control').safeParse({ modelId: 'limewater', action: 'seek' }).success).toBe(false)
  })
})
