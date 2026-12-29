"""Local-feedback-only extension. Never imported by the running teacher entry.

Existing app/schemas.py stays byte-for-byte intact because teacher compute children
use spawn and may read it again. These types validate the new local scene contract.
"""
from typing import Annotated, Literal, Union
from math import isclose
from pydantic import BaseModel, ConfigDict, Field, model_validator
from app.schemas import WorkbenchReasoningLesson

Id = Annotated[str, Field(min_length=1, max_length=120, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9:_-]*$")]
Finite = Annotated[float, Field(allow_inf_nan=False)]
Vector = tuple[Finite, Finite, Finite]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class SceneMeta(Strict):
    schemaVersion: Literal["5.0.0"]
    id: Id
    title: str
    version: str
    rendererId: str
    courseStatus: Literal["complete-course", "exploration-only", "pending-review", "out-of-scope"]
    lessonId: Id | None
    assessmentId: Id | None
    sourceNotes: list[str] = Field(min_length=1)
    boundaryNotes: list[str] = Field(min_length=1)
    reviewStatus: Literal["reviewed", "pending-review"]


class Atom(Strict):
    id: Id
    element: Literal["C", "H"]
    position: Vector
    role: Literal["ring", "backbone", "hydrogen", "methyl-carbon", "methyl-hydrogen"]


class Bond(Strict):
    id: Id
    from_: Id = Field(alias="from")
    to: Id
    order: Literal[1, 2, 3]
    aromatic: bool
    rotatable: bool


class StereoPoint(Strict):
    id: Id
    position: Vector


class OrganicStructure(Strict):
    version: Literal["feedback-1"]
    atomData: list[Atom] = Field(min_length=2)
    bondData: list[Bond] = Field(min_length=1)
    planarGroups: list[list[Id]]
    collinearGroups: list[list[Id]]
    coordinateSource: str = Field(min_length=1)
    teachingNote: str = Field(min_length=1)
    stereoAlternative: list[StereoPoint] | None = None

    @model_validator(mode="after")
    def graph_integrity(self):
        ids = {a.id for a in self.atomData}
        if len(ids) != len(self.atomData) or len({b.id for b in self.bondData}) != len(self.bondData):
            raise ValueError("duplicate stable ID")
        pairs = set()
        for b in self.bondData:
            pair = tuple(sorted((b.from_, b.to)))
            if b.from_ not in ids or b.to not in ids or b.from_ == b.to or pair in pairs:
                raise ValueError("invalid bond endpoints or duplicate edge")
            pairs.add(pair)
            if b.rotatable and (b.aromatic or b.order != 1):
                raise ValueError("multiple/aromatic bonds cannot freely rotate")
        for g in self.planarGroups + self.collinearGroups:
            if len(g) < 3 or not set(g).issubset(ids):
                raise ValueError("invalid geometric constraint scope")
        if self.stereoAlternative and ({p.id for p in self.stereoAlternative} != ids or len(self.stereoAlternative) != len(ids)):
            raise ValueError("stereo coordinates must cover the same atom set")
        return self


class OrganicScene(SceneMeta):
    type: Literal["organic-geometry"]
    rendererId: Literal["organic-3d"]
    formula: str
    structureName: str
    atoms: list[Id]
    bonds: list[Id]
    guaranteedPlanar: list[Id]
    guaranteedCollinear: list[Id]
    rotatableBonds: list[Id]
    lockedBonds: list[Id]
    ruleResult: Literal["guaranteed", "current-only", "not-guaranteed", "unknown"]
    structureRef: str
    structure: OrganicStructure

    @model_validator(mode="after")
    def same_ids(self):
        if self.atoms != [a.id for a in self.structure.atomData] or self.bonds != [b.id for b in self.structure.bondData]:
            raise ValueError("selection lists must come from structure")
        if self.rotatableBonds != [b.id for b in self.structure.bondData if b.rotatable]:
            raise ValueError("rotatable bond list disagrees with graph")
        if not set(self.lockedBonds).issubset(self.bonds) or not set(self.guaranteedPlanar + self.guaranteedCollinear).issubset(self.atoms):
            raise ValueError("invalid rule references")
        return self


Position = Literal["corner", "edge", "face", "body", "internal"]


class Particle(Strict):
    id: Id
    element: str
    fractional: Vector
    position: Position
    sharedBy: int = Field(ge=1, le=8)
    contribution: float = Field(gt=0, le=1)


class SiteGroup(Strict):
    id: Id
    element: str
    position: Position
    displayed: int = Field(ge=0)
    sharedBy: int = Field(ge=1, le=8)


class BasisSite(Strict):
    id: Id
    element: str
    fractional: Vector


class CellScene(SceneMeta):
    type: Literal["unit-cell"]
    rendererId: Literal["unit-cell-3d"]
    lattice: Literal["SC", "BCC", "FCC", "CsCl", "NaCl", "diamond", "CaF2", "ZnS"]
    formula: str
    coordinationNumbers: dict[str, Annotated[int, Field(ge=1, le=16)]]
    sites: list[SiteGroup] = Field(min_length=1)
    particles: list[Particle] = Field(min_length=1)
    periodicBasis: list[BasisSite] = Field(min_length=1)
    latticeParameters: str
    modelKind: Literal["deterministic-teaching", "database-coordinate"]
    structureSourceVersion: str

    @model_validator(mode="after")
    def count_consistency(self):
        for p in self.particles:
            if not isclose(p.contribution, 1 / p.sharedBy, abs_tol=1e-9):
                raise ValueError("particle contribution must be 1/sharedBy")
        for g in self.sites:
            if g.displayed != sum(p.element == g.element and p.position == g.position for p in self.particles):
                raise ValueError("site table differs from rendered particles")
        return self


FeedbackScene = Annotated[Union[OrganicScene, CellScene], Field(discriminator="type")]


class SceneLessonRequest(Strict):
    scenario: FeedbackScene
    lesson: WorkbenchReasoningLesson

    @model_validator(mode="after")
    def scene_binding(self):
        scene, lesson = self.scenario, self.lesson
        if lesson.scenario_id != scene.id or lesson.renderer_id != scene.rendererId or lesson.assessment_id != scene.assessmentId:
            raise ValueError("scene/lesson/renderer/assessment binding mismatch")
        if isinstance(scene, OrganicScene):
            for step in lesson.steps:
                for action in step.model_actions:
                    if action.type == "rotateBond" and action.degrees and action.bond_id not in scene.rotatableBonds:
                        raise ValueError("lesson attempts a forbidden rotation")
        return self
