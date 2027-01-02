"""Frozen local service; no teacher-trial credentials or public listener."""
from __future__ import annotations
import hmac
import json
import multiprocessing
import os
import socket
import sys
import threading
import uvicorn
from fastapi.responses import JSONResponse

def main():
    token = os.environ.pop("CHEM_DESKTOP_TOKEN", "")
    if len(token) != 64 or not os.environ.get("CHEM_FRONTEND_DIST"):
        raise RuntimeError("Desktop launcher configuration missing")
    from app.main import app
    from rdkit import rdBase
    rdBase.DisableLog("rdApp.error")
    rdBase.DisableLog("rdApp.warning")

    @app.middleware("http")
    async def private_service(request, call_next):
        if not hmac.compare_digest(request.headers.get("x-chem-desktop", ""), token):
            return JSONResponse({"error": "PRIVATE_DESKTOP_SERVICE"}, status_code=403)
        if request.headers.get("host", "") != address:
            return JSONResponse({"error": "INVALID_HOST"}, status_code=403)
        if request.url.path == "/api/chem/search" and request.method == "POST":
            payload = await request.json()
            if isinstance(payload, dict) and payload.get("include_external"):
                return JSONResponse({"error": {"code": "EXTERNAL_SEARCH_DISABLED", "message": "桌面版仅使用随包本地资料库，外部检索未启用。"}}, status_code=403)
        return await call_next(request)

    def parent_lifetime():
        sys.stdin.buffer.read()
        os._exit(0)
    threading.Thread(target=parent_lifetime, daemon=True).start()
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", 0))
    address = f"127.0.0.1:{listener.getsockname()[1]}"
    print(json.dumps({"desktop_ready": True, "port": listener.getsockname()[1], "pid": os.getpid()}), flush=True)
    uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", log_level="warning", access_log=False, loop="asyncio", ws="none")).run(sockets=[listener])

if __name__ == "__main__":
    if sys.argv[1:] == ['--organic-worker']:
        from app.organic import run
        from rdkit import rdBase
        rdBase.DisableLog('rdApp.*')
        payload=json.loads(sys.stdin.buffer.read(160000))
        sys.stdout.buffer.write(json.dumps(run(payload)).encode())
        sys.exit(0)
    multiprocessing.freeze_support()
    main()
