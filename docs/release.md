# LightMusic Next 0.20.0

- Windows、macOS 和 Linux 分别提供 x64 与 ARM64 发布包。Windows 使用 ZIP，macOS 和 Linux 使用 tar.gz。
- 「设置 → 播放 → LX 音源」支持添加多份脚本、批量选择本地文件、从 HTTPS 直链导入、切换、禁用和逐项移除。兼容旧版配置。
- 更新按当前系统和处理器架构验签。支持启动检查、可选后台下载、重启前确认及启动失败回滚。
- Windows 程序未做 Authenticode 签名。macOS 采用本地签名，未获 Apple 公证。Windows ARM64 的兼容音频组件需要 x64 应用兼容支持。Linux 验收使用 X11 虚拟显示。

Choose the package matching your operating system and CPU. macOS builds are ad-hoc signed without Apple notarization. Back up your profile before upgrading. Only import LX scripts you trust.
