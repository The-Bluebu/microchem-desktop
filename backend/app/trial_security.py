"""Bounded, process-local teacher sessions. Never trust forwarded client headers."""
from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import threading
import time
import re
from collections import deque
from dataclasses import dataclass
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import urlsplit

from starlette.responses import JSONResponse, RedirectResponse, HTMLResponse

ROOT = Path(__file__).resolve().parents[2]
PRIVATE = ROOT / "trial" / "private"
COOKIE = "chem_teacher_session"


@dataclass
class Settings:
    public_origin: str = ""
    session_seconds: int = 8 * 3600
    body_bytes: int = 1048576
    external_search: bool = False
    result_ttl_seconds: int = 1800
    max_results: int = 100
    create_per_minute: int = 3
    create_per_hour: int = 10
    global_create_per_minute: int = 10
    writes_per_minute: int = 30
    polls_per_minute: int = 180
    task_polls_per_second: int = 2

    def __post_init__(self):
        if self.public_origin:
            url = urlsplit(self.public_origin)
            if (url.scheme != "https" or not url.hostname or url.username or url.password
                    or url.path or url.query or url.fragment or url.port is not None
                    or not re.fullmatch(r"(?=.{1,253}$)[a-z0-9]+(?:[-.][a-z0-9]+)*", url.hostname)
                    or "." not in url.hostname or self.public_origin != "https://" + url.hostname):
                raise ValueError("public_origin must be an exact HTTPS origin without path")
        if not (60 <= self.session_seconds <= 86400 and 1024 <= self.body_bytes <= 1048576
                and 1 <= self.result_ttl_seconds <= 86400 and 7 <= self.max_results <= 500):
            raise ValueError("trial configuration outside safe range")
        for value in (self.create_per_minute, self.create_per_hour, self.global_create_per_minute,
                      self.writes_per_minute, self.polls_per_minute, self.task_polls_per_second):
            if not isinstance(value, int) or not 1 <= value <= 1000:
                raise ValueError("rate limits outside safe range")

    @property
    def origins(self):
        return {self.public_origin} if self.public_origin else {"http://127.0.0.1:4173", "http://localhost:4173"}

    @property
    def hosts(self):
        return {urlsplit(origin).netloc.lower() for origin in self.origins}

    @classmethod
    def load(cls):
        return cls(**json.loads((ROOT / "trial" / "config.json").read_text(encoding="utf-8")))


def failure(status, code, message, retry=None):
    headers = {"Retry-After": str(max(1, int(retry + 1)))} if retry is not None else {}
    return JSONResponse({"api_version": "2.0", "error": {"code": code, "message": message, "field": None}}, status_code=status, headers=headers)


class Limiter:
    def __init__(self, clock=time.monotonic, capacity=2048):
        self.clock, self.capacity = clock, capacity
        self.entries = {}
        self.lock = threading.Lock()

    def check(self, policies, charge=True):
        """All buckets are checked/charged atomically, including across request threads."""
        now = self.clock()
        with self.lock:
            for key, (period, events) in list(self.entries.items()):
                while events and events[0] <= now - period:
                    events.popleft()
                if not events:
                    del self.entries[key]
            for key, limit, period in policies:
                events = self.entries.get(key, (period, deque()))[1]
                if len(events) >= limit:
                    return events[0] + period - now
            new = sum(key not in self.entries for key, _, _ in policies)
            if len(self.entries) + new > self.capacity:
                return 1
            if not charge:
                return None
            for key, _, period in policies:
                if key not in self.entries:
                    self.entries[key] = (period, deque())
                self.entries[key][1].append(now)
        return None


