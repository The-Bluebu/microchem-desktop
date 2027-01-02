"""Bounded classroom graph queries. No caller-provided SMARTS or reaction code."""
from base64 import b64encode
from threading import Event
from rdkit import Chem
from rdkit.Chem import rdMolDescriptors, rdMolAlign, rdChemReactions, rdDepictor
from rdkit.Chem.Draw import rdMolDraw2D
from rdkit.Chem.EnumerateStereoisomers import EnumerateStereoisomers, StereoEnumerationOptions
from .chemistry import generate_conformers, validate_structure
from .schemas import StructureFormat, ConformerParameters
import re

# Locally authored subsets of IUPAC Gold Book functional classes.
RULES = {
    "醇羟基": "[C;X4][O;H1;+0]", "酚羟基": "c[O;H1;+0]",
    "羧酸": "[$([CX3H1]),$([CX3][#6])](=O)[OH1]", "酯": "[$([CX3H1]),$([CX3][#6])](=O)[OX2][#6;!$(C=O)]",
    "醚": "[#6;!$(C=O)][OX2][#6;!$(C=O)]",
    "酰胺": "[CX3](=O)[NX3]", "胺": "[#6][NX3;+0;!$(NC=O);!$(N~[!#6;!#1])]",
    "烯键": "[C]=[C]", "炔键": "C#C", "芳香六碳环": "c1ccccc1",
    "醛": "[$([CX3H1][#6]),$([CX3H2])](=O)", "酮": "[#6][CX3](=O)[#6]", "卤代": "[#6][F,Cl,Br,I]",
}
QUERIES = {k: Chem.MolFromSmarts(s) for k,s in RULES.items()}

def groups(m):
    found = []
    for name, query in QUERIES.items():
        seen = set()
        for hit in m.GetSubstructMatches(query):
            key = hit[1] if name == "胺" else hit
            if key not in seen:
                found.append(dict(name=name, ids=[i+1 for i in hit], rule=RULES[name]))
                seen.add(key)
    return found

from .isomers import generate, profile, MATCH, PATTERNS

def trees(formula):
    return generate(formula)[0]

def catalogue(text):
    values,meta=generate(text)
    rows=[]
    for s in values:
        m=Chem.MolFromSmiles(s)
        info=profile(m,groups)
        rdDepictor.Compute2DCoords(m)
        pos=m.GetConformer().GetPositions()
        rows.append(dict(smiles=s,**info,coords=[[round(x,3),round(y,3),a.GetSymbol()] for (x,y,_),a in zip(pos,m.GetAtoms())],
          edges=[[b.GetBeginAtomIdx(),b.GetEndAtomIdx(),b.GetBondTypeAsDouble()] for b in m.GetBonds()]))
    return dict(rows=rows,meta=meta)

def identity(m):
    return Chem.MolToSmiles(Chem.RemoveHs(m),isomericSmiles=True)

def conformers(m,s):
    if any(t.specified == Chem.StereoSpecified.Unspecified for t in Chem.FindPotentialStereo(m)):
        return []
    result=generate_conformers(s,ConformerParameters(count=8,timeout_seconds=8),Event(),lambda *_:None)
    kept=[]
    rows=[]
    for item in result.conformers:
        if not item.converged:
            continue
        probe=Chem.MolFromMolBlock(item.sdf,removeHs=False)
        if not probe or identity(probe)!=s or any(a.GetAtomicNum()!=probe.GetAtomWithIdx(a.GetIdx()).GetAtomicNum() for a in m.GetAtoms()):
            continue
        Chem.AssignStereochemistryFrom3D(probe)
        if identity(probe)!=s:
            continue
        pairs=[(i,i) for i in range(m.GetNumAtoms())]
        rms=[rdMolAlign.GetBestRMS(Chem.RemoveHs(probe),Chem.RemoveHs(ref),maxMatches=128) for ref in kept]
        if rms and min(rms)<.2:
            continue
        if kept:
            aligned=rdMolAlign.AlignMol(probe,kept[0],atomMap=pairs)
        kept.append(probe)
        rows.append(dict(sdf=Chem.MolToMolBlock(probe),energy=item.energy,method=item.method,
                         rms=round(aligned,3) if rms else 0))
        if len(rows)==4:
            break
    return rows

def diagram(m,ids):
    rdDepictor.Compute2DCoords(m)
    for a in m.GetAtoms():
        a.SetProp("atomNote",str(a.GetIdx()+1))
    d=rdMolDraw2D.MolDraw2DSVG(520,260)
    d.DrawMolecule(m,highlightAtoms=[i-1 for i in ids])
    d.FinishDrawing()
    return b64encode(d.GetDrawingText().encode()).decode()

