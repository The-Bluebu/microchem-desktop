Unicode true
!include "LogicLib.nsh"
!define APP "Microchem 6.1 UI.2 Preview.exe"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\MicrochemScience01"
!define LINK "Microchem 6.1 Science 01.lnk"
Name "Microchem 6.1 · Science 01"
Caption "Microchem  ·  安装向导"
OutFile "${OUT}\engine.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Microchem\Science 01"
SetCompressor zlib
ShowInstDetails nevershow
ShowUninstDetails nevershow
XPStyle on
BrandingText "Bluebu   /   Microchem"
UninstPage uninstConfirm
UninstPage instfiles
LoadLanguageFile "${NSISDIR}\Contrib\Language files\SimpChinese.nlf"
UninstallText "卸载 Microchem 6.1 Science 01？课件、对话、个人设置及另装的量子组件将保留。"
SilentInstall silent
Var shortcut
Function .onInit
 SetRegView 64
 ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
 StrCmp $0 "" +2
 Abort
 IfFileExists "$INSTDIR\*.*" 0 +2
 Abort
 IfFileExists "$SMPROGRAMS\${LINK}" 0 +2
 Abort
 StrCpy $shortcut 0
 ReadEnvStr $1 "MC_DESKTOP"
 StrCmp $1 "yes" 0 done
 IfFileExists "$DESKTOP\${LINK}" 0 +2
 Abort
 StrCpy $shortcut 1
 done:
FunctionEnd
Section
 ClearErrors
 SetOutPath "$INSTDIR"
 File /r "${OUT}\payload\*.*"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortCut "$SMPROGRAMS\${LINK}" "$INSTDIR\${APP}"
 ${If} $shortcut == 1
  CreateShortCut "$DESKTOP\${LINK}" "$INSTDIR\${APP}"
 ${EndIf}
 IfErrors 0 +2
 Abort
 WriteRegDWORD HKCU "${KEY}" "Desktop" $shortcut
 WriteRegStr HKCU "${KEY}" "DisplayName" "Microchem 6.1 · Science 01"
 WriteRegStr HKCU "${KEY}" "DisplayVersion" "6.1.0-ui2.preview.5-science.1"
 WriteRegStr HKCU "${KEY}" "Publisher" "Bluebu"
 WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
 WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\${APP}"
 WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
 IfErrors 0 +2
 Abort
SectionEnd
Section "Uninstall"
 SetRegView 64
 ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
 StrCmp $0 "$INSTDIR" +2
 Abort
 !include "${OUT}\remove.nsh"
 ReadRegDWORD $0 HKCU "${KEY}" "Desktop"
 StrCmp $0 1 0 +2
 Delete "$DESKTOP\${LINK}"
 Delete "$SMPROGRAMS\${LINK}"
 DeleteRegKey HKCU "${KEY}"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
SectionEnd