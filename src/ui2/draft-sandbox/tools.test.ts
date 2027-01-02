import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSceneDocument } from '../../scene/core'
import { classroomSources, type SourceRecord } from '../../scene/ui/sources'
import { displaySites } from '../../crystals/geometry'
import { NativeDraftSandbox, emptyPresentation } from './tools'
import { P3ToolError } from './types'
import { ReactionPlaybackRuntime } from '../../reactions/agent/runtime'
import { SimulationTimeline } from '../../reactions/simulation/timeline'
import { searchReactions } from '../../reactions/agent/local-tools'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const sources = [...classroomSources]
const crystalId = 'crystal-sodium-chloride-halite'
const crystalStructure = JSON.parse(fs.readFileSync(path.join(root, 'public', 'crystal-library', 'v1', 'structures', 'cod-9003308.json'), 'utf8'))
sources.push({
  id: crystalId, kind: 'crystal', name: '氯化钠', formula: 'NaCl', search: ['NaCl', 'sodium chloride', 'halite'],
  category: '实验坐标', source: 'COD', revision: 'test-crystal-rev', limitation: '测试用真实晶胞数据',
  review: '待教师审核', references: [{ label: 'COD 9003308 fixture' }], candidate: { assetPath: 'fixture' },
} as unknown as SourceRecord)
const loadModel = async (record: SourceRecord) => {
  if (record.kind === 'crystal') return { kind: 'crystal' as const, structure: crystalStructure }
  const file = path.join(root, 'public', record.coordinates!.path)
  return { kind: 'molecule' as const, data: fs.readFileSync(file, 'utf8'), format: record.coordinates!.format }
}
const dihedralFixtureSdf = [
  'Torsion fixture', '  Microchem  native fixture', '', '  4  3  0  0  0  0            999 V2000',
  '    1.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    0.0000    1.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    0.0000    1.0000    1.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0  0  0  0', '  2  3  1  0  0  0  0', '  3  4  1  0  0  0  0', 'M  END', '$$$$', '',
].join('\n')
const ctx = { taskId: 'p3-test-task', nodeId: 'n1', scopeId: 'lineage-test', projectId: 'project-test', signal: new AbortController().signal }
const makeSandbox = () => new NativeDraftSandbox({ initialDocument: createSceneDocument('AI 测试草稿'), sources: async () => sources, loadModel })

async function commit(sandbox: NativeDraftSandbox, outcome: Awaited<ReturnType<NativeDraftSandbox['execute']>>) {
  const state = sandbox.snapshot
  sandbox.commit({ document: outcome.document ?? state.document, presentation: outcome.presentation ?? state.presentation })
  return outcome
}

