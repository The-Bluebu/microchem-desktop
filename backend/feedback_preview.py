"""Loopback feedback API. No trial imports, settings, files or static dist mounts."""
from contextlib import asynccontextmanager
from fastapi import FastAPI, Response
from app import main
from app.schemas import WorkbenchReasoningLesson
from feedback_contract import FeedbackScene, SceneLessonRequest


@asynccontextmanager
async def lifespan(_):
    yield
    # This module is a separate process and owns only its own in-memory jobs.
    main.jobs.executor.shutdown(wait=False, cancel_futures=True)


app = FastAPI(title="Local feedback preview API", lifespan=lifespan)
app.exception_handlers.update(main.app.exception_handlers)
app.router.routes.extend(route for route in main.app.router.routes if getattr(route, "path", "").startswith(("/api/chem/", "/api/student/")))


@app.get("/api/trial/session", status_code=204)
def not_a_trial_session():
    # Non-trial probe only; no auth, cookies, credentials or X-Chem-Trial header.
    return Response(status_code=204)


@app.post("/api/workbench/lessons/validate", response_model=WorkbenchReasoningLesson, response_model_by_alias=True)
def lesson_validate(request: WorkbenchReasoningLesson):
    return request


@app.post("/api/workbench/scenarios/validate")
def scene_validate(request: FeedbackScene):
    payload = request.model_dump(by_alias=True)
    if payload.get("structure", {}).get("stereoAlternative", "present") is None:
        payload["structure"].pop("stereoAlternative")
    return payload


@app.post("/api/workbench/scene-lessons/validate")
def scene_lesson_validate(request: SceneLessonRequest):
    return request.model_dump(by_alias=True, exclude_none=True)
