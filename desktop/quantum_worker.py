"""Standalone component, all electronic quantities in atomic units unless indicated."""
import hashlib
import json
import sys
import time
from pathlib import Path
import mcubes
import numpy as np
import psutil
import pyscf
from pyscf import gto, scf, dft, df, lib
from rdkit import Chem, rdBase
from rdkit.Chem import AllChem, rdMolDescriptors

B = lib.param.BOHR
lib.num_threads(2)

def check(test, message):
    if not test:
        raise ValueError(message)

def semi(atoms,pos,charge,spin):
    import tempfile, subprocess
    exe=Path(__file__).resolve().parent/'xtb/bin/xtb.exe'
    if not exe.is_file():
        return None
    try:
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            xyz=[str(len(atoms)), '']+[a+' '+' '.join(map(str,row)) for a,row in zip(atoms,pos)]
            (root/'coords.xyz').write_text('\n'.join(xyz)+'\n',encoding='ascii')
            run=subprocess.run([exe,'coords.xyz','--gfn','2','--sp','--json','--chrg',str(charge),'--uhf',str(spin)],
              cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=8,creationflags=subprocess.CREATE_NO_WINDOW)
            if run.returncode or b'convergence criteria satisfied' not in run.stdout or b'normal termination' not in run.stdout:
                return None
            # Windows xTB writes raw backslashes in "program call". Never load that field.
            lines=(root/'xtbout.json').read_bytes().splitlines()
            line,=[s.strip() for s in lines if s.strip().startswith(b'"total energy":')]
            value=json.loads(b'{'+line.rstrip(b',')+b'}')['total energy']
            return value if np.isfinite(value) else None
    except (OSError,KeyError,ValueError,subprocess.SubprocessError):
        return None

