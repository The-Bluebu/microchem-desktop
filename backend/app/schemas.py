from __future__ import annotations

from enum import StrEnum
from typing import Annotated, Literal, Union

from pydantic import BaseModel, ConfigDict, Field, model_validator


API_VERSION = "2.0"
MAX_STRUCTURE_CHARS = 200_000


class StructureFormat(StrEnum):
    SMILES = "smiles"
    MOLFILE = "molfile"
    SDF = "sdf"


class Severity(StrEnum):
    ERROR = "error"
    WARNING = "warning"
    INFO = "info"


class Diagnostic(BaseModel):
    code: str
    severity: Severity
    message: str
    atom_indices: list[int] = Field(default_factory=list)
    bond_indices: list[int] = Field(default_factory=list)


class ValidateRequest(BaseModel):
    # MOL and SDF may start with a blank molecule-name line.
    structure: str = Field(max_length=MAX_STRUCTURE_CHARS)
    format: StructureFormat


class MoleculeProperties(BaseModel):
    formula: str
    net_charge: int
    atom_count: int
    heavy_atom_count: int
    bond_count: int
    assigned_stereocenters: int
    unassigned_stereocenters: int
    stereochemistry_summary: str


class NormalizedStructure(BaseModel):
    inchi_key: str | None = None
    canonical_smiles: str
    molfile: str


class ValidateResponse(BaseModel):
    api_version: str = API_VERSION
    valid: bool
    normalized: NormalizedStructure | None = None
    properties: MoleculeProperties | None = None
    diagnostics: list[Diagnostic] = Field(default_factory=list)


class AtomSetEdit(BaseModel):
    op: Literal["atom.set"]
    index: int = Field(ge=1, le=150, description="one-based atom index in the original structure")
    element: str | None = Field(default=None, pattern=r"^(H|C|N|O|F|P|S|Cl)$")
    formal_charge: int | None = Field(default=None, ge=-3, le=3)
    chirality: Literal["retain", "cw", "ccw", "unspecified"] | None = None


class BondSetEdit(BaseModel):
    op: Literal["bond.set"]
    atom_a: int = Field(ge=1, le=150, description="one-based atom index in the original structure")
    atom_b: int = Field(ge=1, le=150, description="one-based atom index in the original structure")
    order: Literal["none", "single", "double", "triple", "aromatic"]


class AtomAddEdit(BaseModel):
    op: Literal["atom.add"]
    element: str = Field(pattern=r"^(H|C|N|O|F|P|S|Cl)$")
    attach_to: int = Field(ge=1, le=150, description="one-based atom index in the original structure")
    bond_order: Literal["single", "double", "triple", "aromatic"] = "single"
    formal_charge: int = Field(default=0, ge=-3, le=3)


class AtomRemoveEdit(BaseModel):
    op: Literal["atom.remove"]
    index: int = Field(ge=1, le=150, description="one-based atom index in the original structure")


StructureEditOperation = Annotated[Union[AtomSetEdit, BondSetEdit, AtomAddEdit, AtomRemoveEdit], Field(discriminator="op")]


class StructureEditRequest(BaseModel):
    input: ValidateRequest
    operations: list[StructureEditOperation] = Field(min_length=1, max_length=32)


class StructureEditResponse(BaseModel):
    validation: ValidateResponse
    # Index for each original atom, or null when the edit removed it.
    source_to_edited: list[int | None]


class ConformerParameters(BaseModel):
    count: int = Field(default=3, ge=1, le=10)
    max_iterations: int = Field(default=300, ge=20, le=2_000)
    timeout_seconds: float = Field(default=20, ge=0.1, le=60)
    random_seed: int = Field(default=61453, ge=0, le=2_147_483_647)


class ConformerRequest(BaseModel):
    canonical_smiles: str = Field(min_length=1, max_length=10_000)
    parameters: ConformerParameters = Field(default_factory=ConformerParameters)
    input: ValidateRequest | None = None


class ConformerJobAccepted(BaseModel):
    api_version: str = API_VERSION
    job_id: str
    status: Literal["queued"] = "queued"
    poll_after_ms: int = 1000


class ConformerResult(BaseModel):
    index: int
    energy: float
    energy_unit: str = "kcal/mol"
    relative_energy: float
    sdf: str
    method: Literal["MMFF94s", "UFF"]
    converged: bool


