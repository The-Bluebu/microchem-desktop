import { describe, expect, it } from 'vitest'
import { ExportPresetSchema, validateTemplates } from './lessonSchema'
import { templates } from '../data/templates'

describe('lesson schema', () => {
  it('validates every bundled template', () => {
    const result = validateTemplates(templates)
    expect(result.diagnostics).toEqual([])
    expect(result.templates).toHaveLength(6)
  })

  it('reports the exact template and field instead of throwing', () => {
    const broken = structuredClone(templates[0])
    if (!broken) throw new Error('Fixture missing')
    broken.steps[0]!.durationMs = 20
    const result = validateTemplates([broken])
    expect(result.templates).toHaveLength(0)
    expect(result.diagnostics[0]).toMatchObject({ templateId: broken.id, field: 'steps.0.durationMs' })
  })

  it('rejects unsupported transparent video and oversized GIF', () => {
    const base = { aspectRatio: '16:9', width: 1920, height: 1080, customBackground: '#fff', fps: 30, includeText: true, loop: false } as const
    expect(ExportPresetSchema.safeParse({ ...base, background: 'transparent', format: 'webm' }).success).toBe(false)
    expect(ExportPresetSchema.safeParse({ ...base, background: 'white', format: 'gif' }).success).toBe(false)
  })
})
