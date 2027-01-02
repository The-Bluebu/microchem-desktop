import {expect,it} from 'vitest'
import {expressionReport,makePlot,table,chartRequest} from './plots'
import {analyse,compile,sample} from './numeric'
import {equilibrium,solutionPlot,solutionSeries} from './solution'
import {series,candidates} from './linked'
import {runRates,base} from './rates'
import {psi,cube} from './orbital'
import {teacherRows,calculate,fresh,parseReadings} from './spectra'
import {replay,revise,volume} from './lab'

it('01 irregular quadratic slope and trapezoids',()=>{
 const r=sample(0,2,1001,x=>[x*x])
 expect(analyse(r,0,undefined,500).area).toBeCloseTo(8/3,4)
 expect(analyse(table('x,y\n0,0\n1,1\n3,9').rows,0,undefined,1).slope).toBeCloseTo(2,7)
})
it('01 offset pole between grid nodes',()=>{
 const rows=makePlot({model:'expression',formula:'1/(x-0.001)',min:-1,max:1,count:201}).rows
 expect(rows.some(r=>!Number.isFinite(r.values[0]))).toBe(true)
 expect(()=>compile('window.open()')).toThrow()
})
it('01 shifted touch, no near miss',()=>{
 const rows=sample(-1,1,101,x=>[(x-.333)**2,0,-.0001])
 const f=(x:number)=>(x-.333)**2
 const check=analyse as (...a:[typeof rows,number,number,number,typeof f])=>ReturnType<typeof analyse>
 expect(check(rows,0,1,0,f).cross[0]).toBeCloseTo(.333,6)
 expect(check(rows,0,2,0,x=>f(x)+.0001).cross).toEqual([])
})
it('02 dilute acid/base reflection and bounds',()=>{
 const ph=(reagent:'NaOH'|'HCl',mmol:number)=>equilibrium({temperature:25,doses:[{reagent,ml:63,mmol}]}).pH
 const h=ph('HCl',6.3e-7)
 expect(h).toBeCloseTo(-Math.log10((1e-8+Math.sqrt(4.01e-14))/2),5)
 expect(h+ph('NaOH',6.3e-7)).toBeCloseTo(14,6)
 expect(()=>ph('NaOH',63)).toThrow()
})
it('03 inverse ammonium buffer, version and bounds',()=>{
 const a=series({temperature:25,doses:[{reagent:'NH4Cl',ml:33,mmol:.23},{reagent:'NaOH',ml:27,mmol:.29}]})
 const p=a.at(12.7)
 expect(candidates(a,p.pH)[0]!.ml).toBeCloseTo(12.7,5)
 expect(a.at(13).pH).toBeGreaterThan(p.pH)
 expect(a.at(12.7)).toBe(p)
 expect(()=>a.at(-1)).toThrow()
})
it('04 second-order integrated law and invalid temperature',()=>{
 const r=runRates({...base,kind:'second',unit:'L/mol/s',initial:.73,k:.123})
 expect(1/r.at(7.4).y[0]!-1/.73).toBeCloseTo(.123*7.4,6)
 expect(()=>runRates({...base,kind:'first'},NaN)).toThrow()
})
it('05 analytic symmetry and inconsistent units',()=>{
 expect(psi('1s',0,0,0)).toBeCloseTo(1/Math.sqrt(Math.PI),9)
 expect(psi('3dx2-y2',2,3,1)).toBe(-psi('3dx2-y2',3,2,1))
 expect(psi('3dz2',1,1,1)).toBe(0)
 expect(()=>cube('comment\nDENSITY BOHR nm\n1 0 0 0\n3 1 0 0\n3 0 1 0\n3 0 0 1\n1 1 1 1 1\n'+'1 '.repeat(27),'density')).toThrow()
})
it('06 reject forged organic results',()=>{
 expect(chartRequest.safeParse({model:'organic',orgEdit:{text:'CC',rows:[]}}).success).toBe(false)
})
it('07 JCAMP descending calibrated coordinates with conflicting FIRSTY',()=>{
 const a='##JCAMP-DX=5.00\n##XUNITS=NM\n##YUNITS=ABSORBANCE\n##NPOINTS=3\n##XFACTOR=2\n##YFACTOR=0.1\n##XYPOINTS=(XY..XY)\n153,2\n152,5\n151,0\n##END='
 expect(parseReadings(a,'uv')).toEqual([[306,.2],[304,.5],[302,0]])
 expect(()=>parseReadings(a.replace('##XYPOINTS','##FIRSTY=1\n##XYPOINTS'),'uv')).toThrow()
})
it('07 linear calibration and clipped area',()=>{
 const p=calculate({...fresh('cal',[[0,3],[1,5],[2,7]],'手动录入'),unknown:6})
 expect(p.fit?.estimate).toBeCloseTo(1.5,9)
 expect(calculate({...fresh('uv',[[300,0],[302,2],[304,4],[306,6]],'手动录入'),region:[301,305]}).area).toBeCloseTo(12,8)
})
it('08 transfer back conserves volume, water cannot be solute',()=>{
 const p=revise(undefined,{kind:'phase',append:[{op:'add',to:'A',ml:53,mmol:.21,reagent:'NaCl'},{op:'transfer',from:'A',ml:12.5},{op:'transfer',from:'B',ml:9.25}]})
 const f=replay(p).at(-1)!
 expect(volume(f.A)).toBe(49.75)
 expect(()=>revise(p,{append:[{op:'add',to:'A',ml:5,mmol:.01,reagent:'H2O'}]})).toThrow()
})

