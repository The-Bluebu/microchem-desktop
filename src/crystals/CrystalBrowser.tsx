import { useEffect, useMemo, useState } from 'react'
import { Search, Box, ExternalLink } from 'lucide-react'
import { loadCrystal, loadCrystalIndex } from './api'
import { CrystalViewer } from './CrystalViewer'
import type { CrystalCandidate, CrystalStructure } from './schema'
import { classroomCrystals, searchCrystals } from './search'
import { formatChemicalFormula, localizedCrystalName, localizationLabels } from '../catalog/localization'
import { downloadBlob } from '../export/exportUtils'
import './crystals.css'

const systems:Record<string,string>={cubic:'立方',hexagonal:'六方',trigonal:'三方',tetragonal:'四方',orthorhombic:'正交',monoclinic:'单斜',triclinic:'三斜',unknown:'未知'}
const statuses:Record<string,string>={validated:'已核验',limited:'有限制',ideal:'理想模型',pending:'待确认'}
function readParams(){return new URLSearchParams(window.location.hash.split('?')[1]??'')}
function CrystalThumbnail({id}:{id:string|null}){
  const [failed,setFailed]=useState(false)
  return <span className="crystal-mini" title={failed?'缩略图加载失败；仍可打开结构查看本地模型。':undefined}>{failed?<span className="crystal-mini-fallback"><Box size={18}/><small>预览缺失</small></span>:<><img src={`/crystal-library/v1/previews/${id}.png`} loading="lazy" alt="" onError={()=>setFailed(true)}/><Box size={25}/></>}</span>
}
export function CrystalBrowser(){
  const [showEnglish, setShowEnglish] = useState(true)
  const [pageSize, setPageSize] = useState(35)
  const [index,setIndex]=useState<CrystalCandidate[]>([]);const [params,setParams]=useState(readParams);const [structure,setStructure]=useState<CrystalStructure|null>(null);const [error,setError]=useState('');const [loading,setLoading]=useState(true)
  useEffect(()=>{let active=true;loadCrystalIndex().then(rows=>{if(active)setIndex(rows)}).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[])
  useEffect(()=>{const changed=()=>setParams(readParams());window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed)},[])
  const update=(key:string,value:string)=>{const next=new URLSearchParams(params);next.set('view','cells');if(value)next.set(key,value);else next.delete(key);window.location.hash='/catalog?'+next.toString();setParams(next)}
  const q=params.get('q')??''
  const scope = params.get('scope') || 'default'
  const filtered = useMemo(() => {
    const available = scope === 'classroom' || scope === 'default' && !q && !params.has('status')
      && !params.has('category') && !params.has('crystalSystem') && !params.has('prototype')
      ? classroomCrystals(index)
      : scope === 'advanced' ? index.filter((candidate) => !localizedCrystalName(candidate).classroom) : index
    return searchCrystals(available, q).filter((candidate) =>
      (['category', 'crystalSystem', 'prototype', 'status'] as const)
        .every((key) => !params.get(key) || candidate[key] === params.get(key)))
  }, [index, q, params, scope])
  const status = params.get('status')
  const category = params.get('category')
  const crystalSystem = params.get('crystalSystem')
  const prototype = params.get('prototype')
  useEffect(() => { setPageSize(35) }, [q, scope, status, category, crystalSystem, prototype])
  const candidate=index.find(c=>c.conceptId===params.get('crystal'))??(params.has('crystal')?null:filtered.find(c=>c.assetPath))
  useEffect(()=>{let active=true;setStructure(null);setError('');if(candidate?.assetPath)loadCrystal(candidate).then(s=>{if(active)setStructure(s)}).catch(e=>{if(active)setError(e instanceof Error?e.message:String(e))});return()=>{active=false}},[candidate])
  const usable = filtered.filter((candidate) => candidate.assetPath)
  const pending = filtered.filter((candidate) => !candidate.assetPath)
  const selectedName = candidate ? localizedCrystalName(candidate) : undefined
  function exportCrystal() {
    if (!candidate || !structure || !selectedName) return
    const data = {
      id: structure.id, conceptId: candidate.conceptId, title: selectedName.title,
      englishName: selectedName.englishName, aliases: selectedName.aliases, originalAliases: candidate.aliases,
      formula: selectedName.formula, originalFormula: structure.formula,
      phase: structure.phase, hydrate: structure.hydrate, cell: structure.cell,
      localizationState: selectedName.state, localizationNote: selectedName.note,
      validation: structure.validation, sourceKind: structure.sourceKind, source: structure.source, limitations: structure.limits,
    }
    downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }), structure.id + '.json')
  }
  return <section className="crystal-browser">
    <div className="crystal-heading"><div><span>CRYSTAL STRUCTURES</span><h1>晶胞结构库</h1><p>查看晶格、位点与三维周期排列。</p></div><p>{index.filter(c=>c.assetPath).length} 个可用结构 · {index.filter(c=>!c.assetPath).length} 项待确认</p></div>
    <div className="crystal-layout"><aside className="crystal-list"><label className="catalog-search"><Search size={17}/><input aria-label="搜索晶胞" placeholder="中文、拼音、英文、化学式、结构编号" value={q} onChange={e=>update('q',e.target.value)}/></label>
      <div className="crystal-filters">{(['category','crystalSystem','prototype','status'] as const).map(k=><label key={k}>{({category:'类别',crystalSystem:'晶系',prototype:'原型',status:'状态'})[k]}<select aria-label={`晶胞${({category:'类别',crystalSystem:'晶系',prototype:'原型',status:'状态'})[k]}`} value={params.get(k)??''} onChange={e=>update(k,e.target.value)}><option value="">全部</option>{[...new Set(index.map(c=>c[k]))].sort().map(v=><option key={v} value={v}>{k==='crystalSystem'?systems[v]??v:k==='status'?statuses[v]:v==='unknown'?'未确定':v}</option>)}</select></label>)}</div>
      <label>教学范围 <select aria-label="晶胞教学范围" value={scope} onChange={(event) => update('scope', event.target.value)}>
        <option value="default">高中常用优先</option><option value="classroom">仅高中常用</option><option value="advanced">拓展库</option><option value="all">全部</option>
      </select></label>
      <label><input type="checkbox" checked={showEnglish} onChange={(event) => setShowEnglish(event.target.checked)} /> 显示晶胞英文别名</label>
      <p className="crystal-result-count">{filtered.length} 个结果</p>
      {loading?<p role="status">正在读取本地晶胞包…</p>:<div className="crystal-results">{usable.slice(0, pageSize).map((c) => { const name = localizedCrystalName(c); return <button className={`crystal-list-item ${candidate?.conceptId===c.conceptId?'selected':''}`} key={c.conceptId} onClick={()=>update('crystal',c.conceptId)} aria-pressed={candidate?.conceptId===c.conceptId}><CrystalThumbnail id={c.structureId}/><span><b>{name.title}</b><small>{name.formula} · {systems[c.crystalSystem]}</small>{showEnglish && name.englishName !== name.title && <small lang="en">{name.englishName}</small>}
      <small>{c.phase}</small><small>{localizationLabels[name.state]}</small><em>{statuses[c.status]}</em></span></button> })}</div>}
      {usable.length > pageSize && <button onClick={() => setPageSize((count) => count + 35)}>显示更多晶胞</button>}
      {pending.length>0&&<details className="crystal-pending" open={params.get('status')==='pending'}><summary>待确认候选（{pending.length}）</summary>{pending.map(c=><article key={c.conceptId}><b>{localizedCrystalName(c).title}</b><small>{localizationLabels[localizedCrystalName(c).state]}</small><p>{c.reason}</p></article>)}</details>}
    </aside>
    <main className="crystal-main">{error?<div role="alert" className="catalog-empty">{error}</div>:structure?<><header className="crystal-model-title"><span>{statuses[structure.validation]} · {systems[structure.crystalSystem]}</span><h2>{selectedName?.title || structure.nameZh}</h2>
    {showEnglish && <p lang="en">{selectedName?.englishName || structure.nameEn}</p>}
    {selectedName && <p>{localizationLabels[selectedName.state]}{selectedName.note && ' · ' + selectedName.note}</p>}</header><CrystalViewer key={structure.id} structure={selectedName ? { ...structure, nameZh: selectedName.title } : structure}/></>:<div className="catalog-empty">{candidate?.assetPath?'正在核验晶胞数据…':candidate?.reason??(params.has('crystal')?'未找到该晶胞深链。':'选择一个可用结构开始浏览。')}</div>}</main>
    <aside className="crystal-information">{structure&&<><h3>结构信息</h3><button onClick={exportCrystal}>导出晶胞资料</button><strong>{formatChemicalFormula(structure.formula)}</strong><dl>{[['晶型',structure.phase],['晶系',systems[structure.crystalSystem]],['空间群',`${structure.cell.spaceGroup} (${structure.cell.spaceGroupNumber})`],['a / b / c',`${[structure.cell.a,structure.cell.b,structure.cell.c].map(v=>v.toFixed(5)).join(' / ')} ${structure.cell.unit==='angstrom'?'Å':'归一化'}`],['α / β / γ',`${[structure.cell.alpha,structure.cell.beta,structure.cell.gamma].map(v=>v.toFixed(3)).join(' / ')}°`],['体积',`${structure.cell.volume.toFixed(4)} ${structure.cell.unit==='angstrom'?'Å³':'归一化³'}`],['晶胞约定',structure.cell.convention==='source-setting'?'保留 CIF 原始 setting':structure.cell.convention==='primitive'?'原胞':'常规晶胞'],['Setting',structure.cell.setting],['原点',structure.cell.origin],['来源组成',structure.originalComposition??'未知'],['来源 Z',structure.z??'未知'],['温度',structure.conditions.temperatureK??structure.conditions.cellTemperatureK??'未知'],['压力 (kPa)',structure.conditions.pressureKPa??'未知']].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}{k==='温度'&&v!=='未知'?' K':''}</dd></div>)}</dl>
      <h3>来源与限制</h3>{structure.source?<><a href={structure.source.url} target="_blank" rel="noreferrer">COD {structure.source.recordId}<ExternalLink size={13}/></a><p>{structure.source.license} · 修订 {structure.source.revision??'未知'}</p><p>{structure.sourceKind==='computed'?'计算结构':'实验结构'} · {structure.source.authors.join('; ')}</p><details><summary>原论文与哈希</summary><p>{structure.source.title}</p><p>{structure.source.doi}</p><code>{structure.source.rawSha256}</code></details></>:<p>本地归一化理想模型，无实验来源。</p>}{structure.limits.map(note=><p className="crystal-limitation" key={note}>{note}</p>)}</>}</aside></div>
  </section>
}
