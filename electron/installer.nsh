; Extra steps for the single Posibli installer, which installs two programs:
;   Posibli Back Office  (the installer's own app)
;   Posibli Cashier      (packed into the installer as <install folder>\Cashier)
; electron-builder creates the Back Office shortcuts itself; this adds the Cashier's and removes them again.

!macro customInstall
  ; $SMPROGRAMS / $DESKTOP are already for all users (the installer is per machine).
  CreateShortCut "$SMPROGRAMS\Posibli Cashier.lnk" "$INSTDIR\Cashier\Posibli Cashier.exe" "" "$INSTDIR\Cashier\Posibli Cashier.exe" 0
  CreateShortCut "$DESKTOP\Posibli Cashier.lnk" "$INSTDIR\Cashier\Posibli Cashier.exe" "" "$INSTDIR\Cashier\Posibli Cashier.exe" 0
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\Posibli Cashier.lnk"
  Delete "$DESKTOP\Posibli Cashier.lnk"
  RMDir /r "$INSTDIR\Cashier"
!macroend
