import {z} from 'zod'
import {solveAqueousAcidBase,solveBinarySaltEquilibrium} from '../core/aqueous'
import {phosphateKa,phosphateSpecies} from '../expansion/phosphate-equilibrium/phosphateModel'
import {magnesiumHydroxideAmmonium as mg} from '../simulation/magnesium-hydroxide-ammonium/magnesiumHydroxideAmmoniumModel'
import {silverComplexationConstants as silver,solveSilverCompetition} from '../expansion/silver-complexation/silverComplexationModel'
import {litres} from './numeric'
import type {Plot} from './plots'

export const reagents=['H2O','HCl','NaOH','NaCl','CH3COOH','CH3COONa','H3PO4','NaH2PO4','Na2HPO4','Na3PO4','NH3','NH4Cl','MgCl2','Mg(OH)2','AgNO3','AgCl'] as const
export const dose=z.strictObject({reagent:z.enum(reagents),mmol:z.number().finite().min(0).max(1000),ml:z.number().finite().min(0).max(10000)})
export const mixture=z.strictObject({temperature:z.literal(25),doses:z.array(dose).min(1).max(16)})
export type Mix=z.infer<typeof mixture>
export function solutionSeries(doses:Mix['doses']){
 const has=(a:string,b:string)=>doses.some(d=>d.mmol>0&&(d.reagent===a||d.reagent===b))
 const phase=has('MgCl2','Mg(OH)2')?'Mg(OH)₂':has('AgNO3','AgCl')?'AgCl':''
 return phase?['pH',phase+' [μmol]']:['pH']
}
export const example:Mix={temperature:25,doses:[{reagent:'CH3COOH',mmol:.25,ml:50},{reagent:'CH3COONa',mmol:.25,ml:50}]}
const acidKa=1.8e-5, ammoniumKa=mg.kw/mg.kb
const source='OpenStax Chemistry 2e · H 乙酸、磷酸，I 氨，J 溶度积。25 ℃ 理想稀溶液，体积相加，a ≈ c/(1 mol/L)，纯固体活度为 1。不计其他物种、动力学和气体交换。'
const tol=1e-7
function check(ok:boolean,message:string){if(!ok)throw Error(message)}
function root(low:number,high:number,f:(x:number)=>number,limit:number){
 for(let i=0;i<limit;i++){
  const mid=(low+high)/2
  if(mid===low||mid===high)return mid
  const y=f(mid)
  check(Number.isFinite(y),'病态方程，无法核验')
  if(y===0)return mid
  if(y>0)high=mid
  else low=mid
 }
 throw Error('平衡未收敛，已停止计算')
}
export function solutionFamilies({P,A,N}:{P:number;A:number;N:number}){
 return [
  {id:'P',total:P,fullyProtonatedCharge:0,ka:phosphateKa,names:phosphateSpecies},
  {id:'Ac',total:A,fullyProtonatedCharge:0,ka:[acidKa],names:['CH₃COOH','CH₃COO⁻']},
  {id:'N',total:N,fullyProtonatedCharge:1,ka:[ammoniumKa],names:['NH₄⁺','NH₃']}
 ]
}
export function equilibrium(input:Mix,limit=90,retainComplexes=false){
 const parsed=mixture.safeParse(input)
 if(!parsed.success)throw Error('请检查投料和常数。仅支持登记的中性试剂、25 ℃、非负量与体积。')
 const {doses}=parsed.data
 const volume=litres(doses.reduce((s,d)=>s+d.ml,0),'mL')
 check(volume>=1e-6&&volume<=10,'混合总体积须在 0.001–10000 mL 之间')
 const m=Object.fromEntries(reagents.map(r=>[r,0])) as Record<typeof reagents[number],number>
 for(const d of doses){
  check(d.reagent!=='H2O'||!d.mmol,'水只填体积，溶质投料填 0')
  m[d.reagent]+=d.mmol/1000/volume
 }
 check(Object.values(m).every(x=>x===0||x>=1e-13),'非零组分过小，超出可核验范围')
 check(Object.values(m).reduce((s,v)=>s+v,0)<=.1+1e-14,'总投料超过 0.1 mol/L，超出稀溶液模型')
 const P=m.H3PO4+m.NaH2PO4+m.Na2HPO4+m.Na3PO4,A=m.CH3COOH+m.CH3COONa,N=m.NH3+m.NH4Cl
 const Mg=m.MgCl2+m['Mg(OH)2'],Ag=m.AgNO3+m.AgCl
 const Na=m.NaOH+m.NaCl+m.CH3COONa+m.NaH2PO4+2*m.Na2HPO4+3*m.Na3PO4
 const Cl=m.HCl+m.NaCl+m.NH4Cl+2*m.MgCl2+m.AgCl,NO3=m.AgNO3
 check(!(Mg&&Ag)&&!((Mg||Ag)&&(P||A)),'缺少该混合体系的沉淀或络合常数，不能可靠求解')
 check(!(Ag&&m.NaOH),'未纳入氧化银，不能加入强碱')
 const families=solutionFamilies({P,A,N})
 // Ag and Cl analytical charges cancel in neutral AgCl(s) and are additive in complexes.
 function aqueous(magnesium:number,boundN=0){
  return solveAqueousAcidBase({kw:mg.kw,families:families.filter(f=>f.total>0).map(f=>({...f,total:f.id==='N'?Math.max(0,N-boundN):f.total})),
   spectators:[{id:'Na',charge:1,concentration:Na},{id:'Cl',charge:-1,concentration:Cl},{id:'NO3',charge:-1,concentration:NO3},{id:'Ag',charge:1,concentration:Ag},{id:'Mg',charge:2,concentration:magnesium}]})
 }
 let magnesium=Mg,freeAg=Ag,freeCl=Cl,ammine=0,chloro=0,solid=0,saturation=0
 let provenance=source
 if(Mg){
  const si=(v:number)=>v*aqueous(v).hydroxide**2/mg.ksp
  if(si(Mg)>1)magnesium=10**root(-30,Math.log10(Mg),x=>si(10**x)-1,limit)
  solid=Mg-magnesium;saturation=si(magnesium)
 }else if(Ag&&(N||retainComplexes)){
  provenance+=' 附录 K 表 K1 的总生成常数未列温度，按教材值作教学近似，非严格 25 ℃ 实测。仅含二氨合银、二氯合银和 AgCl，未考虑氧化银。'
  function complex(nh4:number){
   return solveSilverCompetition({silverMicromolar:Ag*1e6,chlorideMillimolar:Cl*1e3,ammoniaMillimolar:Math.max(0,N-nh4)*1e3,includeChlorideComplex:true})
  }
  const protonated=N===0?0:root(0,N,x=>x-aqueous(0,2*complex(x).silverAmmonia).distributions[0]!.states[0]!.concentration,limit)
  const v=complex(protonated)
  freeAg=v.freeSilver;freeCl=v.freeChloride;ammine=v.silverAmmonia;chloro=v.silverChloride;solid=v.solid;saturation=v.saturation
 }else if(Ag){
  const salt=solveBinarySaltEquilibrium({ksp:silver.chlorideKsp,cation:{charge:1,coefficient:1,initial:NO3},anion:{charge:-1,coefficient:1,initial:Cl-m.AgCl},initialSolid:m.AgCl,
   spectators:[{id:'positive',charge:1,concentration:Cl-m.AgCl},{id:'negative',charge:-1,concentration:NO3}]})
  freeAg=salt.cationConcentration;freeCl=salt.anionConcentration;solid=salt.solidConcentration;saturation=salt.ionProduct/silver.chlorideKsp
  provenance+=' 二元盐近似，未计氯络合。'
 }
 const ab=aqueous(magnesium,2*ammine)
 const ions:{name:string;charge:number;c:number}[]=[]
 const add=(name:string,charge:number,c:number)=>{check(Number.isFinite(c)&&c>=0,'物种浓度无效');if(c)ions.push({name,charge,c})}
 add('H⁺',1,ab.hydrogen);add('OH⁻',-1,ab.hydroxide);add('Na⁺',1,Na);add('Cl⁻',-1,freeCl);add('NO₃⁻',-1,NO3)
 add('Mg²⁺',2,magnesium);add('Ag⁺',1,freeAg);add('[Ag(NH₃)₂]⁺',1,ammine);add('[AgCl₂]⁻',-1,chloro)
 const mass:Record<string,number>={},action:Record<string,number>={}
 const balance=(id:string,x:number,total:number)=>{mass[id]=Math.abs(x-total)/Math.max(total,1e-10)}
 const law=(id:string,x:number,y:number)=>{action[id]=Math.abs(x-y)/Math.max(x,y,1e-40)}
 law('Kw',ab.hydrogen*ab.hydroxide,mg.kw)
 for(const d of ab.distributions){
  const f=families.find(t=>t.id===d.id)!
  balance(d.id,d.states.reduce((s,v)=>s+v.concentration,0)+(d.id==='N'?2*ammine:0),f.total)
  d.states.forEach((v,i)=>{
   add(f.names[i]!,v.charge,v.concentration)
   if(i)law(d.id+i,ab.hydrogen*v.concentration,f.ka[i-1]!*d.states[i-1]!.concentration)
  })
 }
 if(Mg)balance('Mg',magnesium+solid,Mg)
 if(Ag){
  balance('Ag',freeAg+ammine+chloro+solid,Ag);balance('Cl',freeCl+2*chloro+solid,Cl)
  if(N){
   law('β氨',ammine,silver.diamminesilver*freeAg*(ions.find(v=>v.name==='NH₃')?.c??0)**2)
   law('β氯',chloro,silver.dichloridoargentate*freeAg*freeCl**2)
  }
 }
 const sum=(f:(v:typeof ions[number])=>number)=>ions.reduce((s,v)=>s+f(v),0)
 const charge=sum(v=>v.charge*v.c),ionicStrength=sum(v=>v.charge**2*v.c)/2
 check(ionicStrength<=.1+1e-12,'离子强度超过 0.1 mol/L，停止理想近似')
 const phase=solid>1e-16?Math.abs(saturation-1):Math.max(0,saturation-1)
 const residual=Math.max(Math.abs(charge)/Math.max(1e-7,sum(v=>Math.abs(v.charge*v.c))),phase,...Object.values(mass),...Object.values(action))
 check(solid>=0&&residual<tol,'平衡残差超限，结果未收敛')
 const solidName=Mg?'Mg(OH)₂':Ag?'AgCl':''
 const initial=m.AgCl+m['Mg(OH)2']
 const constants={Kw:mg.kw,...P?{phosphateKa}:{},...A?{acidKa}:{},...N?{ammoniumKa}:{},...Mg?{Ksp:mg.ksp}:{},...Ag?{Ksp:silver.chlorideKsp,...N?silver:{}}:{}}
 return {version:1,volume,pH:ab.pH,ions:ions.sort((a,b)=>b.c-a.c),totals:{P,A,N,Mg,Ag,Na,Cl,NO3},solidName,solidMol:solid*volume,netSolidMol:(solid-initial)*volume,saturation,ionicStrength,charge,mass,action,phase,residual,constants,provenance}
}
export type Snapshot=ReturnType<typeof equilibrium>