def changes(left,right):
    def graph(m):
        atoms={}
        for a in m.GetAtoms():
            i=a.GetAtomMapNum()
            if not i or i in atoms or a.GetNumRadicalElectrons():
                raise ValueError("映射缺失、重复或包含自由基")
            atoms[i]=(a.GetAtomicNum(),a.GetIsotope(),a.GetTotalNumHs(),a.GetFormalCharge())
        return atoms,{tuple(sorted([b.GetBeginAtom().GetAtomMapNum(),b.GetEndAtom().GetAtomMapNum()])):b.GetBondTypeAsDouble() for b in m.GetBonds()}
    a,b=graph(left)
    c,d=graph(right)
    if a!=c:
        raise ValueError("元素、氢或电荷映射不一致")
    if Chem.FindPotentialStereo(left) or Chem.FindPotentialStereo(right):
        raise ValueError("涉及立体中心，需要单独复核")
    return [f"{x}–{y}  {b.get((x,y),0):g} → {d.get((x,y),0):g}" for x,y in sorted(b.keys()|d.keys()) if b.get((x,y))!=d.get((x,y))]

def addition(m):
    hits=m.GetSubstructMatches(QUERIES["烯键"])
    if len(hits)!=1:
        raise ValueError("请选只有一处非芳香碳碳双键的分子")
    r=Chem.RWMol(Chem.CombineMols(m,Chem.MolFromSmiles("BrBr")))
    for a in r.GetAtoms():
        a.SetAtomMapNum(a.GetIdx()+1)
    left=r.GetMol()
    i,j=hits[0]
    n=m.GetNumAtoms()
    r.RemoveBond(n,n+1)
    r.GetBondBetweenAtoms(i,j).SetBondType(Chem.BondType.SINGLE)
    r.AddBond(i,n,Chem.BondType.SINGLE)
    r.AddBond(j,n+1,Chem.BondType.SINGLE)
    Chem.SanitizeMol(r)
    return compare(left,r.GetMol())

def compare(left,right):
    out=dict(before=Chem.MolToSmiles(left),after=Chem.MolToSmiles(right))
    try:
        out.update(changes=changes(left,right),limit="按输入编号比较，等价原子可能互换。仅净键变化，不推断机理或唯一性。")
    except ValueError as e:
        out.update(changes=[],limit=str(e)+"，仅比较端点。")
    return out

