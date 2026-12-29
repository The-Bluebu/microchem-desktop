from __future__ import annotations

import json
import math
import re
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Literal

import httpx
from rdkit import Chem, rdBase
from rdkit.Chem import AllChem, Descriptors, rdMolDescriptors

from .schemas import (
    AtomAddEdit,
    AtomRemoveEdit,
    AtomSetEdit,
    BondSetEdit,
    ConformerAtomMapping,
    ConformerMetadata,
    ConformerParameters,
    ConformerResult,
    Diagnostic,
    MoleculeProperties,
    NormalizedStructure,
    SearchCandidate,
    SearchResponse,
    Severity,
    StructureFormat,
    StructureEditRequest,
    StructureEditResponse,
    ValidateRequest,
    ValidateResponse,
)


SUPPORTED_ATOMIC_NUMBERS = {1, 6, 7, 8, 9, 15, 16, 17}
MAX_ATOMS = 150
MAX_MOLECULAR_WEIGHT = 2_000
SUBSCRIPT_TABLE = str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789")
ATOM_INDEX_PATTERN = re.compile(r"atom\s*#?\s*(\d+)", re.IGNORECASE)


def _diagnostic(code: str, severity: Severity, message: str, atom: int | None = None) -> Diagnostic:
    return Diagnostic(code=code, severity=severity, message=message, atom_indices=[] if atom is None else [atom])


def _parse_structure(structure: str, fmt: StructureFormat) -> tuple[Chem.Mol | None, list[Diagnostic]]:
    diagnostics: list[Diagnostic] = []
    if not structure.strip():
        return None, [_diagnostic("EMPTY_STRUCTURE", Severity.ERROR, "结构为空。请绘制分子、粘贴 SMILES，或导入 MOL/SDF 文件。")]
    try:
        # RDKit normally echoes malformed input to stderr; suppress that because full
        # user structures are unnecessary in application logs.
        with rdBase.BlockLogs():
            if fmt == StructureFormat.SMILES:
                molecule = Chem.MolFromSmiles(structure.strip(), sanitize=False)
            elif fmt == StructureFormat.MOLFILE:
                molecule = Chem.MolFromMolBlock(structure, sanitize=False, removeHs=False, strictParsing=True)
            else:
                blocks = [block for block in structure.split("$$$$") if block.strip()]
                if len(blocks) > 1:
                    diagnostics.append(_diagnostic("SDF_FIRST_RECORD_ONLY", Severity.WARNING, "SDF 含多个记录；本次只检查第一个分子。"))
                molecule = Chem.MolFromMolBlock(blocks[0], sanitize=False, removeHs=False, strictParsing=True) if blocks else None
    except Exception:
        molecule = None
    if molecule is None:
        return None, diagnostics + [_diagnostic("PARSE_FAILED", Severity.ERROR, "无法解析结构。请检查 SMILES 的括号和环编号，或确认文件是有效的 MOL/SDF。")]
    try:
        Chem.SanitizeMol(molecule)
    except Exception as exc:
        message = str(exc)
        match = ATOM_INDEX_PATTERN.search(message)
        atom = int(match.group(1)) if match else None
        if "valence" in message.lower():
            text = "检测到不允许的原子价态（例如碳形成五个普通共价键）。请检查标出的原子及相连化学键。"
            code = "INVALID_VALENCE"
        elif "kekul" in message.lower() or "aromat" in message.lower():
            text = "芳香环的键或电荷无法成立。请检查芳香原子、交替键和环是否闭合。"
            code = "AROMATICITY_ERROR"
        else:
            text = "结构未通过化学合法性检查。请检查原子价态、环和芳香键。"
            code = "SANITIZE_FAILED"
        return None, diagnostics + [_diagnostic(code, Severity.ERROR, text, atom)]
    return molecule, diagnostics


def validate_structure(structure: str, fmt: StructureFormat) -> ValidateResponse:
    molecule, diagnostics = _parse_structure(structure, fmt)
    if molecule is None:
        return ValidateResponse(valid=False, diagnostics=diagnostics)
    return _validate_molecule(molecule, diagnostics)


