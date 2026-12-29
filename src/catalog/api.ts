import { CatalogEntitySchema, ContentPackManifestSchema, type CatalogEntity, type ContentPackManifest } from './schema'

export interface CatalogRecord { entity: CatalogEntity; pack: ContentPackManifest }
export interface CatalogLoadIssue { packId: string; field: string; message: string }
export interface CatalogLoadResult { records: CatalogRecord[]; packs: ContentPackManifest[]; issues: CatalogLoadIssue[] }

export const PACK_IDS = ['core-molecules', 'core-crystals', 'biomolecule-gallery'] as const
const INSTALLED_KEY = 'microchem:installed-content-packs:v1'

export function installedExtensionPacks(): string[] {
  try { return JSON.parse(localStorage.getItem(INSTALLED_KEY) ?? '[]') as string[] } catch { return [] }
}

export function setExtensionInstalled(packId: string, installed: boolean): void {
  const values = new Set(installedExtensionPacks())
  if (installed) values.add(packId); else values.delete(packId)
  localStorage.setItem(INSTALLED_KEY, JSON.stringify([...values]))
}

async function loadPack(packId: string, includeEntities = true): Promise<{ pack?: ContentPackManifest; records: CatalogRecord[]; issues: CatalogLoadIssue[] }> {
  const issues: CatalogLoadIssue[] = []
  try {
    const manifestResponse = await fetch(`/content-packs/${packId}/manifest.json`)
    if (!manifestResponse.ok) throw new Error(`内容包清单读取失败（HTTP ${manifestResponse.status}）`)
    const manifestResult = ContentPackManifestSchema.safeParse(await manifestResponse.json())
    if (!manifestResult.success) {
      manifestResult.error.issues.forEach((issue) => issues.push({ packId, field: issue.path.join('.'), message: issue.message }))
      return { records: [], issues }
    }
    if (!includeEntities) return { pack: manifestResult.data, records: [], issues }
    const entitiesResponse = await fetch(`/content-packs/${packId}/entities.json`)
    if (!entitiesResponse.ok) throw new Error(`内容包实体读取失败（HTTP ${entitiesResponse.status}）`)
    const payload = await entitiesResponse.json() as unknown
    if (!Array.isArray(payload)) throw new Error('entities.json 必须是数组')
    const records: CatalogRecord[] = []
    payload.forEach((candidate, index) => {
      const result = CatalogEntitySchema.safeParse(candidate)
      if (result.success) records.push({ entity: result.data, pack: manifestResult.data })
      else result.error.issues.forEach((issue) => issues.push({ packId, field: `entities.${index}.${issue.path.join('.')}`, message: issue.message }))
    })
    return { pack: manifestResult.data, records, issues }
  } catch (error) {
    issues.push({ packId, field: '(pack)', message: error instanceof Error ? error.message : '内容包加载失败' })
    return { records: [], issues }
  }
}

export async function loadCatalog(): Promise<CatalogLoadResult> {
  const installed = new Set(installedExtensionPacks())
  const loaded = await Promise.all(PACK_IDS.map((packId) => loadPack(packId, packId !== 'biomolecule-gallery' || installed.has(packId))))
  const packs = loaded.flatMap((item) => item.pack ? [item.pack] : [])
  const records = loaded.flatMap((item) => item.records).filter((record) => record.pack.tier === 'core' || installed.has(record.pack.packId))
  return { records, packs, issues: loaded.flatMap((item) => item.issues) }
}

export function structureUrl(record: CatalogRecord): string {
  const safe = record.entity.structurePath.split('/').map(encodeURIComponent).join('/')
  return `/content-packs/${encodeURIComponent(record.pack.packId)}/${safe}`
}

export function previewUrl(record: CatalogRecord): string { return `/catalog-previews/${encodeURIComponent(record.pack.packId)}/${encodeURIComponent(record.entity.id)}.png` }
