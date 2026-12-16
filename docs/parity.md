# 行为核对

| Java 入口 | 行为 | 目标文件 | 验证 |
|---|---|---|---|
| QueueOrder | 随机轮次、重排、上一个、预加载 | src/core/queue.ts | tests/core.test.ts |
| LyricParser、FoliaTimeline | 同名歌词、行内偏移、绝对播放时钟 | src/core/lyrics.ts | tests/core.test.ts |
| LibraryConfig、ConfigStore | 压缩配置、列表、混合项 | src/core/legacy.ts | tests/core.test.ts |
| MainFrame、PlaybackPage | 导入、切歌、定位、恢复 | src/renderer | tests/app.mjs 已验证 |
| TrackScanner、AudioFile、SortMethod、TrackSorter | 多文件导入、元数据与 10 种排序，兼容原版排序编号 | src/services/scan.ts、src/core/lists.ts | 10 种升降序及空标题、重复项、旧编号单测通过。中文使用系统排序规则，生僻字同序性未全部验证 |
| LibraryBulkAction | 统一歌单、指定目标导入、失效文件检查、重读标签、行拖动、保存顺序、清空、倒序与去重 | src/renderer/src/Library.tsx、src/main/index.ts | 实测旧版两类歌单均可导入和检查文件。整表操作在筛选时禁用 |
| MetadataField、MetadataEditor | 18 字段、四页编辑器、封面与文件属性 | src/services/tagValues.ts、src/services/metadata.ts、src/renderer/src/Tags.tsx | 合成 WAV、MP3、FLAC、AIFF、Ogg Vorbis、Opus 和 M4A 往返，混合值、清空、备份验证通过。其他播放器对自定义字段的兼容性尚未全验 |
| QsTrackReq、LzMusicUrlReq、LzMvUrlReq | 汽水按权限分开选播放和下载音质，李志站尝试标准音质或首集免费线路 | src/services/mediaSources.ts | 汽水非会员样本在 Electron 直接解码，李志站音乐和视频返回 403。见[分站结果](sources.md) |
| PlayMode | 模式值、手动与自动队尾 | src/core/queue.ts | 单元测试已验证 |
| GstMediaSession | GStreamer 回退转 PCM | src/main/media.ts | 转码和 WASAPI 共享协商通过，独占未做硬件验收 |
| AudioEffectSettings | 十段及参数均衡、音调、声场、混响、压缩、ReplayGain、FIR | src/renderer/src/audio.ts | 倍频与 FIR 静音回归通过，未做全套声学对比 |
| SpectrumReader | 真实频率采样 | src/renderer/src/audio.ts | 440 和 880 Hz，96 个分析频带与 8 种频谱绘制已验证 |
| LyricListStyle、FoliaObsSource | 动效 ID、时钟、歌词和频谱 | src/renderer/src/Folia.tsx、src/folia/stage.jsx | 56 种本地动效逐项渲染并检查外部请求 |
| DesktopLyric、MiniPlayer | 显隐、置顶、播放联动 | src/renderer/src/App.tsx | 窗口测试通过，贴边收起已实现，待多屏实测 |
| ThemeRepository | LMT v2 归档及读取 | src/core/theme.ts | 单元与窗口测试通过 |
| ConfigStore | 主文件损坏、重复导入、备份 | src/main/library.ts | 合成数据验证通过，用户配置未读取 |
| MusicSourceMatcher、MusicSourceChecks | 版本、编号、多人署名、繁简、双语标题、影视出处、时长补查与二次排名 | src/core/match.ts、src/services/online.ts | tests/recording.test.ts 复现 Java 固定样本。自动匹配缺少歌手或弱证据时更保守，尚未建立真实录音误配率 |
| RecPlaylistTagReq、HotPlaylistTagReq | 分站分类、聚合去重、标签进歌单和翻页 | src/services/playlistTags.ts、src/services/discover.ts | [5 站标签](tags-check.json)均能打开歌单，酷狗目录只有 3 类 |
| QsRecommendPlaylistReq、QsPlaylistInfoReq | 推荐、发现、歌单曲目、搜索建议和歌手专辑 | src/services/otherCatalogue.ts、src/services/profiles.ts | [推荐和精选](catalog-check.json)均有数据，歌单与建议的歌手详情返回不同。播放入口仍在原站 |
| BiRecommendPlaylistReq、MgNewAlbumReq | 哔哩哔哩追加两个歌单榜，咪咕新碟按原始位置分页过滤非专辑项 | src/services/stations.ts | tests/playlists.test.ts 通过。哔哩哔哩歌单内歌曲接口 404，咪咕专辑详情样本为空 |
| DownloadToolBar、DownloadQueue | 歌曲和 MV 目录、批量重试、取消、移除、定位和离线播放 | src/main/downloads.ts、src/renderer/src/DownloadList.tsx | tests/download-ui.mjs 与 tests/recovery.test.ts 验证默认取消、保留文件、状态切换和重启 |
| NcCommentReq、QqCommentReq | 区分节目与歌曲、最新和热评翻页、回复、引用及点赞数 | src/services/comments.ts、src/renderer/src/Comments.tsx | [翻页实测](threads-check.json)和[模拟界面](screenshots/comments.png)，节目样本无评论，非全部站点可翻页 |
| SdkSearchQueries | 19 个来源入口，歌曲聚合 10 个渠道，节目聚合网易云、喜马拉雅与猫耳 | src/services/online.ts、src/services/discover.ts | 歌手与专辑跳转、节目分页和部分失败见 tests/surfaces.mjs、tests/catalogue.test.ts |
| SdkRecommendations | 分站榜单、精选、推荐、电台、歌手、新歌与视频 | src/shared/catalogue.ts、src/services/catalogue.ts、src/services/stations.ts、src/services/otherCatalogue.ts | [逐来源清单](sources.md)，接口失败与空内容分开核对 |
| SdkResourceDetails | 分类浏览、详情返回、跨来源收藏、分站重试 | src/services/discover.ts、src/core/legacy.ts | 同号 ID、超过安全整数的 ID 和旧版收藏一次迁移测试通过 |
| 评论 | 歌曲、视频、部分榜单、歌单等的评论、热评与回复 | src/services/comments.ts、src/renderer/src/Comments.tsx | [14 个来源实测](comments-check.json)，9 个有非空样本，未对齐所有评论分页和子回复 |
| 关联菜单 | 相似歌曲、关联歌单、专辑、视频、歌手与广播剧 | src/services/related.ts、src/renderer/src/Discover.tsx | [11 组样本](related-check.json)，8 组返回内容。已验证窗口进入与返回 |
| MusicUrlReq | 播放预检、不同画质、分段读取、来源权限与链接过期刷新 | src/services/mediaSources.ts、src/services/online.ts | [范围探测](stream-check.json)，未对齐所有格式与音质 |
| ResourceBrowser | 榜单、在线列表、歌手和用户 | src/renderer/src/Discover.tsx | NC、KG、QQ、KW 及 ALL 窗口验证通过，逐项响应见 [目录记录](catalog-check.json) |
| DownloadTransfer | 临时文件、重试、取消、同名策略 | src/main/downloads.ts | 离线模拟响应、真实落盘、来源和码率标识，合成 FLAC 整首回读并解码通过，线上仅测分段 |
| VideoController、频谱 | 画面变色与音频峰值变化、连切、隐藏时钟 | tests/timing.mjs | [便携包观测](timing-packaged.json)检出六次画面和频率变化，物理延迟待测 |
| VideoController | 本地视频、暂停、外挂字幕 | src/renderer/src/App.tsx、src/core/subtitles.ts | WebM、SRT、fMP4 HLS、NC、HK、BI 与 FA 在线画面、暂停换画质和关闭恢复通过 |
| VideoController 音轨和字幕 | 本地 HLS 主清单、双 AAC 音轨、双语 WebVTT、关闭字幕 | src/services/hls.ts、src/renderer/src/Tracks.tsx | 工作区 tests/multitrack.mjs 与 --packaged 通过，峰值 422 → 891 → 422 Hz，暂停时字幕切换不改变位置。其他容器待验 |
| SettingDialog | 即时生效及持久化 | src/renderer/src/Options.tsx | 13 组可导航，主题背景和快捷键等持久化已验，部分子项仍缺 |
| BackgroundPreset、Artwork、BackgroundAnimator | 选择素材、切换场景、渲染、切歌过渡与音频联动 | src/shared/appearance.ts、src/core/artwork.ts、src/renderer/src/Ambient.tsx | [11 种样式、7 种运动、8 套预设](appearance.md)已在真实窗口验证，纹理采样及滤镜有差异 |
| CoverMotion、LyricRowMotion、LyricWordMotion | 打开播放页、暂停和恢复、逐字高亮与换行 | src/core/motion.ts、src/renderer/src/Cover.tsx、src/renderer/src/lyrics.tsx | 弹簧及长音曲线单测、[播放页](screenshots/java-motion-playback.png)与窄窗已验证，多种字体与 DPI 下的细节待核对 |
| PlaybackPolicy | 连续失败后停止，同一歌曲重复入队 | src/core/failures.ts | tests/recovery.test.ts 及真实窗口已验证 |
| QueueOrder | 查找不筛选，定位下一处，连切后忽略旧的定位请求 | src/renderer/src/Library.tsx、src/main/index.ts | tests/app.mjs 通过 |
| PlaybackQueuePanel、QueueToolBar | 在当前页展开、定位、收藏、移除、查找、重排和撤销 | src/renderer/src/Queue.tsx、src/core/queueView.ts | [浮窗](screenshots/widgets-queue.png)和重复项操作已验证，浮窗增加多选 |
| PlayModeMenu、PopupMotion、SegmentedControl | 选中标识、键盘导航、分段切换、滑动高亮 | src/renderer/src/Popups.tsx、Controls.tsx、widgets.css | [菜单和分类](widgets.md)已验证，使用浏览器原生下拉列表 |
| TimeSliderUI、PlaybackProgress | 悬停预览、缓冲范围、拖动与取消 | src/renderer/src/Progress.tsx | [真实窗口](screenshots/widgets-progress.png)已验证，迷你窗仅显示播放位置 |
| TrackBadges | 区分来源和文件格式，适应明暗背景 | src/renderer/src/TrackBadges.tsx | 本地徽标和双主题已验证，未确认的在线音质档位不显示 |
| 本地文件 | 列表移除与回收站分离，单独确认路径，复核文件身份 | src/main/recycle.ts | 模拟回收站通过，未操作用户文件 |
| TrackScanner | 检查文件及重新可读后清除标记 | src/main/audit.ts | tests/recovery.test.ts 通过 |
| DesktopLyricView、DesktopLyricPreview、DesktopLyricToolbar | 桌面歌词与独立预览、字宽定位、翻页、跟唱过渡、字号与布局工具栏 | src/renderer/src/DesktopLyrics.tsx、DeskLine.tsx | 已验证独立窗口、长句、两行译文、减少动画与窄窗 |
| MenuSurface、SlidingSelection、ScrollMotion、VerticalEdgeFade | 长菜单、键盘导航、选中块、滚动阻尼和边缘渐隐 | src/renderer/src/Popups.tsx、Interactions.ts、components.css | 已验证滚轮换向、键盘进出子菜单及焦点恢复 |
| CustomSlider、CustomSpinner、EqualizerGraph | 数值调节、撤销拖动、十段和五段频响 | src/renderer/src/Inputs.tsx、Equalizer.tsx | 已验证曲线联动、长按微调和按键操作 |
| MainFrame、MiniPlayer | 窗口记忆与断屏恢复 | src/core/layout.ts | 已验证负坐标、显示器移除的计算，待多屏实测 |
| ThemeManager | 预览后另存副本，收藏、归档与恢复 | src/renderer/src/Options.tsx、src/main/index.ts | tests/features.mjs 通过 |
| DownloadTransfer | 独立歌词、跟随音频改名、保护同名文件、打开位置 | src/main/downloads.ts | tests/recovery.test.ts 通过，在线分段见 [媒体记录](stream-check.json) |
| LightMusic-Updater | 安装包校验、升级、回滚 | scripts/archive.mjs、scripts/smoke.mjs | 签名、下载校验、安装替换及模拟回滚已测，正式发布源待配置 |
| BehaviorConfig、PlaybackPreferences | 主窗、迷你、托盘启动，固定或静音，记忆音源、排序和播放位置，恢复策略 | src/core/behavior.ts、src/main/index.ts | tests/behavior.test.ts、tests/behavior-ui.mjs，固定音量及重启暂停已验证 |
| ShortcutBindings、WindowConfig | 12 组 AWT 快捷键、桌面歌词布局、宽度、对齐、倒计时、隐藏策略 | src/core/behavior.ts、src/renderer/src/App.tsx | 合成配置与桌面歌词在视频期间隐藏、恢复已验证 |
| QueueSelection、FailedTrackSkip | 双击行为、重复项、失败计时取消与次数上限 | src/core/queue.ts、src/core/failures.ts | 选择新歌曲 2 秒后原失败计时器未切歌 |
| LyricAlignment、LyricDataChecks | 继承偏移，结束标记，单次匹配，整段错位校正，纯文本对齐 | src/core/alignment.ts、src/core/lyrics.ts | tests/alignment.test.ts，超大输入有内存保护 |
| NcLyricReq、DownloadLyrics | YRC 绝对毫秒转 LML 行内偏移，普通歌词回退，单独下载与随音频保存 | src/core/neteaseLyrics.ts、src/main/downloads.ts | 合成 YRC 落盘通过，在线仅抽到普通歌词 |
| LyricStylePicker | 过滤、星标与最近四项 | src/renderer/src/Options.tsx | [样式窗口](screenshots/style-library.png)，重启回读 |
| AudioDevices、AudioOutputSettings | Windows 输出设备、重采样质量和低延迟选项 | src/services/endpoints.ts、src/services/wasapi.ts | 默认及显式端点静音共享协商通过，未做独占及热插拔测试 |
| ArtistMenu、UserMenu | 作品、专辑、MV、公开歌单、电台与订阅 | src/services/profiles.ts、src/shared/profiles.ts | [13 组入口](profile-check.json)，27 个子页中 18 个非空 |
| DownloadQueue、QueueSelection | 在下载管理中离线播放已完成任务 | src/main/downloads.ts、src/main/index.ts | tests/download-ui.mjs，切断网络后读取 440 Hz FLAC 和旁挂歌词 |
| VideoController | 手动选错视频保留原会话，自动连播跳过损坏文件并恢复原曲 | src/main/index.ts、src/renderer/src/audio.ts | tests/behavior-ui.mjs，真实 HLS 解码，手动触发媒体结束事件 |
| MiniPlayer | 迷你窗、队列、播放、窗口和歌曲操作 | src/renderer/src/MiniPlayer.tsx、src/shared/miniActions.ts | tests/mini-ui.mjs、tests/behavior-ui.mjs，440 Hz 和音量状态已验 |
| MiniPlacement、MiniDock、WindowConfig | 四边停靠、千分比位置、宽度、贴边收起和快捷菜单 | src/core/mini.ts、src/main/miniDock.ts、src/main/resize.ts | tests/tools.test.ts、tests/track-tools.mjs。负坐标与几何边界用合成屏幕，实际窗口验证右侧、底部及重启 |
| SheetReq、NcSheetReq | 曲谱搜索、筛选、多页预览、放大与缩小 | src/services/sheets.ts、src/renderer/src/TrackTools.tsx | 实际歌曲返回 10 行，抽查预览为空。图片代理和翻页用受控输入 |
| MainFrame、MV 搜索 | 曲目右键与迷你窗可按歌名、歌手查找 MV | src/renderer/src/TrackTools.tsx | tests/track-tools.mjs 验证聚合、分站及翻页，原站结果依赖接口 |
| DownloadConfig、Task、DownloadTransfer | 旧记录文件名、格式、重新关联、空闲超时、错误原因、取消与临时文件归属 | src/core/legacy.ts、src/main/downloads.ts、src/renderer/src/DownloadList.tsx | tests/migration.test.ts、tests/recovery.test.ts、tests/download-ui.mjs。旧绝对路径不自动关联 |
| MgTrackReq | 按公开频道查询完整媒体，区分下载许可 | src/services/mediaSources.ts | tests/tools.test.ts 与 node tests/public-streams.mjs MG。原站 MPEG 实测，未获下载许可 |

