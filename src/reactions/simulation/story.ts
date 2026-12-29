import { defaultIndicatorSetup, indicators, indicatorTitrationPoint, equivalentVolume } from '../expansion/indicator-error/indicatorModel'
import type { Flagship } from '../data/flagships'
import { parseFormula } from '../core/formula'
import { solveOxidationNumbers } from '../core/oxidation'
import meshes from './netMeshes.json'

type Term = Flagship['reaction']['reactants'][number]
export type Mesh = { source:string; atoms:[string,number,number,number][]; bonds:[number,number,number][] }
const library = new Map(Object.entries(meshes)) as unknown as Map<string,Mesh>
// Qualitative, dilute, simple aqueous ions only. No ligand, pH or optical path model.
// RSC Education, Testing salts for anions and cations; OpenStax Chemistry 2e §§4.2, 19.2.
const aqueous = new Map(Object.entries({
  Br2:'#cb7634', 'Cu^2+':'#359add', CuSO4:'#359add', 'Cu(NO3)2':'#359add',
  'MnO4^-':'#7624a6', KMnO4:'#7624a6', 'Fe^2+':'#89bc93',
  'Cr2O7^2-':'#e58027', 'CrO4^2-':'#ecca28',
}))
const insoluble = new Map(Object.entries({
  AgCl:'#fbfcff', AgBr:'#f9edc3', AgI:'#f5db58', BaSO4:'#fffffc', CaCO3:'#fffef7',
  'Cu(OH)2':'#459ddf', 'Fe(OH)3':'#a54d2a', 'Mg(OH)2':'#fcffff', PbI2:'#ffcc29',
}))
const oxides = new Set(['MnO4^-','Cr2O7^2-','CrO4^2-','H2O','CO2','SO4^2-','OH^-','NO3^-','CaO','MgO','CuO'])
function formal(sides:Term[][]) {
  const change = new Map<string,number>()
  const transitions = new Map<string,Set<number>[]>()
  for(const [side,terms] of sides.entries()) for(const term of terms) {
    const f = term.formula
    const result = solveOxidationNumbers(f, oxides.has(f)||f==='H2O2' ? [{
      element:'O', value:f==='H2O2'?-1:-2, evidenceId:'oxygen-convention', appliesTo:'equivalent-atoms',
    }] : [])
    if(result.status!=='resolved') return []
    for(const s of result.states) {
      if(s.value.denominator!==1 || s.kind==='mean' && !(s.element==='H' && ['H2O','H2O2'].includes(f))) return []
      const values = transitions.get(s.element) ?? [new Set<number>(),new Set<number>()]
      values[side]!.add(s.value.numerator)
      transitions.set(s.element,values)
      change.set(s.element,(change.get(s.element)??0)+(side?1:-1)*s.value.numerator*s.atomCount*term.coefficient)
    }
  }
  if([...change.values()].reduce((a,b)=>a+b,0)!==0) return []
  return [...change].filter(([,n])=>n).map(([el,n])=>{
    const pair=transitions.get(el)!
    const levels=pair.every(v=>v.size===1)?pair.map(v=>[...v][0]).join(' → '):'净变化'
    return el+' '+levels+'  '+(n>0?'失':'得')+Math.abs(n)+'e⁻'
  })
}
function identify(t:Term) {
  const {atoms,charge}=parseFormula(t.formula)
  const key=charge && !t.formula.includes('^') ? t.formula.replace(/[+-]$/, '^$&') : t.formula
  const el=Object.keys(atoms)[0]
  const single=el && Object.keys(atoms).length===1 && atoms[el]===1
  const mesh:Mesh|undefined=single?{source:'元素式',atoms:[[el,0,0,0]],bonds:[]}:
    t.phase==='aq' && ['HCl','HBr'].includes(t.formula)?undefined:library.get(key)
  return {...t,charge,mesh,ink:t.phase==='aq'?aqueous.get(key):undefined}
}
type Species=ReturnType<typeof identify>
// Numbering is a conserved teaching correspondence, not isotope tracing.
// Draw only endpoint bonds. A change in multiplicity is never a transition state.
function mapping(sides:Species[][]) {
  if(sides.flat().some(t=>!t.mesh || t.coefficient>4 || t.charge !== 0)) return
  const endpoints=sides.map(terms=>{
    const ids=new Map<string,number>()
    const atoms:{id:string;el:string;x:number;y:number}[]=[]
    const edges:{a:number;b:number;order:number}[]=[]
    const total=terms.reduce((n,t)=>n+t.coefficient,0)
    let slot=0
    for(const t of terms) for(let i=0;i<t.coefficient;i++){
      const mesh=t.mesh!
      const base=atoms.length
      const scale=Math.min(98,192/total)/Math.max(1,...mesh.atoms.map(([,x,y,z])=>Math.hypot(x,y,z)))
      for(const [el,x,y,z] of mesh.atoms){
        const n=(ids.get(el)??0)+1
        ids.set(el,n)
        atoms.push({el,id:el+n,x:42+(slot+.5)*516/total+scale*x,y:226+scale*(y*.83+z*.55)})
      }
      for(const [a,b,order] of mesh.bonds) edges.push({a:a+base,b:b+base,order})
      slot++
    }
    return {atoms,edges}
  })
  const [from,to]=endpoints
  if(!from||!to||from.atoms.length>16||from.atoms.length<2||!endpoints.some(e=>e.edges.length)) return
  const target=from.atoms.map(a=>to.atoms.find(b=>a.id===b.id))
  if(target.some(t=>!t)) return
  const index=to.atoms.map(t=>target.indexOf(t))
  const after=to.edges.map(e=>({...e,a:index[e.a]!,b:index[e.b]!}))
  return {from:from.atoms,to:target as typeof from.atoms,before:from.edges,after}
}
// Never infer pH from animation extent. A separate standard titration example
// shares only the scrub position. The acid/base inventories remain untouched.
export function hasIndicatorReference(scene:Flagship) {
  if(scene.kind==='neutralization') return true
  const {reactants,products}=scene.reaction
  return scene.kind==='net-model' && reactants.length===2 && products.length===1 &&
    products[0]?.formula==='H2O' && products[0].phase==='l' &&
    reactants.every(t=>t.phase==='aq') && reactants.some(t=>['H^+','H3O^+','H+','H3O+'].includes(t.formula)) &&
    reactants.some(t=>['OH^-','OH-'].includes(t.formula))
}