class ConformerMetadata(BaseModel):
    embedding_method: Literal["ETKDGv3"] = "ETKDGv3"
    force_field: Literal["MMFF94s", "UFF"]
    rdkit_version: str
    random_seed: int
    max_iterations: int
    stereochemistry_check: Literal["topology-tags"] = "topology-tags"


class ConformerAtomMapping(BaseModel):
    source_format: StructureFormat
    # The value at each parsed input atom index is its zero-based SDF atom index.
    source_to_sdf: list[int]


class ConformerJob(BaseModel):
    api_version: str = API_VERSION
    job_id: str
    status: Literal["queued", "running", "completed", "failed", "cancelled", "timeout"]
    progress: int = Field(ge=0, le=100)
    message: str
    method: Literal["MMFF94s", "UFF"] | None = None
    hydrogens_added: bool = True
    optimized: bool = False
    stereochemistry_preserved: bool | None = None
    conformers: list[ConformerResult] = Field(default_factory=list)
    error_code: str | None = None
    limitation: str = "这些结果是气相力场下的合理构象，仅用于构象间相对比较，不代表实验条件下唯一结构或精确最低能量结构。"
    metadata: ConformerMetadata | None = None
    atom_mapping: ConformerAtomMapping | None = None


class SearchRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    query: str = Field(min_length=1, max_length=100)
    include_external: bool = False
    limit: int = Field(default=12, ge=1, le=25)


class SearchCandidate(BaseModel):
    id: str
    name_zh: str
    name_en: str
    formula: str
    smiles: str
    source: Literal["local-reviewed", "pubchem"]
    review_status: Literal["reviewed", "external-unreviewed"]


class SearchResponse(BaseModel):
    api_version: str = API_VERSION
    query: str
    candidates: list[SearchCandidate]
    source_used: Literal["local", "pubchem", "none"]
    external_status: Literal["not-requested", "not-needed", "ok", "unavailable"]
    ambiguity_notice: str | None = None


class ApiErrorDetail(BaseModel):
    code: str
    message: str
    field: str | None = None


class ApiError(BaseModel):
    api_version: str = API_VERSION
    error: ApiErrorDetail


