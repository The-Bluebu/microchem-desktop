import { describe, expect, it } from 'vitest'
import { cellDefinitions, effectiveCellCounts, periodicCoordination, replicatedCells } from './cells'
import { misconceptionRules, reasoningLessons, scenarioById, scenarioBindings, scenarios, workbenchDiagnostics } from './lessons'
import { assessStructuredAnswer, deriveVsepr } from './rules'
import { migrateOrParseLesson } from './migrations'
import { emptyProgress, LEARNING_PROGRESS_KEY, loadProgress, progressSummary, revealAssessmentAnswer, submitAssessment } from './learning'

describe('Stage 5 binding and assessable learning loop', () => {
  it('validates the complete module → scenario → lesson → renderer → assessment chain', () => {
    expect(workbenchDiagnostics).toEqual([])
    expect(scenarioBindings).toHaveLength(scenarios.length)
    for (const scenario of scenarios) {
      const binding = scenarioBindings.find((item) => item.scenarioId === scenario.id)!
      expect(binding.rendererId).toBe(scenario.rendererId)
      expect(binding.lessonId).toBe(scenario.lessonId)
      expect(binding.assessmentId).toBe(scenario.assessmentId)
      if (!scenario.lessonId) expect(['exploration-only', 'out-of-scope']).toContain(scenario.courseStatus)
    }
  })

  it('keeps all five primary courses on their declared scene and independent transfer scene', () => {
    expect(reasoningLessons).toHaveLength(5)
    for (const lesson of reasoningLessons) {
      const scenario = scenarioById.get(lesson.scenarioId)!
      expect(scenario.lessonId).toBe(lesson.id)
      expect(scenario.rendererId).toBe(lesson.rendererId)
      expect(lesson.transferQuestions[0]!.targetScenarioId).not.toBe(lesson.scenarioId)
    }
  })

  it('does not treat explanation text or a non-empty "I do not know" as success', () => {
    const rubric = reasoningLessons[0]!.steps[0]!.assessmentRubric
    expect(assessStructuredAnswer(rubric, {}).verdict).toBe('incorrect')
    expect(assessStructuredAnswer(rubric, { domains: '3' }).verdict).toBe('partial')
    expect(assessStructuredAnswer(rubric, { domains: '4' }).verdict).toBe('correct')
  })

  it('records hints, answer reveal, transfer outcome, and assisted completion separately', () => {
    const lesson = reasoningLessons[0]!
    const rubric = lesson.steps[0]!.assessmentRubric
    const partial = submitAssessment(rubric, { domains: '3' }, '我不知道', 2)
    const revealed = revealAssessmentAnswer(partial, rubric, 3)
    const transferRubric = lesson.transferQuestions[0]!.assessmentRubric
    const transferRule = transferRubric.fieldRules[0]!
    const transferAttempt = submitAssessment(transferRubric, { [transferRule.fieldId]: transferRule.correctValues[0]! }, '按新场景重新判断', 0)
    const progress = { ...emptyProgress(lesson), steps: { [lesson.steps[0]!.id]: revealed }, transfer: transferAttempt }
    expect(revealed).toMatchObject({ answerRevealed: true, completedWithAnswer: true, hintLevel: 3 })
    expect(progressSummary(lesson, progress)).toMatchObject({ independent: 0, assisted: 1, transfer: 'correct' })
  })

  it('repairs incomplete legacy progress instead of crashing the workbench', () => {
    const lesson = reasoningLessons[0]!
    localStorage.setItem(LEARNING_PROGRESS_KEY, JSON.stringify({ [lesson.id]: { lessonId: lesson.id, scenarioId: lesson.scenarioId, currentStep: 0 } }))
    expect(loadProgress(lesson)).toEqual(emptyProgress(lesson))
    expect(JSON.parse(localStorage.getItem(LEARNING_PROGRESS_KEY) ?? '{}')[lesson.id].steps).toEqual({})
    localStorage.removeItem(LEARNING_PROGRESS_KEY)
  })

  it('registers all required specific misconception rules with three hints and a rule version', () => {
    expect(misconceptionRules).toHaveLength(8)
    misconceptionRules.forEach((rule) => { expect(rule.version).toBe('5.0.0'); expect(rule.hints).toHaveLength(3); expect(scenarioById.has(rule.reviewScenarioId)).toBe(true) })
  })

  it('safely migrates a same-scene v4 teacher draft without trusting legacy assessment data', () => {
    const base = reasoningLessons[0]!
    const legacy: Record<string, unknown> = { ...structuredClone(base), schemaVersion: '4.0.0', title: '旧草稿标题' }
    const result = migrateOrParseLesson(legacy, base)
    expect(result.migrated).toBe(true)
    expect(result.lesson).toMatchObject({ schemaVersion: '5.0.0', title: '旧草稿标题', contentOrigin: 'teacher-draft', reviewStatus: 'pending-review', reviewer: null })
    expect(result.lesson?.steps[0]?.assessmentRubric).toEqual(base.steps[0]!.assessmentRubric)
  })

  it.each([
    [2, 0, '线形'], [3, 0, '平面三角形'], [4, 0, '正四面体'], [3, 1, '三角锥'], [2, 2, 'V 形'], [4, 1, '变形四面体（跷跷板形）'], [3, 2, 'T 形'], [2, 3, '线形'], [5, 0, '三角双锥'], [6, 0, '八面体'],
  ])('supports AXmEn geometry combinations without claiming a substance', (bonding, lonePairs, expected) => {
    expect(deriveVsepr({ centralAtom: 'X', bondingDomains: bonding, lonePairs })).toMatchObject({ supported: true, molecularGeometry: expected })
  })

  it('rejects invalid geometry combinations and invalid multiple-bond domain counts', () => {
    expect(deriveVsepr({ centralAtom: 'X', bondingDomains: 6, lonePairs: 4 }).supported).toBe(false)
    expect(deriveVsepr({ centralAtom: 'X', bondingDomains: 2, lonePairs: 0, multipleBondDomains: 3 }).supported).toBe(false)
  })
})

