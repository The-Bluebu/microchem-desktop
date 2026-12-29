import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { cellDefinitions } from '../workbench/cells'
import { adaptLegacyCell } from './legacy'
import { allowedSupercells, cartesian, cellCorners, displaySites, periodicNeighbors } from './geometry'
import { CrystalCandidateSchema, CrystalStructureSchema } from './schema'
import { normalizeQuery } from '../catalog/search'
import { searchCrystals } from './search'

const root = 'public/crystal-library/v1/'
const index = CrystalCandidateSchema.array().parse(JSON.parse(readFileSync(root+'index.json','utf8')))
const read = (number: number) => { const c=index.find(c=>c.sourceNumbers[0]===number)!; return CrystalStructureSchema.parse(JSON.parse(readFileSync(root+c.assetPath,'utf8'))) }
describe('versioned crystal package',()=>{
  it('retains all 180 concepts without duplicating source numbers',()=>{
    expect(index).toHaveLength(180)
    expect(new Set(index.map(c=>c.conceptId)).size).toBe(180)
    const numbers=index.flatMap(c=>c.sourceNumbers)
    expect(numbers).toHaveLength(204)
    expect(new Set(numbers).size).toBe(204)
    expect(numbers).not.toContain(74)
    expect(index.find(c=>c.sourceNumbers[0]===147)?.assetPath).toBeNull()
  })
  it('validates every available structure and its half-open weighted counts',()=>{
    for(const c of index.filter(c=>c.assetPath)){
      const s=read(c.sourceNumbers[0]!)
      expect(s.conceptId).toBe(c.conceptId)
      const counts:Record<string,number>={};s.basis.forEach(p=>{counts[p.element]=(counts[p.element]??0)+p.occupancy})
      for(const e of Object.keys(s.counts))expect(counts[e]).toBeCloseTo(s.counts[e]!,4)
      expect(allowedSupercells(s)).toContain(1)
    }
  })
  it('adapts the eight legacy models without modifying IDs or geometry',()=>{
    for(const lattice of Object.keys(cellDefinitions) as Array<keyof typeof cellDefinitions>){
      const s=CrystalStructureSchema.parse(adaptLegacyCell(lattice))
      expect(s.basis.map(p=>({id:p.id,element:p.element,fractional:p.fractional}))).toEqual(cellDefinitions[lattice].periodicBasis)
      expect(displaySites(s,1,false).length).toBe(cellDefinitions[lattice].periodicBasis.length)
    }
  })
  it('counts SC BCC FCC diamond periodic nearest neighbors including same elements',()=>{
    for(const [kind,cutoff,count] of [['SC',1.001,6],['BCC',.867,8],['FCC',.708,12],['diamond',.434,4]] as const){
      const s=adaptLegacyCell(kind);expect(periodicNeighbors(s,s.basis[0]!.id,cutoff)).toHaveLength(count)
    }
  })
  it('keeps HCP oblique, with 2 atoms and 12 nearest geometric neighbors',()=>{
    const s=read(29);expect(s.basis).toHaveLength(2);expect(s.cell.gamma).toBe(120)
    expect(cartesian(s.cell.matrix,[0,1,0])[0]).toBeCloseTo(-.5)
    expect(periodicNeighbors(s,s.basis[0]!.id,1.001)).toHaveLength(12)
    expect(displaySites(s,2,false)).toHaveLength(16)
    expect(cellCorners(s,2)[7]![2]).toBeCloseTo(2*Math.sqrt(8/3))
  })
  it('searches Unicode formulas and separates ZnS polytypes',()=>{
    expect(index.filter(c=>normalizeQuery(c.formula)===normalizeQuery('ZnS'))).toHaveLength(2)
    expect(searchCrystals(index,'ZnS')).toHaveLength(2)
    expect(normalizeQuery('CaSO₄·2H₂O')).toBe(normalizeQuery('CaSO4·2H2O'))
    expect(read(32).cell.spaceGroupNumber).toBe(216);expect(read(33).cell.spaceGroupNumber).toBe(186)
    expect(read(33).counts).toEqual({S:2,Zn:2})
  })
  it('covers skew translations outside ±1 without using fractional Euclidean distance',()=>{
    const s=adaptLegacyCell('SC');s.cell.matrix=[[1,3.1,0],[0,.2,0],[0,0,1]];s.cell.volume=.2
    expect(periodicNeighbors(s,s.basis[0]!.id,.23).some(n=>Math.abs(n.translation[0])===3)).toBe(true)
  })
  it('preserves molecular crystals, hydrate hydrogen and complex multi-element sites',()=>{
    expect(read(152).counts).toEqual({C:4,O:8})
    expect(read(174).originalComposition).toMatch(/H/)
    expect(Object.keys(read(142).counts)).toEqual(expect.arrayContaining(['Li','Fe','P','O']))
    expect(read(157).source?.recordId).toBeTruthy()
  })
  it('separates display boundaries from counting and enforces atom limits',()=>{
    const s=adaptLegacyCell('SC');expect(displaySites(s,1)).toHaveLength(8);expect(s.counts.A).toBe(1)
    expect(displaySites(s,1).filter(p=>p.boundaryCopy)).toHaveLength(7)
    s.capabilities.atomLimit=20;expect(allowedSupercells(s)).toEqual([1]);expect(()=>displaySites(s,2)).toThrow(/上限/)
  })
  it('rejects lattice metadata inconsistent with the Cartesian matrix',()=>{
    const s=adaptLegacyCell('SC');s.cell.a=2;expect(CrystalStructureSchema.safeParse(s).success).toBe(false)
    s.cell.a=1;s.cell.gamma=120;expect(CrystalStructureSchema.safeParse(s).success).toBe(false)
  })
})
