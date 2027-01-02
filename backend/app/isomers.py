"""Neutral connected graphs with fixed normal valences. No stable-compound claim."""
import re
from collections import Counter
from time import monotonic
from rdkit import Chem
from rdkit.Chem import rdMolDescriptors as desc, rdChemReactions as reactions, Descriptors
from rdkit.Chem.EnumerateStereoisomers import EnumerateStereoisomers, StereoEnumerationOptions

VAL = dict(C=4,N=3,O=2,F=1,Cl=1,Br=1,I=1,H=1)
def composition(text):
    tokens=re.findall(r'(Cl|Br|[CHNOFI])([1-9][0-9]?)?',text)
    if len(text)>48 or ''.join(a+b for a,b in tokens)!=text or len(dict(tokens))!=len(tokens):
        raise ValueError('请输入不重复的元素及正整数下标，限中性 C H N O F Cl Br I')
    atoms=Counter({a:int(b or 1) for a,b in tokens})
    n=sum(atoms.values())-atoms['H']
    excess=sum((VAL[a]-2)*v for a,v in atoms.items())+2
    if not atoms['C'] or excess<0 or excess%2:
        raise ValueError('不满足中性闭壳层价态或不饱和度要求')
    if n>13 or excess>12 or n*(1+excess//2)>42:
        raise ValueError('组合空间过大，当前模型未枚举，请缩小范围')
    return atoms,excess//2

def generate(text):
    atoms,dbe=composition(text)
    limit=monotonic()+8
    target=atoms.copy()
    target.pop('H',None)
    layer={'C':target-Counter(C=1)}
    attempts=0
    trace=[]
    def record(r,left):
        nonlocal attempts
        attempts+=1
        if attempts>120000 or len(nxt)>4000 or monotonic()>limit:
            raise ValueError('已中止：超出图搜索预算，不能报告完整数量')
        r.UpdatePropertyCache(strict=True)
        # Keep localized bonds through every intermediate, including Kekule forms.
        nxt[Chem.MolToSmiles(r,kekuleSmiles=True)]=left
    for _ in range(sum(target.values())-1):
        nxt={}
        for s,left in layer.items():
            m=Chem.MolFromSmiles(s)
            ranks=Chem.CanonicalRankAtoms(m,breakTies=False)
            seen=set()
            for i,a in enumerate(m.GetAtoms()):
                if not a.GetTotalNumHs() or ranks[i] in seen: continue
                seen.add(ranks[i])
                for symbol in left:
                    r=Chem.RWMol(m)
                    r.AddBond(i,r.AddAtom(Chem.Atom(symbol)),Chem.BondType.SINGLE)
                    record(r,left-Counter({symbol:1}))
        layer=nxt
        trace.append(len(layer))
    for _ in range(dbe):
        nxt={}
        for s in layer:
            m=Chem.MolFromSmiles(s,sanitize=False)
            m.UpdatePropertyCache()
            available=[a.GetIdx() for a in m.GetAtoms() if a.GetTotalNumHs()]
            for j,b in enumerate(available):
                for a in available[:j]:
                    r=Chem.RWMol(m)
                    bond=r.GetBondBetweenAtoms(a,b)
                    if bond is None:r.AddBond(a,b,Chem.BondType.SINGLE)
                    elif bond.GetBondTypeAsDouble()<3:
                        bond.SetBondType(Chem.BondType.DOUBLE if bond.GetBondTypeAsDouble()==1 else Chem.BondType.TRIPLE)
                    else:continue
                    record(r,{})
        layer=nxt
        trace.append(len(layer))
    final=set()
    for s in layer:
        m=Chem.MolFromSmiles(s)
        if not m:raise ValueError('存在未通过价态校验的图，不能确认完整性')
        canonical=Chem.MolToSmiles(m)
        m=Chem.MolFromSmiles(canonical)
        if (not m or len(Chem.GetMolFrags(m))!=1 or any(a.GetFormalCharge() or a.GetNumRadicalElectrons() for a in m.GetAtoms())
            or Counter(a.GetSymbol() for a in Chem.AddHs(m).GetAtoms())!=atoms):
            raise ValueError('候选回读不一致，不能确认完整性')
        final.add(canonical)
    if not final:raise ValueError('当前连接与键级约束下没有可校验的结构')
    if len(final)>900:raise ValueError('候选超过 900 个，停止分析，不报告总数')
    return sorted(final),dict(dbe=dbe,trace=trace,attempts=attempts)

PATTERNS={
 '伯醇':'[CH2]([#6])[OH]','仲醇':'[CH]([#6])([#6])[OH]','叔醇':'[C]([#6])([#6])([#6])[OH]',
 '腈':'[C]#[N]','硝基':'[N+](=O)[O-]','甲酸酯':'[CH](=O)O[#6]','酚酯':'[CX3](=O)Oc',
 '酚位':'[cH]','邻位':'[!#1]-c1c(-[!#1])cccc1','间位':'[!#1]-c1cc(-[!#1])ccc1','对位':'[!#1]-c1ccc(-[!#1])cc1','羟基酮':'[OH][CX4][CX3](=O)[#6]',
 '过氧键':'OO','烯醇':'C=C[OH]','同碳二羟基':'[OH]C[OH]','消去位':'[F,Cl,Br,I][CX4][CX4;!H0]',
 '氨基酸':'[NX3;!$(NC=O)][CX4]C(=O)[OH]','邻二醇':'[OH]CC[OH]'}
MATCH={k:Chem.MolFromSmarts(v) for k,v in PATTERNS.items()}
ROUTES={
 '水解':'[C:1](=[O:2])[O:3][#6:4]>>[C:1](=[O:2])O.[O:3][#6:4]',
 '氧化':'[C;H1,H2,H3:1][OH:2]>>[C:1]=[O:2]',
 '醛氧化':'[CH:1]=[O:2]>>[C:1](=[O:2])O',
 '还原':'[C:1]=[O:2]>>[C:1][O:2]',
 '取代':'[CX4:1][Cl,Br,I]>>[C:1]O',
 '消去':'[CX4:1]([Cl,Br,I])[CX4;!H0:2]>>[C:1]=[C:2]'}
RX={k:reactions.ReactionFromSmarts(v) for k,v in ROUTES.items()}
def paths(m,counts):
    out={}
    if m.GetRingInfo().NumRings() or any(a.GetSymbol() not in ('C','O','Cl','Br','I') for a in m.GetAtoms()):return out
    oxy=sum(a.GetSymbol()=='O' for a in m.GetAtoms())
    hal=counts['卤代']
    choices=[]
    if not hal and not counts['烯键']+counts['炔键']:
        if oxy==2 and counts['酯']==1:choices=['水解']
        if oxy==1:
            if counts['醇羟基']:choices=['氧化']
            if counts['醛']:choices=['醛氧化','还原']
            if counts['酮']:choices=['还原']
    if not oxy and hal==1 and not counts['烯键']+counts['炔键']:choices=['取代','消去']
    for name in choices:
        values=set()
        for products in RX[name].RunReactants((m,)):
            for p in products:
                Chem.SanitizeMol(p)
                values.add(Chem.MolToSmiles(p))
        if values:out[name]=sorted(values)
    return out

def profile(m,groups):
    tags=Counter(h['name'] for h in groups(m))
    matches={k:m.GetSubstructMatches(p) for k,p in MATCH.items()}
    tags.update({k:len(v) for k,v in matches.items() if v})
    rings=m.GetRingInfo().AtomRings()
    tags['环']=len(rings)
    tags['小环']=sum(len(r)<=4 for r in rings)
    tags['可旋转键']=desc.CalcNumRotatableBonds(m)
    tags['手性中心']=len(Chem.FindMolChiralCenters(m,includeUnassigned=True))
    ranks=Chem.CanonicalRankAtoms(m,breakTies=False)
    hs=Counter()
    sizes=Counter(a.GetSymbol() for a in m.GetAtoms())
    for i,a in enumerate(m.GetAtoms()):
        if a.GetTotalNumHs():hs[ranks[i]]+=a.GetTotalNumHs()
        if a.GetAtomicNum()==6:
            degree=sum(n.GetAtomicNum()==6 for n in a.GetNeighbors())
            tags[['孤碳','伯碳','仲碳','叔碳','季碳'][degree]]+=1
    tags['氢组']=len(hs)
    tags['共轭键']=sum(b.GetIsConjugated() for b in m.GetBonds())
    tags['氢数']=sum(hs.values())
    tags['碳数']=sizes['C']
    if set(sizes)=={'C'}:
        if tags['芳香六碳环']:tags['芳香烃']=1
        elif not tags['烯键']+tags['炔键']:tags['环烷烃' if rings else '烷烃']=1
        elif not rings and tags['炔键']==0 and tags['烯键'] in (1,2):tags['烯烃' if tags['烯键']==1 else '二烯烃']=1
        elif not rings and tags['炔键']==1 and not tags['烯键']:tags['炔烃']=1
    tags['多元醇']=int(tags['醇羟基']>=2)
    tags['多元羧酸']=int(tags['羧酸']>=2)
    tags['羟基酸']=int(tags['羧酸']>0 and tags['醇羟基']>0)
    if not rings and sizes["C"]:
        dist=Chem.GetDistanceMatrix(m)
        carbons=[a.GetIdx() for a in m.GetAtoms() if a.GetAtomicNum()==6]
        tags['最长碳链']=max([1]+[int(dist[i,j])+1 for i in carbons for j in carbons if i<j and all(m.GetAtomWithIdx(k).GetAtomicNum()==6 for k in Chem.GetShortestPath(m,i,j))])
    props={}
    oh=tags['醇羟基']+tags['酚羟基']+tags['羧酸']
    simple=set(sizes)<=set('CO') and not (tags['过氧键']+tags['同碳二羟基']+tags['烯醇'])
    known=simple and sizes['O']==oh+tags['羧酸']+tags['酯']*2+tags['醚']+tags['酮']+tags['醛']
    if known and not (tags['小环'] or tags['过氧键']):
        props['钠放氢']=oh/2
        props['碳酸氢钠']=tags['羧酸']
        props['碱耗']=tags['酚羟基']+tags['羧酸']+tags['酯']+tags['酚酯']
        props['水解']=tags['酯']
        props['酯化位']=oh-tags['酚羟基']
        props['酚显色位']=tags['酚羟基']
        if not tags['羟基酮'] and not (tags['醇羟基'] and sizes['O']>=3):
            props['银镜']=int(bool(tags['醛']+tags['甲酸酯']+m.HasSubstructMatch(Chem.MolFromSmarts('[CH](=O)[OH]'))))
            if not tags['甲酸酯'] and not tags['羧酸'] and tags['醛']<=1:
                props['析银']=tags['醛']*(4 if tags['醛'] and sizes['C']==1 else 2)
        if tags['醛']:props['铜还原']=1
        if tags['醇羟基']==1 and sizes['O']==1:props['氧化成醛']=int(bool(tags['伯醇'] or sizes['C']==1))
        if tags['酯']==1 and sizes['O']==2 and not rings and not tags['烯键']+tags['炔键']:
            props['水解后银镜']=int(bool(tags['甲酸酯']))
        props['碳碳加氢']=tags['烯键']+2*tags['炔键']
        if tags['烯键']+tags['炔键'] or tags['醛'] or tags['酚羟基']:props['溴水']=1
        if tags['烯键']+tags['炔键']+tags['伯醇']+tags['仲醇']+tags['醛']:props['酸性高锰酸钾']=1
    if known and not tags['小环']:
        if tags['烯键']==1 and not rings and not tags['炔键']:props['加聚位']=1
        if tags['羧酸'] and (tags['醇羟基'] or tags['酚羟基']):props['缩聚位']=1
    if tags['卤代']==1 and not rings and not tags['烯键']+tags['炔键'] and set(sizes)<=set(['C','Cl','Br','I']):
        props['消去']=int(bool(tags['消去位']))
    props['相对分子质量']=round(Descriptors.MolWt(m),3)
    if set(sizes)<=set('CO'):
        props['燃烧CO2']=sizes['C']
        props['燃烧水']=sum(hs.values())/2
    route=paths(m,tags)
    if sizes['C']:
        props['碳质量分数']=round(100*sizes['C']*Chem.GetPeriodicTable().GetAtomicWeight(6)/Descriptors.MolWt(m),3)
    if '氧化' in route and props.get('氧化成醛'):
        route['连续氧化']=sorted({s for a in route['氧化'] for s in paths(Chem.MolFromSmiles(a),Counter(醛=1)).get('醛氧化',[])})
    return dict(tags={k:v for k,v in tags.items() if v},props=props,ratio=sorted(hs.values()),rings=sorted(map(len,rings)),route=route)
