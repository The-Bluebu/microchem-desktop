import {it,expect,vi,afterEach} from 'vitest'
import {chartRequest} from './plots'
import {compute,key,quantum,seed} from './quantum'
afterEach(()=>vi.unstubAllGlobals())
it('accepts a bounded edit but never computed data or a command',()=>{
 const change={id:'plot-main',quantumEdit:{view:'esp',range:.06}}
 expect(chartRequest.safeParse(change).success).toBe(true)
 for(const input of [{quantum:seed},{quantumEdit:{energy:1}},{quantumEdit:{receipts:['fake']}},{quantumEdit:{range:0}},{quantumEdit:{command:'bad'}}])expect(chartRequest.safeParse(input).success).toBe(false)
 expect(quantum.safeParse({...seed,molecules:Array(4).fill(seed.molecules[0])}).success).toBe(false)
 expect(key({...seed,view:'pair',opacity:.45})).toBe(key(seed))
 expect(key({...seed,opt:true})).not.toBe(key(seed))
})
it('never caches an unconverged result, recolors from cache and obeys cancellation',async()=>{
 const fetch=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({converged:false})}).mockResolvedValueOnce({ok:true,json:async()=>({converged:true,energy:-1,esp:[.01]})})
 vi.stubGlobal('fetch',fetch)
 const job=new AbortController()
 await expect(compute(seed,job.signal)).rejects.toThrow()
 await compute(seed,job.signal)
 await compute({...seed,range:.2},job.signal)
 expect(fetch).toHaveBeenCalledTimes(2)
 job.abort()
 await expect(compute(seed,job.signal)).rejects.toThrow()
})