describe('P3 native draft sandbox — real coordinates, not hardcoded values', () => {
  it('treats the returned kind any as a reusable no-filter resource search input', async () => {
    const sandbox = makeSandbox()
    const found = await sandbox.execute('resource.search', { query: 'NaCl', kind: 'any' }, ctx)
    const results = found.output.results as unknown as Array<{ kind: string; sourceId: string }>
    expect(found.output.kind).toBe('any')
    expect(results.some(item => item.kind === 'crystal' && item.sourceId === crystalId)).toBe(true)
  })

  it('composes NH3/CH4, computes both angles from real XYZ coordinates, writes explanation + displays', async () => {
    const sandbox = makeSandbox()
    const a = await commit(sandbox, await sandbox.execute('scene.add_structure', { query: 'NH3', slot: 'left' }, ctx))
    const b = await commit(sandbox, await sandbox.execute('scene.add_structure', { query: 'CH4', slot: 'right' }, ctx))
    const nh3 = String(a.output.structureId); const ch4 = String(b.output.structureId)
    expect(a.output.title).toBe('氨'); expect(b.output.title).toBe('甲烷')
    expect(sandbox.snapshot.document.views.map(view => [view.id, view.structureId])).toEqual([['left', nh3], ['right', ch4]])

    const angleA = await commit(sandbox, await sandbox.execute('measurement.angle', { structureId: nh3, points: ['H 2', 'N 1', 'H 3'] }, { ...ctx, nodeId: 'm-nh3' }))
    const angleB = await commit(sandbox, await sandbox.execute('measurement.angle', { structureId: ch4, points: ['H 2', 'C 1', 'H 3'] }, { ...ctx, nodeId: 'm-ch4' }))
    expect(Number(angleA.output.value)).toBeCloseTo(106.7042065571911, 9)
    expect(Number(angleB.output.value)).toBeCloseTo(109.47122063449069, 9)
    expect(angleA.output.unit).toBe('°'); expect(angleA.output.method).toContain('笛卡尔三点夹角')
    expect(Number(angleA.output.value)).not.toBe(107)

    const view = await commit(sandbox, await sandbox.execute('view.update', { viewRef: 'both', display: 'space-filling', background: 'dark', labels: true }, { ...ctx, nodeId: 'style' }))
    expect(view.output).toMatchObject({ synchronizeViews: false })
    const docAfterStyle = sandbox.snapshot.document
    expect(docAfterStyle.views.every(item => item.display === 'space-filling' && item.background === 'dark')).toBe(true)
    expect(docAfterStyle.structures).toHaveLength(2); expect(docAfterStyle.measurements).toHaveLength(2)
    expect(sandbox.snapshot.presentation.labels).toEqual({ left: true, right: true })

    const note = await commit(sandbox, await sandbox.execute('teaching.explain', {
      title: '键角对比讲解草稿', text: '氨的 H–N–H 与甲烷的 H–C–H 都由本机坐标计算，请对照数值与模型来源。', structureRefs: [nh3, ch4],
    }, { ...ctx, nodeId: 'explain' }))
    expect(note.output.pending).toBe(true); expect(note.output.evidenceCount).toBe(2)
    const final = sandbox.snapshot.document
    expect(final.notes).toHaveLength(1); expect(final.notes[0]!.evidence).toHaveLength(2)
    expect(final.notes[0]!.evidence.map(item => Number(item.value.toFixed(4))).sort()).toEqual([106.7042, 109.4712])
    expect(final.notes[0]!.references.length).toBeGreaterThan(0)
    expect(final.structures.map(item => item.title).sort()).toEqual(['氨', '甲烷'])
  })

  it('uses real crystal structure + minimumImage for periodic distance and does not mutate on bad args', async () => {
    const sandbox = makeSandbox()
    const added = await commit(sandbox, await sandbox.execute('scene.add_structure', { sourceId: crystalId, slot: 'left' }, { ...ctx, nodeId: 'add-nacl' }))
    const sites = displaySites(crystalStructure, 1)
    const indexNa = sites.findIndex(item => item.site.element === 'Na' && item.fractional.every((value, axis) => Math.abs(value - [0, 0, 0][axis]!) < 1e-9))
    const indexCl = sites.findIndex(item => item.site.element === 'Cl' && item.fractional[0] === 0 && item.fractional[1] === 0 && Math.abs(item.fractional[2]! - 0.5) < 1e-9)
    const label = (index: number) => `${sites[index]!.site.element} ${index + 1}`
    expect(indexNa).toBeGreaterThanOrEqual(0); expect(indexCl).toBeGreaterThanOrEqual(0)
    const measured = await commit(sandbox, await sandbox.execute('measurement.distance', {
      structureId: String(added.output.structureId), points: [label(indexNa), label(indexCl)], periodic: true,
    }, { ...ctx, nodeId: 'periodic-distance' }))
    expect(measured.output.coordinateMode).toBe('minimum-image')
    expect(measured.output.unit).toBe('Å')
    expect(Number(measured.output.value)).toBeCloseTo(2.82005, 5)
    expect(measured.output.method).toContain('最小镜像')
    const before = sandbox.snapshot.document
    await expect(sandbox.execute('measurement.distance', { structureId: String(added.output.structureId), points: ['Na 1', 'Cl 999'], periodic: true }, { ...ctx, nodeId: 'bad' })).rejects.toBeInstanceOf(P3ToolError)
    expect(sandbox.snapshot.document).toBe(before)
    await expect(sandbox.execute('scene.add_structure', { query: '完全不存在的化学物质XYZ' }, ctx)).rejects.toMatchObject({ code: 'not-found' })
    await expect(sandbox.execute('scene.add_structure', { query: 'C' }, ctx)).rejects.toMatchObject({ code: 'ambiguous' })
  })

  it('applies an allowed crystal supercell and records camera intent without changing scientific measurements', async () => {
    const sandbox = makeSandbox()
    await commit(sandbox, await sandbox.execute('scene.add_structure', { sourceId: crystalId, slot: 'left' }, { ...ctx, nodeId: 'add-crystal-view' }))
    const updated = await commit(sandbox, await sandbox.execute('view.update', { viewRef: 'left', supercellSize: 2, cameraAction: 'top' }, { ...ctx, nodeId: 'crystal-view' }))
    expect(sandbox.snapshot.document.views.find(view => view.id === 'left')?.crystalSupercell).toEqual([2, 2, 2])
    expect(updated.presentation?.cameraActions).toContainEqual({ id: `${ctx.taskId}:crystal-view:left`, taskId: ctx.taskId, viewId: 'left', action: 'top' })
    expect(updated.reviewItems.every(item => item.changes.every(change => ['structures', 'views', 'measurements', 'teaching'].includes(change.collection)))).toBe(true)
    expect(sandbox.snapshot.document.measurements).toHaveLength(0)
    const moleculeSandbox = makeSandbox()
    await commit(moleculeSandbox, await moleculeSandbox.execute('scene.add_structure', { query: 'NH3', slot: 'left' }, ctx))
    await expect(moleculeSandbox.execute('view.update', { viewRef: 'left', supercellSize: 2 }, { ...ctx, nodeId: 'not-crystal' })).rejects.toMatchObject({ code: 'unsupported' })
  })

  it('calculates a signed dihedral from four real SDF coordinates and refuses duplicate/degenerate points', async () => {
    const record = { id: 'torsion-fixture', kind: 'molecule', name: '扭转结构测试', formula: 'C4H10', search: ['torsion fixture'], category: '本机结构', source: 'fixture', revision: 'sdf-v1', limitation: 'synthetic geometry fixture', review: 'fixture', references: [], coordinates: { path: 'unused.sdf', format: 'sdf' } } as unknown as SourceRecord
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('二面角测试'), sources: async () => [record], loadModel: async () => ({ kind: 'molecule', data: dihedralFixtureSdf, format: 'sdf' }) })
    const added = await commit(sandbox, await sandbox.execute('scene.add_structure', { sourceId: 'torsion-fixture', slot: 'left' }, { ...ctx, nodeId: 'add-torsion' }))
    expect(added.output.pointLabels).toEqual(['C 1', 'C 2', 'C 3', 'C 4'])
    const measured = await commit(sandbox, await sandbox.execute('measurement.dihedral', { structureId: added.output.structureId, points: added.output.pointLabels }, { ...ctx, nodeId: 'torsion-measure' }))
    expect(measured.output).toMatchObject({ kind: 'dihedral', unit: '°', pointLabels: ['C 1', 'C 2', 'C 3', 'C 4'] })
    expect(Number(measured.output.value)).toBeCloseTo(-90, 9)
    expect(sandbox.snapshot.document.measurements[0]).toMatchObject({ kind: 'dihedral', pointIds: ['atom:0', 'atom:1', 'atom:2', 'atom:3'], structureRevision: 0 })
    const before = sandbox.snapshot.document
    await expect(sandbox.execute('measurement.dihedral', { structureId: added.output.structureId, points: ['C 1', 'C 2', 'C 2', 'C 4'] }, { ...ctx, nodeId: 'duplicate-points' })).rejects.toMatchObject({ code: 'invalid-argument' })
    expect(sandbox.snapshot.document).toBe(before)
  })

  it('reuses existing structure/measurement on retry instead of duplicating', async () => {
    const sandbox = makeSandbox()
    const first = await commit(sandbox, await sandbox.execute('scene.add_structure', { query: 'NH3', slot: 'left' }, { ...ctx, nodeId: 'add' }))
    const again = await commit(sandbox, await sandbox.execute('scene.add_structure', { query: 'NH3', slot: 'left' }, { ...ctx, nodeId: 'add' }))
    expect(again.output.reused).toBe(true); expect(again.output.structureId).toBe(first.output.structureId)
    expect(sandbox.snapshot.document.structures).toHaveLength(1)
    const m1 = await commit(sandbox, await sandbox.execute('measurement.angle', { structureId: first.output.structureId, points: ['H 2', 'N 1', 'H 3'] }, { ...ctx, nodeId: 'm' }))
    const m2 = await commit(sandbox, await sandbox.execute('measurement.angle', { structureId: first.output.structureId, points: ['H 2', 'N 1', 'H 3'] }, { ...ctx, nodeId: 'm' }))
    expect(m2.output.reused).toBe(true); expect(m2.output.measurementId).toBe(m1.output.measurementId)
    expect(sandbox.snapshot.document.measurements).toHaveLength(1)
  })

  it.each([
    ['Zn(s) + H^+(aq) -> Zn^2+(aq) + H2(g)', 'Zn(s) + 2 H^+(aq) → Zn^2+(aq) + H2(g)'],
    ['I^-(aq) + IO3^-(aq) + H^+(aq) -> I2(s) + H2O(l)', '5 I^-(aq) + IO3^-(aq) + 6 H^+(aq) → 3 I2(s) + 3 H2O(l)'],
    ['KClO3(s) -> KCl(s) + O2(g)', '2 KClO3(s) → 2 KCl(s) + 3 O2(g)'],
  ])('authors and reopens a self-contained net animation: %s', async (equation, balanced) => {
    const sandbox = makeSandbox()
    const result = await commit(sandbox, await sandbox.execute('reaction.play', { equation }, ctx))
    expect(result.output).toMatchObject({ equation: balanced, verifiedOccurrence: false })
    expect(result.output.reactionId).toMatch(/^rx-net-/)
    const replay = await sandbox.execute('reaction.play', { reactionId: result.output.reactionId }, { ...ctx, nodeId:'again' })
    expect(replay.output.equation).toBe(balanced)
    expect(replay.output.theoreticalAmountsMol).toEqual(result.output.theoreticalAmountsMol)
  })
  it('asks for missing ionic phases before claiming visible solution effects', async () => {
    const sandbox = makeSandbox()
    await expect(sandbox.execute('reaction.play', { equation:'Zn(s) + H^+ -> Zn^2+ + H2(g)' }, ctx)).rejects.toThrow(/离子物态/)
    expect(sandbox.snapshot.document.reactionClips ?? []).toHaveLength(0)
    const result = await commit(sandbox, await sandbox.execute('reaction.play', {
      equation:'Zn(s) + H^+(aq) -> Zn^2+(aq) + H2(g)', focus:'macro',
    }, ctx))
    expect(result.output).toMatchObject({verifiedOccurrence:false})
    expect(sandbox.snapshot.document.reactionClips?.[0]?.layers).toMatchObject({macro:true,micro:false})
  })
  it.each(['H2 -> O2', 'Fe^2+ -> Fe^3+', 'N2 + H2 ⇌ NH3', 'C + O2 -> CO + CO2', 'H2 -> H2'])('rejects invalid or underdetermined net animation %s', async equation => {
    const sandbox = makeSandbox()
    await expect(sandbox.execute('reaction.play', { equation }, ctx)).rejects.toThrow()
    expect(sandbox.snapshot.document.reactionClips ?? []).toHaveLength(0)
  })

  it('finds and prepares a real existing reaction animation and a schema-validated experiment checkpoint', async () => {
    const sandbox = makeSandbox()
    const found = await sandbox.execute('reaction.find', { query: '氯化银' }, { ...ctx, nodeId: 'find' })
    const results = found.output.results as unknown as Array<{ reactionId: string; playable: boolean }>
    expect(results.length).toBeGreaterThan(0)
    const playable = results.find(item => item.playable)!
    expect(playable).toBeTruthy()
    const played = await commit(sandbox, await sandbox.execute('reaction.play', { reactionId: playable.reactionId }, { ...ctx, nodeId: 'play' }))
    expect(played.output.playable).toBe(true); expect(played.output.autoPlay).toBe(true)
    expect(sandbox.snapshot.presentation.playbackReactionId).toBe(playable.reactionId)
    expect((sandbox.snapshot.document.reactionClips ?? []).length).toBe(1)

    const experiment = await commit(sandbox, await sandbox.execute('experiment.prepare', {
      modelId: 'molecularShapes', parameters: { active: 'nh3', left: 1, right: 2 }, title: '分子构型测量 · AI 预填', progress: 0.9,
    }, { ...ctx, nodeId: 'experiment' }))
    expect(experiment.output.modelId).toBe('molecularShapes')
    expect(experiment.output.parameters).toMatchObject({ active: 'nh3', left: 1, right: 2 })
    expect(experiment.output.requestedProgress).toBe(0.9)
    expect(experiment.output.progress).toBe(0)
    expect(experiment.output.preparedOnly).toBe(true); expect(experiment.output.simulationRun).toBe(false)
    expect((sandbox.snapshot.document.experimentClips ?? [])[0]?.progress).toBe(0)
    expect(sandbox.snapshot.presentation.experimentModelId).toBe('molecularShapes')
    const before = sandbox.snapshot.document
    await expect(sandbox.execute('experiment.prepare', { modelId: 'molecularShapes', parameters: { active: 'nh3', left: 99, right: 2 } }, { ...ctx, nodeId: 'bad-exp' })).rejects.toMatchObject({ code: 'invalid-argument' })
    expect(sandbox.snapshot.document).toBe(before)
  })

  it('drives the registered native reaction timeline and refuses fabricated/unmounted playback state', async () => {
    const runtime = new ReactionPlaybackRuntime()
    const timeline = new SimulationTimeline(14_000, { request: () => 1, cancel: () => {} })
    const runtimeScopeId = 'project-test:lineage-test'
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('反应控制测试'), sources: async () => sources, loadModel, reactionRuntime: runtime, reactionRuntimeScopeId: runtimeScopeId })
    const found = await sandbox.execute('reaction.find', { query: '氯化银' }, { ...ctx, nodeId: 'find-rx' })
    const reactionId = String((found.output.results as unknown as Array<{ reactionId: string }>)[0]!.reactionId)
    const prepared = await commit(sandbox, await sandbox.execute('reaction.play', { reactionId }, { ...ctx, nodeId: 'play-rx' }))
    expect(prepared.output.autoPlay).toBe(true)
    const unregister = runtime.register(runtimeScopeId, reactionId, String(prepared.output.clipId), {
      snapshot: () => timeline.snapshot,
      control: (action, value) => {
        if (action === 'play' || action === 'resume') timeline.play()
        else if (action === 'pause') timeline.pause()
        else if (action === 'replay') { timeline.reset(); timeline.play() }
        else if (action === 'step') { timeline.pause(); timeline.seek(Math.min(1, timeline.snapshot.progress + .05)) }
        else if (action === 'seek') { timeline.pause(); timeline.seek(value!) }
        else if (action === 'set_speed') timeline.setSpeed(value!)
        return timeline.snapshot
      },
    })
    const moved = await sandbox.execute('reaction.control', { reactionId, action: 'seek', value: .65 }, { ...ctx, nodeId: 'seek-rx' })
    expect(moved.output).toMatchObject({ progress: .65, playing: false, source: 'mounted-native-ReactionPlayer' })
    const played = await sandbox.execute('reaction.control', { reactionId, action: 'play' }, { ...ctx, nodeId: 'start-rx' })
    expect(played.output.playing).toBe(true)
    const status = await sandbox.execute('reaction.status', { reactionId }, { ...ctx, nodeId: 'status-rx' })
    expect(status.output).toMatchObject({ progress: .65, playing: true, speed: 1 })
    await sandbox.execute('reaction.control', { reactionId, action: 'pause' }, { ...ctx, nodeId: 'pause-rx' })
    expect((await sandbox.execute('reaction.status', { reactionId }, { ...ctx, nodeId: 'status-paused' })).output.playing).toBe(false)
    unregister(); timeline.dispose()
    const lastSnapshot = await sandbox.execute('reaction.status', { reactionId }, { ...ctx, nodeId: 'unmounted' })
    expect(lastSnapshot.output).toMatchObject({ source: 'last-native-ReactionPlayer-snapshot', playing: false })
  })

  it('opens two existing reaction clips as a real paired native playback preview', async () => {
    const sandbox = makeSandbox()
    const playable = searchReactions('').filter(item => item.playable).slice(0, 2)
    expect(playable).toHaveLength(2)
    const outcome = await commit(sandbox, await sandbox.execute('reaction.compare', { primaryReactionId: playable[0]!.reactionId, secondaryReactionId: playable[1]!.reactionId }, { ...ctx, nodeId: 'compare-reactions' }))
    expect(outcome.output.clips).toHaveLength(2)
    expect(sandbox.snapshot.document.reactionClips).toHaveLength(2)
    expect(sandbox.snapshot.presentation).toMatchObject({ playbackReactionId: playable[0]!.reactionId, secondaryPlaybackReactionId: playable[1]!.reactionId })
  })

  it('discovers, opens, runs, compares and resumes only the native experiment models actually adapted', async () => {
    const sandbox = makeSandbox()
    const catalog = await sandbox.execute('experiment.catalog', { query: '石灰水' }, { ...ctx, nodeId: 'catalog' })
    expect(catalog.output.results).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'limewater', agentRun: true })]))
    const inspect = await sandbox.execute('experiment.inspect', { modelId: 'limewater' }, { ...ctx, nodeId: 'inspect' })
    expect(inspect.output).toMatchObject({ agentRun: true, nativeResultRead: true })
    expect(inspect.output.fields).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'calciumMmolPerL', unit: 'mmol/L', min: .5, max: 4 })]))
    const opened = await commit(sandbox, await sandbox.execute('experiment.open', { modelId: 'limewater' }, { ...ctx, nodeId: 'open' }))
    expect(opened.output.opened).toBe(true)
    expect(sandbox.snapshot.presentation).toMatchObject({ experimentModelId: 'limewater', experimentClipId: null })

    const first = { calciumMmolPerL: 2, alkalinityOffsetMmolPerL: 0, carbonMaximumMmolPerL: 12, plotMode: 'calciums' }
    const second = { ...first, carbonMaximumMmolPerL: 18 }
    const compared = await commit(sandbox, await sandbox.execute('experiment.compare', { modelId: 'limewater', first, second, progress: .5 }, { ...ctx, nodeId: 'compare' }))
    expect(compared.output.runs).toHaveLength(2)
    const runs = compared.output.runs as unknown as Array<{ clipId: string; nativeResult: { values: Record<string, unknown> } }>
    expect(sandbox.snapshot.document.experimentClips).toHaveLength(2)
    expect(runs.map(item => Number(item.nativeResult.values.carbonMmolPerL))).toEqual([6, 9])
    const next = await commit(sandbox, await sandbox.execute('experiment.control', { modelId: 'limewater', clipId: runs[0]!.clipId, action: 'step' }, { ...ctx, nodeId: 'step' }))
    expect(next.output.nativeResult).toBeTruthy()
    expect(Number(next.output.progress)).toBeCloseTo(.55, 8)
    expect(sandbox.snapshot.document.experimentClips).toHaveLength(2)
    expect(sandbox.snapshot.document.experimentClips?.find(item => item.id === runs[0]!.clipId)?.progress).toBeCloseTo(.55, 8)
    const before = sandbox.snapshot.document
    await expect(sandbox.execute('experiment.run', { modelId: 'unregistered', parameters: {} }, { ...ctx, nodeId: 'unsupported-run' })).rejects.toMatchObject({ code: 'unsupported' })
    expect(sandbox.snapshot.document).toBe(before)
  })

  it('preserves one control group while resetting, resuming and adjusting the other', async () => {
    const sandbox = makeSandbox()
    const modelId = 'electroplatingLab'
    const pair = await commit(sandbox, await sandbox.execute('experiment.compare', {
      modelId, first: { charge: 100 }, second: { charge: 200 }, progress: .5,
    }, { ...ctx, nodeId: 'pair' }))
    const [first, second] = pair.output.runs as unknown as { clipId: string; nativeResult: { values: { copper: { mass: number } } } }[]
    expect(second!.nativeResult.values.copper.mass).toBeCloseTo(first!.nativeResult.values.copper.mass * 2, 8)
    const args = { modelId, clipId: first!.clipId }
    const reset = await commit(sandbox, await sandbox.execute('experiment.control', { ...args, action: 'reset' }, ctx))
    expect(reset.output.progress).toBe(0)
    await commit(sandbox, await sandbox.execute('experiment.control', { ...args, action: 'seek', progress: .7, parameters: { charge: 300 } }, ctx))
    const clips = sandbox.snapshot.document.experimentClips!
    expect(clips).toHaveLength(2)
    expect(clips.find(item => item.id === first!.clipId)).toMatchObject({ progress: .7, parameters: { charge: 300 } })
    expect(clips.find(item => item.id === second!.clipId)).toMatchObject({ progress: .5, parameters: { charge: 200 } })
  })

  it('samples a nested numeric curve without writing and rejects invalid parameters and cancellation', async () => {
    const sandbox = makeSandbox()
    const modelId = 'electroplatingLab'
    const start = await commit(sandbox, await sandbox.execute('experiment.run', { modelId, parameters: { charge: 300 } }, ctx))
    const before = sandbox.snapshot.document
    const clipId = start.output.clipId
    const curve = await sandbox.execute('experiment.control', { modelId, clipId, action: 'series', field: 'copper.mass' }, ctx)
    expect(curve.output.points).toHaveLength(11)
    expect(curve.output.points).toMatchObject(expect.arrayContaining([{progress: 0, value: 0}]))
    expect(curve.document).toBeUndefined()
    await expect(sandbox.execute('experiment.control', { modelId, clipId, action: 'series', field: 'constructor' }, ctx)).rejects.toMatchObject({ code: 'invalid-argument' })
    await expect(sandbox.execute('experiment.control', { modelId, clipId, action: 'run', parameters: { charge: 500 } }, ctx)).rejects.toMatchObject({ code: 'invalid-argument' })
    await expect(sandbox.execute('experiment.control', { modelId, clipId, action: 'reset' }, { ...ctx, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: 'permission' })
    expect(sandbox.snapshot.document).toBe(before)
  })

  it('rejects non-allowlisted tool names and cannot accept model-supplied apply/save payloads', async () => {
    const sandbox = makeSandbox()
    await expect(sandbox.execute('apply' as never, { approved: true }, ctx)).rejects.toMatchObject({ code: 'permission' })
    await expect(sandbox.execute('scene.add_structure', { query: 'NH3', slot: 'left', approved: true }, ctx)).rejects.toMatchObject({ code: 'invalid-argument' })
    await expect(sandbox.execute('teaching.explain', { text: '讲解', value: 107 }, ctx)).rejects.toMatchObject({ code: 'invalid-argument' })
    expect(sandbox.snapshot.document.structures).toHaveLength(0)
    expect(sandbox.snapshot.presentation).toEqual(emptyPresentation())
  })
})

