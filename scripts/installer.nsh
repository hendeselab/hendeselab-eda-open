; Closing a running copy before the files are replaced. The default of electron-builder starts
; PowerShell several times for this, which took minutes on a fresh Windows, and ends the app by force
; after a second. This one uses what every Windows has and gives the app time to ask about unsaved work.

!macro hlFindApp _RESULT
  nsExec::Exec `"$SYSDIR\cmd.exe" /c tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO csv /NH | "$SYSDIR\find.exe" "${APP_EXECUTABLE_FILENAME}"`
  Pop ${_RESULT} ; 0: running
!macroend

!macro customCheckAppRunning
  !insertmacro hlFindApp $R0
  ${if} $R0 == 0
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK hlClose
    Quit

    hlClose:
    nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $R0
    StrCpy $R1 0
    ${do}
      Sleep 500
      !insertmacro hlFindApp $R0
      ${if} $R0 != 0
        ${exitdo}
      ${endif}
      IntOp $R1 $R1 + 1
      ; Nobody is there to answer the app during a silent installation
      ${if} ${Silent}
      ${andif} $R1 == 20
        nsExec::Exec `"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}"`
        Pop $R0
      ${endif}
    ${loopuntil} $R1 >= 120

    ${if} $R0 == 0
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY hlClose
      Quit
    ${endif}
    Sleep 300 ; the files are free a moment after the process is gone
  ${endif}
!macroend