class Auth:
    def __init__(self, path=PRIVATE / "teachers.json", clock=time.monotonic):
        self.path, self.clock = path, clock
        self.sessions = {}
        self.lock = threading.RLock()
        self.limiter = Limiter(clock)
        self.control_limiter = Limiter(clock, capacity=64)

    def records(self):
        # Fail closed, and reload so revocation invalidates existing sessions immediately.
        try:
            records = json.loads(self.path.read_text(encoding="utf-8"))["teachers"]
            return records if len(records) <= 10 else []
        except (OSError, ValueError, KeyError):
            return []

    def prune(self):
        now = self.clock()
        valid = {(r["id"], r["hash"]) for r in self.records() if r.get("active")}
        for token, (teacher, digest, expires) in list(self.sessions.items()):
            if expires <= now or (teacher, digest) not in valid:
                del self.sessions[token]

    def login(self, code, duration):
        digest = hashlib.sha256(code.encode()).hexdigest()
        with self.lock:
            self.prune()
            teacher = next((r for r in self.records() if r.get("active") and hmac.compare_digest(r["hash"], digest)), None)
            if not teacher:
                return None
            own = [key for key, value in self.sessions.items() if value[0] == teacher["id"]]
            if len(own) >= 4:
                del self.sessions[own[0]]
            if len(self.sessions) >= 40:
                return None
            token = secrets.token_urlsafe(32)
            # Only a hash of the opaque bearer token is kept in memory.
            self.sessions[hashlib.sha256(token.encode()).hexdigest()] = (teacher["id"], digest, self.clock() + duration)
            return token

    def token_key(self, headers):
        try:
            cookie = SimpleCookie()
            cookie.load(headers.get("cookie", ""))
            token = cookie[COOKIE].value if COOKIE in cookie else ""
            return hashlib.sha256(token.encode()).hexdigest()
        except Exception:
            return ""

    def identity(self, headers):
        with self.lock:
            self.prune()
            record = self.sessions.get(self.token_key(headers))
            return record[0] if record else None

    def logout(self, headers):
        with self.lock:
            self.sessions.pop(self.token_key(headers), None)


LOGIN_HTML = """<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>教师试用访问</title>
<style>body{font:17px system-ui;background:#f4f5f0;color:#173f37;margin:8vh auto;padding:24px;max-width:480px}input,button{font:inherit;padding:12px;box-sizing:border-box;width:100%;margin:12px 0}button{background:#173f37;color:white;border:0;border-radius:8px}p{line-height:1.6}</style>
<h1>微观化学演示台</h1><p>教师小范围试用，请输入提供者单独发给你的访问码。</p>
<form id="login"><label for="code">教师访问码</label><input id="code" type="password" maxlength="128" autocomplete="off" required><button>进入演示台</button></form><p id="message" role="alert"></p>
<p>请勿转发访问码。服务暂不可用时，请稍后重试或联系提供者。下载、导出或离线缓存的资料无法远程收回。</p><script src="/trial-login.js"></script></html>"""