def edit_structure(request: StructureEditRequest) -> StructureEditResponse:
    """Apply a bounded graph edit against original one-based atom indices.

    The input is parsed and chemically sanitized before editing. Every operation
    is then applied to an RDKit RWMol and the complete result is sanitized again.
    No coordinates or saved project data are accepted by this endpoint.
    """
    molecule, diagnostics = _parse_structure(request.input.structure, request.input.format)
    if molecule is None:
        return StructureEditResponse(validation=ValidateResponse(valid=False, diagnostics=diagnostics), source_to_edited=[])
    for atom in molecule.GetAtoms():
        atom.SetIntProp("MicrochemSourceIndex", atom.GetIdx())
    editable = Chem.RWMol(molecule)
    original_count = molecule.GetNumAtoms()
    source_index_to_current = {index: index for index in range(original_count)}
    bond_types = {
        "single": Chem.BondType.SINGLE,
        "double": Chem.BondType.DOUBLE,
        "triple": Chem.BondType.TRIPLE,
        "aromatic": Chem.BondType.AROMATIC,
    }

    def original_index(index: int) -> int:
        if index < 1 or index > original_count:
            raise ValueError("编辑原子编号超出原始结构范围。")
        current = source_index_to_current.get(index - 1)
        if current is None:
            raise ValueError("该操作引用了已删除的原始原子。")
        return current

    try:
        # Atom identity and bond endpoints always refer to the original input.
        for operation in request.operations:
            if isinstance(operation, AtomSetEdit):
                atom = editable.GetAtomWithIdx(original_index(operation.index))
                if operation.element is not None:
                    atom.SetAtomicNum(Chem.GetPeriodicTable().GetAtomicNumber(operation.element))
                if operation.formal_charge is not None:
                    atom.SetFormalCharge(operation.formal_charge)
                if operation.chirality is not None and operation.chirality != "retain":
                    atom.SetChiralTag({
                        "cw": Chem.ChiralType.CHI_TETRAHEDRAL_CW,
                        "ccw": Chem.ChiralType.CHI_TETRAHEDRAL_CCW,
                        "unspecified": Chem.ChiralType.CHI_UNSPECIFIED,
                    }[operation.chirality])
            elif isinstance(operation, BondSetEdit):
                left = original_index(operation.atom_a)
                right = original_index(operation.atom_b)
                if left == right:
                    raise ValueError("化学键的两个端点必须是不同原子。")
                bond = editable.GetBondBetweenAtoms(left, right)
                if operation.order == "none":
                    if bond is None:
                        raise ValueError("不能删除不存在的化学键。")
                    editable.RemoveBond(left, right)
                elif bond is None:
                    editable.AddBond(left, right, bond_types[operation.order])
                else:
                    bond.SetBondType(bond_types[operation.order])
            elif isinstance(operation, AtomAddEdit):
                attach_to = original_index(operation.attach_to)
                atom = Chem.Atom(operation.element)
                atom.SetFormalCharge(operation.formal_charge)
                new_index = editable.AddAtom(atom)
                editable.AddBond(attach_to, new_index, bond_types[operation.bond_order])
            elif isinstance(operation, AtomRemoveEdit):
                editable.RemoveAtom(original_index(operation.index))
                # RDKit compacts subsequent indices. Rebuild original index lookup
                # from the atom property so later operations never guess identities.
                source_index_to_current = {}
                for idx in range(editable.GetNumAtoms()):
                    atom = editable.GetAtomWithIdx(idx)
                    if atom.HasProp("MicrochemSourceIndex"):
                        source_index_to_current[atom.GetIntProp("MicrochemSourceIndex")] = idx
                source_index_to_current[operation.index - 1] = None  # explicit removed marker
        edited = editable.GetMol()
        try:
            Chem.SanitizeMol(edited)
        except Exception:
            return StructureEditResponse(
                validation=ValidateResponse(valid=False, diagnostics=[_diagnostic("EDIT_SANITIZE_FAILED", Severity.ERROR, "编辑后的原子价态、芳香性或键连接未通过 RDKit 校验。")]),
                source_to_edited=[None] * original_count,
            )
        result = _validate_molecule(edited, [])
        mapping: list[int | None] = [None] * original_count
        for idx in range(edited.GetNumAtoms()):
            atom = edited.GetAtomWithIdx(idx)
            if atom.HasProp("MicrochemSourceIndex"):
                mapping[atom.GetIntProp("MicrochemSourceIndex")] = idx
        # Remove internal mapping properties before serialization; the returned
        # structure stays a normal chemistry-engine result.
        for atom in edited.GetAtoms():
            if atom.HasProp("MicrochemSourceIndex"):
                atom.ClearProp("MicrochemSourceIndex")
        return StructureEditResponse(validation=result, source_to_edited=mapping)
    except (ValueError, KeyError) as exc:
        return StructureEditResponse(
            validation=ValidateResponse(valid=False, diagnostics=[_diagnostic("EDIT_OPERATION_INVALID", Severity.ERROR, str(exc))]),
            source_to_edited=[None] * original_count,
        )


