import {it,expect,vi} from 'vitest'
import {moleculeProposal} from './molecule'
import {validateStructure} from '../chemistry/api'
import type {ValidationResult} from '../chemistry/types'
import type {PubChemLookupResult} from '../scene/ai/policy'
import {findPubChemMolecule} from './molecule'

vi.mock('../chemistry/api',()=>({validateStructure:vi.fn()}))
it('rejects untrusted fields, invalid stereochemistry and disagreements with computed formula or charge',async()=>{
  const input={name:'丙酮',smiles:'CC(=O)C',formula:'C3H6O'}
  const parse=(changes={})=>moleculeProposal(JSON.stringify({...input,...changes}))
  await expect(parse({reviewStatus:'reviewed'})).rejects.toThrow()
  await expect(parse({smiles:'C.C'})).rejects.toThrow()
  expect(validateStructure).not.toHaveBeenCalled()
  const result=(patch={}):ValidationResult=>({api_version:'1',valid:true,normalized:{canonical_smiles:'CC(C)=O',molfile:''},
    properties:{formula:'C3H6O',net_charge:0,atom_count:10,heavy_atom_count:4,bond_count:3,assigned_stereocenters:0,stereochemistry_summary:'',unassigned_stereocenters:0,...patch},diagnostics:[]})
  for(const patch of [{formula:'C2H6O'},{net_charge:1},{unassigned_stereocenters:1}]){
    vi.mocked(validateStructure).mockResolvedValueOnce(result(patch))
    await expect(parse()).rejects.toThrow()
  }
  vi.mocked(validateStructure).mockResolvedValueOnce(result())
  expect((await parse()).smiles).toBe('CC(C)=O')
})

it('uses a unique public structure record after a missing synonym and validates it with local RDKit',async()=>{
  const record:PubChemLookupResult={compound:{cid:702,formula:'C2H6O',inchiKey:'LFQSCWFLJHTTHZ-UHFFFAOYSA-N',smiles:'CCO',iupacName:'ethanol'},
    citation:{url:'https://pubchem.ncbi.nlm.nih.gov/compound/702',title:'ethanol',provider:'PubChem',identifier:'CID 702',retrievedAt:'2026-12-20T00:00:00.000Z',kind:'record',text:'ethanol structure record'}}
  const lookup=vi.fn().mockResolvedValueOnce({ok:false,code:'not-found',message:'未找到对应公开记录。'}).mockResolvedValueOnce({ok:true,value:record})
  vi.mocked(validateStructure).mockResolvedValueOnce({api_version:'1',valid:true,normalized:{canonical_smiles:'CCO',molfile:''},
    properties:{formula:'C2H6O',net_charge:0,atom_count:9,heavy_atom_count:3,bond_count:8,assigned_stereocenters:0,unassigned_stereocenters:0,stereochemistry_summary:'none'},diagnostics:[]})
  const result=await findPubChemMolecule(['乙醇','ethanol'],lookup)
  expect(lookup.mock.calls).toEqual([[{kind:'name',value:'乙醇'}],[{kind:'name',value:'ethanol'}]])
  expect(result).toMatchObject({name:'乙醇',formula:'C2H6O',smiles:'CCO'})
  expect(result?.sourceNote).toContain('PubChem 检索名 ethanol')
  expect(result?.sourceNote).toContain('CID 702')
  expect(validateStructure).toHaveBeenCalledWith('CCO','smiles',undefined)
})

it('does not choose an ambiguous public identity',async()=>{
  vi.mocked(validateStructure).mockClear()
  const lookup=vi.fn().mockResolvedValue({ok:false,code:'ambiguous',message:'服务返回多个记录。'})
  await expect(findPubChemMolecule(['same name'],lookup)).rejects.toThrow('多个候选')
  expect(validateStructure).not.toHaveBeenCalled()
})