def compute(q):
    start = time.monotonic()
    check(not any(x.isspace() or x in '.|*' for x in q['smiles']), '仅支持单个明确连接的分子')
    mol = Chem.MolFromSmiles(q['smiles'])
    check(mol is not None, '请输入合法 SMILES')
    check(all(a.GetAtomicNum() in (1,5,6,7,8,9,15,16,17) and not a.GetIsotope() for a in mol.GetAtoms()),'仅支持普通同位素 H B C N O F P S Cl')
    check(not any('Unspecified' in str(s.specified) for s in Chem.FindPotentialStereo(mol)), '请明确立体构型')
    check(Chem.GetFormalCharge(mol)==q['charge'],'请核对质子化形式与总电荷')
    identity = Chem.MolToSmiles(mol)
    m = Chem.AddHs(Chem.MolFromSmiles(identity))
    n = m.GetNumAtoms()
    check(2 <= n <= 20 and m.GetNumHeavyAtoms()<=9,'限 2–20 个原子且重原子不超过 9，复杂分子请导入外部 CUBE')
    atoms = [a.GetSymbol() for a in m.GetAtoms()]
    ne = sum(a.GetAtomicNum() for a in m.GetAtoms())-q['charge']
    spin = q['spin']-1
    check(0<=spin<=ne and (ne-spin)%2==0,'电子数与多重度不相容')
    radicals = sum(a.GetNumRadicalElectrons() for a in m.GetAtoms())
    check(spin == radicals,'仅支持闭壳层或显式高自旋自由基，请核对未配对电子')
    params = AllChem.ETKDGv3()
    params.randomSeed = 573
    params.maxIterations = 50
    check(AllChem.EmbedMolecule(m, params)==0,'无法生成可靠几何')
    ff = 'MMFF94' if AllChem.MMFFHasAllMoleculeParams(m) and not spin else 'UFF'
    status = (AllChem.MMFFOptimizeMolecule if ff=='MMFF94' else AllChem.UFFOptimizeMolecule)(m,maxIters=500)
    check(status==0,'初始构象优化未收敛')
    check(not spin or q["opt"],"高自旋初始键长不可靠，请启用量化优化")
    initial = m.GetConformer().GetPositions()/B
    level = q['level']
    basis = dict(quick='sto-3g',standard='6-31g*',fine='def2-svp')[level]
    def geometry(x):
        from scipy.spatial.distance import pdist
        dist = pdist(x)*B
        check(np.isfinite(x).all() and min(dist)>.5 and max(dist)<12,'原子间距异常')
        return gto.M(atom=list(zip(atoms,x)),basis=basis,spin=spin,charge=q['charge'],unit='Bohr',verbose=0,max_memory=850)
    g = geometry(initial)
    size = g.nao_nr()
    estimate = 650_000_000+size**4*5
    check(size<=110 and estimate < psutil.virtual_memory().available*.65 and (not q['opt'] or size<=50),'超过当前内存或基函数限制，请选快速模式或取消优化')
    def solve(g):
        method = (dft.UKS if spin else dft.RKS) if level=='fine' else (scf.UHF if spin else scf.RHF)
        mf = method(g)
        if level=='fine':
            mf.xc='pbe0'
            mf.grids.level=2
        mf.conv_tol=1e-9
        mf.max_cycle=70
        mf.kernel()
        check(mf.converged and np.isfinite(mf.e_tot),'自洽场未收敛，不能用于展示')
        return mf
    mf=solve(g)
    e0=mf.e_tot
    if q['opt']:
        from scipy.optimize import minimize
        def objective(x):
            step=solve(geometry(x.reshape(n,3)))
            return step.e_tot,step.nuc_grad_method().kernel().ravel()
        ans=minimize(objective,initial.ravel(),jac=True,method='BFGS',options={'gtol':.0003,'maxiter':30})
        check(ans.success,'几何优化未收敛')
        g=geometry(ans.x.reshape(n,3))
        mf=solve(g)
        check(mf.e_tot<=e0+1e-6,'优化能量异常')
    pos=g.atom_coords()
    z=g.atom_charges()
    dm=mf.make_rdm1()
    overlap=mf.get_ovlp()
    ds=dm@overlap
    if spin:
        dm=dm.sum(axis=0)
    check(abs(np.trace(dm@overlap)-ne)<1e-6,'密度矩阵电子数异常')
    pop=mf.mulliken_pop(g,dm if not spin else mf.make_rdm1(),verbose=0)[1]
    check(abs(sum(pop)-q['charge'])<1e-5,'电荷不守恒')
    dip=mf.dip_moment(unit='Debye',verbose=0)
    orders=[]
    if not spin:
        ranges=[slice(i,j) for _,_,i,j in g.aoslice_by_atom()]
        for bond in m.GetBonds():
            i,j=bond.GetBeginAtomIdx(),bond.GetEndAtomIdx()
            orders.append([i+1,j+1,float(np.trace(ds[ranges[i],ranges[j]]@ds[ranges[j],ranges[i]]))])
    origin=pos.min(axis=0)-6
    h=.32 if level=='quick' else .255
    shape=np.ceil((pos.max(axis=0)+6-origin)/h).astype(int)+1
    check(np.prod(shape)<550000,'空间网格过大')
    coords=np.indices(shape).reshape(3,-1).T*h+origin
    levels=[]
    vectors=[]
    for channel in range(2 if spin else 1):
        occ,energy,coef=[v[channel] if spin else v for v in (mf.mo_occ,mf.mo_energy,mf.mo_coeff)]
        last=int((occ>0).sum())-1
        for i,e in enumerate(energy):
            show=last-2<=i<=last+2
            if show:
                vectors.append(coef[:,i])
            levels.append(dict(index=i+1,channel=channel,occ=int(occ[i]),ev=float(e*27.211386246),tag='HOMO' if i==last else 'LUMO' if i==last+1 else '',mesh=len(vectors)-1 if show else -1))
    # Odd reflection through a molecular plane supports pi symmetry for planar species.
    _, widths, axes=np.linalg.svd(pos-pos.mean(axis=0),full_matrices=False)
    if n>=3 and widths[1]>.2 and widths[2]<.035:
        xyz=coords[::7]
        normal=axes[-1]
        reflected=xyz-2*np.outer((xyz-pos.mean(axis=0))@normal,normal)
        a=g.eval_gto('GTOval_sph',xyz)@np.array(vectors).T
        b=g.eval_gto('GTOval_sph',reflected)@np.array(vectors).T
        parity=(a*b).sum(axis=0)/np.sqrt((a*a).sum(axis=0)*(b*b).sum(axis=0))
        for item in levels:
            if item['mesh']>=0:
                item['parity']=float(parity[item['mesh']])
    # Signed interatomic overlap of one normalized orbital, independent of its global phase.
    slices=[slice(i,j) for _,_,i,j in g.aoslice_by_atom()]
    for item in levels:
        if item['mesh']<0:
            continue
        c=vectors[item['mesh']]
        pairs=[]
        for bond in m.GetBonds():
            i,j=bond.GetBeginAtomIdx(),bond.GetEndAtomIdx()
            a,b=slices[i],slices[j]
            pairs.append([i+1,j+1,float(2*c[a]@overlap[a,b]@c[b])])
        item['overlap']=sorted(pairs,key=lambda pair:-abs(pair[2]))
    if widths[1]<.001:
        from scipy.spatial.transform import Rotation
        axis=axes[0]
        xyz=coords[::8]-pos.mean(axis=0)
        def rotated(angle):
            points=Rotation.from_rotvec(axis*angle).apply(xyz)+pos.mean(axis=0)
            return g.eval_gto('GTOval_sph',points)@np.array(vectors).T
        base=rotated(0)
        for angle,name in [(np.pi/2,'quarter'),(np.pi,'half')]:
            moved=rotated(angle)
            corr=(base*moved).sum(axis=0)/np.sqrt((base*base).sum(axis=0)*(moved*moved).sum(axis=0))
            for item in levels:
                if item['mesh']>=0:
                    item[name]=float(corr[item['mesh']])
    ref=scf.hf.init_guess_by_atom(g) if not q['charge'] else None
    rho=np.empty(len(coords))
    delta=np.zeros_like(rho)
    fields=np.empty((len(coords),len(vectors)))
    for i in range(0,len(coords),4096):
        s=slice(i,i+4096)
        ao=g.eval_gto('GTOval_sph',coords[s])
        rho[s]=np.einsum('pi,pi->p',ao@dm,ao)
        if ref is not None:
            delta[s]=np.einsum('pi,pi->p',ao@(dm-ref),ao)
        fields[s]=ao@np.array(vectors).T
    def surface(field,threshold):
        v,f=mcubes.marching_cubes(field.reshape(shape),threshold)
        check(len(v)<60000,'曲面过大')
        xyz=(origin+h*v)*B
        return dict(v=xyz.round(5).tolist(),f=f.flatten().tolist())
    shell=surface(rho,.001)
    pp=np.array(shell['v'])/B
    check(len(pp)>0 and all(np.max(np.take(rho.reshape(shape),[0,-1],axis=ax))<.001 for ax in range(3)),'密度表面越界')
    potential=sum(a/np.linalg.norm(pp-p,axis=1) for a,p in zip(z,pos))
    for i in range(0,len(pp),200):
        r=slice(i,i+200)
        ints=df.incore.aux_e2(g,gto.fakemol_for_charges(pp[r]))
        potential[r]-=np.einsum('ijp,ij->p',ints,dm)
    center=int(round(-origin[2]/h))
    def section(field):
        return field.reshape(shape)[:,:,center].T.round(8).tolist()
    return dict(xtb=semi(atoms,pos*B,q["charge"],spin),identity=identity,formula=rdMolDescriptors.CalcMolFormula(m),geometry=ff,
        engine=pyscf.__version__,rdkit=rdBase.rdkitVersion,atoms=atoms,initial=(initial*B).tolist(),pos=(pos*B).tolist(),
        energy=mf.e_tot,before=e0,method=('U' if spin else 'R')+('KS PBE0' if level=='fine' else 'HF'),basis=basis,nao=size,
        converged=True,cycles=mf.cycles,s2=mf.spin_square()[0] if spin else 0,charge=q['charge'],spin=q['spin'],
        dip=dip.tolist(),charges=pop.tolist(),orders=orders,levels=levels,shell=shell,esp=potential.round(7).tolist(),
        mos=[[surface(a,.045),surface(-a,.045)] for a in fields.T],rho=section(rho),delta=section(delta) if ref is not None else None,
        step=h,origin=(origin*B).tolist(),plane=float((origin[2]+center*h)*B),shape=shape.tolist(),
        seconds=time.monotonic()-start,cpu=time.process_time(),memory=psutil.Process().memory_info().peak_wset)
if __name__=='__main__':
    try:
        q=json.load(sys.stdin)
        data=compute(q)
        data['fingerprint']=hashlib.sha256(json.dumps([data['identity'],data['method'],data['basis'],data['spin'],data['charge'],(np.round(data['pos'],5)+0.).tolist(),round(data['energy'],7),(np.round(data['dip'],5)+0.).tolist()]).encode()).hexdigest()
        data['digest']=hashlib.sha256(json.dumps({k:v for k,v in data.items() if k not in ('cpu','seconds','memory')},allow_nan=False).encode()).hexdigest()
        data['worker']=hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
        print(json.dumps(data,allow_nan=False,separators=(',',':')))
    except Exception as e:
        print(json.dumps({'problem':str(e) if isinstance(e,ValueError) and not str(e).isascii() else '构象、积分或求解异常，请核对结构与方法'}))
