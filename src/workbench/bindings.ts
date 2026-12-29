import type { CatalogEntity } from '../catalog/schema'
import type { WorkbenchModule } from './schema'

export interface TeachingScenarioBinding {
  schemaVersion: '5.0.0'; entityId: string; scenarioId: string; modules: WorkbenchModule[];
  allowedActions: string[]; reviewStatus: 'reviewed' | 'pending-review'; boundaryNotes: string[]
}

const byConcept: Record<string, Omit<TeachingScenarioBinding, 'entityId'>> = {
  ammonia: { schemaVersion: '5.0.0', scenarioId: 'vsepr-nh3', modules: ['molecular-geometry', 'structure-property'], allowedActions: ['showElectronDomains', 'showLonePairs', 'showDipoleVectors'], reviewStatus: 'pending-review', boundaryNotes: ['结构素材可用于教师草稿；推理结论待真实教师审核。'] },
  water: { schemaVersion: '5.0.0', scenarioId: 'property-h2o', modules: ['molecular-geometry', 'structure-property'], allowedActions: ['highlightBonds', 'showDipoleVectors'], reviewStatus: 'pending-review', boundaryNotes: ['氢键与沸点为有条件的结构—性质节点。'] },
  'carbon-dioxide': { schemaVersion: '5.0.0', scenarioId: 'vsepr-co2', modules: ['molecular-geometry', 'structure-property'], allowedActions: ['showElectronDomains', 'showDipoleVectors'], reviewStatus: 'pending-review', boundaryNotes: ['多键按一个电子域。'] },
  methane: { schemaVersion: '5.0.0', scenarioId: 'vsepr-ch4', modules: ['molecular-geometry'], allowedActions: ['showElectronDomains'], reviewStatus: 'pending-review', boundaryNotes: ['仅作主族 VSEPR 教学模型。'] },
  ethene: { schemaVersion: '5.0.0', scenarioId: 'organic-ethene', modules: ['organic-geometry'], allowedActions: ['markPlanarAtoms'], reviewStatus: 'pending-review', boundaryNotes: ['C=C 不可自由旋转；共面结论来自键级与局部几何规则。'] },
  benzene: { schemaVersion: '5.0.0', scenarioId: 'organic-benzene', modules: ['organic-geometry'], allowedActions: ['markPlanarAtoms'], reviewStatus: 'pending-review', boundaryNotes: ['复杂稠环不在自动规则范围。'] },
  'cod-9003308': { schemaVersion: '5.0.0', scenarioId: 'cell-nacl', modules: ['unit-cell', 'structure-property'], allowedActions: ['replicateCell', 'isolateCell', 'showCoordination'], reviewStatus: 'pending-review', boundaryNotes: ['仅适用于理想 NaCl 晶胞。'] },
  'cod-9012293': { schemaVersion: '5.0.0', scenarioId: 'cell-diamond', modules: ['unit-cell', 'structure-property'], allowedActions: ['replicateCell', 'showCoordination'], reviewStatus: 'pending-review', boundaryNotes: ['金刚石场景当前为完整常规晶胞展示与因果课素材。'] },
  'cod-5000088': { schemaVersion: '5.0.0', scenarioId: 'cell-zns', modules: ['unit-cell'], allowedActions: ['replicateCell', 'isolateCell', 'showCoordination'], reviewStatus: 'pending-review', boundaryNotes: ['资料库闪锌矿记录连接到理想立方 ZnS 自由探索；不冒充该实验记录的晶格参数或教师已审核课程。'] },
  'cod-1200018': { schemaVersion: '5.0.0', scenarioId: 'property-nacl-molecular', modules: ['structure-property'], allowedActions: ['highlightAtoms', 'setCamera'], reviewStatus: 'pending-review', boundaryNotes: ['只在明确温度与物态条件下比较。'] },
}

export function bindingForEntity(entity: CatalogEntity): TeachingScenarioBinding | null {
  const binding = entity.conceptKey ? byConcept[entity.conceptKey] : undefined
  return binding ? { ...binding, entityId: entity.id } : null
}
