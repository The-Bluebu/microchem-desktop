from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from uuid import uuid4

from .chemistry import CancelledError, GenerationTimeoutError, generate_conformers
from .schemas import ConformerJob, ConformerParameters, ValidateRequest


FINAL_STATUSES = {"completed", "failed", "cancelled", "timeout"}


class JobManager:
    def __init__(self, max_workers: int = 2, max_pending: int = 20) -> None:
        self.executor = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="chem-conformer")
        self.jobs: dict[str, ConformerJob] = {}
        self.cancel_events: dict[str, threading.Event] = {}
        self.timers: dict[str, threading.Timer] = {}
        self.lock = threading.Lock()
        self.max_pending = max_pending

    def create(self, canonical_smiles: str, parameters: ConformerParameters, source: ValidateRequest | None = None) -> str:
        job_id = uuid4().hex
        job = ConformerJob(job_id=job_id, status="queued", progress=0, message="任务已进入本机计算队列")
        cancel_event = threading.Event()
        with self.lock:
            active = sum(job.status not in FINAL_STATUSES for job in self.jobs.values())
            if active >= self.max_pending:
                raise RuntimeError("QUEUE_FULL")
            self.jobs[job_id] = job
            self.cancel_events[job_id] = cancel_event
        timer = threading.Timer(parameters.timeout_seconds, self._timeout, args=(job_id,))
        timer.daemon = True
        self.timers[job_id] = timer
        timer.start()
        self.executor.submit(self._run, job_id, canonical_smiles, parameters, cancel_event, source)
        return job_id

    def _timeout(self, job_id: str) -> None:
        with self.lock:
            job = self.jobs.get(job_id)
            if not job or job.status in FINAL_STATUSES:
                return
            self.cancel_events[job_id].set()
            self.jobs[job_id] = job.model_copy(update={
                "status": "timeout", "message": "构象生成超过设定时间，任务已终止", "error_code": "GENERATION_TIMEOUT",
            })

    def _update_progress(self, job_id: str, progress: int, message: str) -> None:
        with self.lock:
            job = self.jobs[job_id]
            if job.status in FINAL_STATUSES:
                return
            self.jobs[job_id] = job.model_copy(update={"status": "running", "progress": progress, "message": message})

    def _run(
        self, job_id: str, canonical_smiles: str, parameters: ConformerParameters,
        cancelled: threading.Event, source: ValidateRequest | None,
    ) -> None:
        self._update_progress(job_id, 5, "开始解析已验证结构")
        try:
            output = generate_conformers(canonical_smiles, parameters, cancelled, lambda p, m: self._update_progress(job_id, p, m), source)
            with self.lock:
                job = self.jobs[job_id]
                if job.status in FINAL_STATUSES:
                    return
                self.jobs[job_id] = job.model_copy(update=output.completed_job_fields())
        except CancelledError:
            self._set_final(job_id, "cancelled", "任务已取消", "JOB_CANCELLED")
        except GenerationTimeoutError:
            self._set_final(job_id, "timeout", "构象生成超过设定时间，任务已终止", "GENERATION_TIMEOUT")
        except ValueError as exc:
            changed = str(exc) == "CONFORMER_INPUT_CHANGED"
            self._set_final(
                job_id, "failed",
                "当前输入与已经验证的结构不一致，请重新验证" if changed else "结构未通过生成前复核，未输出三维模型",
                "CONFORMER_INPUT_CHANGED" if changed else "STRUCTURE_NOT_VALIDATED",
            )
        except RuntimeError as exc:
            code = str(exc)
            messages = {
                "EMBEDDING_FAILED": "ETKDGv3 无法生成合理的初始三维坐标。",
                "NO_FORCE_FIELD_PARAMETERS": "MMFF 与 UFF 均不适用于该结构，已拒绝输出未经优化的模型。",
                "UFF_OPTIMIZATION_FAILED": "UFF 优化失败，已拒绝输出未经校验的模型。",
                "STEREOCHEMISTRY_CHANGED": "生成后分子图的立体标签与输入不一致，已拒绝该结果。",
                "ATOM_MAPPING_FAILED": "无法确认输入原子与三维原子的对应关系，已拒绝该结果。",
                "FORCE_FIELD_RESULT_INVALID": "力场返回无效结果，已拒绝该构象组。",
            }
            self._set_final(
                job_id, "failed", messages.get(code, "三维构象生成失败，未输出模型。"),
                code if code in messages else "COMPUTATION_FAILED",
            )
        finally:
            timer = self.timers.pop(job_id, None)
            if timer:
                timer.cancel()

    def _set_final(self, job_id: str, status: str, message: str, error_code: str) -> None:
        with self.lock:
            job = self.jobs[job_id]
            if job.status in FINAL_STATUSES:
                return
            self.jobs[job_id] = job.model_copy(update={"status": status, "message": message, "error_code": error_code})

    def get(self, job_id: str) -> ConformerJob | None:
        with self.lock:
            job = self.jobs.get(job_id)
            return deepcopy(job) if job else None

    def cancel(self, job_id: str) -> ConformerJob | None:
        with self.lock:
            job = self.jobs.get(job_id)
            if not job:
                return None
            if job.status not in FINAL_STATUSES:
                self.cancel_events[job_id].set()
                job = job.model_copy(update={"status": "cancelled", "message": "任务已取消", "error_code": "JOB_CANCELLED"})
                self.jobs[job_id] = job
            return deepcopy(job)
