import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CatalogRecord } from './api'
import { formatChemicalFormula, formulaKey, localizationIndex, localizedCrystalName, localizedName } from './localization'
import { searchCatalog, type CatalogFilters } from './search'
import { CatalogEntitySchema, ContentPackManifestSchema } from './schema'
import { CrystalCandidateSchema } from '../crystals/schema'
import { searchCrystals } from '../crystals/search'

function json(relative: string): unknown {
  return JSON.parse(readFileSync(resolve(relative), 'utf8'))
}

const packs = ['core-molecules', 'core-crystals', 'biomolecule-gallery'] as const
const records = packs.flatMap((packId): CatalogRecord[] => {
  const directory = 'public/content-packs/' + packId
  const pack = ContentPackManifestSchema.parse(json(directory + '/manifest.json'))
  const entities = CatalogEntitySchema.array().parse(json(directory + '/entities.json'))
  return entities.map((entity) => ({ entity, pack }))
})
const crystals = CrystalCandidateSchema.array().parse(json('public/crystal-library/v1/index.json'))
const filters: CatalogFilters = { kind: 'all', source: 'all', teaching: 'all', offline: 'all', topic: 'all', category: 'all' }

describe('v3 stable-ID name overlay', () => {
  it('assigns a name-processing state to each active record with all original IDs and English names', () => {
    const sourceIds = [...records.map(({ entity }) => entity.id), ...crystals.map((candidate) => candidate.conceptId)]
    expect(Object.keys(localizationIndex).sort()).toEqual(sourceIds.sort())
    expect(records).toHaveLength(438)
    expect(crystals).toHaveLength(180)
    for (const { entity } of records) {
      const item = localizedName(entity)
      expect(item.englishName).toBe(entity.nameEn)
      expect(item.sourceUrl).toBeTruthy()
    }
    expect(records.filter(({ entity }) => localizedName(entity).state === 'conflict')).toHaveLength(5)
    const pending = crystals.filter((candidate) => candidate.status === 'pending')
    expect(pending).toHaveLength(6)
    for (const candidate of pending) expect(localizedCrystalName(candidate).classroom).toBe(false)
  })

  it('keeps structural isomers and different crystal phases separate in exact formulas', () => {
    const names = searchCatalog(records, 'C₂H₆O', filters).map(({ entity }) => localizedName(entity).title)
    expect(names).toEqual(expect.arrayContaining(['乙醇', '二甲醚']))
    const zinc = searchCrystals(crystals, 'zns')
    expect(zinc.map((candidate) => localizedCrystalName(candidate).title)).toEqual(['硫化锌（闪锌矿）', '硫化锌（纤锌矿）'])
    expect(new Set(zinc.map((candidate) => candidate.structureId)).size).toBe(2)
    expect(searchCrystals(crystals, 'xianxinkuang')).toEqual([zinc[1]])
  })

  it('preserves the verified AlN identity of the original COD structure', () => {
    const id = 'cod-1010514'
    expect(searchCatalog(records, 'danhualv', filters).some(({ entity }) => entity.id === id)).toBe(true)
    expect(searchCatalog(records, '硫酸钠', filters).some(({ entity }) => entity.id === id)).toBe(false)
    const entry = records.find(({ entity }) => entity.id === id)!.entity
    expect(localizedName(entry)).toMatchObject({ title: '氮化铝（纤锌矿型）', plainFormula: 'AlN', state: 'retained' })
  })

  it('finds the same candidate in Chinese, pinyin, English and the public record ID', () => {
    const find = (query: string) => searchCatalog(records, query, filters).map(({ entity }) => entity.id)
    const id = 'mol-iavreabsgihhmo-uhfffaoysa-n'
    for (const query of ['3-羟基苯甲醛', '3-qiangjibenjiaquan', '3-hydroxybenzaldehyde', 'CHEBI:16207']) {
      expect(find(query)).toContain(id)
    }
    const candidate = records.find(({ entity }) => entity.id === id)?.entity
    expect(candidate && localizedName(candidate)).toMatchObject({
      title: '3-羟基苯甲醛', state: 'candidate', identityEvidence: expect.stringContaining('/101/'),
    })
    expect(candidate?.nameZh).toBe('')
  })

  it('attaches separate bilingual naming evidence to two isomers without changing their teaching gate', () => {
    const phenols = [
      ['mol-ycimnllnpgfghc-uhfffaoysa-n', '邻苯二酚', 'ICSC 0411', '120-80-9', '289'],
      ['mol-qigbrxmkcjkvmj-uhfffaoysa-n', '对苯二酚', 'ICSC 0166', '123-31-9', '785'],
    ] as const
    for (const [id, title, recordId, cas, cid] of phenols) {
      const entity = records.find(({ entity }) => entity.id === id)!.entity
      const localized = localizedName(entity)
      expect(localized).toMatchObject({
        title, plainFormula: 'C6H6O2', state: 'source-confirmed',
        chineseNameSource: { recordId, cas },
      })
      expect(localized.chineseNameSource?.url).toContain('p_card_id=' + recordId.slice(5))
      expect(localized.sourceUrl).toBe('https://pubchem.ncbi.nlm.nih.gov/compound/' + cid)
      expect(entity.teachingSupport).toBe('machine-validated')
      expect(entity.review.teacherReviewed).toBe(false)
    }
  })

  it('preserves charge and hydrate multipliers in searchable typography', () => {
    expect(formatChemicalFormula('SO4^2-')).toBe('SO₄²⁻')
    expect(formatChemicalFormula('CaSO4·0.5H2O')).toBe('CaSO₄·0.5H₂O')
    expect(formulaKey('CO₃²⁻')).toBe(formulaKey('CO3-2'))
    expect(formulaKey('Cl2')).not.toBe(formulaKey('Cl²⁻'))
    const retained = searchCatalog(records, 'SO₄²⁻', filters).map(({ entity }) => localizedName(entity).title)
    expect(retained).toEqual(['硫酸根'])
    expect(searchCatalog(records, 'SO₄²⁺', filters)).toEqual([])
  })

  it('starts with classroom records and searches advanced records when explicitly requested', () => {
    const priority: CatalogFilters = { ...filters, scope: 'default' }
    const initial = searchCatalog(records, '', priority)
    expect(initial.some(({ entity }) => entity.kind === 'biomolecule')).toBe(false)
    expect(initial.every(({ entity }) => localizedName(entity).classroom)).toBe(true)
    expect(searchCatalog(records, '1LYZ', priority).map(({ entity }) => entity.id)).toContain('pdb-1lyz')
    expect(searchCatalog(records, '', { ...priority, scope: 'advanced' }).length).toBeGreaterThan(initial.length)
  })
})
