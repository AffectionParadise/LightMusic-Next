; The signed updater stages the embedded files privately before its existing
; verified switch and rollback. A normal interactive install never takes this path.
!macro preInit
  !ifndef BUILD_UNINSTALLER
    ReadEnvStr $0 LIGHTMUSIC_STAGE
    ${If} $0 == "1"
      SetErrorLevel 2
      IfSilent +2
      Quit
      IfFileExists "$EXEDIR\manifest.json" +2
      Quit
      IfFileExists "$EXEDIR\fresh\*.*" 0 +2
      Quit
      InitPluginsDir
      ClearErrors
      SetOutPath "$EXEDIR\fresh"
      IfErrors 0 +2
      Quit
      ; Match electron-builder's storage mode so NSIS shares one payload
      ; between setup and update staging instead of recompressing it twice.
      !ifdef COMPRESS
        SetCompress off
      !endif
      !ifdef APP_ARM64
        File "/oname=$PLUGINSDIR\payload.7z" "${APP_ARM64}"
      !else
        File "/oname=$PLUGINSDIR\payload.7z" "${APP_64}"
      !endif
      !ifdef COMPRESS
        SetCompress "${COMPRESS}"
      !endif
      Nsis7z::Extract "$PLUGINSDIR\payload.7z"
      File "/oname=${UNINSTALL_FILENAME}" "${UNINSTALLER_OUT_FILE}"
      IfFileExists "$EXEDIR\fresh\resources\app.asar" 0 +2
      SetErrorLevel 0
      Quit
    ${EndIf}
  !endif
!macroend

; electron-builder caches a copy of the installer for this user. Record the
; source digest, not the destination, which might predate a failed copy.
!macro customInstall
  !ifdef APP_INSTALLER_STORE_FILE
    ${If} $installMode == "CurrentUser"
      Push $0
      ${StdUtils.HashFile} $0 "SHA2-256" "$EXEPATH"
      WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" InstallerSHA256 "$0"
      Pop $0
    ${EndIf}
  !endif
!macroend

!macro customUnInstall
  !ifdef APP_INSTALLER_STORE_FILE
    ${IfNot} ${isUpdated}
    ${AndIf} $installMode == "CurrentUser"
      Push $0
      Push $1
      ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallerSHA256
      StrLen $1 $0
      ${If} $1 == 64
        ${StdUtils.GetParentPath} $1 "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
        System::Call 'kernel32::GetFileAttributesW(w r1) i.r1'
        IntOp $1 $1 & 0x400 ; skip missing paths and directory reparse points
        ${If} $1 == 0
          ${StdUtils.HashFile} $1 "SHA2-256" "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
          ${If} $1 == $0
            Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
            ${StdUtils.GetParentPath} $1 "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
            ; Non-recursive: leave unrelated files and the profile alone.
            RMDir "$1"
          ${EndIf}
        ${EndIf}
      ${EndIf}
      Pop $1
      Pop $0
    ${EndIf}
  !endif
!macroend
