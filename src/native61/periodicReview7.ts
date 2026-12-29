import {allowedSupercells,displaySites} from '../crystals/geometry'
import type {CrystalStructure} from '../crystals/schema'
import {minimumImage} from '../scene/science/periodic'
import type {SceneMeasurement,StructureInstance} from '../scene/core'
import {modelAvailable,loadModel,type SourceRecord} from '../scene/ui/sources'

export function periodicValue(m:SceneMeasurement,crystal:CrystalStructure){
 if(m.kind!=='distance'||m.coordinateMode!=='minimum-image'||m.unit!==(crystal.cell.unit==='normalized'?'模型单位':'Å'))throw Error('unit')
 const size=allowedSupercells(crystal).at(-1)
 if(!size)throw Error('cell')
 const sites=displaySites(crystal,size)
 const selected=m.pointIds.map((id,i)=>{
   const site=sites.find(s=>'site:'+s.id.replaceAll(',',':').replaceAll('@',':')===id)
   const saved=m.coordinates[i]
   if(!site||!saved||site.point.some((v,j)=>Math.abs(v-saved[j]!)>1e-7))throw Error('coordinate')
   return site.fractional
 })
 if(selected.length!==2)throw Error('points')
 const result=minimumImage(crystal.cell.matrix,selected[0]!,selected[1]!)
 if(!result.ok)throw Error(result.code)
 return result.distance
}

export async function reviewPeriodic7(m:SceneMeasurement,owner:StructureInstance,records:readonly SourceRecord[],signal:AbortSignal){
 signal.throwIfAborted()
 if(owner.kind!=='crystal'||m.structureId!==owner.id||m.structureRevision!==owner.revision)throw Error('stale')
 const source=records.find(r=>r.kind==='crystal'&&r.id===owner.sourceId&&r.revision===owner.sourceRevision)
 if(!source||!modelAvailable(source)||source.candidate?.status==='pending')throw Error('source')
 const data=await loadModel(source,signal)
 signal.throwIfAborted()
 if(data.kind!=='crystal')throw Error('model')
 return periodicValue(m,data.structure)
}
