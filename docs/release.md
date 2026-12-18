# LightMusic-Next 0.22.0

## 本次更新

- **搜索与发现**　多音源搜索分批显示结果，失败来源可以单独重试。按 ID 打开时，常用分类直接平铺。新增汽水音乐热搜，完善酷狗热搜。榜单详情支持查看封面、来源、简介和曲目数，资料可独立刷新。
- **播放与歌词**　新增可选的沉浸式封面，改进定时停止和歌词特效编辑。可预览 Folia 场景参数并保存设置。
- **听歌报告**　在「我的音乐」按日、周、月、季度、年或自定义日期查看收听记录，回顾常听歌曲和歌手，生成分享海报。
- **下载与资料**　改进下载音质判断、续传校验和音频标签写入。优化歌曲列表、专辑和图集资料展示。
- **开发者**　在「设置 → 开发者」检查运行环境和关键资源文件，复制诊断摘要，或打开开发者工具。

升级前请备份个人数据。按操作系统和处理器选择发行包并完整解压，保留随包的资源目录。为兼容旧版自动更新，应用包沿用 `LightMusic-Electron-` 前缀，源码包为 `LightMusic-Next-source.zip`。

Windows 提供 ZIP，macOS 和 Linux 提供 tar.gz，各有 x64、ARM64 两版。Windows 程序未做 Authenticode 签名，ARM64 版的部分音频组件需要 x64 兼容支持。macOS 采用本地签名，未获 Apple 公证。

## English

- Search results arrive by provider. Retry failed sources individually, browse Qishui trends and refresh chart details without reloading the tracks.
- Try the optional immersive cover, updated sleep timer and Folia lyric scene editor.
- Explore listening reports by date range, revisit favorite tracks and artists, and create a poster.
- Improved download quality checks, resume handling, audio tags and collection details.
- Open **Settings → Developer** to inspect the runtime, check bundled files, copy diagnostics or launch DevTools.

Back up your data and extract the entire archive for your OS and CPU. Keep the bundled resources. Desktop archives retain the `LightMusic-Electron-` prefix for compatibility with older updaters. Windows builds lack Authenticode signatures. Some Windows ARM64 components need x64 emulation. macOS builds are ad-hoc signed and unnotarized.
