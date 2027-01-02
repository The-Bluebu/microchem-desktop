import {render} from '@testing-library/react'
import {it,expect,vi} from 'vitest'
import {PlotBaseline} from './plotBaseline'
import {PlotSync} from './PlotSync'

it('syncs only accepted edits and keeps the baseline when a solver remounts',()=>{
 const baseline={current:undefined}
 const save=vi.fn()
 const view=(total:number,ready=true,key=1)=><PlotBaseline.Provider value={baseline}>
  <PlotSync key={key} save={save} spec={{model:'phosphate',params:{total}}} ready={ready}/>
 </PlotBaseline.Provider>
 const ui=render(view(.01))
 ui.rerender(view(.02,false))
 expect(save).not.toHaveBeenCalled()
 ui.rerender(view(.02,true,2))
 ui.rerender(view(.02))
 expect(save).toHaveBeenCalledTimes(1)
 ui.rerender(view(.01))
 expect(save).toHaveBeenLastCalledWith({model:'phosphate',params:{total:.01}})
 ui.unmount()
})
