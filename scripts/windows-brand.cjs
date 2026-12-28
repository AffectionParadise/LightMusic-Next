// 离线未签名构建禁用了 electron-builder 的 Windows 资源编辑器。
module.exports = async function afterPack({ electronPlatformName, appOutDir, packager }) {
  if (electronPlatformName !== 'win32') return
  const fs = await import('node:fs')
  const { join } = await import('node:path')
  const { NtExecutable, NtExecutableResource, Resource, Data } = await import('resedit')
  // 采用实际生效的元数据，包含升级测试覆盖的版本号。
  const { version, productName } = packager.appInfo
  const filename = productName + '.exe'
  const path = join(appOutDir, filename)
  const exe = NtExecutable.from(fs.readFileSync(path))
  const res = NtExecutableResource.from(exe)
  const group = res.entries.find((e) => e.type === 14)
  const ico = Data.IconFile.from(fs.readFileSync(join(__dirname, '..', 'resources', 'logo.ico')))
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    group?.id ?? 1,
    group?.lang ?? 1033,
    ico.icons.map((icon) => icon.data)
  )
  const [info] = Resource.VersionInfo.fromEntries(res.entries)
  if (!info) throw Error('Electron executable is missing VERSIONINFO')
  for (const language of info.getAllLanguagesForStringValues()) {
    info.setFileVersion(version, language.lang)
    info.setProductVersion(version, language.lang)
    info.setStringValues(language, {
      FileDescription: 'LightMusic',
      ProductName: productName,
      CompanyName: 'LightMusic-Next',
      InternalName: filename,
      OriginalFilename: filename,
      FileVersion: version,
      ProductVersion: version
    })
  }
  info.outputToResourceEntries(res.entries)
  res.outputResource(exe)
  fs.writeFileSync(path, Buffer.from(exe.generate()))
}
