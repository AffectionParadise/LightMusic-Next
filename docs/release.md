# LightMusic-Next 0.21.0

## 本次更新

- **迁移曲库**　从 Java 版导入前可预览内容，选择仅合并歌单和收藏，或完整恢复队列、进度和历史。导入前保留快照。桌面歌词可按原工作区的相对位置恢复。
- **播放与歌词**　改进跨曲预缓冲、交叉淡化和输出设备切换。扩展逐字歌词、和声与字幕文件支持。视频信息可查看帧率和缓冲情况。
- **电台与节目**　支持从喜马拉雅公开订阅收听部分免费节目。猫耳支持明文 DASH 音轨，受保护节目可通过原站授权组件在主播放栏控制。授权模式使用系统输出，本地音效、频谱及独占输出不可用。
- **搜索与评论**　搜索和电台列表支持连续加载。可从评论和回复查看作者资料，点击头像预览大图。资料范围取决于音源。
- **升级兼容**　沿用已有曲库目录。为兼容旧版自动更新，应用包仍以 `LightMusic-Electron-` 开头，请按系统和 CPU 选择。升级前请备份个人数据。

Windows 提供 ZIP，macOS 和 Linux 提供 tar.gz，各有 x64、ARM64 两版。Windows 程序未做 Authenticode 签名，ARM64 版的部分音频组件需要 x64 兼容支持。macOS 采用本地签名，未获 Apple 公证。

## English

Preview a Java library before merging playlists or restoring the full queue and history. This release improves track transitions, timed lyrics, subtitle support and audio device switching. It adds video playback statistics, continuous loading, comment profiles and larger avatars. Listen to public Ximalaya feeds and control authorized Missevan playback from the main player. Protected playback uses system audio without local effects, spectrum or exclusive output.

Back up your data first. Choose the `LightMusic-Electron-` archive matching your OS and CPU. The prefix keeps older updaters working. Windows builds lack Authenticode signatures. Some Windows ARM64 components need x64 emulation. macOS builds are ad-hoc signed and unnotarized.