// Refine the actual equilibrium solves, keeping failed samples as gaps.
export function refinePh<T>(solve:(ratio:number)=>T,ph:(point:T)=>number,count:number){
 const points=[solve(0)]
 let budget=1500
 function append(lo:number,hi:number,right:T,depth:number){
  const left=points.at(-1)!
  if(Math.abs(ph(left)-ph(right))>.09){
   if(depth>=22||--budget<0)throw Error('滴加变化过陡，请缩小范围或检查初始体积')
   const mid=(lo+hi)/2
   append(lo,mid,solve(mid),depth+1)
   append(mid,hi,right,depth+1)
  }else points.push(right)
 }
 for(let i=1;i<=count;i++)append((i-1)/count,i/count,solve(i/count),0)
 return points
}
export function solutionPlot(mix:Mix):Plot{
 const snapshot=equilibrium(mix)
 const last=mix.doses.at(-1)!
 const fixed=mix.doses.slice(0,-1)
 const hasVolume=fixed.some(v=>v.ml>0)
 const extent=hasVolume&&last.ml?last.ml:last.mmol
 const end=extent||100
 const warnings:string[]=[]
 const rows=refinePh(ratio=>{
  const x=end*ratio
  try{
   const s=ratio===1?snapshot:equilibrium({...mix,doses:[...fixed,{...last,mmol:last.mmol*ratio,ml:hasVolume?last.ml*ratio:last.ml}]},90,snapshot.totals.N>0)
   return {x,values:[s.pH,...snapshot.solidName?[s.solidMol*1e6]:[]]}
  }catch(e){
   warnings.push(x.toPrecision(4)+' '+String(e))
   return {x,values:snapshot.solidName?[NaN,NaN]:[NaN]}
  }
 },r=>r.values[0]!,40)
 const start=rows[0]!.values.slice()
 let scanNote=''
 if(hasVolume&&snapshot.totals.Ag&&snapshot.totals.N&&fixed.every(d=>!d.mmol||!['NH3','NH4Cl'].includes(d.reagent))&&start.every(Number.isFinite)){
  const before=equilibrium({...mix,doses:fixed})
  if(before.totals.Ag){
   scanNote='。前后统一计入氯络合；上一步二元盐近似为 '+(before.solidMol*1e6).toPrecision(6)+' μmol。'
  }
 }
 const difference=start.every(Number.isFinite)&&fixed.length&&hasVolume?
  '末次加入前后 pH '+start[0]!.toPrecision(5)+' → '+snapshot.pH.toPrecision(5)+
  (snapshot.solidName?'，剩余固相 '+start[1]!.toPrecision(6)+' → '+(snapshot.solidMol*1e6).toPrecision(6)+' μmol':'')+scanNote:''
 return {snapshot,difference,title:'投料平衡 · '+last.reagent,x:last.reagent+(hasVolume&&last.ml?' / mL':last.mmol?' / mmol':' / %'),unit:'pH',version:'1',source:snapshot.provenance,
 names:solutionSeries(mix.doses),right:snapshot.solidName?'μmol':undefined,
 rows,markers:[],warning:warnings.length?'未收敛或越界 '+warnings.length+' 点，已断线。首处 '+warnings[0]:''}
}

