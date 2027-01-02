import {expect,it} from 'vitest'
import {equilibrium,solutionPlot,type Mix} from './solution'
import {solveAqueousAcidBase,solveBinarySaltEquilibrium} from '../core/aqueous'
type R=Mix['doses'][number]['reagent']
function mix(ml:number,...items:[R,number][]):Mix{
 return {temperature:25,doses:[{reagent:'H2O',mmol:0,ml},...items.map(([reagent,mmol])=>({reagent,mmol,ml:0}))]}
}
it('checks water, 10 nM HCl, acetate and independent mixed acid benchmarks',()=>{
 for(const [input,pH] of [
  [mix(100),7],[mix(100,['HCl',1e-6]),6.978294313542888],[mix(100,['CH3COOH',.25],['CH3COONa',.25]),4.750893085955],
  [mix(37,['CH3COOH',.11],['CH3COONa',.04],['NH3',.03]),4.695399640815985],
  [mix(83,['H3PO4',.012],['NaH2PO4',.087],['NaOH',.044]),6.88679851661686]
 ] as const){
  expect(Math.abs(equilibrium(input).pH-pH)).toBeLessThan(1e-7)
  expect(equilibrium(input).residual).toBeLessThan(1e-7)
 }
})
it('resolves phosphate additions with dilution',()=>{
 const expected=[2.53939965,2.89073367,4.92322246,7.20755422,9.3054604,11.08106251,11.35823198]
 expected.forEach((pH,i)=>expect(equilibrium(mix(100+i*10,['H3PO4',.4],['NaOH',i*.2])).pH).toBeCloseTo(pH,7))
})
it('separates free metal, solid and total inventory; preserves species set at scan origin',()=>{
 const ag=(n:number)=>mix(100,['AgNO3',.001],['NaCl',.1],['NH3',n])
 const free=(n:number)=>equilibrium(ag(n)).ions.find(v=>v.name==='Ag⁺')!.c
 expect(free(.5)).toBeLessThan(free(.02))
 expect(equilibrium(ag(.5)).solidMol).toBe(0)
 expect(solutionPlot(ag(.5)).rows[0]!.values[1]).toBeCloseTo(equilibrium(ag(.000001)).solidMol*1e6,6)
 const mg=equilibrium(mix(100,['Mg(OH)2',.2]))
 expect(equilibrium(mix(100,['Mg(OH)2',.2],['MgCl2',.1])).solidMol).toBeGreaterThan(mg.solidMol)
 expect(equilibrium(mix(100,['Mg(OH)2',.001],['NH4Cl',1])).solidMol).toBe(0)
})
it('rejects invalid inventory, unsupported constants, charge imbalance and failed convergence',()=>{
 for(const input of [mix(-1),mix(0),mix(1,['NaCl',1]),mix(100,['H3PO4',1],['AgNO3',.001]),{...mix(10),temperature:30}])
  expect(()=>equilibrium(input as Mix)).toThrow()
 expect(()=>equilibrium(mix(100,['Mg(OH)2',.3]),1)).toThrow(/未收敛/)
 expect(()=>solveAqueousAcidBase({kw:1e-14,spectators:[],families:[{id:'X',total:.01,fullyProtonatedCharge:0,ka:[NaN]}]})).toThrow()
 expect(()=>solveBinarySaltEquilibrium({ksp:1e-10,cation:{initial:.01,charge:1,coefficient:1},anion:{initial:.02,charge:-1,coefficient:1},initialSolid:0,spectators:[]})).toThrow(/总电荷/)
})

it('distinguishes the prior salt result from the complexation scan origin',()=>{
 const doses:Mix['doses']=[{reagent:'AgNO3',mmol:.0008,ml:40},{reagent:'NaCl',mmol:.12,ml:60},{reagent:'NaCl',mmol:.12,ml:10},{reagent:'NH3',mmol:1,ml:20}]
 const p=solutionPlot({temperature:25,doses})
 expect(p.difference).toContain('0.791907')
 expect(p.difference).toContain('计入氯络合')
 expect(p.snapshot!.solidMol).toBe(0)
 expect(p.snapshot!.ions.find(i=>i.name==='Ag⁺')!.c).toBeCloseTo(6.7491616424e-9,13)
})