def _validate_molecule(molecule: Chem.Mol, diagnostics: list[Diagnostic]) -> ValidateResponse:
    fragments = Chem.GetMolFrags(molecule)
    if len(fragments) > 1:
        diagnostics.append(_diagnostic("DISCONNECTED_FRAGMENTS", Severity.ERROR, f"检测到 {len(fragments)} 个互不相连的片段。第一版不自动判断盐、溶剂或混合物，请分别处理。"))

    unsupported = [(atom.GetIdx(), atom.GetSymbol()) for atom in molecule.GetAtoms() if atom.GetAtomicNum() not in SUPPORTED_ATOMIC_NUMBERS]
    for atom_idx, symbol in unsupported[:8]:
        diagnostics.append(_diagnostic("UNSUPPORTED_ELEMENT", Severity.ERROR, f"原子 {atom_idx + 1}（{symbol}）超出第一版可靠范围；当前重点支持 H、C、N、O、F、P、S、Cl。", atom_idx))

    radical_atoms = [atom.GetIdx() for atom in molecule.GetAtoms() if atom.GetNumRadicalElectrons()]
    if radical_atoms:
        diagnostics.append(Diagnostic(code="RADICAL_UNSUPPORTED", severity=Severity.ERROR, message="检测到自由基电子。第一版不生成自由基三维构象，以免造成教学误导。", atom_indices=radical_atoms))

    if molecule.GetNumAtoms() > MAX_ATOMS or Descriptors.MolWt(molecule) > MAX_MOLECULAR_WEIGHT:
        diagnostics.append(_diagnostic("MOLECULE_TOO_LARGE", Severity.ERROR, f"结构过大（上限 {MAX_ATOMS} 个显式原子且相对分子质量不超过 {MAX_MOLECULAR_WEIGHT:g}）。"))

    net_charge = sum(atom.GetFormalCharge() for atom in molecule.GetAtoms())
    if net_charge:
        diagnostics.append(_diagnostic("ION_LIMITED_SUPPORT", Severity.WARNING, f"该结构净电荷为 {net_charge:+d}。离子可尝试生成，但结果只适合定性展示，需教师确认。"))

    Chem.AssignStereochemistry(molecule, cleanIt=True, force=True)
    chiral_centers = Chem.FindMolChiralCenters(molecule, includeUnassigned=True, useLegacyImplementation=False)
    assigned = sum(label != "?" for _, label in chiral_centers)
    unassigned = sum(label == "?" for _, label in chiral_centers)
    potential_stereo = Chem.FindPotentialStereo(molecule)
    unspecified_bonds = [item.centeredOn for item in potential_stereo if str(item.type) == "Bond_Double" and str(item.specified) == "Unspecified"]
    specified_bonds = [item.centeredOn for item in potential_stereo if str(item.type) == "Bond_Double" and str(item.specified) != "Unspecified"]
    if unassigned:
        indices = [idx for idx, label in chiral_centers if label == "?"]
        diagnostics.append(Diagnostic(code="STEREOCHEMISTRY_UNASSIGNED", severity=Severity.WARNING, message=f"发现 {unassigned} 个可能的手性中心未指定构型。继续生成可能得到任一立体异构体，请先确认楔线/虚线键。", atom_indices=indices))
    elif assigned:
        diagnostics.append(_diagnostic("STEREOCHEMISTRY_ASSIGNED", Severity.INFO, f"已识别 {assigned} 个已指定手性中心，生成时将保留这些构型。"))
    else:
        diagnostics.append(_diagnostic("NO_TETRAHEDRAL_STEREO", Severity.INFO, "未识别到四面体手性中心。"))
    if unspecified_bonds:
        diagnostics.append(Diagnostic(code="STEREOBOND_UNASSIGNED", severity=Severity.WARNING, message=f"发现 {len(unspecified_bonds)} 个可能具有顺反/E-Z 异构的双键未指定构型。请检查双键两端取代基。", bond_indices=unspecified_bonds))
    elif specified_bonds:
        diagnostics.append(Diagnostic(code="STEREOBOND_ASSIGNED", severity=Severity.INFO, message=f"已识别 {len(specified_bonds)} 个指定了顺反/E-Z 构型的双键。", bond_indices=specified_bonds))

    if molecule.GetNumHeavyAtoms() == 0:
        diagnostics.append(_diagnostic("NO_HEAVY_ATOM", Severity.ERROR, "结构没有可用于本阶段建模的非氢原子。"))

    canonical = Chem.MolToSmiles(molecule, canonical=True, isomericSmiles=True)
    molfile = Chem.MolToMolBlock(molecule, includeStereo=True)
    formula = rdMolDescriptors.CalcMolFormula(molecule)
    stereo_summary = f"四面体：已指定 {assigned}、未指定 {unassigned}；双键：已指定 {len(specified_bonds)}、未指定 {len(unspecified_bonds)}"
    properties = MoleculeProperties(
        formula=formula,
        net_charge=net_charge,
        atom_count=molecule.GetNumAtoms(),
        heavy_atom_count=molecule.GetNumHeavyAtoms(),
        bond_count=molecule.GetNumBonds(),
        assigned_stereocenters=assigned,
        unassigned_stereocenters=unassigned,
        stereochemistry_summary=stereo_summary,
    )
    valid = not any(item.severity == Severity.ERROR for item in diagnostics)
    inchi_key = None
    if valid and hasattr(Chem, "MolToInchiKey"):
        try:
            inchi_key = Chem.MolToInchiKey(molecule) or None
        except (ValueError, RuntimeError):
            # Non-standard structures can have no standard InChI.
            pass
    return ValidateResponse(
        valid=valid,
        normalized=NormalizedStructure(canonical_smiles=canonical, molfile=molfile, inchi_key=inchi_key) if valid else None,
        properties=properties,
        diagnostics=diagnostics,
    )


