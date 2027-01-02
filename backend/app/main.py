from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pathlib import Path
from rdkit import rdBase
import os

from .chemistry import SubstanceSearch, edit_structure, validate_structure
from .jobs import JobManager
from .student_validation import validate_student_graph
from .schemas import (
    API_VERSION,
    ApiError,
    ApiErrorDetail,
    ConformerJob,
    ConformerJobAccepted,
    ConformerRequest,
    SearchRequest,
    SearchResponse,
    StructureFormat,
    ValidateRequest,
    ValidateResponse,
    StudentValidateRequest,
    StudentValidateResponse,
    StructureEditRequest,
    StructureEditResponse,
    WorkbenchReasoningLesson,
)


app = FastAPI(
    title="微观化学演示台 Chemistry API",
    version=API_VERSION,
    description="RDKit 驱动的结构检查、本地词典检索与合理三维构象生成服务。",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:4173", "http://localhost:4173"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)
jobs = JobManager(max_workers=2)
search_service = SubstanceSearch()
trial_settings = None
compute_gate = None


def guarded_compute(operation, arguments):
    try:
        return compute_gate.run(operation, arguments, timeout=20)
    except RuntimeError as exc:
        if str(exc) == "COMPUTE_BUSY":
            response = error_response(429, "COMPUTE_BUSY", "计算名额正在使用，请稍后重试。")
            response.headers["Retry-After"] = "2"
            return response
        return error_response(503, "COMPUTATION_UNAVAILABLE", "计算暂不可用或已超时，请稍后重试。")


def error_response(status: int, code: str, message: str, field: str | None = None) -> JSONResponse:
    payload = ApiError(error=ApiErrorDetail(code=code, message=message, field=field))
    return JSONResponse(status_code=status, content=payload.model_dump())


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    issue = exc.errors()[0] if exc.errors() else {}
    location = ".".join(str(item) for item in issue.get("loc", [])[1:]) or None
    message = "请求字段不符合接口 Schema。"
    if issue.get("type") == "string_too_long":
        message = "输入超过允许大小（结构内容上限 200 KB）。"
    return error_response(422, "SCHEMA_VALIDATION_FAILED", message, location)


@app.exception_handler(Exception)
async def unexpected_exception_handler(_: Request, __: Exception) -> JSONResponse:
    # 不把堆栈、服务器路径、环境变量或完整用户内容发送到前端。
    return error_response(500, "INTERNAL_ERROR", "服务暂时无法完成请求；未生成任何未经校验的结构。")


@app.get("/api/chem/health")
def health() -> dict[str, str]:
    return {"status": "ok", "api_version": API_VERSION, "engine": f"RDKit {rdBase.rdkitVersion}"}


from .process_compute import ComputeGate
from .quantum_api import quantum, stop_quantum
app.post('/api/chem/quantum/stop')(stop_quantum)
app.post('/api/chem/quantum')(quantum)
organic_gate = ComputeGate(2)

@app.post("/api/chem/organic")
def organic(request: dict):
    from .organic import RULES
    constraints = request.get("constraints", {})
    if (set(request) - {"mode","text","constraints","index","hit","frames"} or
            request.get("mode") not in ("formula","structure","rxn","addition","catalog") or
            not isinstance(request.get("text"),str) or not 1 <= len(request["text"]) <= 24000 or
            not isinstance(constraints,dict) or any(k not in RULES or type(v)!=int or not 0<=v<=32 for k,v in constraints.items()) or
            type(request.get("frames"))!=bool or any(type(request.get(k))!=int or not -1<=request[k]<=128 for k in ("hit","index"))):
        return {"problem":"有机推断参数超出支持范围"}
    try:
        import sys
        if not compute_gate and getattr(sys,'frozen',False):
            import subprocess,json
            if not organic_gate.slots.acquire(blocking=False):
                raise RuntimeError('COMPUTE_BUSY')
            try:
                child=subprocess.run([sys.executable,'--organic-worker'],input=json.dumps(request).encode(),
                    stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=14,check=True,
                    creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                return json.loads(child.stdout)
            except (ValueError,OSError,subprocess.SubprocessError):
                raise RuntimeError('GENERATION_TIMEOUT') from None
            finally:
                organic_gate.slots.release()
        return (compute_gate or organic_gate).run("organic",(request,),timeout=14)
    except RuntimeError as exc:
        return {"problem":"计算繁忙，请稍后再试" if str(exc)=="COMPUTE_BUSY" else "计算超时或结构无法处理，请缩小范围"}


@app.post("/api/chem/validate", response_model=ValidateResponse)
def validate(request: ValidateRequest) -> ValidateResponse | JSONResponse:
    if compute_gate:
        return guarded_compute("validate", (request.structure, request.format))
    return validate_structure(request.structure, request.format)


@app.post("/api/chem/depiction")
def depict_snapshot(request: ValidateRequest):
    """Draw a local copy. No coordinates are written back to the project."""
    if compute_gate or request.format != StructureFormat.SDF:
        return JSONResponse(status_code=422, content={"error": {"message": "需要单条本机 SDF 快照。"}})
    from base64 import b64encode
    from rdkit import Chem
    from rdkit.Chem import rdDepictor
    from rdkit.Chem.Draw import rdMolDraw2D

    checked = validate_structure(request.structure, request.format)
    if not checked.valid or not checked.normalized or any(d.code == "SDF_FIRST_RECORD_ONLY" for d in checked.diagnostics):
        return JSONResponse(status_code=422, content={"error": {"message": "结构快照未通过本机检查。"}})
    mol = Chem.MolFromSmiles(checked.normalized.canonical_smiles)
    if mol is None or mol.GetNumAtoms() > 150:
        return JSONResponse(status_code=422, content={"error": {"message": "结构超出绘图范围。"}})
    rdDepictor.Compute2DCoords(mol)
    drawer = rdMolDraw2D.MolDraw2DCairo(800, 560)
    drawer.DrawMolecule(mol)
    drawer.FinishDrawing()
    return {"png": b64encode(drawer.GetDrawingText()).decode("ascii")}


@app.post("/api/chem/edit", response_model=StructureEditResponse)
def edit(request: StructureEditRequest) -> StructureEditResponse | JSONResponse:
    """Apply bounded atom/bond edits and return an RDKit revalidated structure."""
    if compute_gate:
        return guarded_compute("edit", (request.model_dump(),))
    return edit_structure(request)


@app.post("/api/chem/conformers", response_model=ConformerJobAccepted, status_code=202)
def conformers(request: ConformerRequest, http: Request) -> ConformerJobAccepted | JSONResponse:
    if trial_settings and (request.parameters.count > 3 or request.parameters.max_iterations > 300 or request.parameters.timeout_seconds > 20):
        return error_response(422, "TRIAL_PARAMETER_LIMIT", "教师试用上限为 3 个构象、300 次迭代和 20 秒。")
    try:
        if trial_settings:
            # Child revalidates before generating; admission must not steal a compute
            # slot from queued jobs, or a full pair of workers would prevent queuing.
            job_id = jobs.create(request.canonical_smiles, request.parameters, http.state.teacher_id, request.input)
        else:
            checked = validate_structure(request.canonical_smiles, StructureFormat.SMILES)
            if not checked.valid or checked.normalized is None:
                return error_response(422, "STRUCTURE_NOT_VALIDATED", "只能为已通过结构检查且在支持范围内的结构生成构象。")
            job_id = jobs.create(request.canonical_smiles, request.parameters, request.input)
    except RuntimeError as exc:
        if str(exc) in {"QUEUE_FULL", "TEACHER_ACTIVE_LIMIT"}:
            response = error_response(429, "JOB_QUEUE_FULL", "计算队列或教师活动任务名额已满，请稍后重试。")
            response.headers["Retry-After"] = "2"
            return response
        raise
    return ConformerJobAccepted(job_id=job_id)


@app.get("/api/chem/jobs/{job_id}", response_model=ConformerJob)
def get_job(job_id: str, http: Request) -> ConformerJob | JSONResponse:
    job = jobs.get(job_id, http.state.teacher_id) if trial_settings else jobs.get(job_id)
    return job if job else error_response(404, "JOB_NOT_FOUND", "任务已过期、服务已重启或任务不属于此会话；请保留输入并重新提交。")


@app.delete("/api/chem/jobs/{job_id}", response_model=ConformerJob)
def cancel_job(job_id: str, http: Request) -> ConformerJob | JSONResponse:
    job = jobs.cancel(job_id, http.state.teacher_id) if trial_settings else jobs.cancel(job_id)
    return job if job else error_response(404, "JOB_NOT_FOUND", "没有找到该构象任务。")


@app.post("/api/chem/search", response_model=SearchResponse)
def search(request: SearchRequest) -> SearchResponse | JSONResponse:
    if trial_settings and request.include_external and not trial_settings.external_search:
        return error_response(403, "EXTERNAL_SEARCH_DISABLED", "教师试用默认关闭外部检索；可继续使用本地资料库。")
    if compute_gate:
        return guarded_compute("search", (request.query, request.include_external, request.limit))
    return search_service.search(request.query, request.include_external, request.limit)


@app.post("/api/student/validate", response_model=StudentValidateResponse, response_model_by_alias=True)
def student_validate(request: StudentValidateRequest) -> StudentValidateResponse | JSONResponse:
    """Authoritative submission-time check. Real-time feedback stays local and responsive."""
    return guarded_compute("student", (request,)) if compute_gate else validate_student_graph(request)


@app.post("/api/workbench/lessons/validate", response_model=WorkbenchReasoningLesson, response_model_by_alias=True)
def validate_reasoning_lesson(request: WorkbenchReasoningLesson) -> WorkbenchReasoningLesson:
    """Validate a versioned reasoning lesson without executing arbitrary content."""
    return request


# Production: after `npm run build`, the same process serves the static app and
# versioned API from one origin. In development Vite remains the frontend server.
frontend_dist = Path(os.environ.get("CHEM_FRONTEND_DIST", str(Path(__file__).resolve().parents[2] / "dist")))
if frontend_dist.is_dir():
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")