class StudentAtom(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    id: str = Field(min_length=1, max_length=100)
    element: Literal["H", "C", "N", "O", "F", "P", "S", "Cl"]
    x: float = Field(default=0, ge=-100000, le=100000, allow_inf_nan=False)
    y: float = Field(default=0, ge=-100000, le=100000, allow_inf_nan=False)
    lone_pairs: int = Field(default=0, ge=0, le=6, alias="lonePairs")
    formal_charge: int = Field(default=0, ge=-3, le=3, alias="formalCharge")


class StudentBond(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    id: str = Field(min_length=1, max_length=100)
    atom1_id: str = Field(alias="atom1Id", max_length=100)
    atom2_id: str = Field(alias="atom2Id", max_length=100)
    order: Literal[1, 2, 3]


class StudentGraph(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    schema_version: Literal["1.0.0"] = Field(alias="schemaVersion")
    atoms: list[StudentAtom] = Field(max_length=100)
    bonds: list[StudentBond] = Field(max_length=200)

    @model_validator(mode="after")
    def validate_graph_references(self) -> "StudentGraph":
        ids = [atom.id for atom in self.atoms]
        if len(ids) != len(set(ids)):
            raise ValueError("原子 id 必须唯一")
        bond_ids = [bond.id for bond in self.bonds]
        if len(bond_ids) != len(set(bond_ids)):
            raise ValueError("化学键 id 必须唯一")
        pairs: set[tuple[str, str]] = set()
        for bond in self.bonds:
            if bond.atom1_id not in ids or bond.atom2_id not in ids or bond.atom1_id == bond.atom2_id:
                raise ValueError("化学键引用无效")
            pair = tuple(sorted((bond.atom1_id, bond.atom2_id)))
            if pair in pairs:
                raise ValueError("同一对原子只能有一条键")
            pairs.add(pair)
        return self


class StudentValidationTask(BaseModel):
    id: str = Field(max_length=100)
    rule_version: str = Field(alias="ruleVersion", max_length=100)
    scope: Literal["supported", "out-of-scope"]
    target_formula: str | None = Field(default=None, alias="targetFormula", max_length=200)
    target_net_charge: int | None = Field(default=None, alias="targetNetCharge", ge=-300, le=300)
    targets: list[StudentGraph] = Field(default_factory=list, max_length=20)


class StudentValidateRequest(BaseModel):
    graph: StudentGraph
    task: StudentValidationTask | None = None


class StudentRuleResult(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    rule_id: str = Field(alias="ruleId")
    severity: Literal["success", "info", "warning", "error"]
    atom_ids: list[str] = Field(default_factory=list, alias="atomIds")
    bond_ids: list[str] = Field(default_factory=list, alias="bondIds")
    student_message: str = Field(alias="studentMessage")
    teacher_message: str = Field(alias="teacherMessage")


class StudentValidateResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    api_version: str = Field(default="3.0", alias="apiVersion")
    rule_version: str = Field(default="3.0.0", alias="ruleVersion")
    verdict: Literal["invalid", "valid-non-target", "correct-exact", "correct-equivalent", "out-of-scope"]
    canonical_smiles: str | None = Field(default=None, alias="canonicalSmiles")
    results: list[StudentRuleResult] = Field(default_factory=list)


class UploadGuard(BaseModel):
    filename: str
    content: str

    @model_validator(mode="after")
    def validate_upload(self) -> "UploadGuard":
        suffix = self.filename.rsplit(".", 1)[-1].lower() if "." in self.filename else ""
        if suffix not in {"mol", "sdf"}:
            raise ValueError("只接受 .mol 或 .sdf 化学结构文件")
        if len(self.content) > MAX_STRUCTURE_CHARS:
            raise ValueError("结构文件超过 200 KB 限制")
        return self


# Stage 4 reasoning lessons. The action surface is declarative and finite: no
# script, selector, CSS or DOM fields are accepted (all models forbid extras).
class WorkbenchBase(BaseModel):
    model_config = ConfigDict(str_max_length=10000)


class WorkbenchModelAction(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    type: Literal[
        "setVisibility", "highlightAtoms", "highlightBonds", "showLonePairs", "showElectronDomains",
        "showDipoleVectors", "replicateCell", "isolateCell", "showCoordination", "addPackingLayer",
        "rotateBond", "markPlanarAtoms", "markCollinearAtoms", "setCamera",
    ]
    target: str | None = None
    visible: bool | None = None
    atom_ids: list[str] | None = Field(default=None, alias="atomIds")
    bond_ids: list[str] | None = Field(default=None, alias="bondIds")
    atom_id: str | None = Field(default=None, alias="atomId")
    count: int | None = Field(default=None, ge=0, le=6)
    geometry: Literal["linear", "trigonal-planar", "tetrahedral", "trigonal-bipyramidal", "octahedral"] | None = None
    vectors: list[tuple[float, float, float]] | None = None
    show_resultant: bool | None = Field(default=None, alias="showResultant")
    dimensions: tuple[int, int, int] | None = None
    isolated: bool | None = None
    site_id: str | None = Field(default=None, alias="siteId")
    coordination_number: int | None = Field(default=None, ge=1, le=16, alias="coordinationNumber")
    layer: Literal["A", "B", "C"] | None = None
    index: int | None = Field(default=None, ge=0, le=8)
    bond_id: str | None = Field(default=None, alias="bondId")
    degrees: float | None = Field(default=None, ge=-180, le=180)
    locked: bool | None = None
    certainty: Literal["guaranteed", "current-only", "unknown"] | None = None
    view: Literal["perspective", "orthographic", "top", "side", "front"] | None = None
    rotation: tuple[float, float, float] | None = None
    zoom: float | None = Field(default=None, gt=0, le=8)

    @model_validator(mode="after")
    def require_action_parameters(self) -> "WorkbenchModelAction":
        required: dict[str, tuple[str, ...]] = {
            "setVisibility": ("target", "visible"), "highlightAtoms": ("atom_ids",), "highlightBonds": ("bond_ids",),
            "showLonePairs": ("atom_id", "count"), "showElectronDomains": ("count", "geometry"),
            "showDipoleVectors": ("vectors", "show_resultant"), "replicateCell": ("dimensions",),
            "isolateCell": ("isolated",), "showCoordination": ("site_id", "coordination_number"),
            "addPackingLayer": ("layer", "index"), "rotateBond": ("bond_id", "degrees", "locked"),
            "markPlanarAtoms": ("atom_ids", "certainty"), "markCollinearAtoms": ("atom_ids", "certainty"),
            "setCamera": ("view",),
        }
        missing = [name for name in required[self.type] if getattr(self, name) is None]
        if missing:
            raise ValueError(f"动作 {self.type} 缺少参数：{', '.join(missing)}")
        if self.dimensions and any(value < 1 or value > 3 for value in self.dimensions):
            raise ValueError("晶胞复制维度只能为 1—3")
        return self


class WorkbenchCausalNode(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: str = Field(min_length=1)
    claim: str = Field(min_length=1)
    evidence: str = Field(min_length=1)
    scope: str = Field(min_length=1)
    linked_model_selection: list[str] = Field(default_factory=list, alias="linkedModelSelection")


class WorkbenchCausalEdge(WorkbenchBase):
    model_config = ConfigDict(extra="forbid")
    id: str
    from_: str = Field(alias="from")
    to: str
    relation: Literal["causes", "supports", "limits", "contrasts"]
    label: str


class WorkbenchCausalGraph(WorkbenchBase):
    nodes: list[WorkbenchCausalNode] = Field(max_length=128)
    edges: list[WorkbenchCausalEdge] = Field(max_length=256)

    @model_validator(mode="after")
    def validate_dag(self) -> "WorkbenchCausalGraph":
        node_ids = {node.id for node in self.nodes}
        if any(edge.from_ not in node_ids or edge.to not in node_ids for edge in self.edges):
            raise ValueError("因果边引用了不存在的节点")
        children = {node_id: [] for node_id in node_ids}
        for edge in self.edges:
            children[edge.from_].append(edge.to)
        visiting: set[str] = set()
        visited: set[str] = set()
        def visit(node_id: str) -> None:
            if node_id in visiting:
                raise ValueError("因果图必须是有向无环图")
            if node_id in visited:
                return
            visiting.add(node_id)
            for child in children[node_id]:
                visit(child)
            visiting.remove(node_id)
            visited.add(node_id)
        for node_id in node_ids:
            visit(node_id)
        return self


class WorkbenchAnswerOption(WorkbenchBase):
    model_config = ConfigDict(extra="forbid")
    value: str
    label: str


class WorkbenchAnswerField(WorkbenchBase):
    model_config = ConfigDict(extra="forbid")
    id: str
    label: str
    type: Literal["single", "multi", "number", "boolean", "evidence-node"]
    options: list[WorkbenchAnswerOption] = Field(default_factory=list, max_length=100)
    required: bool = True


class WorkbenchFieldRule(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    field_id: str = Field(alias="fieldId")
    correct_values: list[str] = Field(min_length=1, alias="correctValues")
    equivalent_values: list[str] = Field(default_factory=list, alias="equivalentValues")
    partial_values: list[str] = Field(default_factory=list, alias="partialValues")


class WorkbenchAssessmentFeedback(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    correct: str
    partial: str
    incorrect: str
    out_of_scope: str = Field(alias="outOfScope")


class WorkbenchAssessmentRubric(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    version: str
    fields: list[WorkbenchAnswerField] = Field(min_length=1, max_length=50)
    field_rules: list[WorkbenchFieldRule] = Field(min_length=1, max_length=50, alias="fieldRules")
    error_category: Literal["observation", "model-selection", "rule-application", "conclusion"] = Field(alias="errorCategory")
    misconception_id: str = Field(alias="misconceptionId")
    feedback: WorkbenchAssessmentFeedback
    hints: tuple[str, str, str]
    answer_summary: str = Field(alias="answerSummary")

    @model_validator(mode="after")
    def validate_field_rules(self) -> "WorkbenchAssessmentRubric":
        field_ids = {field.id for field in self.fields}
        if any(rule.field_id not in field_ids for rule in self.field_rules):
            raise ValueError("判定规则引用了不存在的结构化字段")
        return self


class WorkbenchStepTiming(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    lecture_ms: int = Field(ge=1000, le=120_000, alias="lectureMs")
    discussion_ms: int = Field(ge=0, le=120_000, alias="discussionMs")
    reveal_ms: int = Field(ge=500, le=120_000, alias="revealMs")


class WorkbenchReasoningStep(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: str
    title: str
    teacher_prompt: str = Field(alias="teacherPrompt")
    student_prompt: str = Field(alias="studentPrompt")
    claim: str
    evidence: str
    reasoning: str
    conclusion: str
    model_actions: list[WorkbenchModelAction] = Field(alias="modelActions", max_length=128)
    reveal_nodes: list[str] = Field(alias="revealNodes")
    pause_point: bool = Field(alias="pausePoint")
    expected_observation: str = Field(alias="expectedObservation")
    misconception_feedback: list[str] = Field(min_length=1, alias="misconceptionFeedback")
    assessment_rubric: WorkbenchAssessmentRubric = Field(alias="assessmentRubric")
    timing: WorkbenchStepTiming


class WorkbenchMisconceptionRule(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: str
    version: str
    trigger: str
    student_explanation: str = Field(alias="studentExplanation")
    teacher_explanation: str = Field(alias="teacherExplanation")
    hints: tuple[str, str, str]
    review_scenario_id: str = Field(alias="reviewScenarioId")
    error_category: Literal["observation", "model-selection", "rule-application", "conclusion"] = Field(alias="errorCategory")


class WorkbenchTransferQuestion(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: str
    prompt: str
    target_scenario_id: str = Field(alias="targetScenarioId")
    target_parameter: str = Field(alias="targetParameter")
    assessment_rubric: WorkbenchAssessmentRubric = Field(alias="assessmentRubric")


class WorkbenchReasoningLesson(WorkbenchBase):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    schema_version: Literal["5.0.0"] = Field(alias="schemaVersion")
    id: str
    version: str
    title: str
    module: Literal["molecular-geometry", "unit-cell", "crystal-packing", "organic-geometry", "structure-property"]
    scenario_id: str = Field(alias="scenarioId")
    renderer_id: Literal["vsepr-3d", "unit-cell-3d", "packing-3d", "organic-3d", "water-property", "ionic-molecular-property"] = Field(alias="rendererId")
    assessment_id: str = Field(alias="assessmentId")
    grade_chapter: str = Field(alias="gradeChapter")
    learning_objectives: list[str] = Field(min_length=1, max_length=100, alias="learningObjectives")
    prerequisites: list[str] = Field(max_length=100)
    misconceptions: list[WorkbenchMisconceptionRule] = Field(min_length=1, max_length=100)
    step_ids: list[str] = Field(min_length=2, max_length=100, alias="stepIds")
    steps: list[WorkbenchReasoningStep] = Field(min_length=2, max_length=100)
    transfer_questions: list[WorkbenchTransferQuestion] = Field(min_length=1, max_length=100, alias="transferQuestions")
    review_status: Literal["reviewed", "pending-review"] = Field(alias="reviewStatus")
    reviewer: str | None
    reviewed_at: str | None = Field(alias="reviewedAt")
    reviewed_version: str | None = Field(alias="reviewedVersion")
    content_origin: Literal["builtin", "teacher-draft"] = Field(alias="contentOrigin")
    source_notes: list[str] = Field(min_length=1, alias="sourceNotes")
    boundary_notes: list[str] = Field(min_length=1, alias="boundaryNotes")
    causal_graph: WorkbenchCausalGraph = Field(alias="causalGraph")

    @model_validator(mode="after")
    def validate_references_and_review(self) -> "WorkbenchReasoningLesson":
        ids = {step.id for step in self.steps}
        if any(step_id not in ids for step_id in self.step_ids):
            raise ValueError("步骤引用不存在")
        node_ids = {node.id for node in self.causal_graph.nodes}
        if any(node_id not in node_ids for step in self.steps for node_id in step.reveal_nodes):
            raise ValueError("揭示节点不存在")
        if self.review_status == "reviewed" and (not self.reviewer or not self.reviewed_at or not self.reviewed_version):
            raise ValueError("已审核课程必须记录真实审核人、时间和审核版本")
        if self.content_origin == "teacher-draft" and self.review_status == "reviewed":
            raise ValueError("本地教师草稿不能直接标记为平台已审核")
        return self


class VseprScenario(BaseModel):
    type: Literal["vsepr"]
    central_atom: str = Field(alias="centralAtom")
    bonding_domains: int = Field(ge=2, le=6, alias="bondingDomains")
    lone_pairs: int = Field(ge=0, le=4, alias="lonePairs")


class UnitCellScenario(BaseModel):
    type: Literal["unit-cell"]
    lattice: Literal["SC", "BCC", "FCC", "CsCl", "NaCl", "diamond"]


class PackingScenario(BaseModel):
    type: Literal["packing"]
    packing: Literal["SC", "BCC", "FCC", "HCP"]


class OrganicGeometryScenario(BaseModel):
    type: Literal["organic-geometry"]
    structure_name: str = Field(alias="structureName")


class StructurePropertyScenario(BaseModel):
    type: Literal["structure-property"]
    graph: WorkbenchCausalGraph


WorkbenchScenario = Annotated[Union[VseprScenario, UnitCellScenario, PackingScenario, OrganicGeometryScenario, StructurePropertyScenario], Field(discriminator="type")]
