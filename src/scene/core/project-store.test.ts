import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { platform, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSceneDocument, encodeSceneDocument, MAX_PROJECT_BYTES } from './document'

const require = createRequire(import.meta.url)
const fs = require('node:fs/promises') as typeof import('node:fs/promises')
const store = require('../../../desktop/project-store.cjs') as {
  MAX_PROJECT_BYTES: number
  projectFingerprint(text: string): string
  readProjectFile(path: string): Promise<string>
  writeProjectFile(path: string, text: string, expectedFingerprint?: string): Promise<void>
}

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'microchem-project-test-'))
})
afterEach(async () => {
  vi.restoreAllMocks()
  if (dir) await rm(dir, { recursive: true, force: true })
})

describe('desktop project store', () => {
  it('round-trips UTF-8 and replaces the target without leaving a working file', async () => {
    expect(store.MAX_PROJECT_BYTES).toBe(MAX_PROJECT_BYTES)
    const file = join(dir, '课堂课件.microchem')
    const first = encodeSceneDocument(createSceneDocument('课堂'))
    const second = encodeSceneDocument(createSceneDocument('修订'))
    await store.writeProjectFile(file, first)
    expect(await store.readProjectFile(file)).toBe(first)
    await Promise.all([store.writeProjectFile(file, first), store.writeProjectFile(file, second)])
    expect(await store.readProjectFile(file)).toBe(second)
    expect(await readdir(dir)).toEqual(['课堂课件.microchem'])
  })

  it('rejects a queued tracked write that has an older fingerprint', async () => {
    const file = join(dir, 'tracked.microchem')
    const initial = encodeSceneDocument(createSceneDocument('初稿'))
    const first = encodeSceneDocument(createSceneDocument('教师修改'))
    const second = encodeSceneDocument(createSceneDocument('旧副本'))
    await store.writeProjectFile(file, initial)
    const fingerprint = store.projectFingerprint(initial)
    const outcomes = await Promise.allSettled([
      store.writeProjectFile(file, first, fingerprint), store.writeProjectFile(file, second, fingerprint),
    ])
    expect(outcomes).toMatchObject([{ status: 'fulfilled' }, { status: 'rejected', reason: { code: 'conflict' } }])
    expect(await readFile(file, 'utf8')).toBe(first)
    expect(await readdir(dir)).toEqual(['tracked.microchem'])
  })

  it.runIf(platform() === 'win32')('retries a blocked replacement without discarding the original', async () => {
    const file = join(dir, 'tracked.microchem')
    const initial = encodeSceneDocument(createSceneDocument('初稿'))
    const updated = encodeSceneDocument(createSceneDocument('修订'))
    await store.writeProjectFile(file, initial)
    const rename = vi.spyOn(fs, 'rename').mockImplementationOnce(async () => {
      expect(await readFile(file, 'utf8')).toBe(initial)
      throw Object.assign(new Error('Windows sharing violation'), { code: 'EPERM' })
    })
    await store.writeProjectFile(file, updated, store.projectFingerprint(initial))
    expect(rename).toHaveBeenCalledTimes(2)
    expect(await readFile(file, 'utf8')).toBe(updated)
    expect(await readdir(dir)).toEqual(['tracked.microchem'])
  })

  it.runIf(platform() === 'win32')('preserves an external edit that lands during the retry window', async () => {
    const file = join(dir, 'tracked.microchem')
    const initial = encodeSceneDocument(createSceneDocument('初稿'))
    const external = encodeSceneDocument(createSceneDocument('外部更新'))
    const updated = encodeSceneDocument(createSceneDocument('修订'))
    await store.writeProjectFile(file, initial)
    const rename = vi.spyOn(fs, 'rename').mockImplementationOnce(async () => {
      await writeFile(file, external)
      throw Object.assign(new Error('Windows sharing violation'), { code: 'EPERM' })
    })
    await expect(store.writeProjectFile(file, updated, store.projectFingerprint(initial))).rejects.toMatchObject({ code: 'conflict' })
    expect(rename).toHaveBeenCalledTimes(1)
    expect(await readFile(file, 'utf8')).toBe(external)
    expect(await readdir(dir)).toEqual(['tracked.microchem'])
  })

  it.runIf(platform() === 'win32')('reports a persistent Windows lock and leaves the original intact', async () => {
    const file = join(dir, 'tracked.microchem')
    const initial = encodeSceneDocument(createSceneDocument('初稿'))
    const updated = encodeSceneDocument(createSceneDocument('修订'))
    await store.writeProjectFile(file, initial)
    const rename = vi.spyOn(fs, 'rename').mockRejectedValue(Object.assign(new Error('Windows sharing violation'), { code: 'EPERM' }))
    await expect(store.writeProjectFile(file, updated, store.projectFingerprint(initial))).rejects.toMatchObject({ code: 'replace-denied' })
    expect(rename).toHaveBeenCalledTimes(5)
    expect(await readFile(file, 'utf8')).toBe(initial)
    expect(await readdir(dir)).toEqual(['tracked.microchem'])
  })

  it('rejects invalid content without overwriting a valid project', async () => {
    const file = join(dir, 'class.microchem')
    const valid = encodeSceneDocument(createSceneDocument())
    await store.writeProjectFile(file, valid)
    await expect(store.writeProjectFile(file, '{')).rejects.toMatchObject({ code: 'invalid-json' })
    await expect(store.writeProjectFile(file, '{"schemaVersion":2}'))
      .rejects.toMatchObject({ code: 'unsupported-version' })
    await expect(store.writeProjectFile(file, '晶'.repeat(MAX_PROJECT_BYTES)))
      .rejects.toMatchObject({ code: 'size' })
    expect(await readFile(file, 'utf8')).toBe(valid)
  })

  it('rejects invalid UTF-8, nonspecific paths, directories, and oversized input', async () => {
    const file = join(dir, 'invalid.microchem')
    await writeFile(file, Buffer.from([255, 254, 1]))
    await expect(store.readProjectFile(file)).rejects.toMatchObject({ code: 'encoding' })
    await writeFile(file, Buffer.alloc(MAX_PROJECT_BYTES + 1))
    await expect(store.readProjectFile(file)).rejects.toMatchObject({ code: 'size' })
    await expect(store.readProjectFile('relative.microchem')).rejects.toMatchObject({ code: 'invalid-path' })
    const directory = join(dir, 'folder.microchem')
    await mkdir(directory)
    await expect(store.readProjectFile(directory)).rejects.toMatchObject({ code: 'not-a-file' })
  })
})
