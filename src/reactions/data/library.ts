import { reactionSignature, validateReaction, type ReactionRecord } from '../core'
import { corrosionRecords } from '../expansion/iron-corrosion/ironCorrosionModel'
import { playableScenes } from './playable-scenes'
import { ethanalToAceticAcid } from './ethanol-oxidation-scene'
import { reviewedAcidDissociations, supersededAcidSeeds } from './reviewed-acid-dissociations'
import {
  annexSourceFollowupExistingReferenceLinks, reviewedAnnexSourceFollowup, supersededAnnexSourceFollowupCandidateIds,
} from './reviewed-annex-source-followup'
import { reviewedAqueousAuthorityWave } from './reviewed-aqueous-authority-wave'
import { reviewedAqueousEquilibria } from './reviewed-aqueous-equilibria'
import { reviewedAdditionalEquations } from './reviewed-additional-equations'
import { reviewedAmphotericHydroxides } from './reviewed-amphoteric-hydroxides'
import { reviewedClassroomEvidenceBatch } from './reviewed-classroom-evidence-batch'
import { reviewedConditionChemistry } from './reviewed-condition-chemistry'
import { reviewedElectrochemicalSeries, supersededElectrochemicalSeeds } from './reviewed-electrochemical-series'
import { reviewedExtendedClassroom, supersededExtendedClassroomSeeds } from './reviewed-extended-classroom'
import { gasCompetitionReferences } from './reviewed-gas-competition'
import { reviewedIronMultinuclearLigand } from './reviewed-iron-multinuclear-ligand'
import { reviewedFormationConstantsAppendixK } from './reviewed-formation-constants-appendix-k'
import { reviewedJiangsuGases } from './reviewed-jiangsu-gases'
import { reviewedMainGroup, supersededMainGroupSeeds } from './reviewed-main-group'
import { reviewedMetalEquilibria, supersededMetalEquilibriaSeeds } from './reviewed-metal-equilibria'
import { reviewedMetalHydrolysisComplexes } from './reviewed-metal-hydrolysis-complexes'
import { reviewedMineralAqueous, supersededMineralAqueousSeeds } from './reviewed-mineral-aqueous'
import { reviewedMineralPhaseExtension } from './reviewed-mineral-phase-extension'
import { reviewedNetwork, supersededNetworkSeeds } from './reviewed-network'
import { reviewedNitrogenSulfur, supersededNitrogenSulfurSeeds } from './reviewed-nitrogen-sulfur'
import { reviewedOrganicStructure, supersededOrganicStructureSeeds } from './reviewed-organic-structure'
import { reviewedPeroxideChemistry } from './reviewed-peroxide-chemistry'
import { reviewedReferenceNextWave } from './reviewed-reference-next-wave'
import { reviewedSolubility, supersededSolubilitySeeds } from './reviewed-solubility'
import { reviewedSolubilityProductsAppendixJ } from './reviewed-solubility-products-appendix-j'
import { reviewedStandardPotentialsAppendixL } from './reviewed-standard-potentials-appendix-l'
import { reviewedWeakBasesAppendixI } from './reviewed-weak-bases-appendix-i'
import { silverExchangeReaction } from './reviewed-silver-exchange'
import { reviewedSourceFollowupWave } from './reviewed-source-followup-wave'
import { reviewedSupplement } from './reviewed-supplement'
import { reviewedThermalChemistry, supersededThermalSeeds } from './reviewed-thermal-chemistry'
import { reviewedThermochemicalEvidenceBatch } from './reviewed-thermochemical-evidence-batch'
import { reviewedThermochemicalExtension } from './reviewed-thermochemical-extension'
import { reviewedVerifiedAnnexCandidates, supersededVerifiedAnnexCandidateIds } from './reviewed-verified-annex-candidates'
import { flagshipSeedLinks, reactionSeeds } from './seeds'

function compileLibrary() {
  const signatures = new Set(playableScenes.map(({ reaction }) => reactionSignature(reaction)))
  const references: ReactionRecord[] = []
  const candidates: ReactionRecord[] = []
  const reviewed = [
    ...reviewedSupplement, ...reviewedSolubility, ...reviewedSolubilityProductsAppendixJ, ...reviewedNetwork, ...reviewedAcidDissociations,
    ...reviewedMineralAqueous, ...reviewedThermalChemistry, ...reviewedElectrochemicalSeries, ...reviewedAqueousEquilibria,
    ...reviewedOrganicStructure, ...gasCompetitionReferences, ...reviewedNitrogenSulfur, ...reviewedMainGroup, ...reviewedPeroxideChemistry,
    ...reviewedMetalEquilibria,
    ...corrosionRecords, ...reviewedJiangsuGases, ...reviewedExtendedClassroom,
    ...reviewedConditionChemistry,
    ...reviewedClassroomEvidenceBatch,
    ...reviewedAdditionalEquations, ...reviewedVerifiedAnnexCandidates,
    ...reviewedThermochemicalEvidenceBatch,
    ...reviewedThermochemicalExtension, ...reviewedAnnexSourceFollowup, ...reviewedAqueousAuthorityWave,
    ...reviewedSourceFollowupWave,
    ...reviewedMineralPhaseExtension,
    ...reviewedReferenceNextWave,
    ...reviewedMetalHydrolysisComplexes,
    ...reviewedAmphotericHydroxides,
    ...reviewedIronMultinuclearLigand,
    ...reviewedFormationConstantsAppendixK,
    ...reviewedWeakBasesAppendixI,
    ...reviewedStandardPotentialsAppendixL,
    silverExchangeReaction, ethanalToAceticAcid,
  ]
  const relatedSeeds = new Set([
    'v3-seed-a-01', 'v3-seed-a-33', 'v3-seed-b-30', 'v3-seed-c-07', 'v3-seed-c-19', 'v3-seed-d-24',
    'v3-seed-f-13', 'v3-seed-f-14',
    ...Object.keys(flagshipSeedLinks), ...supersededSolubilitySeeds,
    ...supersededNetworkSeeds, ...supersededAcidSeeds, ...supersededMineralAqueousSeeds, ...supersededThermalSeeds,
    ...supersededElectrochemicalSeeds, ...supersededOrganicStructureSeeds, ...supersededNitrogenSulfurSeeds, ...supersededMainGroupSeeds,
    ...supersededMetalEquilibriaSeeds, ...supersededExtendedClassroomSeeds, ...supersededVerifiedAnnexCandidateIds,
    ...supersededAnnexSourceFollowupCandidateIds, ...Object.keys(annexSourceFollowupExistingReferenceLinks),
  ])
  for (const [records, output] of [[reviewed, references], [reactionSeeds, candidates]] as const) {
    for (const record of records) {
      if (relatedSeeds.has(record.id) || !validateReaction(record).valid) continue
      const signature = reactionSignature(record)
      if (signatures.has(signature)) continue
      signatures.add(signature)
      output.push(record)
    }
  }
  return { referenceReactions: references, candidateReactions: candidates }
}

export const { referenceReactions, candidateReactions } = compileLibrary()
