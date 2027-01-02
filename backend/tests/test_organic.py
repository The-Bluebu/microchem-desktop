from app.organic import analyze, groups, trees, changes, run, conformers
from app.process_compute import ComputeGate
from rdkit import Chem
from rdkit.Chem import rdChemReactions
import pytest

def query(s,mode='structure',constraints=None):
    return dict(mode=mode,text=s,hit=0,index=0,frames=True,constraints=constraints or {})

@pytest.mark.parametrize("s,tags",[
    ("CC(=O)N",["酰胺"]),("NCCO",["醇羟基","胺"]),("CN(C)C",["胺"]),
    ("Oc1ccccc1",["酚羟基","芳香六碳环"]),("CC(=O)O",["羧酸"]),
    ("COC=O",["酯"]),("O=CO",["羧酸"]),("CC=O",["醛"]),("C=O",["醛"]),
    ("COC",["醚"]),("CC(=O)C",["酮"]),("CC#C",["炔键"]),("CCl",["卤代"])])
def test_queries(s,tags):
    assert [x["name"] for x in groups(Chem.MolFromSmiles(s))]==tags

def test_isomers():
    assert set(trees("C2H6O"))=={"CCO","COC"}
    assert [len(trees(f"C{n}H{2*n+2}O")) for n in range(1,6)]==[1,2,3,7,14]
    assert trees("C2H6")==["CC"]
    assert analyze(query("C2H6O","formula",{"醇羟基":2}))["summary"].startswith("限定范围内无解")
    assert sum(x["keep"] for x in analyze(query("C4H10O","formula",{"醚":1}))["rows"])==3
    assert [x["label"] for x in analyze(query("CC=CC"))["stereo"]]==["E","Z"]
    assert analyze(query("c1ccccc1"))["equivalent"]==[[1,2,3,4,5,6]]
    assert {x["label"] for x in analyze(query("CC(O)Cl"))["stereo"]}=={"R","S"}
    assert not analyze(query("CC(O)Cl"))["frames"]

def test_frames():
    r=analyze(query("CCCC"))
    assert len(r["frames"])>=2
    assert r["frames"][1]["rms"]>.2
    for f in r["frames"]:
        assert Chem.MolToSmiles(Chem.MolFromMolBlock(f["sdf"]))=="CCCC"
    assert len(analyze(query("CC"))["frames"])==1
    bromide=run(query("F[C@H](Cl)Br"))
    assert bromide['image'] and bromide['formula']=='CHBrClF' and not bromide['frames']
    s="C[C@H](O)Cl"
    r=analyze(query(Chem.MolToMolBlock(Chem.MolFromSmiles(s))))
    assert r["smiles"]==s and r["frames"]

def test_mapping():
    assert len(analyze(query("C=C","addition"))["reaction"]["changes"])==4
    assert not analyze(query("CC=C","addition"))["reaction"]["changes"]
    for a,b in [("CC","CO"),("[CH3:1][Cl:2]","[CH3:1][Br:2]"),("[CH3:1][Cl:1]","[CH3:1][Cl:2]")]:
        with pytest.raises(ValueError):
            changes(Chem.MolFromSmiles(a),Chem.MolFromSmiles(b))
    rx=rdChemReactions.ReactionFromSmarts("[CH2:1]=[CH2:2].[Br:3][Br:4]>>[Br:3][CH2:1][CH2:2][Br:4]",useSmiles=True)
    assert len(analyze(query(rdChemReactions.ReactionToRxnBlock(rx),"rxn"))["reaction"]["changes"])==4

def test_bounded():
    assert "problem" in run(query("C100H202","formula"))
    assert "problem" in run(query("*"))
    gate=ComputeGate(1)
    with pytest.raises(RuntimeError,match="GENERATION_TIMEOUT"):
        gate.run("test-sleep",(2,),timeout=.05)
    assert gate.active==0
