import {it,expect} from 'vitest'
import {series,candidates} from './linked'
import {revise,replay,curve} from './lab'
import {equilibrium,solutionPlot,type Mix} from './solution'
import {base,runRates} from './rates'
import {fieldGrid,initialOrb} from './orbital'
import {fresh,calculate} from './spectra'
const errors=new Map<string,{error:number,where:string}>()
function verify(key:string,where:string,x:number,y:number,tol:number){
 const error=Math.abs(x-y)
 if(!errors.has(key)||errors.get(key)!.error<error)errors.set(key,{error,where})
 expect(error,where).toBeLessThanOrEqual(tol)
}
it('dose conservation and locked checkpoints',()=>{
 for(const [v,m] of [[18,.18],[24,.12]] as const){
 const add=(reagent:'HCl'|'NaOH',ml:number,mmol:number)=>({op:'add' as const,to:'A' as const,reagent,ml,mmol})
 const b=add('NaOH',v/2,m/2)
 const q=revise(undefined,{kind:'titration',append:[add('HCl',v,m),b,b],pin:2})
 const h=replay(q)
 for(let i=1;i<=3;i++){
  const a=h[i]!.solutions.A!,ml=v*(i+1)/2,d=m*(3-i)/2/ml
  const where=v+'mL step '+i
  verify('volume mL',where,a.volume*1000,ml,1e-10)
  verify('pH',where,a.pH,-Math.log10((d+Math.sqrt(d*d+4e-14))/2),1e-5)
  verify('charge',where,a.charge,0,1e-8)
  verify('excess mmol',where,(a.totals.Cl-a.totals.Na)*ml,d*ml,1e-10)
  if(i>1)expect(curve({...q,cursor:i},h[i]!,'A').at(-1)![1]).toBeCloseTo(a.pH,8)
 }
 expect(()=>revise(q,{cursor:1,append:[b]})).toThrow(/对照/)
 }
})
it('phosphate charge balance at pH 7 and independent fractions',()=>{
 for(const [ml,mmol,M] of [[30,.18,.012],[30,.09,.012],[25,.1,.01]] as const){
 const a=series({temperature:25,doses:[{reagent:'H3PO4',ml,mmol},{reagent:'NaOH',ml:50,mmol:50*M}]})
 const H=1e-7,b=7.5e-3/H,c=b*6.2e-8/H,d=c*4.2e-13/H
 const hit=candidates(a,7)
 expect(hit).toHaveLength(1)
 verify('reverse mL',String(mmol),hit[0]!.ml,mmol*(b+2*c+3*d)/(1+b+c+d)/M,1e-5)
 for(const p of a.points)verify('sum',mmol+'@'+p.ml,p.values.reduce((s,x)=>s+x,0),1,1e-10)
 const p=a.at(mmol/M)
 expect(p.pH).toBeLessThan(7)
 expect(candidates(a,p.pH)[0]!.ml).toBeCloseTo(mmol/M,6)
 expect(candidates(a,.85,1)).toHaveLength(2)
 }
})
it('Ag inventory, consistent zero-dose reference and scope',()=>{
 for(const mmol of [.0006,.00045]){
 const doses:Mix['doses']=[{reagent:'AgNO3',ml:25,mmol},{reagent:'NaCl',ml:25,mmol:.05},{reagent:'NaCl',ml:5,mmol:.05},{reagent:'NH3',ml:30,mmol:2.4}]
 const q=revise(undefined,{kind:'phase',append:doses.map(x=>({...x,op:'add',to:'A'}))})
 const history=replay(q),end=history[4]!
 for(const [i,f] of history.slice(1).entries()){
 const a=f.solutions.A!
 verify('Ag mol',mmol+' step '+(i+1),a.solidMol+a.volume*a.ions.filter(x=>x.name.includes('Ag')).reduce((s,x)=>s+x.c,0),mmol/1000,1e-12)
 expect(a.solidMol).toBeGreaterThanOrEqual(0)
 }
 const ref=equilibrium({temperature:25,doses:doses.slice(0,3)},90,true)
 const plot=solutionPlot({temperature:25,doses})
 verify('Ag zero mol',String(mmol),curve(q,end,'A')[0]![1]/1000,ref.solidMol,1e-12)
 verify('Ag plot mol',String(mmol),plot.rows[0]!.values[1]!/1e6,ref.solidMol,1e-12)
 expect(()=>equilibrium({temperature:25,doses:[{...doses[0]!,mmol:.002},...doses.slice(1)]})).toThrow()
 }
})
it('time and thermal comparisons',()=>{
 for(const k of [.035,.07,.023])for(const T of [300,310]){
 const a=runRates({...base,kind:'first',initial:.64,k},T)
 for(const t of [5,12,100])verify('A mol/L',[k,T,t].join('/'),a.at(t).y[0]!,.64*Math.exp(-t*k*Math.exp(50000/8.314*(1/300-1/T))),1e-8)
 const expected=Math.exp((10000-25*T)/(8.314*T))
 for(const cat of [true,false])verify('K',T+'/'+cat,runRates(base,T,cat).K!,expected,1e-8)
 }
})
it('density, clipped integration and holdouts',()=>{
 for(const kind of ['2pz','6pz'] as const){
 const q={...initialOrb,kind,density:true,nuclearCharge:2}
 expect(fieldGrid(q).data.every((x,i)=>Number.isFinite(x)&&i>=0)).toBe(true)
 const a=fieldGrid(q),b=fieldGrid({...q,flip:true})
 expect(a.data.every((x,i)=>x===b.data[i])).toBe(true)
 }
 for(const [l,r] of [[300.5,302.5],[300.2,301.7]] as const){
 const s=fresh('uv',[[300,0],[301,1],[302,2],[303,3]],'手动录入')
 verify('area',l+'-'+r,calculate({...s,region:[l,r]}).area!,((r-300)**2-(l-300)**2)/2,1e-10)
 }
 console.log('errors',Object.fromEntries(errors))
})

it.each([[18,.27,9,.09,2],[21,.21,7,.07,1]])('R02 checks inventory before display rounding %s mL',(ml,n,v,b,count)=>{
 const q=revise(undefined,{kind:'titration',append:[
  {op:'add',to:'A',reagent:'HCl',mmol:n,ml},
  ...Array.from({length:count},()=>({op:'add' as const,to:'A' as const,reagent:'NaOH' as const,ml:v,mmol:b})),
 ]})
 const history=replay(q)
 for(let j=0;j<=count;j++){
  const a=history[j+1]!.solutions.A!
  expect((a.totals.Cl-a.totals.Na)*(ml+j*v)).toBeCloseTo(n-b*j,9)
  expect(a.pH).toBeCloseTo(-Math.log10((n-b*j)/(ml+j*v)),5)
 }
})
