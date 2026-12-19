# LightMusic-Next 0.23.0

## 安装与升级

**从 0.22.0 或更早版本升级时，请先备份资料，再手动安装一次。** 本版更换了发行文件名，Windows 改用当前用户安装包。请完全退出旧版。旧便携版用户在首次启动新版前，请按[资料迁移指南](https://github.com/AffectionParadise/LightMusic-Next/blob/v0.23.0/docs/guides/backup.md)迁移曲库和设置，保留原目录直至验证完成。

选择对应处理器的 x64 或 ARM64 文件。Windows 运行 EXE，macOS 和 Linux 完整解压 tar.gz。Windows 程序没有 Authenticode 签名，ARM64 版部分音频组件需要 x64 兼容支持。macOS 使用本地签名，未经 Apple 公证。

## 本次更新

- **副歌与歌词**　进度条可显示音源给出的副歌和高潮。没有标记时，可结合歌词、完整本地录音或播放缓存提前识别。改进导歌、尾音和后段重唱的区分，支持 AMLL 歌词。
- **音效与播放**　新增推荐音效、设备调音和左右耳试听，优化音效切换、过载保护和播放中断恢复。改进播客下载和续播。
- **桌面与控制**　新增桌面、动态壁纸、迷你窗口与音乐岛设置。可按场景调整动画和帧率，通过命令面板快速控制播放。
- **曲库与搜索**　改进多音源搜索排序、拼音回退和首屏显示。新增本地曲库管理、资料匹配与存储空间管理。
- **连接与集成**　集中管理 OBS 浏览器源、歌词接口和音乐服务。设置中可查看运行日志和进程资源用量。

## English

**Upgrading from 0.22.0 or earlier requires one manual installation.** Back up your library and quit the old app first. Windows portable users should follow the [migration guide](https://github.com/AffectionParadise/LightMusic-Next/blob/v0.23.0/docs/guides/backup.md) before opening the installed app for the first time.

Choose x64 or ARM64. Run the per-user EXE on Windows or extract the entire tar.gz on macOS and Linux. Windows builds lack Authenticode signatures. Some Windows ARM64 components require x64 emulation. macOS builds are ad-hoc signed and unnotarized.

- View provider chorus and highlight markers on the timeline. When markers are missing, estimate choruses from lyrics, local tracks and complete playback caches. This release improves phrase boundaries and adds AMLL lyric support.
- Try sound presets, device tuning and left/right listening tests. Improved overload protection, playback recovery, podcast downloads and resume behavior.
- Customize the desktop, live wallpaper, mini player, Music Island, animations and frame rate. Control playback from the command palette.
- Find songs faster with revised ranking and pinyin matching. Manage local tracks, metadata matches and storage.
- Configure OBS output, lyric interfaces and music services in one place. Inspect runtime logs and resource usage in Settings.