export function indicatorReference(time:number) {
  const setup={...defaultIndicatorSetup,kind:'titration' as const}
  const volume=2*equivalentVolume(setup)*Math.max(0,Math.min(1,time))
  const ph=indicatorTitrationPoint(setup,volume).values[0]!
  const dye=indicators.find(i=>i.id==='phenolphthalein')!
  const color=ph<dye.range[0]?dye.acid:ph>dye.range[1]?dye.base:{label:'变色区',color:'#f5cbdc'}
  return {volume,ph,...color}
}

function compose(scene:Flagship){
  const left=scene.reaction.reactants.map(identify),right=scene.reaction.products.map(identify)
  const wet=left.some(t=>t.phase==='aq')
  const gas=right.filter(t=>t.phase==='g')
  const solid=right.filter(t=>t.phase==='s')
  const deposit=wet && left.every(t=>t.phase==='aq') && solid.length===1 && insoluble.has(solid[0]!.formula)
  const map=mapping([left,right])
  const electrons=formal([left,right])
  const stages:[number,string][]=[[0,'初始条件'],[.23,deposit?'局部成核':gas.length&&wet?'气泡生成':'观察反应物'],
    [.5,map?'原子追踪':electrons.length?'电子收支':'计量变化'],[.78,deposit?'聚集沉降':'生成物'],[1,'守恒回看']]
  return {left,right,wet,gas,solid,deposit,solidInk:deposit?insoluble.get(solid[0]!.formula):undefined,map,electrons,stages,
    sources:[...new Set([...left,...right].flatMap(t=>t.mesh?[t.mesh.source]:[]))],
    limits:'计量由本机计算。物态与条件依输入，未证实反应可行性。颜色仅示意稀溶液常见物种或指定固相，不含配位、酸碱平衡及光程影响。轨迹与编号不代表机理或实测时间。'}
}
const cache=new WeakMap<Flagship,ReturnType<typeof compose>>()
export function story(scene:Flagship){
  let plan=cache.get(scene)
  if(!plan){plan=compose(scene);cache.set(scene,plan)}
  return plan
}
