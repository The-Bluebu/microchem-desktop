"""Bounded local process. Never accept paths, options or calculated fields from a client."""
import asyncio
import json
import os
import subprocess
import sys
import tempfile
import time
from collections import OrderedDict
from pathlib import Path
from fastapi import Request
from fastapi.responses import Response

lock = asyncio.Lock()
cache = OrderedDict()
pending = {}


async def stop_quantum(request: Request):
    task = request.query_params.get('task')
    if task in pending:
        pending[task].set()
    return {'cancelled':task in pending}


async def quantum(request: Request):
    q = await request.json()
    if (not isinstance(q, dict) or set(q) != {'smiles','charge','spin','level','opt'}
        or type(q['smiles']) is not str or not 0 < len(q['smiles']) <= 90
        or type(q['charge']) is not int or abs(q['charge']) > 2
        or type(q['spin']) is not int or not 1 <= q['spin'] <= 3
        or type(q['opt']) is not bool or q['level'] not in ('quick','standard','fine')):
        return {'problem':'请检查分子、电荷、自旋和方法'}
    root = Path(sys.executable).resolve().parents[1] / 'quantum'
    if not (root/'python.exe').is_file():
        return {'problem':'未安装本机量子化学组件'}
    key = json.dumps(q, sort_keys=True).encode()
    task = request.query_params.get('task','')
    if len(task)!=36 or task in pending or len(pending)>=4:
        return {'problem':'任务重复或队列已满'}
    pending[task] = cancel = asyncio.Event()
    try:
        return await dispatch(request,root,key,cancel)
    finally:
        pending.pop(task,None)


async def dispatch(request,root,key,cancel):
    async with lock:
        if key in cache:
            cache.move_to_end(key)
            return Response(cache[key], media_type='application/json')
        if cancel.is_set() or await request.is_disconnected():
            return {'problem':'已取消'}
        with tempfile.TemporaryFile() as out:
            env = {**os.environ,'OMP_NUM_THREADS':'2','MKL_NUM_THREADS':'2','OPENBLAS_NUM_THREADS':'1'}
            p = subprocess.Popen([root/'python.exe','-I','-B',root/'quantum_worker.py'],
                stdin=subprocess.PIPE,stdout=out,stderr=subprocess.DEVNULL,cwd=root,env=env,
                creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            try:
                p.stdin.write(key)
                p.stdin.close()
                start = time.monotonic()
                while p.poll() is None:
                    if cancel.is_set() or await request.is_disconnected() or time.monotonic()-start > 120:
                        return {'problem':'计算已取消或超时，未采用结果'}
                    await asyncio.sleep(.1)
                if p.returncode or out.tell() > 20000000:
                    return {'problem':'本机组件异常或网格超限'}
                out.seek(0)
                data = out.read()
                try:
                    if 'problem' not in json.loads(data):
                        cache[key] = data
                        while sum(map(len,cache.values())) > 48000000:
                            cache.popitem(last=False)
                except ValueError:
                    return {'problem':'计算输出异常'}
                return Response(data, media_type='application/json')
            finally:
                if p.poll() is None:
                    p.kill()
                    p.wait()
