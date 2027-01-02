"""Killable RDKit isolation; a slot is released only after the child is reaped."""
from __future__ import annotations

import multiprocessing as mp
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from uuid import uuid4

from .schemas import ConformerJob, ConformerParameters, ValidateRequest, StructureEditRequest

FINAL = {"completed", "failed", "cancelled", "timeout"}


def compute_child(connection, operation, arguments):
    try:
        from rdkit import RDLogger
        RDLogger.DisableLog("rdApp.*")
        from .chemistry import generate_conformers, validate_structure, edit_structure, SubstanceSearch
        from .student_validation import validate_student_graph
        if operation == "conformer":
            smiles, params, source = arguments
            output = generate_conformers(smiles, ConformerParameters(**params), threading.Event(),
                                        lambda p, m: connection.send(("progress", (p, m))),
                                        ValidateRequest.model_validate(source) if source is not None else None)
        elif operation == "organic":
            from .organic import run
            output = run(*arguments)
        elif operation == "validate":
            output = validate_structure(*arguments)
        elif operation == "edit":
            output = edit_structure(StructureEditRequest.model_validate(arguments[0]))
        elif operation == "student":
            output = validate_student_graph(*arguments)
        elif operation == "search":
            output = SubstanceSearch().search(*arguments)
        elif operation == "test-sleep":
            time.sleep(arguments[0])
            output = None
        else:
            raise ValueError("UNKNOWN_OPERATION")
        connection.send(("result", output))
    except BaseException as exc:
        # Do not transmit exception strings, user structures, or filesystem paths.
        from .chemistry import GenerationTimeoutError, CancelledError
        code = "COMPUTATION_FAILED"
        if isinstance(exc, GenerationTimeoutError):
            code = "GENERATION_TIMEOUT"
        elif isinstance(exc, CancelledError):
            code = "JOB_CANCELLED"
        elif isinstance(exc, ValueError) and str(exc) == "CONFORMER_INPUT_CHANGED":
            code = "CONFORMER_INPUT_CHANGED"
        connection.send(("error", code))
    finally:
        connection.close()


class ComputeGate:
    def __init__(self, maximum=2):
        self.slots = threading.BoundedSemaphore(maximum)
        self.lock = threading.Lock()
        self.active = 0
        self.children = set()

    def run(self, operation, arguments, timeout=20, cancelled=None, progress=None, wait=False):
        cancelled = cancelled or threading.Event()
        started = time.monotonic()
        while not self.slots.acquire(blocking=False):
            if not wait:
                raise RuntimeError("COMPUTE_BUSY")
            if cancelled.wait(0.02):
                raise RuntimeError("JOB_CANCELLED")
            if time.monotonic() - started > 120:
                raise RuntimeError("GENERATION_TIMEOUT")
        process = parent = child = None
        try:
            if cancelled.is_set():
                raise RuntimeError("JOB_CANCELLED")
            context = mp.get_context("spawn")
            parent, child = context.Pipe(duplex=False)
            process = context.Process(target=compute_child, args=(child, operation, arguments), daemon=True)
            process.start()
            child.close()
            with self.lock:
                self.active += 1
                self.children.add(process)
            if progress:
                progress(5, "计算子进程已启动")
            deadline = time.monotonic() + timeout
            while True:
                if cancelled.is_set():
                    raise RuntimeError("JOB_CANCELLED")
                if time.monotonic() >= deadline:
                    raise RuntimeError("GENERATION_TIMEOUT")
                if parent.poll(0.02):
                    try:
                        kind, value = parent.recv()
                    except EOFError:
                        raise RuntimeError("COMPUTATION_FAILED") from None
                    if kind == "progress":
                        if progress:
                            progress(*value)
                    elif kind == "error":
                        raise RuntimeError(value)
                    else:
                        return value
                if not process.is_alive() and not parent.poll():
                    raise RuntimeError("COMPUTATION_FAILED")
        finally:
            if process is not None and process.pid is not None:
                if process.is_alive():
                    process.terminate()
                process.join(timeout=2)
                if process.is_alive():
                    process.kill()
                    process.join()  # Never free a slot while the child remains alive.
                with self.lock:
                    self.children.discard(process)
                    self.active -= 1
                process.close()
            if parent:
                parent.close()
            if child:
                child.close()
            self.slots.release()


