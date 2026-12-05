; Extra steps for the single Posibli installer, which installs two programs:
;   Posibli Back Office  (the installer's own app)
;   Posibli Cashier      (packed into the installer as <install folder>\Cashier)
; electron-builder creates the Back Office shortcuts itself and closes a running Back Office; this adds the
; Cashier's shortcuts, closes a running Cashier (its files cannot be replaced while it runs) and, after an
; automatic update (electron/updates.ts), opens it again.

; The uninstaller is compiled separately and does not use it (an unused Var is a build error).
!ifndef BUILD_UNINSTALLER
Var PosibliCashierWasRunning
!endif

; Sets $R9 to 0 when Posibli Cashier is running.
!macro PosibliFindCashier
  nsExec::Exec `"$SYSDIR\cmd.exe" /c tasklist /FI "IMAGENAME eq Posibli Cashier.exe" /NH | "$SYSDIR\find.exe" /I "Posibli Cashier.exe"`
  Pop $R9
!macroend

!macro PosibliCloseCashier
  StrCpy $PosibliCashierWasRunning "0"
  !insertmacro PosibliFindCashier
  ${if} $R9 == 0
    StrCpy $PosibliCashierWasRunning "1"
    ; Ask it to close (the till holds no data; the back office does), then make sure.
    nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "Posibli Cashier.exe"`
    Pop $R9
    Sleep 3000
    !insertmacro PosibliFindCashier
    ${if} $R9 == 0
      nsExec::Exec `"$SYSDIR\taskkill.exe" /F /IM "Posibli Cashier.exe"`
      Pop $R9
      Sleep 1000
    ${endif}
  ${endif}
!macroend

!macro customInit
  !insertmacro PosibliCloseCashier
!macroend

!macro customInstall
  ; $SMPROGRAMS / $DESKTOP are already for all users (the installer is per machine).
  CreateShortCut "$SMPROGRAMS\Posibli Cashier.lnk" "$INSTDIR\Cashier\Posibli Cashier.exe" "" "$INSTDIR\Cashier\Posibli Cashier.exe" 0
  CreateShortCut "$DESKTOP\Posibli Cashier.lnk" "$INSTDIR\Cashier\Posibli Cashier.exe" "" "$INSTDIR\Cashier\Posibli Cashier.exe" 0
  ; After an automatic update, reopen the till if it was open, as the signed-in user (not elevated).
  ${if} $PosibliCashierWasRunning == "1"
  ${andIf} ${isUpdated}
    ${StdUtils.ExecShellAsUser} $R9 "$INSTDIR\Cashier\Posibli Cashier.exe" "open" ""
  ${endif}
!macroend

!macro customUnInit
  nsExec::Exec `"$SYSDIR\taskkill.exe" /F /IM "Posibli Cashier.exe"`
  Pop $R9
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\Posibli Cashier.lnk"
  Delete "$DESKTOP\Posibli Cashier.lnk"
  RMDir /r "$INSTDIR\Cashier"
!macroend
