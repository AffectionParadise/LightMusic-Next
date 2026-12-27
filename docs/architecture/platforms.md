# 桌面平台与安装方法

[文档中心](../README.md) · [资料备份](../guides/backup.md) · [开发与构建](../development.md)

按平台和处理器分别选包。请在系统信息中确认设备架构，然后从[正式发行页](https://github.com/AffectionParadise/LightMusic-Next/releases/latest)下载对应包与同名 `.sha256`。升级前先退出旧版并备份个人数据。

- **Windows**
  - x64 `win-x64.exe`
  - ARM64 `win-arm64.exe`
  - 启动与数据目录 在向导中选择仅为我或所有用户。资料在 `%APPDATA%\LightMusic-Next`。首次从便携版迁移请先[备份](../guides/backup.md)。
- **macOS**
  - x64 `mac-x64.pkg`
  - ARM64 `mac-arm64.pkg`
  - 启动与数据目录 Intel 选 x64，Apple Silicon 选 ARM64。打开 PKG，将应用安装到 `~/Applications` 或 `/Applications`。资料在 `~/Library/Application Support/LightMusic-Next`。
- **Linux**
  - x64 `linux-x64.run`
  - ARM64 `linux-arm64.run`
  - 启动与数据目录 用 `sh 文件名.run` 启动安装，选择个人或系统范围。资料在 `$XDG_CONFIG_HOME/LightMusic-Next`，默认 `~/.config/LightMusic-Next`。

表中列出文件名末尾的系统与架构，发行包统一使用 `LightMusic-Next-` 前缀。以所选版本在 **Assets** 中的完整文件名为准。只需下载一个匹配的程序包和校验文件。源码压缩包供构建或审阅使用。

## 系统差异

- Windows 使用系统共享输出或 WASAPI。ARM64 版本使用原生 Electron。兼容解码子进程和 WASAPI 依赖 Windows 11 的 x64 应用兼容能力。可通过 GSTREAMER_1_0_ROOT_MSVC_ARM64 指定本地原生 GStreamer 解码运行时。
- macOS 和 Linux 通过 Chromium 音频设备接口输出。额外格式可以安装系统 GStreamer 或 FFmpeg。macOS 支持程序坞恢复、菜单、托盘和跨空间桌面歌词。
- Linux 安装器会创建应用菜单项。交互模式优先使用 Zenity 或 KDialog，无图形组件时请在终端运行。可显式传入 `--user` 安装到 `~/.local/opt/LightMusic`，或传入 `--system` 经管理员授权安装到 `/opt/LightMusic`。原生 Wayland 的置顶、托盘、全局热键和点击穿透取决于桌面环境。
- Windows 包未做 Authenticode 签名。macOS 使用本地签名，尚未获得 Apple Developer ID 签名和公证。Gatekeeper 可能阻止首次打开。请遵循系统和组织的安全策略。签名更新清单与系统发行证书相互独立。

## 生成与验证

在对应 CPU 架构上安装 Node.js 26 和 .NET 10 SDK，执行 `npm ci` 后在 Windows 运行 `npm run dist:win`、macOS 运行 `npm run dist:mac`、Linux 运行 `npm run dist:linux`。运行 `npm run test:platform` 从发布归档验证目标架构、签名、回滚、用户数据保留、音频播放、LX 脚本导入和切换。Linux 自动验收使用 Xvfb。该测试不覆盖物理声卡独占、每种窗口管理器或厂商签名验证。

Windows 使用 `Get-FileHash`，macOS 使用 `shasum -a 256`，Linux 使用 `sha256sum` 比对同一 Release 的摘要。

## Windows x64 历史目录清理

在 Windows x64 上执行 `npm ci`，随后执行 `npm run dist:win`、`npm run smoke:packaged` 和 `node scripts/source.mjs`。输出位于 dist 根目录。构建用的 win-unpacked 目录不适合存储个人曲库，请运行 EXE 安装包。

- 用 PowerShell 7 运行 `./tests/integration/clean-dist.ps1`，可以在临时项目验证版本、预览、校验、用户数据与目录链接保护。
- `npm run clean:preview` 只列出可清理版本和大小。`npm run clean:dist` 执行清理。Windows 打包成功后会运行[版本保留脚本](../../scripts/retain.mjs)。
- 当前包必须匹配版本标记和 SHA-256。仅检查 dist 直接子目录下严格形如 0.18.0、低于当前版本的旧分发。校验 ZIP 和同名校验文件，并逐个比对解压文件。
- 包含用户数据、额外文件、变化的解压内容、重解析点或无效校验的版本会被跳过。遇到占用或权限错误会报告，退出正在运行的旧程序后可重试。不会清理用户安装目录或更新回滚备份。

## 复核发行版

在下载目录中运行 `Get-FileHash .\LightMusic-Next-win-x64.exe -Algorithm SHA256`，和同一 Release 的 .sha256 文件比较。GitHub 构建与本机构建可能因文件时间和压缩工具不同而产生不同哈希。更新签名只对应发布的那一份安装包。
