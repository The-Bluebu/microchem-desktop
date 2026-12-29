import hex from '../../public/crystal-library/v1/structures/cod-1004057.json'
import {loadCrystal} from '../crystals/api'
import {it,expect,vi} from 'vitest'
import {periodicCases7} from './periodicCases7'
import {minimumImage} from '../scene/science/periodic'
import {periodicValue} from './periodicReview7'
import type {SceneMeasurement} from '../scene/core'
import type {CrystalStructure} from '../crystals/schema'
import sc from '../../public/crystal-library/v1/structures/ideal-sc.json'
it.each(periodicCases7())('checks orthogonal minimum image %#',({matrix,from,to,expected})=>{
 const r=minimumImage(matrix,from,to)
 expect(r.ok&&r.distance).toBeCloseTo(expected,9)
})
it('uses actual lattice points, rejects changed coordinates, IDs and unit',()=>{
 const crystal=sc as unknown as CrystalStructure
 const row:SceneMeasurement={id:'read',structureId:'test',structureRevision:0,kind:'distance',coordinateMode:'minimum-image',pointIds:['site:a:0:0:0:0','site:a:0:1:0:0'],coordinates:[[0,0,0],[1,0,0]],value:0,unit:'模型单位',method:'test'}
 expect(periodicValue(row,crystal)).toBe(0)
 expect(()=>periodicValue({...row,unit:'Å'},crystal)).toThrow()
 expect(()=>periodicValue({...row,coordinates:[[0,0,0],[1.1,0,0]]},crystal)).toThrow()
 expect(()=>periodicValue({...row,pointIds:['missing',row.pointIds[1]!]},crystal)).toThrow()
})

it('cancels the actual crystal transport on timeout',async()=>{
 const ctl=new AbortController()
 const fetchSpy=vi.spyOn(globalThis,'fetch').mockImplementation((_url,init)=>new Promise((_resolve,reject)=>{
   expect(init?.signal).toBe(ctl.signal)
   init?.signal?.addEventListener('abort',()=>reject(ctl.signal.reason),{once:true})
 }))
 try{
   const loading=loadCrystal({assetPath:'structures/ideal-sc.json',assetSha256:'a'.repeat(64)} as Parameters<typeof loadCrystal>[0],ctl.signal)
   ctl.abort(new Error('timeout'))
   await expect(loading).rejects.toThrow('timeout')
 }finally{fetchSpy.mockRestore()}
})

it('checks the shorter translated W–W image in COD 1004057 with gamma=120 degrees',()=>{
 const row:SceneMeasurement={
  id:'hex',structureId:'test',structureRevision:0,kind:'distance',coordinateMode:'minimum-image',
  pointIds:['site:W1:0:0:0:0','site:W1:1:0:0:0'],
  coordinates:[[-1.8245,3.1601266984095,0],[3.649,0,0]],value:3.649,unit:'Å',method:'test'
 }
 // Translating (1/2,-1/2,0) to (1/2,1/2,0) gives |a+b|/2 = a/2.
 expect(periodicValue(row,hex as unknown as CrystalStructure)).toBeCloseTo(7.298/2,8)
})