def analyze(q):
    mode=q["mode"]
    text=q["text"]
    if mode=="catalog":return catalogue(text)
    if mode=="rxn":
        rx=rdChemReactions.ReactionFromRxnBlock(text,sanitize=True,removeHs=False)
        if not rx or rx.GetNumAgentTemplates() or sum(x.GetNumAtoms() for x in (*rx.GetReactants(),*rx.GetProducts()))>128:
            raise ValueError("需要两端明确的 RXN")
        def side(ms):
            return Chem.MolFromSmiles(".".join(Chem.MolToSmiles(m) for m in ms))
        return dict(reaction=compare(side(rx.GetReactants()),side(rx.GetProducts())))
    rows=[]
    if mode=="formula":
        for s in trees(text):
            tags=[x["name"] for x in groups(Chem.MolFromSmiles(s))]
            reasons=[f"{key} 实有 {tags.count(key)}，要求 {count}" for key,count in q["constraints"].items() if tags.count(key)!=count]
            rows.append(dict(smiles=s,reason="；".join(reasons) or "符合已给条件",keep=not reasons))
        keep=[x for x in rows if x["keep"]]
        if not keep:
            return dict(rows=rows,summary="限定范围内无解，请复核条件")
        s=keep[min(q["index"],len(keep)-1)]["smiles"]
    else:
        fmt=StructureFormat.MOLFILE if "M  END" in text else StructureFormat.SMILES
        if fmt==StructureFormat.SMILES and (len(text)>180 or not re.fullmatch(r"[A-Za-z0-9@+\-#=()/\\\[\]]+",text)):
            raise ValueError("仅接受单分子 SMILES 或编辑器结构")
        raw=Chem.MolFromSmiles(text) if fmt==StructureFormat.SMILES else None
        if raw and any(a.GetAtomicNum() in (35,53) for a in raw.GetAtoms()):
            s=identity(raw)
        else:
            valid=validate_structure(text,fmt)
            if not valid.valid or not valid.normalized:
                raise ValueError("原生结构校验未通过")
            s=valid.normalized.canonical_smiles
    m=Chem.MolFromSmiles(s)
    nitro=set(i for t in m.GetSubstructMatches(MATCH["硝基"]) for i in t) if m else set()
    if not m or Chem.GetFormalCharge(m) or not any(a.GetAtomicNum()==6 for a in m.GetAtoms()) or m.GetNumAtoms()>32 or len(Chem.GetMolFrags(m))!=1 or any(a.GetAtomicNum() not in (6,7,8,9,17,35,53) or (a.GetFormalCharge() and a.GetIdx() not in nitro) or a.GetAtomMapNum() or a.GetNumRadicalElectrons() or a.GetIsotope() for a in m.GetAtoms()):
        raise ValueError("限 32 个重原子以内的中性 C/H/N/O/卤素单分子")
    if mode=="addition":
        return dict(reaction=addition(m))
    unknown=[t for t in Chem.FindPotentialStereo(m) if t.specified==Chem.StereoSpecified.Unspecified]
    if len(unknown)>6:
        raise ValueError("未指明的立体位点超过 6 个，请缩小范围")
    stereo=[]
    for iso in EnumerateStereoisomers(m,options=StereoEnumerationOptions(maxIsomers=0)):
        Chem.AssignStereochemistry(iso,cleanIt=True,force=True)
        labels=[str(b.GetStereo()).replace("STEREO","") for b in iso.GetBonds() if b.GetStereo() in (Chem.BondStereo.STEREOE,Chem.BondStereo.STEREOZ)]
        labels.extend(tag for _,tag in Chem.FindMolChiralCenters(iso))
        mirror=Chem.Mol(iso)
        for a in mirror.GetAtoms():
            if a.GetChiralTag() in (Chem.ChiralType.CHI_TETRAHEDRAL_CW,Chem.ChiralType.CHI_TETRAHEDRAL_CCW):a.InvertChirality()
        centers=Chem.FindMolChiralCenters(iso)
        ez=Chem.Mol(iso)
        for a in ez.GetAtoms():a.SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
        rs=Chem.Mol(iso)
        for b in rs.GetBonds():
            b.SetStereo(Chem.BondStereo.STEREONONE)
            b.SetBondDir(Chem.BondDir.NONE)
        stereo.append(dict(smiles=identity(iso),ez=identity(ez),rs=identity(rs),label=" ".join(labels),mirror=identity(mirror),
           meso=bool(Chem.FindMesoCenters(iso)) and identity(mirror)==identity(iso),centers=[i+1 for i,_ in centers],
           image=diagram(Chem.Mol(iso),[i+1 for i,_ in centers])))
    hits=groups(m)
    for name,query in MATCH.items():
        for ids in m.GetSubstructMatches(query):
            hits.append(dict(name=name,ids=[i+1 for i in ids],rule=PATTERNS[name]))
    ranks=list(Chem.CanonicalRankAtoms(m,breakTies=False))
    eq=[[i+1 for i,x in enumerate(ranks) if x==k] for k in sorted(set(ranks)) if ranks.count(k)>1]
    frames=conformers(m,s) if q["frames"] and all(a.GetAtomicNum() not in (35,53) for a in m.GetAtoms()) else []
    for hit in hits:
        hit["image"]=diagram(Chem.Mol(m),hit["ids"])
    hydrogen={}
    for i,a in enumerate(m.GetAtoms()):
        if a.GetTotalNumHs():hydrogen.setdefault(ranks[i],[]).append(i+1)
    sites=[dict(ids=v,image=diagram(Chem.Mol(m),v),count=sum(m.GetAtomWithIdx(i-1).GetTotalNumHs() for i in v)) for v in hydrogen.values()]
    return dict(sites=sites,profile=profile(m,groups),rows=rows,smiles=s,formula=rdMolDescriptors.CalcMolFormula(m),hits=hits,stereo=stereo,
                unknown=len(unknown),equivalent=eq,frames=frames,image=diagram(m,[]),
                summary=f"限定范围内保留 {sum(x['keep'] for x in rows)} / {len(rows)} 个构造" if rows else "当前连接结构")

def run(q):
    try:
        return analyze(q)
    except ValueError as exc:
        return dict(problem=str(exc) if str(exc)[:1] and ord(str(exc)[0])>127 else "结构输入无效或无法生成构象")
    except Exception:
        return dict(problem="无法可靠解析、映射或生成，请缩小输入范围")
