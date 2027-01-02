import {reagents,type Mix,type Snapshot} from './solution'
const fmt=(n:number)=>String(+n.toPrecision(6))
export function Mixture({mix,set,result,difference}:{difference?:string;mix:Mix;set:(m:Mix)=>void;result?:Snapshot}){
 const update=(doses:Mix['doses'])=>set({...mix,doses})
 return <section className="mix">
 <div className="plotbar"><strong>溶液与多重平衡</strong><span>25 ℃ · 理想稀溶液 · 按实际投料反求 pH</span></div>
 <div className="mix-input">{mix.doses.map((d,i)=>{
  const change=(patch:Partial<typeof d>)=>update(mix.doses.map((v,k)=>i===k?{...v,...patch}:v))
  return <div key={i} className="plotbar">
   <select aria-label={'试剂 '+(i+1)} value={d.reagent} onChange={e=>change({reagent:e.target.value as typeof d.reagent,...e.target.value==='H2O'?{mmol:0}:{}})}>
    {reagents.map(v=><option key={v}>{v}</option>)}</select>
   {(['mmol','ml'] as const).map(key=><label key={key}><input aria-label={key+' '+(i+1)} disabled={key==='mmol'&&d.reagent==='H2O'} type="number" min="0" step="any" value={Number.isFinite(d[key])?d[key]:''} onChange={e=>change({[key]:e.target.valueAsNumber})}/>{key==='ml'?'mL':'mmol'}</label>)}
   <button disabled={mix.doses.length===1} aria-label={'移除试剂 '+(i+1)} onClick={()=>update(mix.doses.filter((_,k)=>k!==i))}>移除</button>
  </div>
 })}</div>
 <div className="plotbar"><button disabled={mix.doses.length>=16} onClick={()=>update([...mix.doses,{reagent:'NaCl',mmol:0,ml:0}])}>＋ 追加投料</button>
 <span>体积相加，固体填 0 mL。曲线扫描末行投料，首行固定体积。</span></div>
 {result&&<>
 <div className="mix-readout">
 <div>最终 pH<strong>{fmt(result.pH)}</strong></div>
 <div>总体积<strong>{fmt(result.volume*1000)} mL</strong></div>
 <div>{result.solidName||'固相'} · 剩余<strong>{result.solidName?fmt(result.solidMol*1e6)+' μmol':'未建模'}</strong></div>
 <div>最大归一残差<strong>{result.residual.toExponential(2)}</strong></div>
 </div>
 {difference&&<p>{difference}</p>}
 <p>主要水相物种（不含溶剂） · {result.ions.slice(0,4).map(v=>v.name+' '+fmt(v.c)+' M').join(' · ')}</p>
 {result.solidName&&<p>相对初始固体的净变化 {fmt(result.netSolidMol*1e6)} μmol · 饱和比 Q/Ksp = {fmt(result.saturation)} · {result.netSolidMol<0?'原有固体溶解':result.netSolidMol>0?'析出固体':'与初始投料相同'}</p>}
 <details><summary>物种浓度、守恒与常数来源</summary>
 <p>总量折算为 mol/L · {Object.entries(result.totals).filter(([,x])=>x>0).map(([k,x])=>(k==='A'?'乙酸族':k==='N'?'氨族':k)+' '+fmt(x)).join(' · ')}</p>
 <p>平衡浓度 / mol·L⁻¹ · {result.ions.map(v=>v.name+' '+fmt(v.c)).join(' · ')}</p>
 <p>净电荷 {result.charge.toExponential(3)} mol/L · 离子强度 {fmt(result.ionicStrength)} mol/L</p>
 <p>组分残差 {Object.entries(result.mass).map(([k,v])=>k+' '+v.toExponential(2)).join(' · ')||'无可变组分'} · 质量作用最大残差 {Math.max(...Object.values(result.action)).toExponential(2)} · 饱和条件残差 {result.phase.toExponential(2)}</p>
 <p>{Object.entries(result.constants).map(([k,x])=>k+' = '+String(x)).join(' · ')}</p>
 <p>{result.provenance}</p></details></>}
 </section>
}