describe('Stage 5 complete conventional unit cells', () => {
  const expected = {
    SC: { particles: 8, counts: { A: 1 }, coordination: 6 },
    BCC: { particles: 9, counts: { A: 2 }, coordination: 8 },
    FCC: { particles: 14, counts: { A: 4 }, coordination: 12 },
    CsCl: { particles: 9, counts: { Cl: 1, Cs: 1 }, coordination: 8 },
    NaCl: { particles: 27, counts: { Cl: 4, Na: 4 }, coordination: 6 },
    diamond: { particles: 18, counts: { C: 8 }, coordination: 4 },
  } as const

  it.each(Object.keys(expected) as Array<keyof typeof expected>)('contains the full deterministic site set for %s', (lattice) => {
    const definition = cellDefinitions[lattice]; const result = expected[lattice]
    expect(definition.particles).toHaveLength(result.particles)
    expect(effectiveCellCounts(definition)).toEqual(result.counts)
    definition.particles.forEach((particle) => { expect(particle.id).toBeTruthy(); expect(particle.fractional.every((value) => value >= 0 && value <= 1)).toBe(true); expect(particle.contribution).toBe(1 / particle.sharedBy) })
    definition.periodicBasis.forEach((site) => expect(periodicCoordination(definition, site.id)).toBe(definition.coordinationNumbers[site.element] ?? result.coordination))
  })

  it('uses a true n cubed cell replication set', () => {
    expect(replicatedCells([1, 1, 1])).toHaveLength(1)
    expect(replicatedCells([2, 2, 2])).toHaveLength(8)
    expect(replicatedCells([3, 3, 3])).toHaveLength(27)
    expect(new Set(replicatedCells([3, 3, 3]).map((cell) => cell.id)).size).toBe(27)
  })

  it('contains NaCl edge/body sites and complete diamond FCC plus four internal sites', () => {
    expect(cellDefinitions.NaCl.particles.filter((item) => item.position === 'edge')).toHaveLength(12)
    expect(cellDefinitions.NaCl.particles.filter((item) => item.position === 'body')).toHaveLength(1)
    expect(cellDefinitions.diamond.particles.filter((item) => item.position === 'corner')).toHaveLength(8)
    expect(cellDefinitions.diamond.particles.filter((item) => item.position === 'face')).toHaveLength(6)
    expect(cellDefinitions.diamond.particles.filter((item) => item.position === 'internal')).toHaveLength(4)
  })
})