class CancelledError(Exception):
    pass


class GenerationTimeoutError(Exception):
    pass


@dataclass
class GenerationOutput:
    method: Literal["MMFF94s", "UFF"]
    optimized: bool
    stereochemistry_preserved: bool
    hydrogens_added: bool
    conformers: list[ConformerResult]
    metadata: ConformerMetadata
    atom_mapping: ConformerAtomMapping

    def completed_job_fields(self) -> dict:
        message = "构象生成完成" if self.optimized else "构象生成完成，部分或全部构象在迭代上限内未收敛"
        return {
            "status": "completed", "progress": 100, "message": message,
            "method": self.method, "optimized": self.optimized, "hydrogens_added": self.hydrogens_added,
            "stereochemistry_preserved": self.stereochemistry_preserved, "conformers": self.conformers,
            "metadata": self.metadata, "atom_mapping": self.atom_mapping,
        }


def generate_conformers(
    canonical_smiles: str,
    parameters: ConformerParameters,
    cancelled: threading.Event,
    progress: Callable[[int, str], None],
    source: ValidateRequest | None = None,
) -> GenerationOutput:
    started = time.perf_counter()

    def checkpoint() -> None:
        if cancelled.is_set():
            raise CancelledError()
        if time.perf_counter() - started > parameters.timeout_seconds:
            raise GenerationTimeoutError()

    checkpoint()
    source_format = source.format if source else StructureFormat.SMILES
    molecule, diagnostics = _parse_structure(source.structure if source else canonical_smiles, source_format)
    if molecule is None:
        raise ValueError("INVALID_NORMALIZED_STRUCTURE")
    recheck = _validate_molecule(molecule, diagnostics)
    if not recheck.valid or recheck.normalized is None:
        raise ValueError("STRUCTURE_OUTSIDE_SUPPORT_BOUNDARY")
    if source:
        expected = validate_structure(canonical_smiles, StructureFormat.SMILES)
        if (
            not expected.valid
            or expected.normalized is None
            or expected.normalized.canonical_smiles != recheck.normalized.canonical_smiles
        ):
            raise ValueError("CONFORMER_INPUT_CHANGED")

    # Match input and output graph stereo tags at the same explicit hydrogen level.
    # Coordinates are not independently checked by this comparison.
    input_tags = Chem.MolToSmiles(Chem.RemoveHs(molecule), canonical=True, isomericSmiles=True)
    input_count = molecule.GetNumAtoms()
    input_index_property = "_MicrochemSourceAtomIndex"
    for atom in molecule.GetAtoms():
        atom.SetIntProp(input_index_property, atom.GetIdx())
    progress(15, "规范化并补充显式氢原子")
    molecule = Chem.AddHs(molecule)
    source_to_sdf = [
        output_index
        for _, output_index in sorted(
            (atom.GetIntProp(input_index_property), atom.GetIdx())
            for atom in molecule.GetAtoms() if atom.HasProp(input_index_property)
        )
    ]
    if len(source_to_sdf) != input_count:
        raise RuntimeError("ATOM_MAPPING_FAILED")
    checkpoint()

    embed = AllChem.ETKDGv3()
    embed.randomSeed = parameters.random_seed
    # Keep the requested small candidate set; energy sorting lets the teacher compare
    # even when two optimized conformers later converge to similar geometries.
    embed.pruneRmsThresh = -1.0
    embed.enforceChirality = True
    embed.useRandomCoords = False
    conformer_ids = list(AllChem.EmbedMultipleConfs(molecule, numConfs=parameters.count, params=embed))
    checkpoint()
    if not conformer_ids:
        raise RuntimeError("EMBEDDING_FAILED")
    progress(48, f"ETKDGv3 已生成 {len(conformer_ids)} 个候选构象")

    method: Literal["MMFF94s", "UFF"] = "UFF"
    force_fields = []
    if AllChem.MMFFHasAllMoleculeParams(molecule):
        properties = AllChem.MMFFGetMoleculeProperties(molecule, mmffVariant="MMFF94s")
        if properties is None:
            raise RuntimeError("MMFF_PROPERTIES_FAILED")
        # Choose one force field for the entire candidate set before modifying any coordinates.
        force_fields = [AllChem.MMFFGetMoleculeForceField(molecule, properties, confId=conf_id) for conf_id in conformer_ids]
        if all(force_field is not None for force_field in force_fields):
            method = "MMFF94s"

    if method == "UFF":
        if not AllChem.UFFHasAllMoleculeParams(molecule):
            raise RuntimeError("NO_FORCE_FIELD_PARAMETERS")
        force_fields = [AllChem.UFFGetMoleculeForceField(molecule, confId=conf_id) for conf_id in conformer_ids]
        if any(force_field is None for force_field in force_fields):
            raise RuntimeError("UFF_OPTIMIZATION_FAILED")

    energies: list[tuple[int, float, bool]] = []
    for position, (conf_id, force_field) in enumerate(zip(conformer_ids, force_fields, strict=True)):
        checkpoint()
        result = force_field.Minimize(maxIts=parameters.max_iterations)
        checkpoint()
        energy = float(force_field.CalcEnergy())
        if result not in (0, 1) or not math.isfinite(energy):
            raise RuntimeError("FORCE_FIELD_RESULT_INVALID")
        energies.append((conf_id, energy, result == 0))
        progress(50 + int(35 * (position + 1) / len(conformer_ids)), f"使用 {method} 优化构象")

    final_tags = Chem.MolToSmiles(Chem.RemoveHs(molecule), canonical=True, isomericSmiles=True)
    if final_tags != input_tags:
        raise RuntimeError("STEREOCHEMISTRY_CHANGED")

    minimum = min(energy for _, energy, _ in energies)
    ordered = sorted(energies, key=lambda item: item[1])
    results = [
        ConformerResult(
            index=index,
            energy=round(energy, 6),
            relative_energy=round(energy - minimum, 6),
            sdf=Chem.MolToMolBlock(molecule, confId=conf_id, includeStereo=True) + "\n$$$$\n",
            method=method,
            converged=converged,
        )
        for index, (conf_id, energy, converged) in enumerate(ordered)
    ]
    checkpoint()
    progress(100, "构象生成完成")
    return GenerationOutput(
        method=method,
        optimized=all(result.converged for result in results),
        stereochemistry_preserved=True,
        hydrogens_added=molecule.GetNumAtoms() > input_count,
        conformers=results,
        metadata=ConformerMetadata(
            force_field=method, rdkit_version=rdBase.rdkitVersion,
            random_seed=parameters.random_seed, max_iterations=parameters.max_iterations,
        ),
        atom_mapping=ConformerAtomMapping(source_format=source_format, source_to_sdf=source_to_sdf),
    )