class TrialMiddleware:
    def __init__(self, app, settings, auth):
        self.app, self.settings, self.auth = app, settings, auth

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        from starlette.datastructures import Headers
        headers = Headers(scope=scope)
        path, method = scope["path"], scope["method"]

        async def secure_send(message):
            if message["type"] == "http.response.start":
                values = [(k, v) for k, v in message.get("headers", []) if k.lower() not in {b"cache-control"}]
                values += [(b"cache-control", b"no-store"), (b"x-content-type-options", b"nosniff"),
                           (b"referrer-policy", b"no-referrer"), (b"x-frame-options", b"SAMEORIGIN"),
                           (b"permissions-policy", b"camera=(), microphone=(), geolocation=()")]
                if self.settings.public_origin:
                    values.append((b"strict-transport-security", b"max-age=86400"))
                if path == "/api/trial/session" and message["status"] == 200:
                    values.append((b"x-chem-trial", b"1"))
                message["headers"] = values
            await send(message)

        async def reply(response):
            await response(scope, receive, secure_send)

        # Exact Host, no implicit localhost exception in public mode, no proxy headers.
        if len(headers.getlist("host")) != 1 or headers.get("host", "").lower() not in self.settings.hosts:
            return await reply(failure(400, "INVALID_HOST", "访问地址不在允许范围内。"))
        if method not in {"GET", "HEAD", "POST", "DELETE"}:
            return await reply(failure(405, "METHOD_NOT_ALLOWED", "该请求方法不受支持。"))
        if method not in {"GET", "HEAD"}:
            if headers.get("origin") not in self.settings.origins or headers.get("x-chem-csrf") != "1":
                return await reply(failure(403, "ORIGIN_REJECTED", "请求来源验证失败；请从本站重新操作。"))
            if method == "POST" and headers.get("content-type", "").split(";")[0] != "application/json":
                return await reply(failure(415, "JSON_REQUIRED", "请使用 JSON 请求。"))
        if path in {"/docs", "/redoc", "/openapi.json"}:
            return await reply(failure(404, "NOT_FOUND", "此入口未开放。"))
        trial_methods = {"/api/trial/login": {"POST"}, "/api/trial/logout": {"POST"}, "/api/trial/session": {"GET", "HEAD"}}
        if path in trial_methods and method not in trial_methods[path]:
            return await reply(failure(405, "METHOD_NOT_ALLOWED", "该会话操作不支持此请求方法。"))
        if path == "/teacher-login" and method in {"GET", "HEAD"}:
            return await reply(HTMLResponse(LOGIN_HTML))
        public = path in {"/trial-login.js", "/sw.js"} and method in {"GET", "HEAD"}
        teacher = self.auth.identity(headers)
        if not teacher and not public and path not in {"/api/trial/login", "/api/trial/logout"}:
            if path.startswith("/api/"):
                return await reply(failure(401, "SESSION_REQUIRED", "教师会话已失效，请重新验证访问码；当前输入可保留。"))
            return await reply(RedirectResponse("/teacher-login", status_code=303))

        policies = []
        if path == "/api/trial/login":
            policies = [("login-attempt-global", 60, 60)]
        elif path.startswith("/api/") and teacher:
            if method == "DELETE" or path == "/api/trial/logout":
                policies = [(f"cancel:{teacher}", 60, 60)]
            elif path.startswith("/api/chem/jobs/"):
                policies = [(f"poll:{teacher}", self.settings.polls_per_minute, 60), (f"job:{teacher}:{path[-100:]}", self.settings.task_polls_per_second, 1)]
            elif path == "/api/chem/conformers" and method == "POST":
                policies = [(f"create-min:{teacher}", self.settings.create_per_minute, 60), (f"create-hour:{teacher}", self.settings.create_per_hour, 3600), ("create-global", self.settings.global_create_per_minute, 60)]
            elif method == "POST":
                policies = [(f"write:{teacher}", self.settings.writes_per_minute, 60)]
            else:
                policies = [(f"read:{teacher}", 180, 60)]
        limiter = self.auth.control_limiter if method == "DELETE" or path == "/api/trial/logout" else self.auth.limiter
        retry = limiter.check(policies)
        if retry is not None:
            return await reply(failure(429, "RATE_LIMITED", "请求较频繁，请稍后重试。", retry))

        # Count actual received bytes, including bodies with missing/false Content-Length.
        body = bytearray()
        while True:
            part = await receive()
            if part["type"] == "http.disconnect":
                return
            body.extend(part.get("body", b""))
            if len(body) > self.settings.body_bytes:
                return await reply(failure(413, "BODY_TOO_LARGE", "请求超过 1 MiB 上限，请缩小内容。"))
            if not part.get("more_body"):
                break
        if path == "/api/trial/login":
            retry = self.auth.limiter.check([("login-failure-budget", 25, 300)], charge=False)
            if retry is None:
                retry = self.auth.limiter.check([("login-short-backoff", 5, 5)], charge=False)
            if retry is not None:
                return await reply(failure(429, "LOGIN_BACKOFF", "登录尝试过多，请稍后重试。", retry))
            try:
                data = json.loads(body)
                code = data.get("code", "")
                if not isinstance(code, str) or not (1 <= len(code) <= 128):
                    raise ValueError()
            except (ValueError, AttributeError, RecursionError):
                return await reply(failure(400, "INVALID_LOGIN", "访问码格式不正确。"))
            token = self.auth.login(code, self.settings.session_seconds)
            if not token:
                self.auth.limiter.check([("login-failure-budget", 25, 300)])
                # Source is unverifiable behind the tunnel. Use global budgets, never XFF.
                retry = self.auth.limiter.check([("login-short-backoff", 5, 5)])
                return await reply(failure(401 if retry is None else 429, "INVALID_CODE", "访问码错误或已撤销，请稍后重试。", retry))
            response = JSONResponse({"ok": True})
            response.set_cookie(COOKIE, token, max_age=self.settings.session_seconds, httponly=True,
                                secure=bool(self.settings.public_origin), samesite="strict", path="/")
            return await reply(response)
        if path == "/api/trial/logout":
            self.auth.logout(headers)
            response = JSONResponse({"ok": True})
            response.delete_cookie(COOKIE, httponly=True, secure=bool(self.settings.public_origin), samesite="strict", path="/")
            return await reply(response)
        if path == "/api/trial/session":
            return await reply(JSONResponse({"authenticated": True, "offline_boundary": "已缓存和导出资料无法远程收回"}))
        scope.setdefault("state", {})["teacher_id"] = teacher
        used = False

        async def bounded_receive():
            nonlocal used
            if not used:
                used = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()
        await self.app(scope, bounded_receive, secure_send)
