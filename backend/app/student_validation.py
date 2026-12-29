from __future__ import annotations

from rdkit import Chem

from .schemas import StudentGraph, StudentRuleResult, StudentValidateRequest, StudentValidateResponse


BOND_TYPES = {1: Chem.BondType.SINGLE, 2: Chem.BondType.DOUBLE, 3: Chem.BondType.TRIPLE}


def to_rdkit(graph: StudentGraph) -> Chem.Mol:
    editable = Chem.RWMol()
    index_by_id: dict[str, int] = {}
    for atom in graph.atoms:
        rd_atom = Chem.Atom(atom.element)
        rd_atom.SetFormalCharge(atom.formal_charge)
        rd_atom.SetNoImplicit(True)
        index_by_id[atom.id] = editable.AddAtom(rd_atom)
    for bond in graph.bonds:
        editable.AddBond(index_by_id[bond.atom1_id], index_by_id[bond.atom2_id], BOND_TYPES[bond.order])
    molecule = editable.GetMol()
    Chem.SanitizeMol(molecule)
    return molecule


def canonical(graph: StudentGraph) -> str:
    return Chem.MolToSmiles(to_rdkit(graph), canonical=True, isomericSmiles=True, allHsExplicit=True)


def validate_student_graph(request: StudentValidateRequest) -> StudentValidateResponse:
    task = request.task
    if task and task.scope == "out-of-scope":
        return StudentValidateResponse(
            verdict="out-of-scope",
            results=[StudentRuleResult(ruleId="scope.supported", severity="warning", atomIds=[atom.id for atom in request.graph.atoms], studentMessage="超出当前判定范围：系统不会把这个复杂体系武断判错。", teacherMessage="此任务由作者明确标记为模型范围外，需要教师解释。")],
        )
    if not request.graph.atoms:
        return StudentValidateResponse(verdict="invalid", results=[StudentRuleResult(ruleId="graph.integrity", severity="error", studentMessage="画布还是空的，请先添加原子。", teacherMessage="后端拒绝空图。")])
    try:
        molecule = to_rdkit(request.graph)
        smiles = Chem.MolToSmiles(molecule, canonical=True, isomericSmiles=True, allHsExplicit=True)
    except Exception:
        return StudentValidateResponse(
            verdict="invalid",
            results=[StudentRuleResult(ruleId="backend.rdkit", severity="error", atomIds=[atom.id for atom in request.graph.atoms], bondIds=[bond.id for bond in request.graph.bonds], studentMessage="最终结构检查未通过：存在 RDKit 无法接受的价态、键或电子结构。", teacherMessage="RDKit SanitizeMol 失败；未向学生暴露堆栈或原始内部错误。")],
        )
    if len(Chem.GetMolFrags(molecule)) != 1:
        return StudentValidateResponse(verdict="invalid", canonicalSmiles=smiles, results=[StudentRuleResult(ruleId="graph.integrity", severity="error", atomIds=[atom.id for atom in request.graph.atoms], studentMessage="最终检查发现多个不相连片段。", teacherMessage="RDKit GetMolFrags 返回多个片段。")])
    if task and task.target_net_charge is not None and Chem.GetFormalCharge(molecule) != task.target_net_charge:
        return StudentValidateResponse(verdict="valid-non-target", canonicalSmiles=smiles, results=[StudentRuleResult(ruleId="charge.formal", severity="error", atomIds=[atom.id for atom in request.graph.atoms], studentMessage="结构可以解析，但净电荷不是题目要求的值。", teacherMessage="RDKit 计算的形式电荷总和与任务目标不一致。")])
    if task and task.targets:
        target_smiles: list[str] = []
        for target in task.targets:
            try:
                target_smiles.append(canonical(target))
            except Exception:
                continue
        if smiles not in target_smiles:
            return StudentValidateResponse(verdict="valid-non-target", canonicalSmiles=smiles, results=[StudentRuleResult(ruleId="graph.target", severity="error", atomIds=[atom.id for atom in request.graph.atoms], bondIds=[bond.id for bond in request.graph.bonds], studentMessage="结构可以解析，但连接关系不是本题目标。", teacherMessage="后端规范 SMILES 未匹配任一目标结构。")])
    return StudentValidateResponse(verdict="correct-exact", canonicalSmiles=smiles, results=[StudentRuleResult(ruleId="backend.rdkit", severity="success", studentMessage="后端最终结构解析与目标比较通过。", teacherMessage="RDKit SanitizeMol 与规范图比较均通过。")])
