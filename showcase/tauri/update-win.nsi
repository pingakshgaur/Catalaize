; Catalaize In-Place Windows Update Installer (NSIS)
; Updates an existing Catalaize installation cleanly in seconds (~12-18 MB instead of re-downloading 630 MB):
; - Auto-detects the existing Catalaize InstallLocation from Windows Registry (e.g. D:\Pingaksh\MyApps\Catalaize or %LOCALAPPDATA%\Catalaize)
; - Stops running Catalaize / sidecar / helper processes safely before copying
; - Updates ONLY jarvis.exe (embedded UI + shell), sidecar\, jarvis-hands.exe, and jarvis-voice.exe
; - 100% PRESERVES local-speech\ (500 MB offline models), jarvis-node.exe, uninstall.exe, settings.json, API keys & memory!
; - Updates Windows Installed Apps DisplayVersion and relaunches Catalaize.

Unicode True
SetCompressor /SOLID lzma

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!ifndef APP_VERSION
  !define APP_VERSION "3.3.6"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "Catalaize-windows-x64-update.exe"
!endif
!ifndef APP_EXE
  !define APP_EXE "src-tauri\target\x86_64-pc-windows-msvc\release\jarvis.exe"
!endif
!ifndef HANDS_EXE
  !define HANDS_EXE "src-tauri\binaries\jarvis-hands-x86_64-pc-windows-msvc.exe"
!endif
!ifndef VOICE_EXE
  !define VOICE_EXE "src-tauri\binaries\jarvis-voice-x86_64-pc-windows-msvc.exe"
!endif
!ifndef SIDECAR_DIR
  !define SIDECAR_DIR "sidecar\dist"
!endif
!ifndef APP_ICON
  !define APP_ICON "src-tauri\icons\icon.ico"
!endif

Name "Catalaize v${APP_VERSION} Update"
OutFile "${OUT_FILE}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Catalaize"
BrandingText "Catalaize v${APP_VERSION} In-Place Updater"

!define MUI_ICON "${APP_ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Update Catalaize to v${APP_VERSION}"
!define MUI_WELCOMEPAGE_TEXT "This lightweight updater patches your existing Catalaize installation in-place to v${APP_VERSION}.$\r$\n$\r$\nYour offline speech models, saved API keys, settings, profile, and memory remain 100% intact."
!define MUI_DIRECTORYPAGE_TEXT_TOP "Confirm your existing Catalaize installation folder (auto-detected from Windows Settings):"
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "Existing Catalaize Folder"
!define MUI_FINISHPAGE_TITLE "Catalaize Updated to v${APP_VERSION}"
!define MUI_FINISHPAGE_TEXT "Catalaize has been updated cleanly to v${APP_VERSION}. All existing voice models, API keys, and settings were preserved."
!define MUI_FINISHPAGE_RUN "$INSTDIR\jarvis.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch Catalaize v${APP_VERSION}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "English"

; Strip surrounding double-quotes if Windows Uninstall registry stored InstallLocation quoted.
Function StripQuotes
  Exch $R0
  Push $R1
  StrCpy $R1 $R0 1
  ${If} $R1 == '"'
    StrCpy $R0 $R0 "" 1
  ${EndIf}
  StrCpy $R1 $R0 1 -1
  ${If} $R1 == '"'
    StrCpy $R0 $R0 -1
  ${EndIf}
  Pop $R1
  Exch $R0
FunctionEnd

