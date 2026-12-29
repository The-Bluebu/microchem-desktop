import {scenarios} from '../workbench/lessons'
import {norm} from './notation'

const atoms:Record<string,string>={B:'硼',C:'碳',O:'氧',N:'氮',S:'硫',P:'磷'}
const builtins=scenarios.filter(s=>s.type==='vsepr')
export function geometryFacts(formula:string){
  const scenario=builtins.find(s=>s.courseStatus!=='out-of-scope'&&norm(s.formula)===norm(formula))
  if(!scenario)return []
  return [scenario.molecularGeometry,'中心原子'+(atoms[scenario.centralAtom]??scenario.centralAtom),scenario.idealAngle,scenario.title]
}
