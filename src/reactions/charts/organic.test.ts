import {expect,it} from 'vitest'
import {chartRequest,readSpec} from './plots'
import {startOrg} from './organic'
it('keeps teacher edits separate from the tool protocol',()=>{
 for(const field of [{mode:'rxn'},{mode:'paths'},{text:'*'},{constraints:{SMARTS:1}},{constraints:{胺:-1}},{index:200},{code:'run'},{frame:10}])
 expect(chartRequest.safeParse({model:'organic',orgEdit:field}).success).toBe(false)
 expect(chartRequest.safeParse({id:'plot-main',orgEdit:{constraints:{醚:1}}}).success).toBe(true)
})
it('round trips stable selections',()=>{
 const spec={version:1,id:'plot-main',model:'organic',org:{...startOrg,text:'C[C@H](O)Cl',hit:1}}
 expect(readSpec([{id:'plot-main',text:JSON.stringify(spec)}])).toEqual(spec)
})
