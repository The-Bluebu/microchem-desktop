from pathlib import Path
from PyInstaller.utils.hooks import collect_all, copy_metadata
import sys
root = Path(SPECPATH).parent
rd_data, rd_bins, rd_hidden = collect_all('rdkit')
runtime_notices = [(str(Path(sys.base_prefix) / 'LICENSE.txt'), 'licenses/python')]
for distribution in ['fastapi', 'starlette', 'uvicorn', 'httpx', 'httpcore', 'anyio', 'idna', 'certifi', 'h11', 'pydantic', 'pydantic-core', 'typing_extensions', 'annotated-types', 'typing-inspection', 'pillow', 'numpy', 'rdkit', 'click', 'PyYAML', 'watchfiles', 'httptools', 'websockets']:
    runtime_notices += copy_metadata(distribution)
a = Analysis([str(root / 'desktop' / 'backend_entry.py')], pathex=[str(root / 'backend')],
    binaries=rd_bins, datas=rd_data + runtime_notices + [(str(root / 'backend' / 'app' / 'common_substances.json'), 'app')],
    hiddenimports=rd_hidden + ['uvicorn.logging', 'uvicorn.loops.asyncio', 'uvicorn.protocols.http.h11_impl', 'uvicorn.lifespan.on'],
    excludes=['pytest', 'tkinter', 'IPython', 'matplotlib', 'pandas', 'notebook'], noarchive=False)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name='chemistry-service', console=True)
coll = COLLECT(exe, a.binaries, a.datas, name='chemistry-service')
