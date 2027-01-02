"""Build with Python 3.12+, NSIS 3.0.4.1 and the verified Science 01 portable archive."""
import hashlib, sys, zipfile, subprocess
from pathlib import Path
z,nsis,out=map(lambda s:Path(s).resolve(),sys.argv[1:])
assert hashlib.file_digest(z.open('rb'),'sha256').hexdigest()=='9d013be7060e8bba870763bb20c867aef9fe41d19614d02035acdab284693d48'
out.mkdir(parents=True,exist_ok=True)
tree=out/'payload'
with zipfile.ZipFile(z) as f:
    if tree.exists(): raise FileExistsError(tree)
    f.extractall(tree)
lines=[]
for a in sorted(tree.rglob('*'),key=lambda p:len(p.parts),reverse=True):
    name=str(a.relative_to(tree))
    lines.append(('Delete' if a.is_file() else 'RMDir')+' "$INSTDIR\\'+name+'"')
(out/'remove.nsh').write_text('\n'.join(lines),encoding='utf-8-sig')
subprocess.run([nsis,'/V2','/INPUTCHARSET','UTF8','/DOUT='+str(out),Path(__file__).with_name('setup.nsi').resolve()],check=True)
subprocess.run(['powershell','-NoProfile','-File',Path(__file__).with_name('compile.ps1').resolve(),out],check=True)
