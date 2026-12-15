; An update installs over the previous version. Remove the previous engine
; first: a leftover file would fail the manifest check at the next start.
!macro NSIS_HOOK_PREINSTALL
  RMDir /r "$INSTDIR\engine"
!macroend
