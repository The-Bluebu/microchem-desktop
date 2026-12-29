import { corrosionControls } from '../reactions/expansion/iron-corrosion/ironCorrosionModel'
import { extractionControls } from '../reactions/expansion/liquid-extraction/extractionModel'
import { ligandControls } from '../reactions/expansion/silver-complexation/silverComplexationModel'
import { copperControls } from '../reactions/expansion/copper-refining/copperRefiningModel'
import { esterControls } from '../reactions/expansion/ester-equilibrium/esterEquilibriumModel'
import { gasCompetitionControls } from '../reactions/expansion/gas-competition/gasCompetitionModel'
import { oxidationControls } from '../reactions/expansion/ethanol-oxidation/ethanolOxidationModel'
import { copperNitrateControls } from '../reactions/expansion/copper-nitrate/copperNitrateModel'
import { peroxideControls } from '../reactions/expansion/sodium-peroxide/peroxideModel'
import {controlsQA7} from './controlsQA7'
import {capMenu7} from './capMenu7'
import {hint7} from './hint7'
import {z} from 'zod'
type Field=readonly [string,number,number,number]
const tools:Record<string,Record<string,Field>>={
 ironCorrosion:controlsQA7(corrosionControls,["ironMmol","oxygenMmol"]),
 extraction:controlsQA7(extractionControls,["water","organic","amount"]),
 silverComplexation:controlsQA7(ligandControls,["silverMicromolar","ammoniaMillimolar"]),
 copperRefining:controlsQA7(copperControls,["ironAnode","copperAnode"]),
 esterEquilibrium:controlsQA7(esterControls,["aceticAcid","ethanol","water"]),
 gasCompetition:controlsQA7(gasCompetitionControls,["carbon","hydrogen"]),
 ethanolOxidation:controlsQA7(oxidationControls,["ethanol","oxygen"]),
 copperNitrate:controlsQA7(copperNitrateControls,["copper","nitrate","acid"]),
 sodiumPeroxide:controlsQA7(peroxideControls,["decomposition"]),
 amphoteric:{firstEquivalents:['初段当量',.25,6,.25],oppositeEquivalents:['反向当量',0,10,.25]},
 permanganate:{permanganate:['MnO₄⁻ mmol',0,4,.1],ferrous:['Fe²⁺ mmol',0,20,.25],proton:['H⁺ mmol',0,36,.5]},
 carbonate:{initial:['起始碳酸钠 mmol/L',1,20,1]},
 limewater:{calciumMmolPerL:['钙 mmol/L',.5,4,.1],carbonMaximumMmolPerL:['总碳上限 mmol/L',1,26,1]},
 silverExchange:{initialMillimolar:['起始浓度 mmol/L',.1,3,.1],endIodideEquivalents:['碘离子终点当量',.1,2,.1]},
 bariumSulfate:{barium:['钡 µmol/L',0,100,1],sulfate:['硫酸根 µmol/L',0,100,1]},
 kinetics:{t1:['第一组温度 K',260,350,1],t2:['第二组温度 K',260,350,1],c1:['第一组浓度 mol/L',0,1,.01],c2:['第二组浓度 mol/L',0,1,.01]},
 ironHydroxide:{ferrousMmol:['亚铁 mmol',0,8,.25],oxygenMmol:['氧气 mmol',0,3,.05]},
 naclHydration:{saltG:['盐 g',0,30,.5],waterG:['水 g',10,100,1]},
 thermogravimetry:{sampleMassMg:['样品 mg',5,100,1],inertPercent:['惰性组分 %',0,100,1]}
}
export const advice7=z.strictObject({key:z.string().max(48),value:z.number().finite(),reason:z.string().trim().min(1).max(100).regex(/^[^<>\p{Cc}]+$/u)})
export function proposalField(model:string,advice:z.infer<typeof advice7>){
 const fields=Object.hasOwn(tools,model)?tools[model]:undefined
 const field=fields&&Object.hasOwn(fields,advice.key)?fields[advice.key]:undefined
 if(!field)return
 const [label,min,max,step]=field
 if(hint7(advice.key,advice.value,min,max,step))return {label,min,max,step}
}
const descriptions=Object.fromEntries(Object.entries(tools).map(([id,fields])=>[id,id+' '+Object.entries(fields).map(([k,[label,min,max,step]])=>k+'('+label+' '+min+'~'+max+'/'+step+')').join(',')]))
export const adviceMenu=(ids:string[],limit:number)=>capMenu7(descriptions,ids,limit)