export function equilibriumReport(s:Snapshot,previous?:Snapshot,original?:Snapshot){
 const num=(v:number)=>String(+v.toPrecision(6))
 const pair=(v:number,before?:number)=>before===undefined?num(v):num(before)+' → '+num(v)
 const free=(x:Snapshot)=>x.ions.find(v=>v.name==='Ag⁺')?.c??0
 const lines=[(previous?'追加前 → 追加后':'本机平衡')+'（25 ℃，理想稀溶液）',
  '体积 '+pair(s.volume*1000,previous&&previous.volume*1000)+' mL，pH '+pair(s.pH,previous?.pH)+'。']
 if(s.solidName)lines.push(s.solidName+' 固相剩余 '+pair(s.solidMol*1e6,previous&&previous.solidMol*1e6)+' μmol。')
 if(s.totals.Ag)lines.push('游离 Ag⁺ '+pair(free(s),previous&&free(previous))+' mol/L，总银 '+num(s.totals.Ag*s.volume*1e6)+' μmol。')
 lines.push('水相浓度（mol/L）'+s.ions.map(v=>v.name+' '+num(v.c)).join('、')+'。')
 if(original)lines.push('追加前按同一络合模型复算，上一步二元盐近似固相为 '+num(original.solidMol*1e6)+' μmol。')
 else if(previous&&s.totals.Ag&&!!s.totals.N!==!!previous.totals.N)
  lines.push('加入含氨组分后纳入氨与氯络合，前后物种集不同。')
 if(s.totals.Ag)lines.push(s.totals.N?'生成常数未标温度，仅作教材近似，未计氧化银。':'采用二元盐近似，未计氯络合。')
 lines.push('最大归一残差 '+s.residual.toExponential(2)+'。')
 return lines.join('\n')
}
