import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument, executeSceneCommands, isSafeNotebookScreenshot, MAX_NOTE_SCREENSHOT_URL_CHARS, type SceneMeasurement, type SceneViewEvidence } from '../core'
import { Notebook, StepEditor } from './SceneRecords'
import { notebookJson, notebookMarkdown } from './notebookExport'

afterEach(cleanup)

it('stores a valid teaching pause and keeps an invalid entry visible for correction', () => {
  const change = vi.fn()
  render(<StepEditor step={{
    id: 's1', title: '第一步', description: '', cameras: [], viewAssignments: [], visibleStructureIds: [], annotationIds: [], origin: 'user',
  }} index={0} total={1} change={change} reorder={() => {}} capture={() => {}} play={() => {}} />)
  const pause = screen.getByRole('spinbutton', { name: '停留秒数' })
  fireEvent.change(pause, { target: { value: '3700' } })
  fireEvent.blur(pause)
  expect(screen.getByRole('alert')).toHaveTextContent('0 到 3600')
  expect(pause).toHaveValue(3700)
  expect(change).not.toHaveBeenCalled()
  fireEvent.change(pause, { target: { value: '3.5' } })
  fireEvent.blur(pause)
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ step: expect.objectContaining({ pauseSeconds: 3.5 }) }))
})

it('retains a note draft when the scene rejects save', () => {
  const change = vi.fn(() => false)
  render(<Notebook scene={createSceneDocument()} change={change} />)
  fireEvent.click(screen.getByRole('button', { name: '新建笔记' }))
  fireEvent.change(screen.getByRole('textbox', { name: '笔记正文' }), { target: { value: '  观察原文\n下一行  ' } })
  fireEvent.click(screen.getByRole('button', { name: '保存笔记' }))
  expect(screen.getByRole('textbox', { name: '笔记正文' })).toHaveValue('  观察原文\n下一行  ')
  expect(screen.getByRole('alert')).toHaveTextContent('草稿已保留')
  expect(screen.getByRole('button', { name: '新建笔记' })).toBeDisabled()
})

it('exports original note text, evidence coordinates and linked annotation provenance', () => {
  const text = '  原文\n# 第二行\n~~~\n' + '`'.repeat(3) + '\n<括号>'
  const measurement: SceneMeasurement = {
    id: 'm1', structureId: 'water', structureRevision: 2, kind: 'distance',
    pointIds: ['a1', 'a2'], coordinates: [[0, 0, 0], [0.957, 0, 0]],
    value: .957, unit: 'Å', coordinateMode: 'cartesian', method: '欧氏距离',
  }
  const scene = executeSceneCommands(createSceneHistory(createSceneDocument('水 [课堂]')), [
    { type: 'structure.add', structure: { id: 'water', title: '水', sourceId: 'catalog-water', kind: 'molecule' } },
    { type: 'measurement.upsert', measurement },
    { type: 'annotation.upsert', annotation: { id: 'annotation', text: '对照标注', structureId: 'water', measurementId: 'm1', origin: 'ai' } },
    { type: 'note.upsert', note: {
      id: 'note', title: '初稿', text, evidence: [measurement],
      references: [{ origin: 'experiment', sourceId: 'catalog-water', license: 'CC0', conditions: '气相',
        reviewStatus: 'unreviewed', limitations: ['样本坐标'] }],
    } },
  ]).document
  const json = JSON.parse(notebookJson(scene))
  expect(json.notes[0].text).toBe(text)
  expect(json.notes[0].evidence[0].coordinates).toEqual(measurement.coordinates)
  expect(json.notes[0].annotationReferences[0]).toMatchObject({ text: '对照标注', origin: 'ai' })
  const markdown = notebookMarkdown(scene)
  expect(markdown).toContain('水 \\[课堂\\]')
  expect(markdown).toContain('`'.repeat(4) + 'text\n' + text + '\n' + '`'.repeat(4))
  expect(markdown).toContain('选择 a2 · (0.957, 0, 0)')
  expect(markdown).toContain('AI 草稿')
  expect(markdown).toContain('许可 CC0')
})

const pngPrefix = 'data:image/png;base64,'
const pngFixture = pngPrefix + 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XnT8AAAAASUVORK5CYII='
const view: SceneViewEvidence = {
  title: '水的立体视角',
  sourceId: 'water-model',
  sourceRevision: 'catalog-v1-2026',
  camera: [0, 1.5, 2, 20, 0, 0, 0, 1],
  png: pngFixture,
}

it('attaches a selected view only when requested and saves an independent camera copy', () => {
  const change = vi.fn()
  const offered = { ...view, camera: [...view.camera] }
  render(<Notebook scene={createSceneDocument()} change={change} viewEvidence={offered} />)
  fireEvent.click(screen.getByRole('button', { name: '新建笔记' }))
  expect(screen.queryByText(/视角快照 · 水/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '附加当前视角' }))
  expect(screen.getByText('视角快照 · 水的立体视角')).toBeInTheDocument()
  expect(screen.getByAltText('水的立体视角 的视角截图')).toHaveAttribute('src', pngFixture)
  offered.camera[0] = 99
  fireEvent.click(screen.getByRole('button', { name: '保存笔记' }))
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ note: expect.objectContaining({ viewEvidence: view }) }))
})

it('round-trips optional view evidence, bounds PNG files, and keeps Markdown standalone', () => {
  const document = createSceneHistory(createSceneDocument())
  const note = { id: 'view-note', title: '记录', text: '附上当前视角', viewEvidence: view }
  const scene = executeSceneCommands(document, [{ type: 'note.upsert', note }]).document
  const reloaded = decodeSceneDocument(encodeSceneDocument(scene))
  expect(reloaded.notes[0]?.viewEvidence).toEqual(view)
  expect(JSON.parse(notebookJson(reloaded)).notes[0].viewEvidence).toEqual(view)
  const markdown = notebookMarkdown(reloaded)
  expect(markdown).toContain('相机参数 (0, 1.5, 2, 20, 0, 0, 0, 1)')
  expect(markdown).toContain('PNG 截图保存在 JSON 导出中')
  expect(markdown).not.toContain('data:image')
  expect(isSafeNotebookScreenshot(pngFixture)).toBe(true)
  expect(isSafeNotebookScreenshot(pngFixture.replace('image/png', 'image/gif'))).toBe(false)
  expect(isSafeNotebookScreenshot(pngPrefix + 'A'.repeat(MAX_NOTE_SCREENSHOT_URL_CHARS))).toBe(false)
  const bytes = atob(pngFixture.slice(pngPrefix.length))
  const oversizedWidth = bytes.slice(0, 16) + String.fromCharCode(0, 0, 4, 1) + bytes.slice(20)
  expect(isSafeNotebookScreenshot(pngPrefix + btoa(oversizedWidth))).toBe(false)
  expect(() => executeSceneCommands(document, [{
    type: 'note.upsert', note: { ...note, viewEvidence: { ...view, png: pngPrefix + 'bm90IGFuIGltYWdl' } },
  }])).toThrow('截图必须')
})