class ProcessJobManager:
    def __init__(self, gate, max_workers=2, max_waiting=5, ttl=1800, max_results=100, clock=time.monotonic):
        self.gate = gate
        self.executor = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="chem-supervisor")
        self.lock = threading.RLock()
        self.jobs, self.owners, self.events, self.finished = {}, {}, {}, {}
        self.max_active = max_workers + max_waiting
        self.max_waiting = max_waiting
        self.ttl, self.max_results, self.clock = ttl, max_results, clock
        self.closed = False

    def cleanup(self):
        now = self.clock()
        for key, ended in list(self.finished.items()):
            if now - ended >= self.ttl:
                self._remove(key)
        while len(self.jobs) > self.max_results and self.finished:
            self._remove(next(iter(self.finished)))

    def _remove(self, key):
        self.jobs.pop(key, None)
        self.owners.pop(key, None)
        self.events.pop(key, None)
        self.finished.pop(key, None)

    def create(self, smiles, parameters, owner="local", source=None):
        with self.lock:
            self.cleanup()
            active = [key for key, job in self.jobs.items() if job.status not in FINAL]
            queued = sum(self.jobs[key].status == "queued" for key in active)
            if len(self.jobs) >= self.max_results and self.finished:
                self._remove(next(iter(self.finished)))
            if queued >= self.max_waiting:
                raise RuntimeError("QUEUE_FULL")
            if self.closed or len(active) >= self.max_active or len(self.jobs) >= self.max_results:
                raise RuntimeError("QUEUE_FULL")
            if sum(self.owners[key] == owner for key in active) >= 2:
                raise RuntimeError("TEACHER_ACTIVE_LIMIT")
            key = uuid4().hex
            self.jobs[key] = ConformerJob(job_id=key, status="queued", progress=0, message="任务已进入计算队列")
            self.owners[key] = owner
            self.events[key] = threading.Event()
            self.executor.submit(self._run, key, smiles, parameters, source)
            return key

    def _progress(self, key, progress, message):
        with self.lock:
            self.jobs[key] = self.jobs[key].model_copy(update={"status": "running", "progress": progress, "message": message})

    def _run(self, key, smiles, parameters, source):
        updates = None
        try:
            source_data = source.model_dump() if source is not None else None
            output = self.gate.run("conformer", (smiles, parameters.model_dump(), source_data), parameters.timeout_seconds,
                                   self.events[key], lambda p, m: self._progress(key, p, m), wait=True)
            updates = output.completed_job_fields()
        except Exception as exc:
            code = str(exc) if isinstance(exc, RuntimeError) else "COMPUTATION_FAILED"
            status = "cancelled" if code == "JOB_CANCELLED" else "timeout" if code == "GENERATION_TIMEOUT" else "failed"
            messages = {
                "JOB_CANCELLED": "任务已取消，计算进程已回收",
                "GENERATION_TIMEOUT": "计算超时，计算进程已回收",
                "CONFORMER_INPUT_CHANGED": "当前输入与已经验证的结构不一致，请重新验证",
            }
            updates = {"status": status, "error_code": code,
                       "message": messages.get(code, "构象生成失败，未输出未经校验的模型")}
        finally:
            # gate.run has reaped the process before any terminal status is published.
            with self.lock:
                if self.events[key].is_set():
                    updates = {"status": "cancelled", "error_code": "JOB_CANCELLED", "message": "任务已取消，计算进程已回收"}
                self.jobs[key] = self.jobs[key].model_copy(update=updates)
                self.finished[key] = self.clock()
                self.events.pop(key, None)

    def get(self, key, owner="local"):
        with self.lock:
            self.cleanup()
            return deepcopy(self.jobs.get(key)) if self.owners.get(key) == owner else None

    def cancel(self, key, owner="local"):
        with self.lock:
            if self.owners.get(key) != owner:
                return None
            if key in self.events:
                self.events[key].set()
                self.jobs[key] = self.jobs[key].model_copy(update={"message": "取消已请求，正在回收计算进程"})
            return deepcopy(self.jobs[key])

    def close(self):
        with self.lock:
            self.closed = True
            for event in self.events.values():
                event.set()
        self.executor.shutdown(wait=True, cancel_futures=False)
