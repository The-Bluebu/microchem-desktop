from app.organic import catalogue, analyze, run
from app.isomers import composition
import pytest

def profile(s):
    return analyze(dict(mode='structure',text=s,frames=False))['profile']

@pytest.mark.parametrize('s,t,n',[('C5H12O','醇羟基',8),('C5H12O','醚',6),('C4H8O2','酯',4),('C4H8O2','羧酸',2),('C4H8','环烷烃',2),('C4H10O','醇羟基',4)])
def test_counts(s,t,n):
    rows=catalogue(s)['rows']
    assert sum(x['tags'].get(t)==1 for x in rows)==n

def test_route():
    assert 'CC(=O)O' in profile('CCO')['route']['连续氧化']
    assert profile('CC=O')['route']['还原']==['CCO']
    assert profile('CCBr')['route']=={'取代':['CCO'],'消去':['C=C']}
    assert profile('CC(C)(C)CCl')['props']['消去']==0
    assert profile('CC(C)C')['ratio']==[1,9]
    assert profile('CC(=O)Oc1ccccc1')['props']['碱耗']==2
    assert profile('CC(=O)C(O)C')['props'].get('银镜') is None
    assert profile('O=CO')['props']['银镜']==1
    assert profile('CCOc1ccc(C)cc1')['tags']['对位']==1
    assert profile('CC(O)CO')['props']['钠放氢']==1
    assert profile('COC=O')['props']['水解后银镜']==1
    assert profile('CC#N')['tags']['腈']==1
    assert profile('CC(=O)O')['props']['碳酸氢钠']==1
    assert len(catalogue('C2H4Cl2')['rows'])==2
    assert len(catalogue('C2H7N')['rows'])==2
    assert composition('C7H7Br')[1]==4
    for f in ['C100H202','C10H9','C2H6+','NaCl','C6H50','C30H62']:
        assert 'problem' in run(dict(mode='catalog',text=f))

def test_halopropane_and_reordered_graph():
    # By chain reversal 11=33 and 12=23, leaving 11, 12, 13, 22.
    assert len(catalogue('C3H6Cl2')['rows']) == 4
    assert profile('CCCO')['tags'] == profile('OCCC')['tags']
    with pytest.raises(ValueError):
        composition('C3H6Cl2+')
