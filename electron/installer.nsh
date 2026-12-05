; Extra steps for the Posibli installer. It installs two programs that share one executable
; (electron/entry.js picks the program):
;   Posibli Back Office  "$INSTDIR\Posibli Back Office.exe"            (electron-builder's own shortcuts)
;   Posibli Cashier      "$INSTDIR\Posibli Back Office.exe" --cashier  (shortcuts added here)
; electron-builder closes every process running from $INSTDIR before copying files, which includes a running
; Cashier. This script only remembers whether a Cashier was open, so that after an automatic update
; (electron/updates.ts) it is opened again, and asks it to close first so it exits cleanly.
; Installs of the earlier two-executable layout had a second executable, "$INSTDIR\Cashier\Posibli Cashier.exe": it is
; recognised the same way and its folder removed.

; The uninstaller is compiled separately and does not use it (an unused Var is a build error).
!ifndef BUILD_UNINSTALLER
Var PosibliCashierWasRunning
!endif

!define POSIBLI_CASHIER_AUMID "com.xybersoft.posibli.cashier"
!define POSIBLI_POWERSHELL "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"

!macro customInit
  ; Exit code 0 when a Cashier was running (main process only: Chromium's helpers carry --type=...).
  ; Each is asked to close (taskkill without /F sends WM_CLOSE); electron-builder's own check force-closes
  ; anything still running from $INSTDIR afterwards.
  nsExec::Exec `"${POSIBLI_POWERSHELL}" -NoProfile -NonInteractive -C "$$c = @(Get-CimInstance -ClassName Win32_Process | ? { $$_.Name -eq 'Posibli Cashier.exe' -or ($$_.Name -eq 'Posibli Back Office.exe' -and $$_.CommandLine -like '*--cashier*' -and $$_.CommandLine -notlike '*--type=*') }); if ($$c.Count -eq 0) { exit 1 }; $$c | % { taskkill.exe /PID $$_.ProcessId | Out-Null }; Start-Sleep -Seconds 3; exit 0"`
  Pop $R9
  ${if} $R9 == 0
    StrCpy $PosibliCashierWasRunning "1"
  ${else}
    StrCpy $PosibliCashierWasRunning "0"
  ${endif}
!macroend

!macro customInstall
  ; The old layout's separate Cashier program (now part of the main executable).
  RMDir /r "$INSTDIR\Cashier"
  ; $SMPROGRAMS / $DESKTOP are already for all users (the installer is per machine).
  CreateShortCut "$SMPROGRAMS\Posibli Cashier.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--cashier" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  CreateShortCut "$DESKTOP\Posibli Cashier.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--cashier" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  ; Same id as cashier/main.ts sets, so the till groups and pins as its own program on the taskbar.
  WinShell::SetLnkAUMI "$SMPROGRAMS\Posibli Cashier.lnk" "${POSIBLI_CASHIER_AUMID}"
  WinShell::SetLnkAUMI "$DESKTOP\Posibli Cashier.lnk" "${POSIBLI_CASHIER_AUMID}"
  ; After an automatic update, reopen the till if it was open, as the signed-in user (not elevated).
  ${if} $PosibliCashierWasRunning == "1"
  ${andIf} ${isUpdated}
    ${StdUtils.ExecShellAsUser} $R9 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "open" "--cashier"
  ${endif}
!macroend

!macro customUnInstall
  ; An update runs the old uninstaller too: keep taskbar pins then (the new version recreates the shortcuts).
  ${ifNot} ${isUpdated}
    WinShell::UninstShortcut "$SMPROGRAMS\Posibli Cashier.lnk"
    WinShell::UninstShortcut "$DESKTOP\Posibli Cashier.lnk"
    WinShell::UninstAppUserModelId "${POSIBLI_CASHIER_AUMID}"
  ${endif}
  Delete "$SMPROGRAMS\Posibli Cashier.lnk"
  Delete "$DESKTOP\Posibli Cashier.lnk"
  RMDir /r "$INSTDIR\Cashier"
!macroend
