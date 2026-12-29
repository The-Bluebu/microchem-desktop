import {render,screen,fireEvent} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import {PlanEditor} from './PlanEditor'
import type {Lookup} from './plan'

it('navigates from limewater capture to verification and invalidates a stale snapshot',async()=>{
  const local={index:{search:()=>[]},source:()=>undefined} as unknown as Lookup
  render(<PlanEditor local={local} records={[]} initial={{plan:{title:'实验',steps:[{kind:'workbench',model:'limewater'}]},ids:[]}}
    open={vi.fn()} saved={vi.fn()} close={vi.fn()}/>)
  const save=await screen.findByText('保存实验到课件')
  const verify=screen.getByText('核验并组合')
  verify.scrollIntoView=vi.fn()
  expect(verify).toBeDisabled()
  fireEvent.click(save)
  fireEvent.click(screen.getByText('前往组合核验'))
  expect(verify.scrollIntoView).toHaveBeenCalledOnce()
  expect(verify).toBeEnabled()
  const slider=screen.getByRole('slider',{name:/起始总钙/})
  fireEvent.change(slider,{target:{value:(slider as HTMLInputElement).value==='2'?'3':'2'}})
  expect(verify).toBeDisabled()
})
