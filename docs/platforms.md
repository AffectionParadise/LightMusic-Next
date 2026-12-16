# 平台支持与打包

截至 0.19.1，本项目在 Windows x64 上构建和测试。Electron 可用的平台范围与播放器完成验收的平台范围不同。

| 系统 | 发行状态 | 仍需验证或补充的项目 |
| --- | --- | --- |
| Windows x64 | ZIP 便携版 | 需可写的安装目录及上级目录、系统 tar.exe。未做 Authenticode 签名。WASAPI 独占受声卡驱动和设备占用影响。 |
| Windows ARM64 / x86 | 无原生包 | 需要相应架构的 Electron、GStreamer、输出组件和单独的更新目标。未测试模拟运行。 |
| macOS Intel / Apple Silicon | 未完成 | 需适配 .app 目录、托盘和窗口行为、音频设备、签名与公证、升级流程，并在两种架构实机测试。 |
| Linux x64 / ARM64 | 未完成 | 有窗口透明度等局部分支。仍缺原生解码与输出验证、X11 / Wayland 桌面歌词和托盘回归、桌面集成与分发包。 |

## 代码核查

- [构建配置](../package.json) 仅定义 Windows x64 目录包。[压缩脚本](../scripts/archive.mjs) 和 [更新器](../resources/update.cjs) 依赖 Windows 可执行文件与 tar.exe。
- [音频解码](../src/main/media.ts) 在非 Windows 平台关闭内置 GStreamer 备用路径。[设备枚举](../src/services/endpoints.ts) 和 [WASAPI](../src/services/wasapi.ts) 也有平台限制。
- [桌面歌词](../src/main/desktop.ts) 与 [窗口过渡](../src/main/playerSwitch.ts) 已有部分平台分支。尚未在其他系统验证热键、托盘、文件选择和开机行为。

## 打包与清理

在 Windows x64 上执行 `npm ci`，随后执行 `npm run dist:win`、`npm run smoke:packaged` 和 `node scripts/source.mjs`。输出位于 dist 根目录。构建用的 win-unpacked 目录不适合存储个人曲库，请将应用解压到独立目录使用。

- 用 PowerShell 7 运行 `./tests/clean-dist.ps1`，可以在临时项目验证版本、预览、校验、用户数据与目录链接保护。
- `npm run clean:preview` 只列出可清理版本和大小。`npm run clean:dist` 执行清理。每次成功打包后会自动运行一次。
- 当前包必须匹配版本标记和 SHA-256。仅检查 dist 直接子目录下严格形如 0.18.0、低于当前版本的旧分发。校验 ZIP 和同名校验文件，并逐个比对解压文件。
- 包含用户数据、额外文件、变化的解压内容、重解析点或无效校验的版本会被跳过。遇到占用或权限错误会报告，退出正在运行的旧程序后可重试。不会清理用户安装目录或更新回滚备份。

## 复核发行版

在下载目录中运行 `Get-FileHash .\LightMusic-Electron-win-x64.zip -Algorithm SHA256`，和同一 Release 的 .sha256 文件比较。GitHub 构建与本机构建可能因文件时间和压缩工具不同而产生不同哈希。更新签名只对应发布的那一份 ZIP。
