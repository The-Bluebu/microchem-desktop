param([string]$Out)
$fw="$env:windir\Microsoft.NET\Framework64\v4.0.30319"
Set-Location "$PSScriptRoot\.."
Add-Type -AssemblyName System.Drawing
$icon=[Drawing.Icon]::ExtractAssociatedIcon((Resolve-Path "$Out\payload\Microchem 6.1 UI.2 Preview.exe").Path)
$f=[IO.File]::Create("$Out\app.ico")
$icon.Save($f)
$f.Dispose()
& "$fw\csc.exe" /nologo /codepage:65001 /target:winexe /platform:x64 /optimize "/win32icon:$Out\app.ico" "/out:$Out\Microchem-6.1-Science01-Setup-x64.exe" "/r:$fw\WPF\PresentationCore.dll" "/r:$fw\WPF\PresentationFramework.dll" "/r:$fw\WPF\WindowsBase.dll" /r:System.Xaml.dll /r:System.Windows.Forms.dll /res:docs\taxol.sdf,mol /res:installer\View.xaml,view "/res:$Out\engine.exe,engine" installer\UI.cs
exit $LASTEXITCODE
