import {expect,it} from 'vitest'
import {computeChart,defaultChartParameters} from './chartData'
import {analyse,compile,sample,bisect,litres} from './numeric'
import {makePlot,table,csv,chartRequest} from './plots'
import {phosphateAtPh} from '../expansion/phosphate-equilibrium/phosphateModel'
it('preserves all four model samples',()=>{
 for(const model of ['speciation','common-ion','weak-titration','titration'] as const)
  expect(makePlot({model}).rows).toEqual(computeChart(model,defaultChartParameters(model)).points)
})
it('checks four species against independent sequential constants',()=>{
 const p=makePlot({model:'phosphate'})
 expect(makePlot({model:'phosphate',hidden:[0]}).rows).toEqual(p.rows)
 for(const r of p.rows)expect(Math.abs(r.values.reduce((a,b)=>a+b,0)-1)).toBeLessThan(1e-8)
 ;[.0075,6.2e-8,4.2e-13].forEach((v,i)=>{
  const f=phosphateAtPh(.01,-Math.log10(v)).fractions
  expect(Math.abs(f[i]!-f[i+1]!)).toBeLessThan(1e-8)
 })
})
it('checks interpolation, root diagnostics and units',()=>{
 const p=makePlot({model:'expression',formula:'x^2',min:0,max:2})
 const result=analyse(p.rows,0,undefined,p.rows.findIndex(r=>r.x===1))
 expect(Math.abs(result.area-8/3)).toBeLessThan(9e-6)
 expect(result.slope).toBeCloseTo(2,10)
 expect(bisect(x=>x*x-2,0,2).x).toBeCloseTo(Math.SQRT2,9)
 expect(bisect(x=>x*x+1,0,2).error).toBeTruthy()
 expect(litres(25,'mL')).toBe(.025)
 expect(()=>sample(0,1,10001,x=>[x])).toThrow()
})
it('guards gaps, invalid domains, CSV injection and script inputs',()=>{
 expect(makePlot({model:'expression',formula:'1/x'}).rows.find(r=>r.x===0)!.values[0]).toBeNaN()
 expect(()=>makePlot({model:'expression',formula:'x',logY:true})).toThrow()
 for(const raw of ['x.x','constructor()','fetch("x")','x;alert(1)','2**3','x'.repeat(201)])expect(()=>compile(raw)).toThrow()
 for(const raw of ['a,a','x,y\n0,=1\n1,2','x,@formula','x,A[a],B[b],C[c]\n0,1,2,3\n1,1,2,3'])expect(()=>table(raw)).toThrow()
 expect(table('x,y\n1,\n2,3').warning).toContain('缺失')
 expect(csv(makePlot({model:'expression',formula:'-x'}))).toContain("'-x")
})
it('normalizes multiple expressions without allowing executable input',()=>{
 const spec=chartRequest.parse({model:'expression',params:['x','x^2']})
 expect(makePlot(spec).names).toEqual(['x','x^2'])
 expect(()=>makePlot(chartRequest.parse({model:'expression',params:['window.open()']}))).toThrow()
 expect(chartRequest.safeParse({model:'expression',params:['x;x']}).success).toBe(false)
})

it('keeps explicit 401-point legacy grids addressable',()=>{
 const p=makePlot({model:'expression',formula:'x^2',min:0,max:2,count:401})
 expect(analyse(p.rows,0,undefined,200).slope).toBeCloseTo(2,10)
 expect(makePlot({model:'expression',formula:'1/x',count:401}).rows[200]!.values[0]).toBeNaN()
})
