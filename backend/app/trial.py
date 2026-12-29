"""The only supported teacher-trial production entry; single loopback process."""
from contextlib import asynccontextmanager
import asyncio

from fastapi.middleware.gzip import GZipMiddleware
from . import main
from .process_compute import ComputeGate, ProcessJobManager
from .trial_security import Auth, Settings, TrialMiddleware

settings = Settings.load()
auth = Auth()
gate = ComputeGate(2)
main.trial_settings = settings
main.compute_gate = gate
main.jobs = ProcessJobManager(gate, ttl=settings.result_ttl_seconds, max_results=settings.max_results)


@asynccontextmanager
async def lifespan(_):
    async def cleanup():
        while True:
            await asyncio.sleep(30)
            with auth.lock:
                auth.prune()
            auth.limiter.check([])
            auth.control_limiter.check([])
            with main.jobs.lock:
                main.jobs.cleanup()
    task = asyncio.create_task(cleanup())
    try:
        yield
    finally:
        task.cancel()
        main.jobs.close()


main.app.router.lifespan_context = lifespan
# Pure ASGI wrapper runs before parsers and mounts; CORS cannot bypass this layer.
app = TrialMiddleware(GZipMiddleware(main.app, minimum_size=1024, compresslevel=5), settings, auth)
