# Build on Windows x64 into a fresh optional resources/quantum folder.
param([Parameter(Mandatory)][string]$Resources)
$ErrorActionPreference = 'Stop'
$dest = Join-Path (Resolve-Path -LiteralPath $Resources).Path 'quantum'
if (Test-Path -LiteralPath $dest) { throw 'Use a new staging directory.' }
$stage = New-Item -ItemType Directory -Path (Join-Path $Resources ('.qm-'+[guid]::NewGuid()))
function Get-VerifiedArchive([string]$Url,[string]$Path,[string]$Hash){
    Invoke-WebRequest -Uri $Url -OutFile $Path
    if ((Get-FileHash -LiteralPath $Path).Hash -ne $Hash){throw 'Archive digest mismatch'}
}
Get-VerifiedArchive 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' "$stage/python.zip" '4ACBED6DD1C744B0376E3B1CF57CE906F9DC9E95E68824584C8099A63025A3C3'
Get-VerifiedArchive 'https://github.com/grimme-lab/xtb/releases/download/v6.8.0/xtb-6.8.0-windows-x86_64-openblas.zip' "$stage/xtb.zip" 'abd7f74d60908925a7e88a030f83d448253ff4e087451f9b13aeda755eb7b98d'
Expand-Archive "$stage/python.zip" "$stage/quantum"
Expand-Archive "$stage/xtb.zip" "$stage/xtb"
Copy-Item -LiteralPath "$stage/xtb/stage" -Destination "$stage/quantum/xtb" -Recurse
py -m pip install --only-binary=:all: --python-version 312 --no-compile --target "$stage/quantum" pyscf==2.15.1 rdkit==2026.9.3 numpy==2.6.0 scipy==1.18.1 h5py==3.16.0 setuptools==84.2.1 psutil==7.2.2 Pillow==13.0.0 PyMCubes==0.1.6
if ($LASTEXITCODE) { throw 'Wheel installation failed' }
Copy-Item -LiteralPath "$PSScriptRoot/quantum_worker.py" -Destination "$stage/quantum/"
& "$stage/quantum/python.exe" -I -B -c "import quantum_worker as w; d=w.compute(dict(smiles='O',charge=0,spin=1,level='quick',opt=False));assert d['converged'] and d['xtb'] is not None"
if ($LASTEXITCODE) { throw 'Component smoke test failed' }
Move-Item -LiteralPath "$stage/quantum" -Destination $dest
Write-Output "Installed $dest. Build archives are in $stage. Keep staging archives out of the release."
