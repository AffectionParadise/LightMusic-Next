# 行为核对

> 2026-12-17 · [迁移进度与逐项实测](java-next-implementation.md) · [新版导入、合并与双快照回滚说明](java-next-fields.md)

2026-12-17 更新 · [Java 3.1 与 Next 0.20.0 功能、界面差异及迁移建议](java-next-comparison.md)，含界面图册、字段清单、音源对照和复现步骤。

[跨曲播放、缓存、分页、暂停启动与罗马音的设置对照和实测](../architecture/java-runtime.md)

[Java 3.1 设置与功能复核、歌词分站实测及未覆盖项](java-audit.md)

| Java 入口 | 行为 | 目标文件 | 验证 |
|---|---|---|---|
| QueueOrder | 随机轮次、重排、上一个、预加载 | src/core/queue.ts | tests/unit/core.test.ts |
| LyricParser、FoliaTimeline | 同名歌词、行内偏移、绝对播放时钟 | src/core/lyrics.ts | tests/unit/core.test.ts |
| LibraryConfig、ConfigStore | 压缩配置、列表、混合项 | src/core/legacy.ts | tests/unit/core.test.ts |
| MainFrame、PlaybackPage | 导入、切歌、定位、恢复 | src/renderer | tests/e2e/app.mjs 已验证 |
| TrackScanner、AudioFile、SortMethod、TrackSorter | 多文件导入、元数据与 10 种排序，兼容原版排序编号 | src/services/scan.ts、src/core/lists.ts | 10 种升降序及空标题、重复项、旧编号单测通过。中文使用系统排序规则，生僻字同序性未全部验证 |
| LibraryBulkAction | 统一歌单、指定目标导入、失效文件检查、重读标签、行拖动、保存顺序、清空、倒序与去重 | src/renderer/src/features/library/Library.tsx、src/main/index.ts | 实测旧版两类歌单均可导入和检查文件。整表操作在筛选时禁用 |
| MetadataField、MetadataEditor | 18 字段、四页编辑器、封面与文件属性 | src/services/catalogue/tagValues.ts、src/services/metadata.ts、src/renderer/src/features/catalogue/Tags.tsx | 合成 WAV、MP3、FLAC、AIFF、Ogg Vorbis、Opus 和 M4A 往返，混合值、清空、备份验证通过。其他播放器对自定义字段的兼容性尚未全验 |
| QsTrackReq、LzMusicUrlReq、LzMvUrlReq | 汽水按权限分开选播放和下载音质，李志站尝试标准音质或首集免费线路 | src/services/media/mediaSources.ts | 汽水非会员样本在 Electron 直接解码，李志站音乐和视频返回 403。见[分站结果](../architecture/sources.md) |
| PlayMode | 模式值、手动与自动队尾 | src/core/queue.ts | 单元测试已验证 |
| GstMediaSession | GStreamer 回退转 PCM | src/main/playback/media.ts | 转码和 WASAPI 共享协商通过，独占未做硬件验收 |
| AudioEffectSettings | 十段及参数均衡、音调、声场、混响、压缩、ReplayGain、FIR | src/renderer/src/audio/audio.ts | 倍频与 FIR 静音回归通过，未做全套声学对比 |
| SpectrumReader | 真实频率采样 | src/renderer/src/audio/audio.ts | 440 和 880 Hz，96 个分析频带与 8 种频谱绘制已验证 |
| LyricListStyle、FoliaObsSource | 动效 ID、时钟、歌词和频谱 | src/renderer/src/features/lyrics/Folia.tsx、src/folia/stage.jsx | 56 种本地动效逐项渲染并检查外部请求 |
| DesktopLyric、MiniPlayer | 显隐、置顶、播放联动 | src/renderer/src/App.tsx | 窗口测试通过，贴边收起已实现，待多屏实测 |
| ThemeRepository | LMT v2 归档及读取 | src/core/theme.ts | 单元与窗口测试通过 |
| ConfigStore | 主文件损坏、重复导入、备份 | src/main/library/library.ts | 合成数据验证通过，用户配置未读取 |
| MusicSourceMatcher、MusicSourceChecks | 版本、编号、多人署名、繁简、双语标题、影视出处、时长补查与二次排名 | src/core/match.ts、src/services/online.ts | tests/unit/recording.test.ts 复现 Java 固定样本。自动匹配缺少歌手或弱证据时更保守，尚未建立真实录音误配率 |
| RecPlaylistTagReq、HotPlaylistTagReq | 分站分类、聚合去重、标签进歌单和翻页 | src/services/catalogue/playlistTags.ts、src/services/catalogue/discover.ts | [5 站标签](../reports/data/tags-check.json)均能打开歌单，酷狗目录只有 3 类 |
| QsRecommendPlaylistReq、QsPlaylistInfoReq | 推荐、发现、歌单曲目、搜索建议和歌手专辑 | src/services/catalogue/otherCatalogue.ts、src/services/profiles/profiles.ts | [推荐和精选](../reports/data/catalog-check.json)均有数据，歌单与建议的歌手详情返回不同。播放入口仍在原站 |
| BiRecommendPlaylistReq、MgNewAlbumReq | 哔哩哔哩追加两个歌单榜，咪咕新碟按原始位置分页过滤非专辑项 | src/services/catalogue/stations.ts | tests/unit/playlists.test.ts 通过。哔哩哔哩歌单内歌曲接口 404，咪咕专辑详情样本为空 |
| DownloadToolBar、DownloadQueue | 歌曲和 MV 目录、批量重试、取消、移除、定位和离线播放 | src/main/downloads/downloads.ts、src/renderer/src/features/library/DownloadList.tsx | tests/e2e/download-ui.mjs 与 tests/unit/recovery.test.ts 验证默认取消、保留文件、状态切换和重启 |
| NcCommentReq、QqCommentReq | 区分节目与歌曲、最新和热评翻页、回复、引用及点赞数 | src/services/catalogue/comments.ts、src/renderer/src/features/comments/Comments.tsx | [翻页实测](../reports/data/threads-check.json)和[模拟界面](../screenshots/comments.png)，节目样本无评论，非全部站点可翻页 |
| SdkSearchQueries | 19 个来源入口，歌曲聚合 10 个渠道，节目聚合网易云、喜马拉雅与猫耳 | src/services/online.ts、src/services/catalogue/discover.ts | 歌手与专辑跳转、节目分页和部分失败见 tests/e2e/surfaces.mjs、tests/unit/catalogue.test.ts |
| SdkRecommendations | 分站榜单、精选、推荐、电台、歌手、新歌与视频 | src/shared/catalogue.ts、src/services/catalogue/catalogue.ts、src/services/catalogue/stations.ts、src/services/catalogue/otherCatalogue.ts | [逐来源清单](../architecture/sources.md)，接口失败与空内容分开核对 |
| SdkResourceDetails | 分类浏览、详情返回、跨来源收藏、分站重试 | src/services/catalogue/discover.ts、src/core/legacy.ts | 同号 ID、超过安全整数的 ID 和旧版收藏一次迁移测试通过 |
| 评论 | 歌曲、视频、部分榜单、歌单等的评论、热评与回复 | src/services/catalogue/comments.ts、src/renderer/src/features/comments/Comments.tsx | [14 个来源实测](../reports/data/comments-check.json)，9 个有非空样本，未对齐所有评论分页和子回复 |
| 关联菜单 | 相似歌曲、关联歌单、专辑、视频、歌手与广播剧 | src/services/catalogue/related.ts、src/renderer/src/features/catalogue/Discover.tsx | [11 组样本](../reports/data/related-check.json)，8 组返回内容。已验证窗口进入与返回 |
| MusicUrlReq | 播放预检、不同画质、分段读取、来源权限与链接过期刷新 | src/services/media/mediaSources.ts、src/services/online.ts | [范围探测](../reports/data/stream-check.json)，未对齐所有格式与音质 |
| ResourceBrowser | 榜单、在线列表、歌手和用户 | src/renderer/src/features/catalogue/Discover.tsx | NC、KG、QQ、KW 及 ALL 窗口验证通过，逐项响应见 [目录记录](../reports/data/catalog-check.json) |
| DownloadTransfer | 临时文件、重试、取消、同名策略 | src/main/downloads/downloads.ts | 离线模拟响应、真实落盘、来源和码率标识，合成 FLAC 整首回读并解码通过，线上仅测分段 |
| VideoController、频谱 | 画面变色与音频峰值变化、连切、隐藏时钟 | tests/e2e/timing.mjs | [便携包观测](../reports/data/timing-packaged.json)检出六次画面和频率变化，物理延迟待测 |
| VideoController | 本地视频、暂停、外挂字幕 | src/renderer/src/App.tsx、src/core/subtitles.ts | WebM、SRT、fMP4 HLS、NC、HK、BI 与 FA 在线画面、暂停换画质和关闭恢复通过 |
| VideoController 音轨和字幕 | 本地 HLS 主清单、双 AAC 音轨、双语 WebVTT、关闭字幕 | src/services/media/hls.ts、src/renderer/src/features/tracks/Tracks.tsx | 工作区 tests/e2e/multitrack.mjs 与 --packaged 通过，峰值 422 → 891 → 422 Hz，暂停时字幕切换不改变位置。其他容器待验 |
| SettingDialog | 即时生效及持久化 | src/renderer/src/features/settings/Options.tsx | 13 组可导航，主题背景和快捷键等持久化已验，部分子项仍缺 |
| BackgroundPreset、Artwork、BackgroundAnimator | 选择素材、切换场景、渲染、切歌过渡与音频联动 | src/shared/appearance.ts、src/core/artwork.ts、src/renderer/src/ui/Ambient.tsx | [11 种样式、7 种运动、8 套预设](../guides/appearance.md)已在真实窗口验证，纹理采样及滤镜有差异 |
| CoverMotion、LyricRowMotion、LyricWordMotion | 打开播放页、暂停和恢复、逐字高亮与换行 | src/core/motion.ts、src/renderer/src/ui/Cover.tsx、src/renderer/src/features/lyrics/lyrics.tsx | 弹簧及长音曲线单测、[播放页](../screenshots/java-motion-playback.png)与窄窗已验证，多种字体与 DPI 下的细节待核对 |
| PlaybackPolicy | 连续失败后停止，同一歌曲重复入队 | src/core/failures.ts | tests/unit/recovery.test.ts 及真实窗口已验证 |
| QueueOrder | 查找不筛选，定位下一处，连切后忽略旧的定位请求 | src/renderer/src/features/library/Library.tsx、src/main/index.ts | tests/e2e/app.mjs 通过 |
| PlaybackQueuePanel、QueueToolBar | 在当前页展开、定位、收藏、移除、查找、重排和撤销 | src/renderer/src/features/player/Queue.tsx、src/core/queueView.ts | [浮窗](../screenshots/widgets-queue.png)和重复项操作已验证，浮窗增加多选 |
| PlayModeMenu、PopupMotion、SegmentedControl | 选中标识、键盘导航、分段切换、滑动高亮 | src/renderer/src/ui/Popups.tsx、Controls.tsx、widgets.css | [菜单和分类](../guides/widgets.md)已验证，使用浏览器原生下拉列表 |
| TimeSliderUI、PlaybackProgress | 悬停预览、缓冲范围、拖动与取消 | src/renderer/src/ui/Progress.tsx | [真实窗口](../screenshots/widgets-progress.png)已验证，迷你窗仅显示播放位置 |
| TrackBadges | 区分来源和文件格式，适应明暗背景 | src/renderer/src/features/tracks/TrackBadges.tsx | 支持本地文件、在线音源标注和实际播放档位。无法确认时显示「音质 –」 |
| 本地文件 | 列表移除与回收站分离，单独确认路径，复核文件身份 | src/main/library/recycle.ts | 模拟回收站通过，未操作用户文件 |
| TrackScanner | 检查文件及重新可读后清除标记 | src/main/audit.ts | tests/unit/recovery.test.ts 通过 |
| DesktopLyricView、DesktopLyricPreview、DesktopLyricToolbar | 桌面歌词与独立预览、字宽定位、翻页、跟唱过渡、字号与布局工具栏 | src/renderer/src/features/lyrics/DesktopLyrics.tsx、DeskLine.tsx | 已验证独立窗口、长句、两行译文、减少动画与窄窗 |
| MenuSurface、SlidingSelection、ScrollMotion、VerticalEdgeFade | 长菜单、键盘导航、选中块、滚动阻尼和边缘渐隐 | src/renderer/src/ui/Popups.tsx、Interactions.ts、components.css | 已验证滚轮换向、键盘进出子菜单及焦点恢复 |
| CustomSlider、CustomSpinner、EqualizerGraph | 数值调节、撤销拖动、十段和五段频响 | src/renderer/src/ui/Inputs.tsx、Equalizer.tsx | 已验证曲线联动、长按微调和按键操作 |
| MainFrame、MiniPlayer | 窗口记忆与断屏恢复 | src/core/layout.ts | 已验证负坐标、显示器移除的计算，待多屏实测 |
| ThemeManager | 预览后另存副本，收藏、归档与恢复 | src/renderer/src/features/settings/Options.tsx、src/main/index.ts | tests/e2e/features.mjs 通过 |
| DownloadTransfer | 独立歌词、跟随音频改名、保护同名文件、打开位置 | src/main/downloads/downloads.ts | tests/unit/recovery.test.ts 通过，在线分段见 [媒体记录](../reports/data/stream-check.json) |
| LightMusic-Updater | 安装包校验、升级、回滚 | scripts/archive.mjs、scripts/smoke.mjs | 签名、下载校验、安装替换及模拟回滚已测，正式发布源待配置 |
| BehaviorConfig、PlaybackPreferences | 主窗、迷你、托盘启动，固定或静音，记忆音源、排序和播放位置，恢复策略 | src/core/behavior.ts、src/main/index.ts | tests/unit/behavior.test.ts、tests/e2e/behavior-ui.mjs，固定音量及重启暂停已验证 |
| ShortcutBindings、WindowConfig | 12 组 AWT 快捷键、桌面歌词布局、宽度、对齐、倒计时、隐藏策略 | src/core/behavior.ts、src/renderer/src/App.tsx | 合成配置与桌面歌词在视频期间隐藏、恢复已验证 |
| QueueSelection、FailedTrackSkip | 双击行为、重复项、失败计时取消与次数上限 | src/core/queue.ts、src/core/failures.ts | 选择新歌曲 2 秒后原失败计时器未切歌 |
| LyricAlignment、LyricDataChecks | 继承偏移，结束标记，单次匹配，整段错位校正，纯文本对齐 | src/core/alignment.ts、src/core/lyrics.ts | tests/unit/alignment.test.ts，超大输入有内存保护 |
| NcLyricReq、DownloadLyrics | YRC 与 LRC 按实际格式保存，独立副轨保留自身时间 | src/services/lyrics/sourceLyrics.ts、src/main/downloads/downloads.ts | 在线抽到 YRC 和 LRC。随曲、独立下载及同名冲突见 tests/unit/recovery.test.ts |
| LyricStylePicker | 过滤、星标与最近四项 | src/renderer/src/features/settings/Options.tsx | [样式窗口](../screenshots/style-library.png)，重启回读 |
| AudioDevices、AudioOutputSettings | Windows 输出设备、重采样质量和低延迟选项 | src/services/endpoints.ts、src/services/media/wasapi.ts | 默认及显式端点静音共享协商通过，未做独占及热插拔测试 |
| ArtistMenu、UserMenu | 作品、专辑、MV、公开歌单、电台与订阅 | src/services/profiles/profiles.ts、src/shared/profiles.ts | [13 组入口](../reports/data/profile-check.json)，27 个子页中 18 个非空 |
| DownloadQueue、QueueSelection | 在下载管理中离线播放已完成任务 | src/main/downloads/downloads.ts、src/main/index.ts | tests/e2e/download-ui.mjs，切断网络后读取 440 Hz FLAC 和旁挂歌词 |
| VideoController | 手动选错视频保留原会话，自动连播跳过损坏文件并恢复原曲 | src/main/index.ts、src/renderer/src/audio/audio.ts | tests/e2e/behavior-ui.mjs，真实 HLS 解码，手动触发媒体结束事件 |
| MiniPlayer | 迷你窗、队列、播放、窗口和歌曲操作 | src/renderer/src/features/mini/MiniPlayer.tsx、src/shared/miniActions.ts | tests/e2e/mini-ui.mjs、tests/e2e/behavior-ui.mjs，440 Hz 和音量状态已验 |
| MiniPlacement、MiniDock、WindowConfig | 四边停靠、千分比位置、宽度、贴边收起和快捷菜单 | src/core/mini.ts、src/main/windows/miniDock.ts、src/main/windows/resize.ts | tests/unit/tools.test.ts、tests/e2e/track-tools.mjs。负坐标与几何边界用合成屏幕，实际窗口验证右侧、底部及重启 |
| SheetReq、NcSheetReq | 曲谱搜索、筛选、多页预览、放大与缩小 | src/services/catalogue/sheets.ts、src/renderer/src/features/tracks/TrackTools.tsx | 实际歌曲返回 10 行，抽查预览为空。图片代理和翻页用受控输入 |
| MainFrame、MV 搜索 | 曲目右键与迷你窗可按歌名、歌手查找 MV | src/renderer/src/features/tracks/TrackTools.tsx | tests/e2e/track-tools.mjs 验证聚合、分站及翻页，原站结果依赖接口 |
| DownloadConfig、Task、DownloadTransfer | 旧记录文件名、格式、重新关联、空闲超时、错误原因、取消与临时文件归属 | src/core/legacy.ts、src/main/downloads/downloads.ts、src/renderer/src/features/library/DownloadList.tsx | tests/unit/migration.test.ts、tests/unit/recovery.test.ts、tests/e2e/download-ui.mjs。旧绝对路径不自动关联 |
| MgTrackReq | 按公开频道查询完整媒体，区分下载许可 | src/services/media/mediaSources.ts | tests/unit/tools.test.ts 与 node tests/e2e/public-streams.mjs MG。原站 MPEG 实测，未获下载许可 |

