import {defaultIronInputs} from '../reactions/expansion/iron-hydroxide/ironHydroxideModel'
import {defaultBariumInputs} from '../reactions/expansion/barium-sulfate/bariumSulfateModel'
import {defaultLimewater} from '../reactions/expansion/limewater/limewaterModel'
import {carbonateDefaultInput} from '../reactions/expansion/chemistry/carbonate'
import {teachingComparison} from '../reactions/expansion/kinetics/kineticsModel'
import {defaultCorrosionSettings} from '../reactions/expansion/iron-corrosion/ironCorrosionModel'
import {defaultExtraction} from '../reactions/expansion/liquid-extraction/extractionModel'
import {defaultSilverInputs} from '../reactions/expansion/silver-complexation/silverComplexationModel'
import {defaultCopperInputs} from '../reactions/expansion/copper-refining/copperRefiningModel'
import {defaultEsterInput} from '../reactions/expansion/ester-equilibrium/esterEquilibriumModel'
import {defaultGasCompetition} from '../reactions/expansion/gas-competition/gasCompetitionModel'
import {defaultOxidation} from '../reactions/expansion/ethanol-oxidation/ethanolOxidationModel'
import {defaultCopperNitrate} from '../reactions/expansion/copper-nitrate/copperNitrateModel'
import {defaultPeroxide} from '../reactions/expansion/sodium-peroxide/peroxideModel'
import {defaultAmphoteric} from '../reactions/expansion/aluminum-amphoteric/amphotericModel'
import {defaultPermanganateInputs} from '../reactions/expansion/permanganate/permanganateModel'
import {thermogravimetryDefaults} from '../reactions/expansion/thermogravimetry/thermogravimetryModel'
import {defaultHydration} from '../reactions/expansion/nacl-hydration/naclHydrationModel'
import {experimentCheckpointRevision} from '../reactions/expansion/experimentCheckpoint'
import {captured} from './labs5'
import {proposalField} from './advice7'

const initial:Record<string,object>={
 ironHydroxide:defaultIronInputs,
 bariumSulfate:{...defaultBariumInputs,mode:'mixing',view:'material'},
 silverExchange:{initialMillimolar:1,endIodideEquivalents:1.5},
 limewater:{...defaultLimewater,plotMode:'calciums'},
 carbonate:{boundary:carbonateDefaultInput.boundary,initial:carbonateDefaultInput.initialMmolPerL,pressure:carbonateDefaultInput.co2Microbar,view:'species'},
 kinetics:{t1:teachingComparison.reference.temperatureK,t2:teachingComparison.temperature.temperatureK,
   c1:teachingComparison.reference.concentrationMolL,c2:teachingComparison.temperature.concentrationMolL,horizon:60,variable:'concentration'},
 ironCorrosion:{...defaultCorrosionSettings,showAnswer:false},
 extraction:defaultExtraction,
 silverComplexation:{...defaultSilverInputs,scan:'chloride'},
 copperRefining:{...defaultCopperInputs,showAnswer:false},
 esterEquilibrium:{...defaultEsterInput,variable:'ethanol',revealed:false},
 gasCompetition:{...defaultGasCompetition,scan:'hydrogen'},
 ethanolOxidation:{...defaultOxidation,route:'acid',selectedCarbon:'C2',prediction:'none',revealed:false},
 copperNitrate:{...defaultCopperNitrate,revealed:false},
 sodiumPeroxide:defaultPeroxide,
 amphoteric:defaultAmphoteric,
 permanganate:{...defaultPermanganateInputs,kind:'reactants'},
 naclHydration:{...defaultHydration,showWaters:true},
 thermogravimetry:thermogravimetryDefaults
}

// This seed exists only in the live editor. The planner cannot commit it.
export function previewAdvice7(model:string,title:string,advice:{key:string;value:number;reason:string}){
 if(!Object.hasOwn(initial,model)||!proposalField(model,advice))return
 const parameters={...initial[model],[advice.key]:advice.value}
 const seed=captured.safeParse({kind:'workbench',model,advice,requiresRecapture:true,clip:{
   id:'preview-'+model,title,modelId:model,modelRevision:experimentCheckpointRevision,parameters,progress:0
 }})
 return seed.success?seed.data.clip:undefined
}
