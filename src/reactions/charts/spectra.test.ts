import {expect,it} from 'vitest'
import {calculate,fresh,parseReadings,spectrumEdit,teacherUnknown,teacherRows} from './spectra'

const table=fresh('cal',[[0,.07],[1,.32],[2,.57],[4,1.07]],'教师给定数据')
it('recovers an independent straight line and two inverse values',()=>{
 for(const [unknown,value] of [[.67,2.4],[.92,3.4]] as const){
  const f=calculate({...table,unknown}).fit!
  expect(f.slope).toBeCloseTo(.25,10)
  expect(f.intercept).toBeCloseTo(.07,10)
  expect(f.estimate).toBeCloseTo(value,10)
  expect(f.r2).toBeCloseTo(1,10)
  expect(f.residual).toEqual([0,0,0,0])
 }
})
it('flags missing blank, saturation, extrapolation and rejects degeneracy',()=>{
 expect(calculate({...table,omit:[0],unknown:2}).warning.join()).toMatch(/超出.*空白/)
 expect(calculate({...table,points:[[0,0],[1,1],[2,2]]}).warning.join()).toContain('饱和')
 expect(()=>calculate({...table,points:[[1,1],[1,2],[1,3]]})).toThrow()
 expect(()=>calculate({...table,points:[[0,1],[1,1],[2,1]]})).toThrow()
})
const dx='##TITLE=SYNTHETIC\n##JCAMP-DX=5.01\n##DATA TYPE=INFRARED SPECTRUM\n##XUNITS=1/CM\n##YUNITS=ABSORBANCE\n##XFACTOR=100\n##YFACTOR=0.1\n##NPOINTS=5\n##XYPOINTS=(XY..XY)\n14,0\n13,2\n12,6\n11,2\n10,0\n##END='
it('preserves readings and integrates in ascending order',()=>{
 const rows=parseReadings(dx,'ir')
 for(const points of [rows,[...rows].reverse()]){
  const q=fresh('ir',points,'合成教学样本')
  expect(calculate(q).peaks).toEqual([1200])
  expect(calculate(q).area).toBeCloseTo(100,10)
  calculate({...q,steps:['baseline','smooth']})
  expect(points[2]![1]).toBeCloseTo(.6,10)
 }
 expect(calculate({...fresh('nmr',[[3,0],[2,4],[1,0]],'手动录入'),region:[1,2]}).area).toBe(2)
 expect(calculate(fresh('ms',[[1,4],[10,6]],'手动录入')).area).toBe(10)
})
it('rejects unsafe, malformed, compressed and oversized input',()=>{
 for(const r of ['1,2\n3,','1,=cmd\n2,4','0,0\n'.repeat(4001),' '.repeat(512001),dx.replace('13,2','13,A'),dx.replace('XYPOINTS','XYDATA'),dx.replace('##NPOINTS','##DELTAX=100\n##NPOINTS')])expect(()=>parseReadings(r,'ir')).toThrow()
 expect(()=>teacherRows('0,1\n2,3\n4,缺失')).toThrow()
 expect(spectrumEdit.safeParse({points:[[1,2]]}).success).toBe(false)
})

it('keeps an inverse request separate from the calibration standards',()=>{
 const data='校准(0,.08)(1,.48)(2,.88)查.68'
 expect(()=>teacherRows(data+'，1.5')).toThrow()
 expect(()=>teacherUnknown(data+'，1.5',.68)).toThrow()
 expect(()=>teacherUnknown(data,.48)).toThrow()
 teacherUnknown(data,.68)
 expect(teacherRows(data)).toHaveLength(3)
 expect(calculate({...fresh('cal',teacherRows(data),'教师给定数据'),unknown:.68}).fit?.estimate).toBeCloseTo(1.5,9)
})

it('does not choose one of two unknown readings',()=>{
 expect(()=>teacherUnknown('反查0.51，0.87，只能给一个结果',.51)).toThrow()
 teacherUnknown('确定用0.87，沿用原标准曲线反算。',.87)
})