it('02 strong neutralization must resolve steep region without splines',()=>{
 const rows=solutionPlot({temperature:25,doses:[{ml:25,mmol:.237,reagent:'HCl'},{ml:50,mmol:.5,reagent:'NaOH'}]}).rows
 expect(Math.max(...rows.slice(1).map((r,i)=>Math.abs(r.values[0]!-rows[i]!.values[0]!)))).toBeLessThan(.1)
})
it('03 do not silently ignore display options on linked experiments',()=>{
 expect(()=>makePlot({model:'solution',mix:{temperature:25,doses:[{ml:34,mmol:.12,reagent:'NH3'},{ml:20,mmol:.1,reagent:'HCl'}]},link:{revision:1,ml:5},logY:true})).toThrow()
})
it('04 undefined catalytic model must not masquerade as comparison',()=>{
 expect(()=>runRates({...base,kind:'first'},300,true)).toThrow()
})

it('01 local report respects curve visibility',()=>{
 const p=makePlot({model:'expression',formula:'x^2;4',min:-3,max:3})
 expect(expressionReport(p)).toContain('-2、2')
 expect(expressionReport(p,[1])).not.toContain('交点')
})
it('07 point pairs followed by a scalar with punctuation',()=>{
 const points=teacherRows('0,0.1；1,0.3；2,0.5，未知吸光度0.2，求浓度')
 expect(points).toHaveLength(3)
 const q=fresh('cal',points,'教师给定数据')
 expect(calculate({...q,residualOnly:true,unknown:.2}).fit?.estimate).toBeCloseTo(.5,10)
 expect(()=>teacherRows('0,0.1；1,0.3；2,')).toThrow()
 expect(()=>teacherRows('0,0.1,3；1,0.3；2,1')).toThrow()
})

it('02 assistant sees only existing solution series',()=>{
 const doses=[{reagent:'NaCl' as const,ml:40,mmol:.02}]
 expect(solutionSeries(doses)).toEqual(['pH'])
 expect(solutionSeries([...doses,{reagent:'AgNO3',ml:40,mmol:.02}])).toEqual(['pH','AgCl [μmol]'])
})

it('01 default sampling resolves cubic area to absolute 1e-4',()=>{
 const p=makePlot({model:'expression',formula:'x^3',min:0,max:3})
 expect(Math.abs(analyse(p.rows,0,undefined,2).area-20.25)).toBeLessThan(.0001)
})
it('07 incomplete rows with non-number tokens are rejected',()=>{
 expect(()=>teacherRows('0,0.1；1,0.3；2,bad')).toThrow()
})

it('02 silver comparison uses the same chloride complex at both endpoints',()=>{
 const p=solutionPlot({temperature:25,doses:[{reagent:'AgNO3',ml:30,mmol:.0005},{reagent:'NaCl',ml:30,mmol:.12},{reagent:'NH3',ml:40,mmol:2}]})
 expect(p.difference).toContain('剩余固相 '+p.rows[0]!.values[1]!.toPrecision(6)+' →')
})

it('08 repeating kind during append cannot reset vessel contents',()=>{
 const q=revise(undefined,{kind:'titration',append:[{op:'add',to:'A',ml:18,mmol:.18,reagent:'HCl'}]})
 const p=revise(q,{kind:'titration',append:[{op:'add',to:'A',ml:9,mmol:.09,reagent:'NaOH'}]})
 expect(volume(replay(p).at(-1)!.A)).toBe(27)
 expect(revise(p,{kind:'titration',pin:2}).cursor).toBe(2)
 expect(revise(p,{kind:'titration'}).steps).toHaveLength(0)
})
