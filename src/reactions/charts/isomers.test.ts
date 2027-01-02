import {expect,it} from 'vitest'
import {select} from './isomers'
const data={meta:{trace:[],attempts:0,dbe:1},rows:[{coords:[],edges:[],smiles:'CCO',tags:{醇羟基:1},props:{钠放氢:.5},ratio:[1,2,3],rings:[],route:{氧化:['CC=O']}}]}
it('keeps unknowns separate and composes AND and OR',()=>{
 const q={text:'C2H6O',constraints:{醇羟基:1},product:'CC=O',ratio:[4,6,2]}
 const rule={name:'银镜',op:'=',value:1} as const
 expect(select(data,{...q,filters:[[rule]]}).rows[0]?.score).toBe(0)
 expect(select(data,{...q,filters:[[rule,{name:'钠放氢',op:'=',value:.5}]]}).rows[0]?.score).toBe(1)
 expect(select(data,{...q,filters:[[rule]],constraints:{醇羟基:0}}).rows[0]?.score).toBe(-1)
})
