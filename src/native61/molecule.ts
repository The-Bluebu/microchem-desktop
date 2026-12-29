import {z} from 'zod'
import {validateStructure} from '../chemistry/api'
import type { PubChemLookupResponse, PubChemLookupResult } from '../scene/ai/policy'
import type {ConformerSceneResult} from '../components/CreateStructureWizard'
import {createSceneDocument,createSceneHistory,executeSceneCommands,encodeSceneDocument,decodeSceneDocument} from '../scene/core'

const proposal=z.strictObject({
  name:z.string().trim().min(1).max(80).regex(/^[^<>\p{Cc}]+$/u),
  smiles:z.string().min(1).max(256).regex(/^[A-Za-z0-9@+\-#=()[\]\\/%]+$/),
  formula:z.string().min(1).max(80).regex(/^[A-Za-z0-9]+$/)
})
export async function moleculeProposal(text:string,signal?:AbortSignal){
  let decoded:unknown
  try { decoded=JSON.parse(text) } catch { throw Error('模型没有返回有效的分子结构 JSON。') }
  const parsed=proposal.safeParse(decoded)
  if(!parsed.success)throw Error('模型没有返回完整的名称、SMILES 与分子式，未执行结构计算。')
  const candidate=parsed.data
  return validateProposal(candidate,signal)
}

export async function moleculeFromPubChem(name:string,record:PubChemLookupResult,signal?:AbortSignal,lookupName=name){
  const parsed=proposal.safeParse({name,smiles:record.compound.smiles,formula:record.compound.formula})
  if(!parsed.success||record.citation.provider!=='PubChem'||!/^https:\/\/pubchem\.ncbi\.nlm\.nih\.gov\/compound\/[1-9]\d{0,8}$/.test(record.citation.url)||
    record.citation.identifier!==`CID ${record.compound.cid}`||record.compound.cid<1||!(/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/.test(record.compound.inchiKey)))
    throw Error('PubChem 结构记录身份或字段不完整，未采纳。')
  const checked=await validateProposal(parsed.data,signal)
  return {...checked,sourceNote:`PubChem 检索名 ${lookupName} · ${record.citation.identifier}（${record.citation.url}）；教师名称“${name}”与英文检索名的别名对应仍待教师核对；InChIKey ${record.compound.inchiKey}；来源尚未教师审核。分子式、净电荷和立体中心已由本机 RDKit 复核。`}
}

export async function findPubChemMolecule(terms:readonly string[],lookup:(input:{kind:'name';value:string})=>Promise<PubChemLookupResponse>,signal?:AbortSignal){
  const unique=[...new Set(terms.map(term=>term.normalize('NFKC').trim()).filter(term=>term.length>0))].slice(0,3)
  for(const term of unique){
    signal?.throwIfAborted()
    const response=await lookup({kind:'name',value:term})
    if(!response.ok){
      if(response.code==='not-found')continue
      if(response.code==='ambiguous')throw Error('公开结构来源返回多个候选，未自动选择。请用准确英文名、PubChem CID 或 InChIKey 消除歧义。')
      throw Error(response.message||'公开结构来源暂时不可用。')
    }
    signal?.throwIfAborted()
    const displayName=unique[0]&&unique[0].length<=80?unique[0]:term
    return moleculeFromPubChem(displayName,response.value,signal,term)
  }
  return undefined
}

async function validateProposal(candidate:z.infer<typeof proposal>,signal?:AbortSignal){
  const {valid,normalized,properties,diagnostics}=await validateStructure(candidate.smiles,'smiles',signal)
  if(!/^C(?:[0-9A-Z]|$)/.test(candidate.formula)||!valid||!normalized||!properties||properties.net_charge!==0||properties.formula!==candidate.formula||
    properties.unassigned_stereocenters>0||diagnostics.some(d=>d.severity==='error'))
    throw Error('无法核验分子式、净电荷或立体化学，请明确结构')
  return {...candidate,smiles:normalized.canonical_smiles}
}
export type MoleculeProposal=Awaited<ReturnType<typeof moleculeProposal>> & {sourceNote?:string}
export function conformerLesson(result:ConformerSceneResult){
  const id=crypto.randomUUID()
  const scene=createSceneDocument(('分子探究 · '+result.title).slice(0,160))
  const history=executeSceneCommands(createSceneHistory(scene),[
    {type:'structure.add',structure:{
      id,sourceId:'local:'+id,kind:'molecule',title:result.title.slice(0,160),sourceRevision:'rdkit:'+id,
      snapshot:{format:'sdf',data:result.sdf,formula:result.formula,normalizedSmiles:result.normalizedSmiles},
      provenance:{origin:'computed',reviewStatus:'unreviewed',citation:result.provenance.slice(0,2048),
        limitations:['AI 辅助提出初始结构，名称与身份待审。本机力场计算构象，不代表实验坐标。']}}},
    {type:'view.set',view:{id:'left',structureId:id}},
    {type:'step.upsert',step:{id:'observe',title:'观察空间构型',description:'核对分子式 '+result.formula+' 与原子连接，比较计算构象和实测结构的差异。',visibleStructureIds:[id],origin:'ai'}},
  ])
  return decodeSceneDocument(encodeSceneDocument(history.document))
}
