; Custom NSIS behavior for the Portik installer, wired in via Tauri's own
; `bundle.windows.nsis.installerHooks` config (tauri.conf.json) — NOT
; electron-builder, which turned out to be architecturally unable to wrap a
; native (non-Electron) executable correctly. Tauri's bundler builds the
; real installer around the actual compiled portik.exe; this file only adds
; extra window styling on top of that, it doesn't replace any of Tauri's own
; install/uninstall logic.
;
; Goal: a dark, app-themed installer window instead of the stock light MUI2
; wizard — dark background matching the app/website (#0b0d13), and a
; borderless window with small square "traffic light" close/minimize
; controls in the top-left (mac position) instead of native title-bar
; buttons. The header/sidebar bitmaps and icons are set separately via
; tauri.conf.json's own headerImage/sidebarImage/installerIcon fields —
; nothing about those needs scripting here.
;
; Verification status: this exact file has been compiled clean (zero
; warnings) with the real makensis.exe (fetched by electron-builder's NSIS
; cache, version 3.0.4.1) against a minimal reproduction of Tauri's actual
; upstream installer.nsi structure — same include point (before any
; MUI_ICON/MUI_PAGE_* setup), same absence of pre-existing MUI_BGCOLOR/
; WS_CHILD definitions, confirmed by fetching Tauri's real template from
; github.com/tauri-apps/tauri and testing against it directly, not guessed.
; What is NOT verified: an actual `tauri build` run producing a real
; installer with the real portik.exe (no cargo/rustc in this environment),
; or how the buttons actually look/behave on screen — expect to check sizes/
; positions once you can run a real build.

; WinMessages.nsh (already included by Tauri's template) does not define
; these — confirmed against the real compiler, "unknown variable/constant"
; — so they're spelled out as raw Win32 style bits instead of assuming a
; header provides them.
!define WS_CHILD_VAL   0x40000000
!define WS_VISIBLE_VAL 0x10000000
!define BS_FLAT_VAL    0x00008000

!define WS_SYSMENU_VAL  0x00080000
!define GWL_STYLE_VAL   -16
!define SW_MINIMIZE_VAL 6
!define SWP_FLAGS       0x0027 ; SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED

!define PORTIK_BG       "0B0D13" ; matches the app/website dark background
!define PORTIK_TEXT     "FFFFFF"
!define PORTIK_CLOSE    "FF5F57"
!define PORTIK_MINIMIZE "FEBC2E"
!define PORTIK_DECOR    "28C840"

!define MUI_BGCOLOR   ${PORTIK_BG}
!define MUI_TEXTCOLOR ${PORTIK_TEXT}

; MUI2's mechanism for wiring a callback into the real .onGUIInit — this
; needs to be set before `!insertmacro MUI_LANGUAGE` runs (near the end of
; Tauri's template), which it is, since installerHooks is !include'd very
; early (before any MUI_PAGE_* macro is inserted).
!define MUI_CUSTOMFUNCTION_GUIINIT PortikGuiInit

; Runs once, when the main installer window is first created — before any
; wizard page is shown. Controls created here as children of $HWNDPARENT (the
; persistent outer frame) stay visible across every page, since MUI2 swaps
; only the inner page content, not the outer window itself.
Function PortikGuiInit
  System::Call 'user32::GetWindowLongW(i $HWNDPARENT, i ${GWL_STYLE_VAL}) i .r0'
  IntOp $0 $0 & ~${WS_SYSMENU_VAL}
  System::Call 'user32::SetWindowLongW(i $HWNDPARENT, i ${GWL_STYLE_VAL}, i r0)'
  System::Call 'user32::SetWindowPos(i $HWNDPARENT, i 0, i 0, i 0, i 0, i 0, i ${SWP_FLAGS})'

  SetCtlColors $HWNDPARENT "${PORTIK_TEXT}" "${PORTIK_BG}"

  ; Three 14x14 squares in the mac position (top-left), 8px apart, 12px
  ; inset from the corner. Square rather than round — clipping a native
  ; button to a circle needs SetWindowRgn, one more layer of System.dll
  ; marshaling on top of everything else here; squares in the right
  ; position/colors get most of the way there without adding that risk.
  nsDialogs::CreateControl "BUTTON" ${WS_CHILD_VAL}|${WS_VISIBLE_VAL}|${BS_FLAT_VAL} 0 12 12 14 14 ""
  Pop $R0
  SetCtlColors $R0 "${PORTIK_CLOSE}" "${PORTIK_CLOSE}"
  GetFunctionAddress $R1 PortikCloseClick
  nsDialogs::OnClick $R0 $R1

  nsDialogs::CreateControl "BUTTON" ${WS_CHILD_VAL}|${WS_VISIBLE_VAL}|${BS_FLAT_VAL} 0 34 12 14 14 ""
  Pop $R2
  SetCtlColors $R2 "${PORTIK_MINIMIZE}" "${PORTIK_MINIMIZE}"
  GetFunctionAddress $R3 PortikMinimizeClick
  nsDialogs::OnClick $R2 $R3

  ; Decorative third dot only — a fixed-size wizard has no real
  ; restore/maximize state to wire this up to.
  nsDialogs::CreateControl "BUTTON" ${WS_CHILD_VAL}|${WS_VISIBLE_VAL}|${BS_FLAT_VAL} 0 56 12 14 14 ""
  Pop $R4
  SetCtlColors $R4 "${PORTIK_DECOR}" "${PORTIK_DECOR}"
  EnableWindow $R4 0
FunctionEnd

Function PortikCloseClick
  Quit
FunctionEnd

Function PortikMinimizeClick
  System::Call 'user32::ShowWindow(i $HWNDPARENT, i ${SW_MINIMIZE_VAL})'
FunctionEnd

; Agent hooks start portik.exe for about a second at every step, and a virus scanner may hold it too. NSIS gives up at
; once when it can't write the file, so it is moved aside first: that also works while it runs, and with it gone no
; hook can start it again in the middle.
!macro PORTIK_MOVE_OLD_EXE
  ${If} ${FileExists} "$INSTDIR\portik.exe"
    Delete "$INSTDIR\portik.exe.old"
    ${IfNot} ${Silent}
      ; Since Tauri CLI 2.13 this macro takes the full path, not the process name
      !insertmacro CheckIfAppIsRunning "$INSTDIR\portik.exe" "${PRODUCTNAME}"
    ${EndIf}
    StrCpy $1 0
    ${Do}
      ${If} ${Silent}
        ; Closes what holds the file. The check above does that too, but gives up at once on a program it can't close.
        !insertmacro RestartManager_StartSession $RestartManagerSession
        ${If} $RestartManagerSession != ""
          !insertmacro RestartManager_RegisterFile $RestartManagerSession "$INSTDIR\portik.exe"
          !insertmacro RestartManager_Shutdown $RestartManagerSession
          !insertmacro RestartManager_EndSession $RestartManagerSession
        ${EndIf}
      ${EndIf}
      Rename "$INSTDIR\portik.exe" "$INSTDIR\portik.exe.old"
      ${IfNot} ${FileExists} "$INSTDIR\portik.exe"
        ${ExitDo}
      ${EndIf}
      IntOp $1 $1 + 1
      Sleep 250
    ${LoopUntil} $1 >= 40
    ${If} ${FileExists} "$INSTDIR\portik.exe"
    ${AndIf} ${Silent}
      Abort
    ${EndIf}
  ${EndIf}
!macroend

; The download engine outlives Portik, so it can be at work now. It is asked to save and leave; its file is moved aside
; either way, which also works while it runs.
!macro PORTIK_MOVE_OLD_ENGINE
  ${If} ${FileExists} "$INSTDIR\mdm\misterdownloadmanager.exe"
    ; From the environment: $APPDATA is everyone's folder when installing for all users
    ReadEnvStr $0 APPDATA
    System::Call 'kernel32::SetEnvironmentVariableW(w "MDM_DATA_DIR", w "$0\com.admayz.portik\mdm")'
    nsExec::Exec /TIMEOUT=10000 '"$INSTDIR\mdm\misterdownloadmanager.exe" /exit'
    Pop $0
    Delete "$INSTDIR\mdm\misterdownloadmanager.exe.old"
    Rename "$INSTDIR\mdm\misterdownloadmanager.exe" "$INSTDIR\mdm\misterdownloadmanager.exe.old"
    ClearErrors
  ${EndIf}
!macroend

; A failed install puts the old Portik back, and a failed update, which had closed it, also opens it again.
Function .onInstFailed
  ${If} ${FileExists} "$INSTDIR\portik.exe.old"
    Delete "$INSTDIR\portik.exe"
    Rename "$INSTDIR\portik.exe.old" "$INSTDIR\portik.exe"
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\mdm\misterdownloadmanager.exe.old"
    Delete "$INSTDIR\mdm\misterdownloadmanager.exe"
    Rename "$INSTDIR\mdm\misterdownloadmanager.exe.old" "$INSTDIR\mdm\misterdownloadmanager.exe"
  ${EndIf}
  Delete "$INSTDIR\uninstall.keep"
  ClearErrors
  ${GetOptions} $CMDLINE "/UPDATE" $0
  ${IfNot} ${Errors}
  ${AndIf} ${FileExists} "$INSTDIR\portik.exe"
    ; Through Explorer, so that it never inherits administrator rights.
    Exec '"$WINDIR\explorer.exe" "$INSTDIR\portik.exe"'
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  !insertmacro PORTIK_MOVE_OLD_EXE
  !insertmacro PORTIK_MOVE_OLD_ENGINE
  Delete "$INSTDIR\uninstall.keep"
  ${GetSize} "$INSTDIR" "/M=uninstall.exe /S=0K /G=0" $0 $1 $2
  ${If} $0 > 1024
    CopyFiles /SILENT "$INSTDIR\uninstall.exe" "$INSTDIR\uninstall.keep"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Delete "$INSTDIR\portik.exe.old"
  ; Still there while an engine is saving: give it a moment, else the next update removes it
  StrCpy $1 0
  ${DoWhile} ${FileExists} "$INSTDIR\mdm\misterdownloadmanager.exe.old"
    Delete "$INSTDIR\mdm\misterdownloadmanager.exe.old"
    IntOp $1 $1 + 1
    ${If} $1 >= 20
      ${ExitDo}
    ${EndIf}
    Sleep 250
  ${Loop}
  ClearErrors
  DeleteRegValue SHCTX "Software\Microsoft\Windows\CurrentVersion\RunOnce" "PortikCleanup"
  ${If} ${FileExists} "$INSTDIR\uninstall.keep"
    CopyFiles /SILENT "$INSTDIR\uninstall.keep" "$INSTDIR\uninstall.exe"
    Delete "$INSTDIR\uninstall.keep"
    WriteRegStr SHCTX "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\" --uninstall"
  ${Else}
    Delete "$INSTDIR\uninstall.exe"
    WriteRegStr SHCTX "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" --uninstall"
  ${EndIf}
  FileOpen $0 "$INSTDIR\.install-scope" w
  ${If} $MultiUser.InstallMode == "AllUsers"
    FileWrite $0 "all-users"
  ${Else}
    FileWrite $0 "user"
  ${EndIf}
  FileClose $0
!macroend

;
; The uninstaller's window isn't styled to match — MUI2's equivalent hook
; for the uninstaller's GUI init isn't something this environment could
; confirm works the same way without another real compile test, and getting
; it wrong risks the uninstaller specifically, which matters more than a
; cosmetic mismatch there.
