; 签名更新器先私下暂存内嵌文件，再执行原有的校验切换和回滚。交互安装不会走此分支。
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
      ; 与 electron-builder 的存储模式对齐，让安装和更新暂存共用同一份 NSIS 载荷，避免重复压缩。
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

; electron-builder 为当前用户缓存安装包。复制失败时目标可能仍是旧文件，故记录源文件摘要。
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
        IntOp $1 $1 & 0x400 ; 跳过不存在的路径和目录重解析点
        ${If} $1 == 0
          ${StdUtils.HashFile} $1 "SHA2-256" "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
          ${If} $1 == $0
            Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
            ${StdUtils.GetParentPath} $1 "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
            ; 仅处理当前层，保留其他文件及用户资料。
            RMDir "$1"
          ${EndIf}
        ${EndIf}
      ${EndIf}
      Pop $1
      Pop $0
    ${EndIf}
  !endif
!macroend