it('creates a named plot and preserves earlier edits through partial chart requests', async()=>{
  const sandbox=makeSandbox()
  const id='plot-main'
  await expect(sandbox.execute('chart.plot',{id,max:3},ctx)).rejects.toThrow()
  const inferred=await sandbox.execute('chart.plot',{formula:'x;2*x',max:4},ctx)
  expect(inferred.output.series).toEqual(['x','2*x'])
  for(const input of [{id,model:'expression',params:['x','x^2'],min:1,max:5},{id,hidden:[1]},{id,max:8}] as const){
    await commit(sandbox,await sandbox.execute('chart.plot',JSON.parse(JSON.stringify(input)),ctx))
  }
  const notes=sandbox.snapshot.document.notes
  expect(notes).toHaveLength(1)
  expect(JSON.parse(notes[0]!.text)).toMatchObject({id,formula:'x;x^2',min:1,max:8,hidden:[1]})
})

it('persists the same phosphate input, axis, unrounded state and inverse across tool edits',async()=>{
 const {readSpec,makePlot}=await import('../../reactions/charts/plots')
 const {series}=await import('../../reactions/charts/linked')
 const sandbox=makeSandbox(),id='plot-main'
 const mix={temperature:25 as const,doses:[{reagent:'H3PO4' as const,mmol:.18,ml:30},{reagent:'NaOH' as const,mmol:.6,ml:50}]}
 for(const step of [{model:'solution',mix,link:{revision:1,ml:15}},{id,changeM:{reagent:'H3PO4',M:.003}},{id,link:{revision:1,ml:15,axis:'volume'}},{id,seekPh:7}]){
  const result=await sandbox.execute('chart.plot',step,ctx)
  await commit(sandbox,result)
  const spec=readSpec(sandbox.snapshot.document.notes)!
  const plot=makePlot(spec)
  const direct=series({...mix,doses:mix.doses.map((d,i)=>i||'mix' in step?d:{...d,mmol:.09})})
  const p=direct.at(spec.link!.ml)
  expect(plot.snapshot).toEqual(p.s)
  expect(plot.x).toContain('mL')
  expect(spec.link!.revision).toBe(1)
  if(!('seekPh' in step))expect(p.ml).toBe(15)
  else {
   expect(p.pH).toBeCloseTo(7,8)
   expect(spec.link!.axis).toBe('volume')
   expect(result.output.nativeReport).toContain('10.3703')
  }
 }
})
