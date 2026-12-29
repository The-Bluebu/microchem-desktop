import { build } from 'esbuild'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const outputRoot = process.env.MICROCHEM_DESKTOP_OUTPUT_ROOT
  ? path.resolve(process.env.MICROCHEM_DESKTOP_OUTPUT_ROOT)
  : path.join(root, '.desktop-build', 'v3')
const out = path.join(outputRoot, 'reports')
await mkdir(out, { recursive: true })
const runId = randomUUID()
const input = path.join(out, 'content-audit-input-' + runId + '.cjs')
const require = createRequire(import.meta.url)
const auditData = await loadAuditData()

async function loadAuditData() {
  try {
    await build({
      stdin: {
        contents: `
          export { flagships } from './src/reactions/data/flagships';
          export { playableScenes } from './src/reactions/data/playable-scenes';
          export { referenceReactions, candidateReactions } from './src/reactions/data/library';
          export { reactionSeedAudit } from './src/reactions/data/seeds';
          export { parseFormula, validateReaction, reactionSignature } from './src/reactions/core';
        `,
        resolveDir: root,
      },
      outfile: input, platform: 'node', format: 'cjs', bundle: true, target: 'node22',
    })
    return require(input)
  } finally {
    await rm(input, { force: true })
  }
}

const { flagships, playableScenes, referenceReactions, candidateReactions, reactionSeedAudit, parseFormula, validateReaction, reactionSignature } = auditData
const verified = [...playableScenes.map(({ reaction }) => reaction), ...referenceReactions]
const all = [...verified, ...candidateReactions]
const checks = all.map((record) => ({ record, validation: validateReaction(record) }))
const invalid = checks.filter(({ validation }) => !validation.valid)
if (invalid.length || new Set(all.map((record) => reactionSignature(record))).size !== all.length) {
  throw new Error('The shipped reaction library contains an invalid or duplicate equation.')
}
for (const record of verified) {
  if (record.reviewState?.evidence !== 'source-reviewed' || !record.sources?.some((source) => source.url && source.locator)) {
    throw new Error('Missing cited location for ' + record.id)
  }
}

// A review hint for translations and phase differences. Isomers can share a
// formula, so composition matches need human identity and condition checks.
function compositionSignature(record) {
  function byFormula(term) {
    const { atoms, charge } = parseFormula(term.formula)
    const composition = JSON.stringify([Object.entries(atoms).sort(), charge])
    const speciesId = 'formula:' + createHash('sha256').update(composition).digest('hex')
    return { ...term, speciesId, phase: undefined }
  }
  const sides = { reactants: record.reactants.map(byFormula), products: record.products.map(byFormula) }
  return validateReaction(sides).valid ? reactionSignature(sides) : record.id
}
const formulaMatches = Object.values(Object.groupBy(all, compositionSignature))
  .filter((group) => group.length > 1 && group.some((entry) => entry.reviewState.evidence === 'source-reviewed'))
  .map((group) => group.map(({ id, titleZh, reviewState }) => ({ id, title: titleZh, evidence: reviewState.evidence })))

const curriculumDirectory = path.join(root, 'public', 'curriculum')
async function readCurriculum(name) {
  return JSON.parse(await readFile(path.join(curriculumDirectory, name + '.json'), 'utf8'))
}
const [{ topics }, { volumes }, { papers }] = await Promise.all([
  readCurriculum('curriculum_topics'), readCurriculum('textbook_mappings'), readCurriculum('exam_evidence'),
])
const byTopic = new Map(topics.map((topic) => [topic.id, { id: topic.id, title: topic.title, sourceReviewed: [], candidates: [], interactive: [], textbookChapters: [], examQuestions: [] }]))
for (const record of verified) for (const topic of record.topics ?? []) byTopic.get(topic)?.sourceReviewed.push(record.id)
for (const record of candidateReactions) for (const topic of record.topics ?? []) byTopic.get(topic)?.candidates.push(record.id)
for (const { reaction } of playableScenes) for (const topic of reaction.topics ?? []) byTopic.get(topic)?.interactive.push(reaction.id)
for (const { id, chapters } of volumes) for (const chapter of chapters) {
  const chapterTopics = new Set([...(chapter.topicIds ?? []), ...(chapter.units ?? []).flatMap((unit) => unit.topicIds ?? [])])
  for (const topic of chapterTopics) byTopic.get(topic)?.textbookChapters.push({ volume: id, chapter: chapter.title })
}
for (const { year, items } of papers) for (const item of items) {
  for (const topic of item.topicIds ?? item.topics ?? []) byTopic.get(topic)?.examQuestions.push({ year, question: item.number ?? item.question })
}

const sceneTypes = Object.fromEntries(Object.entries(Object.groupBy(playableScenes, (scene) => scene.kind)).map(([key, scenes]) => [key, scenes.length]))
const report = {
  schemaVersion: 1,
  distinctConservedRecords: all.length,
  sourceReviewed: verified.length,
  teacherApproved: verified.filter((record) => record.reviewState.teacher === 'approved').length,
  candidates: candidateReactions.length,
  flagshipScenes: flagships.length,
  playableReactionScenes: playableScenes.length,
  sceneTypes,
  unmet: { reviewedRecordTarget: Math.max(0, 500 - verified.length), interactiveReactionSceneTarget: Math.max(0, 200 - playableScenes.length) },
  curriculumCoverage: [...byTopic.values()],
  reviewQueue: checks.filter(({ record, validation }) => record.reviewState.teacher !== 'approved' || !validation.complete)
    .map(({ record, validation }) => ({ id: record.id, evidence: record.reviewState.evidence, teacher: record.reviewState.teacher,
      incompletePhases: !validation.complete, conditions: record.conditions ?? [], limitations: record.limitations ?? [] })),
  conditionDifferencesForReview: reactionSeedAudit.filter(({ status, note }) => status === 'duplicate' && note),
  formulaMatchesForIdentityReview: formulaMatches,
  unresolvedAnnex: reactionSeedAudit.filter(({ status }) => status === 'unresolved' || status === 'invalid'),
}
const reportPath = path.join(out, 'reaction-content-audit.json')
const pendingReport = reportPath + '.' + runId + '.tmp'
try {
  await writeFile(pendingReport, JSON.stringify(report, null, 2) + '\n')
  await rename(pendingReport, reportPath)
} finally {
  await rm(pendingReport, { force: true })
}
console.log(`Reaction content: ${report.sourceReviewed} source-reviewed, ${report.candidates} candidates, ${report.playableReactionScenes} playable scenes (${report.flagshipScenes} flagships).`)