## 0.8.0 音源、搜索与下载

以下在线状态仅针对 2026-12-16 的样本。来源逐项输入、返回数量和错误见[19 站对照表](../architecture/sources.md#electron-090-分站验收)，交付文件及复测结果见[验收记录](../reports/verification.md)。

| Java 入口与输入 | 预期和 Electron 实现 | 证据与状态 |
|---|---|---|
| NetResourceSource、聚合搜索与推荐 | 选择全部音源，单独重试失败来源。主进程和 Library、Discover 保留原来源、结果、搜索历史和位置 | tests/e2e/source-retry.mjs 在开发版与成品通过。已验证指定来源补回，不承诺失败服务自动恢复 |
| NcPlaylistInfoReq，超过首批歌曲的歌单与榜单 | services/discover.ts 按 trackIds 排序、补详情、保留重复项并分成每页 30 条 | 已验证 31 条乱序应答及 77、93 首真实歌单。没有详情的 ID 不生成占位歌曲 |
| NcNewMusicReq、NcNewAlbumReq、MgArtistListReq 等 | shared/recommendations.ts 映射歌手、地区新歌、新碟与酷我 MV 分类。返回第一页并记住当前分类，聚合仅查支持站点 | 网易云、QQ、酷狗、咪咕有实测结果。酷我 MV 受阻。其他 Java 分类仍待逐站核对 |
| MgArtistInfoReq、MgArtistSearchReq | stations.ts 解析歌手作品的 songItem 和平铺列表。全站检索受限时匹配公开目录并标明范围 | 两类歌手各返回 50 首。目录命中「夜曲」并取得歌词。全站搜索 403、新碟详情为空，部分完成 |
| QsArtistInfoReq、QsArtistMenuReq | sodaArtist.ts 按歌手和作品类型保存下一页游标。合法空页和非法结构分开 | tests/unit/source-parity.test.ts 游标测试通过。部分歌手匿名返回空页 |
| HfMusicUrlReq、GgMusicUrlReq | forum.ts、online.ts 解析原帖明确指定的播放器，保留帖子身份。下载重新请求并核对授权 | 两站均从酷我实际解码。本次真实样本无下载授权。合成许可及拒绝、任务来源、文件内容均已验证 |
| FsMusicUrlReq | online.ts 从 SQ、HQ、LQ 按音质上限回退，拒绝受限下载 | 合成测试通过。真实搜索和取流遇到证书域名错误，受阻 |
| QiMusicUrlReq、QiMvUrlReq、YyMvSearchReq、YyMvUrlReq | mediaSources.ts 和 providers.ts 解析音频、MV 清晰度、试听标记、许可和搜索游标。界面及迁移覆盖 1440p 档 | 已实现并通过模拟测试。线上千千返回 22001，音悦台域名解析失败 |
| DownloadTransfer、在线下载与回放 | downloads.ts 按实际媒体来源记录质量、结果与字节，写完后发布并可离线重播 | tests/e2e/download-ui.mjs 合成 FLAC 文件和歌词逐字节核对通过。真实在线只做分段抽样 |

## 0.9.0 音源与资源页

| Java 行为 | Electron 实现 | 核对结果 |
|---|---|---|
| AudioQuality、音视频默认值及备份 | shared/quality.ts、main/preferences.ts、core/legacy.ts、Options.tsx | 0 至 6 逐档回读，优先无损独立。设置期望值与实际返回值分开记录 |
| 播放和下载音质 | services/online.ts、mediaSources.ts | 网易云增强档、QQ 文件编号、酷狗多档哈希、咪咕音质标记、5sing 等级。模拟响应覆盖试听、禁止下载、ID 不一致和复用边界 |
| BiPlaylistInfoReq、BiRecommendPlaylistReq | services/biliAudio.ts、online.ts、TrackBadges.tsx | 详情 404 时只在第一页核对同编号榜单曲目，最多三首。展示节选，可加载歌词，未验证完整歌单 |
| FsNewMusicReq、FsHotMusicRecommendReq | services/fiveSing.ts | 原唱、翻唱、伴奏，分开处理歌曲和操作链接。公开目录命中有标记，搜索服务证书异常仍阻断该连接 |
| MgAlbumInfoReq | services/stations.ts | 新碟详情返回空数组时按歌手、专辑编号查公开作品，去重。抽查两张得到 0 和 2 首 |
| XmHotRadioTagReq、XmHotRadioReq | services/radioGroups.ts、stations.ts | 服务端下发 747 个有效分类和榜单，分页实测。节目搜索与电台详情仍受限 |
| DtAlbumMenuReq、豆瓣电影图集 | services/gallery.ts、Gallery.tsx | 堆糖三页无重复，窗口测试包括代理、缩放、键盘、返回和手动刷新。豆瓣仅离线测试通过 |
| 真实取流与文件保存 | tests/live/stream-live.mjs、tests/unit/online-parity.test.ts、tests/e2e/download-ui.mjs | [分站记录](../architecture/sources.md)区分取流和解码。额外 11 站通过模拟下载、文件发布和内容核对，未开展线上整首下载 |

## 0.18.0 歌曲绑定 MV 与音乐馆聚合

| Java 入口 | Electron 实现 | 验证与差距 |
|---|---|---|
| NetMusicInfo.mvId、VideoSource.fromSong、LibraryConfig | services/mvBinding.ts、online.ts、catalogue.ts、taggedKugou.ts、main/library.ts | 识别网易云 mv 和 mvid、酷狗视频哈希、QQ 音乐 mv.vid、酷我的 MVFLAG、hasmv 与 mp4sig1。兼容原版导入的 mvId。同一条目保留已知关联。拒绝音频哈希、封面推断、错误编号与外部 URL。见 tests/unit/linked-video.test.ts |
| MvInfoReq.fillMvDetail、NcMvInfoReq、KgMvInfoReq、QqMvInfoReq、KwMvInfoReq | services/mvDetails.ts、songVideos.ts、renderer/src/TrackInfo.tsx | 按原站视频编号查名称、创作者、封面、播放量、时长及日期，重新验证返回身份和权限。详情通过现有 HTTPS 接口读取。酷我按视频独立授权。四站搜索共 100 / 120 条有明确关联。见[关联抽样](../reports/history/180/linked-video-check-180.json) |
| MvUrlReq、VideoDialog、下载管理 | main/commands.ts、main/index.ts、TrackBadges.tsx、TrackShortcuts.tsx、Library.tsx、Discover.tsx | 直接播放、单独下载、失败保留原会话、成功后从下载记录再次打开。原曲、视频、模糊检索和相关视频分开。视频使用原有画质及下载偏好。真实检索入口通过 4 / 4，新歌推荐通过 3 / 4。见[验收记录](../reports/verification.md) |
| SdkRecommendations、音乐馆 | shared/recommendations.ts、services/discover.ts、main/index.ts | 聚合默认页和带分类的查询共用 15 秒。到期交付已完成站点，保留失败站点供重试，主动取消丢弃整批。对不响应取消的请求也有测试。[13 个栏目](../reports/history/180/hall-check-180.json)首屏均返回数据，不代表全部标签、后续页或全部内容可播放 |

## 0.17.0 节目分类和跨页重试

| Java 入口 | Electron 实现 | 证据与差距 |
|---|---|---|
| MusicSearchReq、MeMusicSearchReq | services/discover.ts、main/index.ts、Discover.tsx | 默认汇合网易云、喜马拉雅和猫耳。非默认分类只查猫耳。分类名经目录映射为编号，缓存包含分类，翻页及恢复默认均通过。线上喜马拉雅受限，见[节目实测](../reports/history/170/program-check-170.json) |
| MultiCommonResultCallableExecutor.search | services/online.ts、discover.ts、main/index.ts | 歌曲、歌词、歌单、歌手、专辑、电台、节目、用户、视频的搜索时限为聚合 6 秒、单站 12 秒。部分超时保留已返回站点，主动取消丢弃整批。tests/unit/program-aggregate.test.ts 覆盖 |
| 多站失败后重新检索 | core/appendPage.ts、Library.tsx、Discover.tsx | 歌曲和资源列表按来源记录缺失页，依次补回，原有条目保持顺序。tests/e2e/search-lazy.mjs 先取第二页再补第一页的模拟喜马拉雅结果。tests/e2e/source-retry.mjs 覆盖歌曲与榜单 |
| MeMusicUrlReq | services/meAudio.ts、online.ts、main/media.ts、renderer/src/audio.ts、movie.ts | 标准优先 soundurl_128，高音质优先 soundurl。支持直接地址和完整、非加密的点播清单。分片仅供对应曲目及会话读取。受保护时提示原站。合成 M4A 经定位、保存、断网后解码。真实抽样中未取得可解码的猫耳音轨 |
| 下载完整性 | services/meAudio.ts、main/downloads.ts | 仅允许明确开放下载的音轨。分段可保存 AAC、MP3、带初始化片的 fMP4。TS 仅播放，无分段续传。拒绝受保护清单、截断、跨站、网页、缺少结束标记和已知试听片段。tests/unit/me-audio.test.ts、tests/e2e/me-audio-ui.mjs |

## 0.16.0 歌曲相关视频与推荐

| Java 入口 | Electron 实现 | 核对结果 |
|---|---|---|
| NcMvMenuReq、NcMvUrlReq | services/songVideos.ts、related.ts、online.ts、providers.ts | 按歌曲 ID 获取最多 500 条 Mlog，去重后每页 30 条。区分 Mlog、普通视频与 MV，评论、相关视频和原页保留各自 ID。短视频用发布者用户页。实际解码并重放 960×540、1366×720 和 1280×720 样本 |
| QqMvMenuReq | services/songVideos.ts、shared/related.ts、Discover.tsx、Library.tsx | 从歌曲 mid 取经校验的数字编号，再请求 10 条相关视频。抽查列表为空。两站都额外支持从原曲明确绑定的 MV 读取版本、时长和封面。QQ 绑定 MV 为 255 秒的 KTV 版，已下载并从本地解码 |
| NcPlaylistMenuReq | shared/profiles.ts、services/extendedProfile.ts、PlaylistHeader.tsx | 收藏者、相似歌单、歌单歌曲切换和返回。样本 30 位收藏者、5 张相似歌单。服务端给出的收藏者数量只代表可见部分 |
| MeArtistMenuReq、MeArtistInfoReq | services/taggedOther.ts、artistInfo.ts、extendedProfile.ts、shared/artist.ts | 社团保留独立编号，避免与数字相同的声优互相覆盖。按接口每页 20 条读取剧集、声优与职员，已验证社团资料和前两类列表。职员样本为空，未确认社团网页链接，剧集解码仍受限 |
| HkMvMenuReq | services/related.ts、tests/unit/haokan-related.test.ts | 校验原视频后传入标题和来源页。过滤重复和自身，保留作者编号。实测 20 项，便携版确认画面和时钟。站内搜索仍受限 |
| XmRadioInfoReq、BiUserMenuReq | services/stations.ts、extendedProfile.ts、shared/profiles.ts | 喜马拉雅按 0 或 1 请求专辑排序。哔哩哔哩按 pubdate、click、stow 请求。测试覆盖页码、归属和次序参数。实网验证受限 |
| 验收 | tests/unit/related-pages.test.ts、related-ui.mjs、related-pages-live.mjs、recommendation-sample.mjs | [站点明细](../architecture/sources.md#electron-0160-分站验收) · [实际下载与本地解码](../reports/verification.md)。只计入已验证样本，尚未实现所有来源与平台的完全等价 |

## 0.15.0 用户与作品

| Java 对照 | Electron 实现 | 验证与差异 |
|---|---|---|
| UserInfoReq、SdkResourceDetails | shared/user.ts、services/userInfo.ts、PlaylistHeader.tsx | 11 站编号和原站链接解析，仅将来源和编号传给主进程。可收藏、回退、分开刷新资料与作品。QQ 使用检索卡。缺少资料时保留可用的作品，验证见 [用户页](../screenshots/user-info.png) |
| ResourceOrderControl、NcUserInfoReq | shared/profiles.ts、services/discover.ts、neteaseApi.ts | 最近一周和所有时间分别使用 1 和 0。按原始顺序每页 30 条，保留歌曲编号、歌手、专辑、音质、权限。周榜空与详情受限分开处理 |
| NcUserMenuReq、QqUserMenuReq | services/profiles.ts、extendedProfile.ts、qqUser.ts | 网易云公开歌单、电台、关注和粉丝。QQ 请求创建和收藏两类，过滤空编号，按来源合并，分栏可以单独重试。QQ 在线列表受限 |
| BiUserInfoReq、MeUserInfoReq、XmUserInfoReq | biliAudio.ts、stations.ts | 音频最新和最多播放两档。喜马拉雅用户作品与电台分页参数分开，按作者和页码核对。猫耳清单和喜马拉雅验证仍受限 |
| DtUserMenuReq、FsUserInfoReq | dtProfile.ts、fiveSing.ts | 堆糖按响应的下一页位置加载。5sing 原创、翻唱、伴奏分栏，原创已验证下载回放 |
| HfUserInfoReq、GgUserInfoReq、DbUserInfoReq、HkUserInfoReq | forumCatalogue.ts、userInfo.ts | 原站 ID、作品页和资料解析。论坛歌手合集由固定响应验证，真实论坛账号的资料和作品覆盖不足。豆瓣和好看仍有限制 |
| 下载与解码 | tests/unit/user-pages.test.ts、user-ui.mjs、user-live.mjs、public-streams.mjs、media-end-to-end.mjs | [用户实测](../reports/data/user-check.json)、[便携包解码](../reports/history/150/user-decoder-check-150.json)、[完整文件](../reports/history/150/native-download-150.json)、[复测](../reports/history/150/native-retry-150.json) |

## 0.14.0 电台、节目和下载

| Java 对照 | Electron 实现 | 核验与边界 |
|---|---|---|
| SdkResourceDetails、各站 RadioInfoReq | shared/radio.ts、services/radioInfo.ts、main/index.ts、PlaylistHeader.tsx | [五站资料](../reports/data/radio-check.json)按编号校验，资料和节目分别加载、取消和重试。网易云、喜马拉雅、猫耳接受原站链接，QQ 音乐和咪咕按目录查编号。豆瓣影书游链接继续进入图集 |
| NcRadioInfoReq、NcSearchSuggestionReq | neteaseApi.ts、discover.ts | 按原版 POST 查询电台资料、节目和两类联想。保留评论用节目编号、播放用歌曲编号、电台与主播编号。按节目 count 与 more 翻页。联想排除歌单 |
| MeRadioInfoReq、MeRadioMenuReq | stations.ts、related.ts、Discover.tsx | 按正剧、访谈、音乐顺序每页 30 条，保留节目所属广播剧、封面和访问标记，支持相似广播剧。受保护的播放清单仍不可用 |
| QqRadioInfoReq、MgRadioInfoReq、XmRadioInfoReq | catalogue.ts、stations.ts、providers.ts | QQ 音乐单批，咪咕短页续载，喜马拉雅将公开资料与受限的节目列表分开。节目来源未授权下载时禁用入口 |
| KgMvUrlReq、DownloadTransfer | mediaSources.ts、online.ts、library.ts、downloads.ts | 酷狗仅对指定视频主机使用 HTTPS，校验 MP4 文件路径、禁用重定向。下载校验身份与授权，使用独立临时目录。测试见 tests/unit/radio-pages.test.ts、tests/e2e/radio-ui.mjs、tests/e2e/media-end-to-end.mjs |

核对入口时对照[窗口截图](../screenshots/radio-info.png)和[分站结果](../architecture/sources.md#electron-0140-分站验收)。

核对媒体结果时查[完整文件和本地回放](../reports/history/140/native-download-140.json)，测试环境和范围见[测试记录](../reports/verification.md)。

## 0.13.0 歌手与相关推荐

| Java 对照 | Electron 实现 | 核验与边界 |
|---|---|---|
| SdkResourceDetails、各站 ArtistInfoReq | services/artistInfo.ts、collectionInfo.ts、main/index.ts | [八站资料](../reports/data/artist-check.json)核对同站编号、姓名与头像。酷狗首选接口出现服务端故障时才从公开移动目录按编号复查。简介和各项统计按实际字段显示 |
| 歌手检索、收藏和返回 | shared/artist.ts、SearchPanel.tsx、Library.tsx、Discover.tsx、PlaylistHeader.tsx | tests/e2e/artist-ui.mjs 检查跨站链接、收藏、回退、独立重试、滚动、切换及迟到响应。非法域名、端口、用户信息和错误编号在本机拒绝 |
| KwArtistMenuReq、KgArtistMenuReq、MgArtistMenuReq | catalogue.ts、profiles.ts、kgCatalogue.ts | 酷我歌曲按编号从第 0 页开始，专辑及 MV 从第 1 页开始，保留联合作品。酷狗视频使用匿名目录客户端。咪咕只读取后续页标志，每次都自行构造下一页请求 |
| NcArtistMenuReq、NcMusicMenuReq、NcMvMenuReq、KgArtistMenuReq、QqArtistMenuReq | related.ts、neteaseApi.ts、shared/related.ts | 网易云按原版方式分开查询歌曲、歌单和 MV，歌手相关推荐匿名请求仍受限。酷狗与 QQ 音乐可从相似歌手继续进入作品 |
| MusicUrlReq、下载 | mediaSources.ts、javaResolvers.ts | 酷狗单曲明确拒绝时结束该候选，真正的限流仍触发等待。第三方下载仅接受明确且一致的许可。tests/unit/artist-pages.test.ts、tests/unit/java-media.test.ts 及 tests/unit/recovery.test.ts 覆盖。公开实播关闭第三方服务和自动换源 |

见[分站实测](../architecture/sources.md#electron-0130-分站验收)、[便携包验收](../reports/verification.md)和[歌手页截图](../screenshots/artist-info.png)。

## 0.12.0 专辑与在线媒体

| Java 行为 | Electron 实现 | 证据与边界 |
|---|---|---|
| SdkResourceDetails、各站 AlbumInfoReq | discover.ts、catalogue.ts、stations.ts、otherCatalogue.ts、collectionInfo.ts | [八站专辑](../reports/data/album-check.json)按同站编号载入资料、曲序、发行信息、收藏和歌手入口。酷狗和 QQ 音乐的资料服务异常时保留已取到的曲目。专辑曲目数兼顾独立查询的实时数量 |
| MgAlbumInfoReq、QiAlbumInfoReq | stations.ts、otherCatalogue.ts、catalogueQuality.ts | 咪咕普通专辑优先，返回空集合后再查数字专辑，拒绝其他专辑的结果。千千音乐兼容 assetId 和 TSID，识别 rateFileInfo。tests/unit/album-pages.test.ts 覆盖曲长、音质、曲序、越权和错误编号 |
| 搜索与资源页 | shared/album.ts、SearchPanel.tsx、Discover.tsx、PlaylistHeader.tsx | tests/e2e/album-ui.mjs 覆盖跨站输入、去分享参数、收藏、跳转歌手、退回、分页和重复曲目。图集独立，汽水按数字 ID。豆瓣专辑仍受来源限制 |
| 网易云搜索和地址、5sing 分类搜索 | neteaseApi.ts、fiveSingApi.ts | 网易云完整路径回归。5sing 仅对缺少列表且页码为 0 的异常响应重试一次，遵守取消和拒绝。另有 Java 搜索样本对照 |
| MusicSource、DownloadTransfer | mediaResponse.ts、online.ts、mediaSources.ts、downloads.ts | 对同一媒体验证分段的起点、终点、总长和声明长度。探测时保留首段字节，取消传给上游。播放和下载独立解析。tests/unit/media-response.test.ts、tests/unit/recovery.test.ts 及下载窗口覆盖模拟异常与完整文件 |
| 在线服务实测 | [分站清单](../architecture/sources.md#electron-0120-分站验收) | 目录、媒体首段、解码和完整本地写盘分别记录。权限、加密、限流、域名、证书和站点返回差异仍然存在 |

## 0.11.0 搜索、播放、下载与推荐

| Java 入口 | Electron 实现 | 验收与差异 |
|---|---|---|
| PlaylistInfoReq、歌单资源页 | shared/playlist.ts、services/playlistInfo.ts、PlaylistHeader.tsx、Discover.tsx | 十站卡片与资料同名，资料、曲目独立失败重试。32 项滚动追加保留跨页重复项。哔哩哔哩只有节选，酷狗全局 ID 返回受限 |
| QiMusicSearchReq、QiSearchSuggestionReq、QiNewMusicReq、QiPlaylistInfoReq | qiDirectory.ts、providers.ts、otherCatalogue.ts、extendedProfile.ts | 歌曲搜索 30 条，推荐歌单 8 张，首张 30 + 17 首。合约覆盖联想、专辑分页、歌单分页 |
| QiMusicUrlReq、QiMusicInfoReq、QiMvUrlReq | mediaSources.ts、online.ts、qiVideo.ts、main/media.ts | 原源搜索、新歌、歌单实播及 1280×720 MV。歌词只接受同 ID 和限定来源。无下载许可时拒绝写盘 |
| MusicSourceMatcher、歌曲和下载权限 | shared/access.ts、online.ts、mediaSources.ts、main/library.ts | 聚合搜索与换源并发上限 6。酷我标准音质与高音质分开。QQ 下载单独检查。酷狗 1002 进入一分钟退避 |
| 搜索与列表交接 | Library.tsx、Discover.tsx、tests/e2e/playlist-ui.mjs、tests/e2e/source-retry.mjs | 来源及 ID 规范化，收藏、返回、滚动续页、末页和单源重试通过。见[逐站实测](../architecture/sources.md#electron-0110-分站验收) |

## 0.10.0 搜索、播放、下载与推荐

| Java 行为 | Electron 实现 | 证据与边界 |
|---|---|---|
| QsMusicSearchReq、GgMusicSearchReq、TrackCover | providers.ts、sodaCover.ts | 汽水主接口按 20 条偏移，备用取至多 200 条后每页 30 条。咕咕对一次返回的列表本地分页。tests/unit/source-pages.test.ts 验证了权限标记及封面模板 |
| HfCatalog、GgMusicMenuReq | forumCatalogue.ts、related.ts | 按页面区分曲名歌手顺序，过滤公告、当前帖子与其他域名。相关推荐和原站歌手入口已测试 |
| QQ 相似歌曲、相关歌单、相关视频 | services/related.ts、Library.tsx、Discover.tsx | 歌曲和歌单单独容错。在线相似歌曲已解码，歌单和视频非空结果待验 |
| BiUserInfoReq、BiMvMenuReq | biliAudio.ts、stations.ts、shared/related.ts、mediaSources.ts | 作者音频与视频分开。分集身份包含 BV、页码和 CID，评论关联主视频。tests/e2e/source-retry.mjs 验证第二集、备用地址、MP4 写盘和离线解码 |
| 多个媒体地址 | online.ts、mediaSources.ts | QQ、哔哩哔哩、汽水同档地址至多三个。仅网络中断或可重试状态切换节点，保留 Range。tests/unit/source-navigation.test.ts 覆盖试听、取消、失效分集、权限拒绝及缓存 |
| 用户、作者、电台与影人子页 | extendedProfile.ts、fiveSing.ts、gallery.ts、shared/profiles.ts | 6 站关注与粉丝，5sing 三类作品，网易云订阅者与歌手粉丝、猫耳配音、好看作者、豆瓣作品与合作影人、千千专辑。见[分站实测](../architecture/sources.md#electron-0100-分站验收)和 tests/unit/source-pages.test.ts |
