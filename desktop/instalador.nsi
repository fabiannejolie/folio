; O instalador do Windows: só para quem o usa (não pede administrador). Desinstalar não apaga o acervo.
Unicode true
Name "Folio"
OutFile "${DESTINO}"
InstallDir "$LOCALAPPDATA\Programs\Folio"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "folio.ico"
UninstallIcon "folio.ico"
!define CHAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\Folio"

Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section
  ; a versão de antes sai inteira (a pasta é só do programa)
  IfFileExists "$INSTDIR\Folio.exe" 0 nova
    ClearErrors
    Delete "$INSTDIR\Folio.exe"
    IfErrors 0 +3
      MessageBox MB_OK|MB_ICONEXCLAMATION "Close Folio and try again.$\r$\nFeche o Folio e tente de novo." /SD IDOK
      Abort
    RMDir /r "$INSTDIR"
  nova:
  SetOutPath "$INSTDIR"
  File /r "${ORIGEM}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Folio.exe"
  CreateShortcut "$SMPROGRAMS\Folio.lnk" "$INSTDIR\Folio.exe"
  CreateShortcut "$DESKTOP\Folio.lnk" "$INSTDIR\Folio.exe"
  WriteRegStr HKCU "${CHAVE}" "DisplayName" "Folio"
  WriteRegStr HKCU "${CHAVE}" "DisplayVersion" "${VERSAO}"
  WriteRegStr HKCU "${CHAVE}" "DisplayIcon" "$INSTDIR\Folio.exe"
  WriteRegStr HKCU "${CHAVE}" "UninstallString" '"$INSTDIR\Uninstall Folio.exe"'
  WriteRegDWORD HKCU "${CHAVE}" "NoModify" 1
  WriteRegDWORD HKCU "${CHAVE}" "NoRepair" 1
SectionEnd

Function .onInstSuccess
  IfSilent +2
    Exec '"$INSTDIR\Folio.exe"'
FunctionEnd

Section Uninstall
  IfFileExists "$INSTDIR\Folio.exe" 0 +2
    RMDir /r "$INSTDIR"
  Delete "$SMPROGRAMS\Folio.lnk"
  Delete "$DESKTOP\Folio.lnk"
  DeleteRegKey HKCU "${CHAVE}"
SectionEnd
