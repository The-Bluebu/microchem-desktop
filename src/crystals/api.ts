import { z } from 'zod'
import { CrystalCandidateSchema, CrystalStructureSchema, type CrystalCandidate } from './schema'
const base = '/crystal-library/v1/'
async function checkedJson(path: string, hash?: string, signal?: AbortSignal) {
  const response = await fetch(base + path, { signal })
  if (!response.ok) throw new Error(`本地晶胞包读取失败（${response.status}）`)
  const bytes = await response.arrayBuffer()
  if (hash) {
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const actual = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
    if (actual !== hash) throw new Error('晶胞资产哈希不一致，请重新导入完整内容包')
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown
}
export async function loadCrystalIndex() {
  const manifest = z.object({ schemaVersion: z.literal('1.0.0'), assetHashes: z.record(z.string(), z.string()) }).parse(await checkedJson('manifest.json'))
  return z.array(CrystalCandidateSchema).parse(await checkedJson('index.json', manifest.assetHashes['index.json']))
}
export async function loadCrystal(c: CrystalCandidate, signal?: AbortSignal) {
  if (!c.assetPath || !/^structures\/[a-z0-9-]+\.json$/.test(c.assetPath) || !c.assetSha256) throw new Error(c.reason || '该候选尚无可用晶胞')
  return CrystalStructureSchema.parse(await checkedJson(c.assetPath, c.assetSha256, signal))
}