## 0.8.0 音源、搜索与下载

以下在线状态仅针对 2026-12-16 的样本。来源逐项输入、返回数量和错误见[19 站对照表](sources.md#electron-090-分站验收)，交付文件及复测结果见[验收记录](verification.md)。

| Java 入口与输入 | 预期和 Electron 实现 | 证据与状态 |
|---|---|---|
| NetResourceSource、聚合搜索与推荐 | 选择全部音源，单独重试失败来源。主进程和 Library、Discover 保留原来源、结果、搜索历史和位置 | tests/source-retry.mjs 在开发版与成品通过。已验证指定来源补回，不承诺失败服务自动恢复 |
| NcPlaylistInfoReq，超过首批歌曲的歌单与榜单 | services/discover.ts 按 trackIds 排序、补详情、保留重复项并分成每页 30 条 | 已验证 31 条乱序应答及 77、93 首真实歌单。没有详情的 ID 不生成占位歌曲 |
| NcNewMusicReq、NcNewAlbumReq、MgArtistListReq 等 | shared/recommendations.ts 映射歌手、地区新歌、新碟与酷我 MV 分类。返回第一页并记住当前分类，聚合仅查支持站点 | 网易云、QQ、酷狗、咪咕有实测结果。酷我 MV 受阻。其他 Java 分类仍待逐站核对 |
| MgArtistInfoReq、MgArtistSearchReq | stations.ts 解析歌手作品的 songItem 和平铺列表。全站检索受限时匹配公开目录并标明范围 | 两类歌手各返回 50 首。目录命中「夜曲」并取得歌词。全站搜索 403、新碟详情为空，部分完成 |
| QsArtistInfoReq、QsArtistMenuReq | sodaArtist.ts 按歌手和作品类型保存下一页游标。合法空页和非法结构分开 | tests/source-parity.test.ts 游标测试通过。部分歌手匿名返回空页 |
| HfMusicUrlReq、GgMusicUrlReq | forum.ts、online.ts 解析原帖明确指定的播放器，保留帖子身份。下载重新请求并核对授权 | 两站均从酷我实际解码。本次真实样本无下载授权。合成许可及拒绝、任务来源、文件内容均已验证 |
| FsMusicUrlReq | online.ts 从 SQ、HQ、LQ 按音质上限回退，拒绝受限下载 | 合成测试通过。真实搜索和取流遇到证书域名错误，受阻 |
| QiMusicUrlReq、QiMvUrlReq、YyMvSearchReq、YyMvUrlReq | mediaSources.ts 和 providers.ts 解析音频、MV 清晰度、试听标记、许可和搜索游标。界面及迁移覆盖 1440p 档 | 已实现并通过模拟测试。线上千千返回 22001，音悦台域名解析失败 |
| DownloadTransfer、在线下载与回放 | downloads.ts 按实际媒体来源记录质量、结果与字节，写完后发布并可离线重播 | tests/download-ui.mjs 合成 FLAC 文件和歌词逐字节核对通过。真实在线只做分段抽样 |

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
| 真实取流与文件保存 | tests/stream-live.mjs、tests/online-parity.test.ts、tests/download-ui.mjs | [分站记录](sources.md)区分取流和解码。额外 11 站通过模拟下载、文件发布和内容核对，未开展线上整首下载 |

