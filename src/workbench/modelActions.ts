import type { ModelState } from './WorkbenchModels'
import type { ModelAction, TeachingScenario } from './schema'
import { rotationFragment } from './organic'
export const initialModelState: ModelState = { domains: 0, lonePairs: 0, lonePairsVisible: true, dimensions: [1, 1, 1], isolated: false, layers: [], selected: [], selectedBonds: [], dipoles: false, resultant: false, rotation: 0, locked: false, camera: 'perspective', visible: {} }

export function applyAction(state: ModelState, action: ModelAction, scenario?: TeachingScenario): ModelState {
  switch (action.type) {
    case 'setVisibility': return { ...state, visible: { ...state.visible, [action.target]: action.visible }, lonePairsVisible: action.target === 'lone-pairs' ? action.visible : state.lonePairsVisible }
    case 'highlightAtoms': return { ...state, selected: action.atomIds }
    case 'highlightBonds': return { ...state, selectedBonds: action.bondIds }
    case 'showLonePairs': return { ...state, lonePairs: action.count, lonePairsVisible: true }
    case 'showElectronDomains': return { ...state, domains: action.count }
    case 'showDipoleVectors': return { ...state, dipoles: true, resultant: action.showResultant }
    case 'replicateCell': return { ...state, dimensions: action.dimensions }
    case 'isolateCell': return { ...state, isolated: action.isolated }
    case 'showCoordination': return { ...state, selected: [action.siteId], coordination: action.coordinationNumber }
    case 'addPackingLayer': return { ...state, layers: [...state.layers.filter((item) => item.index !== action.index), { layer: action.layer, index: action.index }].sort((a, b) => a.index - b.index) }
    case 'rotateBond': {
      const allowed = scenario?.type === 'organic-geometry' && scenario.rotatableBonds.includes(action.bondId) && rotationFragment(scenario.structure, action.bondId) !== null && !action.locked
      return allowed ? { ...state, selectedBonds: [action.bondId], rotationBond: action.bondId, rotation: action.degrees, locked: false } : { ...state, selectedBonds: [action.bondId], locked: true }
    }
    case 'markPlanarAtoms': return { ...state, selected: action.atomIds, planar: action.certainty }
    case 'markCollinearAtoms': return { ...state, selected: action.atomIds, collinear: action.certainty }
    case 'setCamera': return { ...state, camera: action.view }
  }
}