Function .onInit
  ; Respect explicit /D=<dir> passed on command line (silent smoke tests & power users).
  ${If} $INSTDIR != "$LOCALAPPDATA\Catalaize"
    Return
  ${EndIf}

  ; 0. Silent in-app self-update passes the running app's exact install directory via CATALAIZE_UPDATE_DIR
  ;    (avoids any Windows quoting quirks with spaces in paths).
  ReadEnvStr $1 "CATALAIZE_UPDATE_DIR"
  ${If} $1 != ""
    Push $1
    Call StripQuotes
    Pop $1
    ${If} ${FileExists} "$1\*.*"
      StrCpy $INSTDIR $1
      Return
    ${EndIf}
  ${EndIf}

  ; 1. Check per-user Windows Uninstall registry (where Tauri NSIS records Catalaize).
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Catalaize" "InstallLocation"
  ${If} $0 == ""
    ReadRegStr $0 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\Catalaize" "InstallLocation"
  ${EndIf}
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Jarvis" "InstallLocation"
  ${EndIf}
  ${If} $0 != ""
    Push $0
    Call StripQuotes
    Pop $0
    ${If} ${FileExists} "$0\*.*"
      StrCpy $INSTDIR $0
      Return
    ${EndIf}
  ${EndIf}

  ; 2. Fallback checks if registry key was absent.
  ${If} ${FileExists} "$LOCALAPPDATA\Catalaize\jarvis.exe"
    StrCpy $INSTDIR "$LOCALAPPDATA\Catalaize"
  ${ElseIf} ${FileExists} "$PROGRAMFILES64\Catalaize\jarvis.exe"
    StrCpy $INSTDIR "$PROGRAMFILES64\Catalaize"
  ${EndIf}
FunctionEnd

Section "Update Catalaize Core" SecUpdate
  SetOverwrite on

  ; Guard against accidentally patching an empty directory that lacks a full Catalaize installation.
  ${Unless} ${FileExists} "$INSTDIR\jarvis-node.exe"
    DetailPrint "Error: Existing Catalaize installation (jarvis-node.exe) not found in $INSTDIR."
    Abort "Catalaize is not installed in $INSTDIR. Please run the full Catalaize setup installer first."
  ${EndUnless}

  DetailPrint "Stopping running Catalaize processes..."
  nsExec::ExecToLog 'taskkill /F /IM jarvis.exe'
  nsExec::ExecToLog 'taskkill /F /IM Catalaize.exe'
  nsExec::ExecToLog 'taskkill /F /IM jarvis-voice.exe'
  nsExec::ExecToLog 'taskkill /F /IM jarvis-hands.exe'
  nsExec::ExecToLog 'taskkill /F /IM jarvis-node.exe'
  Sleep 900

  SetOutPath "$INSTDIR"
  DetailPrint "Updating Catalaize desktop shell & UI (v${APP_VERSION})..."
  ClearErrors
  File "/oname=jarvis.exe" "${APP_EXE}"
  ${If} ${Errors}
    Sleep 1200
    ClearErrors
    File "/oname=jarvis.exe" "${APP_EXE}"
    ${If} ${Errors}
      Abort "Could not replace jarvis.exe — close Catalaize and try again."
    ${EndIf}
  ${EndIf}

  DetailPrint "Updating Windows desktop helpers..."
  ClearErrors
  File "/oname=jarvis-hands.exe" "${HANDS_EXE}"
  File "/oname=jarvis-voice.exe" "${VOICE_EXE}"
  ${If} ${Errors}
    Abort "Could not replace Catalaize helper binaries."
  ${EndIf}

  DetailPrint "Updating AI sidecar engine..."
  RMDir /r "$INSTDIR\sidecar"
  SetOutPath "$INSTDIR\sidecar"
  ClearErrors
  File /r "${SIDECAR_DIR}\*.*"
  ${If} ${Errors}
    Abort "Could not update the Catalaize sidecar engine."
  ${EndIf}

  ; Update Installed Apps version metadata cleanly only when an Uninstall entry already exists.
  ReadRegStr $2 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Catalaize" "UninstallString"
  ${If} $2 != ""
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Catalaize" "DisplayVersion" "${APP_VERSION}"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Catalaize" "DisplayName" "Catalaize"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Catalaize" "Publisher" "Pingaksh Gaur"
  ${EndIf}
  DetailPrint "Catalaize v${APP_VERSION} update complete! (Offline voice models & user data preserved.)"

  ; When triggered by Catalaize's in-app silent background updater (/S /RELAUNCH), cleanly relaunch the updated app
  ; without showing any NSIS wizard window. CI smoke tests run /S without /RELAUNCH so they stay headless.
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RELAUNCH" $R1
  ${Unless} ${Errors}
    Sleep 350
    Exec '"$INSTDIR\jarvis.exe"'
  ${EndUnless}
SectionEnd