class SubstanceSearch:
    def __init__(self) -> None:
        path = Path(__file__).with_name("common_substances.json")
        self.records = json.loads(path.read_text(encoding="utf-8"))
        self.cache: dict[str, tuple[float, list[SearchCandidate]]] = {}

    @staticmethod
    def normalize(text: str) -> str:
        return re.sub(r"[\s\-·]", "", text.translate(SUBSCRIPT_TABLE)).casefold()

    def local(self, query: str, limit: int) -> list[SearchCandidate]:
        needle = self.normalize(query)
        exact: list[SearchCandidate] = []
        partial: list[SearchCandidate] = []
        for record in self.records:
            candidate = SearchCandidate(**record, source="local-reviewed", review_status="reviewed")
            values = [record["name_zh"], record["name_en"], record["formula"], record["id"]]
            normalized = [self.normalize(value) for value in values]
            if needle in normalized:
                exact.append(candidate)
            elif any(needle in value for value in normalized):
                partial.append(candidate)
        return (exact + partial)[:limit]

    def external(self, query: str, limit: int) -> list[SearchCandidate]:
        key = self.normalize(query)
        cached = self.cache.get(key)
        if cached and time.time() - cached[0] < 3600:
            return cached[1][:limit]
        encoded = httpx.URL("https://pubchem.ncbi.nlm.nih.gov").copy_with(
            path=f"/rest/pug/compound/name/{query}/property/Title,MolecularFormula,IsomericSMILES/JSON"
        )
        response = httpx.get(encoded, timeout=3.0, follow_redirects=False)
        response.raise_for_status()
        rows = response.json().get("PropertyTable", {}).get("Properties", [])
        results = [SearchCandidate(
            id=f"pubchem-{row.get('CID', index)}",
            name_zh="外部候选（未审核）",
            name_en=str(row.get("Title") or query),
            formula=str(row.get("MolecularFormula") or "未知"),
            smiles=str(row.get("SMILES") or row.get("ConnectivitySMILES") or ""),
            source="pubchem",
            review_status="external-unreviewed",
        ) for index, row in enumerate(rows) if row.get("SMILES") or row.get("ConnectivitySMILES")]
        self.cache[key] = (time.time(), results)
        return results[:limit]

    def search(self, query: str, include_external: bool, limit: int) -> SearchResponse:
        candidates = self.local(query, limit)
        source_used = "local" if candidates else "none"
        external_status = "not-needed" if candidates else "not-requested"
        if not candidates and include_external:
            try:
                candidates = self.external(query, limit)
                source_used = "pubchem" if candidates else "none"
                external_status = "ok"
            except (httpx.HTTPError, ValueError, KeyError):
                external_status = "unavailable"
        normalized_query = self.normalize(query)
        exact_formula = [item for item in candidates if self.normalize(item.formula) == normalized_query]
        ambiguity = None
        if len(exact_formula) > 1:
            ambiguity = f"分子式 {query} 对应多个结构候选，不能唯一转成三维；请选择异构体，或提供明确的结构/SMILES。"
        return SearchResponse(
            query=query,
            candidates=candidates,
            source_used=source_used,
            external_status=external_status,
            ambiguity_notice=ambiguity,
        )
