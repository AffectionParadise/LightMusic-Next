# Java 与 Electron 设置核对

> 2026-12-17 · [迁移进度与逐项实测](java-next-implementation.md)。新增“记住曲库页面和收藏分类”“侧栏显示一言”“视频专注模式”、FIR 延迟补偿及音乐目录管理。下方原始控件清单沿用首次走查时的路径与统计。

基准为本地 Java 仓库 `5f2ce0fe`。核对范围为设置窗口及其打开的歌词、音效、频谱、主题、备份、快捷键等相关面板。按功能对应，不要求两个客户端使用相同后端。

## Java 设置入口和行为

| Java 入口 | Electron 入口 | 核对结果 |
| --- | --- | --- |
| SettingDialog · General | 常规、外观、本地音乐、搜索与推荐、关于 | 语言、启动、关窗、更新检查、窗口、历史上限。播放和分类搜索历史支持 0，调低后立即裁剪，分类搜索重启按当前上限恢复。 |
| SettingDialog · Appearance | 外观 | 字体、窗口和导航分组、8 个导航入口、播放器按钮、两种封面效果。减少列表动画独立于全局动画，迁移时分别读取。 |
| SettingDialog · Theme | 主题与配色、背景编辑器 | 明暗五种选择、主题／封面／融合、底栏遮罩、可读性、全局动画、Folia、频谱、桌面独立色。无封面回退主题。自动模式参考主题图片或封面，使用明暗切换阈值。 |
| SettingDialog · Lyrics | 歌词、歌词选项、桌面歌词 | 样式库、对齐、偏移、恢复跟随、三种布局、三种背景、预览、置顶、锁定、模拟、倒计时、标题和视频隐藏。预览底图是临时选择。原文字形和繁体开关独立，旧版 tw 迁移保留。 |
| SettingDialog · Mini | 迷你模式及其菜单 | 置顶、停靠、自动隐藏、歌词、宽度。拖动位置单独保存。 |
| PreferenceSettings | 常规、本地音乐、搜索与推荐、播放、网络与缓存 | 初始音量、视频音量、控制栏延时、最短时长、排序、音源记忆、搜索建议与热搜、每批条数。排序读取 Java 的 sortMethod 及顶层 sortOrder。调整视图顺序不会直接改写歌单。 |
| PlaybackSettingsPage | 播放及音效面板 | 音质、画质、无损偏好、视频、步长、时间显示、队列、失败跳过、衔接、预加载、淡化、响度、续播和保留音效。用合成音频观察无缝边界和交叉混音。 |
| OutputSettingsPage | 音频输出 | 设备、模式、重采样、低延迟、请求格式、采样率、音效旁路。关闭“启用音效处理”可旁路，保留参数。自动采样率修改后需重启。 |
| DownloadSettingsPage | 下载 | 音频和视频目录、任务、重名、音画质、两种命名预设及自定义模板。原始逐字文件和逐行 LRC 可选，支持随歌和独立下载。使用临时目录检查实际文件名、格式、时间及原件保护。 |
| StorageSettingsPage、CacheDetailsCard | 网络与缓存 | 重试、超时、代理、直连磁盘缓存、目录、容量、分类统计、清理。缓存新目录重启后启用，保留旧目录。只在指定父目录下管理专用子目录。0–4096 MiB，转码和在线缓存各自遵守该上限。在线缓存限本次会话，每首最多 128 MiB。 |
| PreferenceSettings · Cleanup | 网络与缓存 | Java 三项对应超限清空、按上限和仅手动。保留 Electron 原有的退出清空。超限清空在退出时检查，等于上限时保留。 |
| EngineSettingsPage | 播放引擎、网络与缓存 | Electron / Chromium 版本、解码能力检测、输出链路、音效参数状态、最近 30 条事件和可选中文字的诊断详情。检测依赖 canPlayType 与 MediaSource，不能保证每个具体文件可解码。缓冲容量和时长放在网络页。 |
| LibraryBackupCard | 本地音乐 → 导入与备份 | 旧版目录／文件导入、备份、合并与替换预览、回滚说明。导入外部备份不会切换本机缓存路径或代理。 |
| ShortcutSettings | 快捷键 | 应用内总开关及 12 个绑定，校验冲突、编辑和恢复。 |
| SettingExplanation、SettingsSearch | 设置内搜索和说明按钮 | 中英文说明，支持键盘展开，最小窗口验证。动作和预览项按所在面板测试，不计入持久偏好数。 |

## 日语假名注音

在“设置 → 歌词”或播放页“歌词选项”开启，默认关闭。先读取 QRC 原生假名和 TTML 注音，再对齐独立假名、音译时间和整行读音。缺失时使用项目内 kuromoji 离线分词，按原文的 UTF-16 位置记录读音。关闭罗马音显示仍可使用原始音译轨。[音源样本和本地歌词优先级](../guides/lyrics-and-sources.md)。例子包括“今日”标注“きょう”，“食べ物”只给“食”和“物”标注“た”和“もの”。保留原歌词、词时间、复制内容和下载原件。主歌词与桌面歌词通过 ruby 显示，逐字分段保留原始时间。Folia 画布使用支持的副字幕轨显示假名读法。

自动模式结合整首原文判断纯汉字行。必要时可在“本曲读音”指定日语。仅原有选项作用于罗马音，假名仍独立运行。专名、多音字、跨语种同形词可能误判，未知词保留原文。切歌、切换字形和快速关闭开关会取消旧转换任务。

## 逐项记录

以下各行都经过单项修改、序列化、恢复以及双语说明断言。另用真实 Library 保存和重新读取组合设置。最后一列记录追加验证，“控件”表示操作渲染控件并从主进程读取变化，实际音频、文件和窗口等结果另列。生效位置以 src 为根目录，列出一个代表位置。

共 207 个字段，自动遍历了 187 个可操作控件。明暗、配色、模板预设和容量输入另有专项界面断言。

### 常规

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 界面语言 | `language` | `main/index.ts` | 中英文切换 |
| 启动界面 | `startup` | `main/index.ts` | 控件、启动恢复 |
| 记住窗口位置和大小 | `rememberWindow` | `main/index.ts` | 控件 |
| 主窗口关闭方式 | `close` | `main/index.ts` | 控件、浏览与恢复 |
| 自动检查更新 | `autoCheckUpdates` | `main/index.ts` | 控件 |
| 自动下载更新 | `autoDownloadUpdates` | `main/index.ts` | 控件 |
| 播放历史上限 | `historyLimit` | `main/library.ts` | 控件、裁剪及重启 |
| 分类搜索历史上限 | `searchLimit` | `main/library.ts` | 控件、裁剪及重启 |
| 记住播放位置 | `savePosition` | `main/library.ts` | 控件 |
| 启动音量模式 | `volumeMode` | `core/behavior.ts` | 控件、启动恢复 |
| 固定启动音量 | `fixedVolume` | `core/behavior.ts` | 控件、启动恢复 |

### 外观

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 窗口尺寸 | `windowSize` | `main/index.ts` | 控件 |
| 窗口阴影 | `shadow` | `main/index.ts` | 控件 |
| 系统材质 | `material` | `main/index.ts` | 背景材质及降级 |
| 界面字体 | `uiFont` | `renderer/src/App.tsx` | 字体加载与切换 |
| 歌词字体 | `lyricFont` | `renderer/src/App.tsx` | 控件 |
| 窗口圆角 | `corners` | `renderer/src/App.tsx` | 控件 |
| 滚轮步长 | `wheelStep` | `renderer/src/App.tsx` | 控件 |
| 全局减少动画 | `reduce` | `renderer/src/App.tsx` | 控件 |
| 减少列表动画 | `reduceListMotion` | `renderer/src/App.tsx` | 控件 |
| 快进快退按钮 | `showSeekButtons` | `renderer/src/App.tsx` | 控件 |
| 曲谱按钮 | `showSheetButton` | `renderer/src/App.tsx` | 控件 |
| 封面弹性 | `coverBounce` | `renderer/src/App.tsx` | 控件 |
| 封面倾斜 | `coverTilt` | `renderer/src/App.tsx` | 控件 |
| 紧凑列表 | `compact` | `renderer/src/Library.tsx` | 控件 |
| 侧栏文字 | `showTabText` | `renderer/src/Library.tsx` | 控件 |
| 推荐 | `recommendTabEnabled` | `renderer/src/Library.tsx` | 控件 |
| 排行 | `rankTabEnabled` | `renderer/src/Library.tsx` | 控件 |
| 歌单 | `playlistTabEnabled` | `renderer/src/Library.tsx` | 控件 |
| 专辑 | `albumTabEnabled` | `renderer/src/Library.tsx` | 控件 |
| 歌手 | `artistTabEnabled` | `renderer/src/Library.tsx` | 控件 |
| 电台 | `radioTabEnabled` | `renderer/src/Library.tsx` | 控件 |
| MV | `mvTabEnabled` | `renderer/src/Library.tsx` | 控件 |
| 用户 | `userTabEnabled` | `renderer/src/Library.tsx` | 控件 |

### 主题

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 主题库 | `theme` | `renderer/src/App.tsx` | 主题试用与恢复 |
| 材质底色浓度 | `glassTint` | `renderer/src/App.tsx` | 控件、背景材质及降级 |
| 底栏遮罩 | `barGlass` | `renderer/src/App.tsx` | 控件 |
| 频谱配色 | `spectrumColor` | `renderer/src/App.tsx` | 控件 |
| 跟随主题、自动、浅色、深色 | `appearanceMode` | `core/palette.ts` | 五种模式 |
| 跟随系统 | `followOS` | `core/palette.ts` | 五种模式 |
| 封面或主题配色 | `coverAccent` | `core/palette.ts` | 三种来源及无封面回退 |
| 融合强调色 | `blendCover` | `core/palette.ts` | 三种来源及无封面回退 |
| 可读性保护 | `readable` | `renderer/src/Ambient.tsx` | 控件 |
| 背景模糊 | `blur` | `shared/appearance.ts` | 控件 |
| 背景明暗遮罩 | `shade` | `shared/appearance.ts` | 控件 |
| Folia 配色 | `foliaColor` | `renderer/src/Folia.tsx` | 控件 |
| 歌词样式 | `style` | `renderer/src/Folia.tsx` | 主题与歌词样式切换 |

### 频谱

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 显示频谱 | `spectrum` | `renderer/src/App.tsx` | 控件、8 种样式 |
| 绘制样式 | `spectrumType` | `renderer/src/Spectrum.tsx` | 控件、8 种样式 |
| 频率上限 | `spectrumMax` | `renderer/src/Spectrum.tsx` | 控件 |
| 采样间隔 | `spectrumStep` | `renderer/src/Spectrum.tsx` | 控件 |
| 响应速度 | `spectrumResponse` | `renderer/src/Spectrum.tsx` | 控件 |
| 渐变 | `spectrumGradient` | `renderer/src/Spectrum.tsx` | 控件 |
| 峰值保持 | `spectrumPeak` | `renderer/src/Spectrum.tsx` | 控件 |
| 透明度 | `spectrumAlpha` | `renderer/src/Spectrum.tsx` | 控件 |
| 帧率上限 | `spectrumFps` | `renderer/src/Spectrum.tsx` | 控件、帧率和降级采样 |
| 节能 | `powerSave` | `renderer/src/Spectrum.tsx` | 控件、帧率和降级采样 |

### 歌词

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 时间偏移 | `offset` | `renderer/src/lyrics.tsx` | 控件、逐字、和声、双语回放 |
| 主歌词对齐 | `lyricAlign` | `renderer/src/lyrics.tsx` | 控件 |
| 主歌词字号 | `fontSize` | `renderer/src/lyrics.tsx` | 控件 |
| 手动滚动后跟随延迟 | `follow` | `renderer/src/lyrics.tsx` | 控件 |
| 译文 | `translation` | `renderer/src/lyrics.tsx` | 控件、逐字、和声、双语回放 |
| 逐字高亮 | `wordByWord` | `renderer/src/lyrics.tsx` | 控件、逐字、和声、双语回放 |
| 逐行歌词模拟逐字 | `simulateLyrics` | `renderer/src/lyrics.tsx` | 控件、逐字、和声、双语回放 |
| 日语罗马音 | `romaji` | `main/work.ts` | 控件、日语及混合语种样本 |
| 独立平假名注音 | `furigana` | `main/work.ts` | 控件、逐字、桌面、开关与重启 |
| 繁体歌词 | `traditionalLyric` | `main/work.ts` | 控件 |
| 原文与简体 | `script` | `main/work.ts` | 控件 |

### 桌面歌词

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 对齐 | `deskAlign` | `renderer/src/DesktopLyrics.tsx` | 控件、桌面歌词窗口 |
| 单行、双语、下一行 | `deskMode` | `renderer/src/DesktopLyrics.tsx` | 控件、桌面歌词窗口 |
| 模拟逐字 | `deskSimulate` | `renderer/src/DesktopLyrics.tsx` | 控件、桌面歌词窗口 |
| 倒计时 | `deskCountdown` | `renderer/src/DesktopLyrics.tsx` | 控件 |
| 保留曲名 | `deskTitle` | `renderer/src/DesktopLyrics.tsx` | 控件 |
| 底衬样式 | `deskBackground` | `renderer/src/DesktopLyrics.tsx` | 控件 |
| 底衬透明度 | `deskShade` | `renderer/src/DesktopLyrics.tsx` | 控件 |
| 歌词透明度 | `opacity` | `renderer/src/DesktopLyrics.tsx` | 控件 |
| 字号 | `deskSize` | `renderer/src/DesktopLyrics.tsx` | 控件、桌面歌词窗口 |
| 独立配色 | `desktopIndependent` | `renderer/src/DesktopLyrics.tsx` | 控件 |
| 文字颜色 | `desktopText` | `renderer/src/DesktopLyrics.tsx` | 控件 |
| 已唱颜色 | `desktopAccent` | `renderer/src/DesktopLyrics.tsx` | 控件 |
| 置顶 | `deskTop` | `main/desktop.ts` | 控件、桌面歌词窗口 |
| 锁定 | `lock` | `main/desktop.ts` | 控件、桌面歌词窗口 |
| 回到桌面时平滑移动 | `deskReturnMotion` | `main/desktop.ts` | 控件、桌面歌词窗口 |
| 播放视频时隐藏 | `hideDeskVideo` | `main/index.ts` | 控件 |

### 迷你

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 置顶 | `miniTop` | `main/index.ts` | 控件 |
| 贴边隐藏 | `miniHide` | `main/miniDock.ts` | 控件、迷你窗与停靠 |
| 停靠边 | `miniEdge` | `main/miniDock.ts` | 迷你窗与停靠 |
| 窗口宽度 | `miniWidth` | `main/miniDock.ts` | 控件、迷你窗与停靠 |
| 停靠相对位置 | `miniPosition` | `core/mini.ts` | 迷你窗与停靠 |
| 跟随歌词 | `miniLyric` | `renderer/src/App.tsx` | 控件、迷你窗与停靠 |

### 播放

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 音质偏好 | `playQuality` | `shared/quality.ts` | 控件 |
| 优先无损 | `preferLossless` | `shared/quality.ts` | 控件 |
| 播放顺序 | `mode` | `main/index.ts` | 切换模式及取消预载 |
| 视频画质 | `mvQuality` | `main/index.ts` | 控件 |
| 失败自动跳过 | `skipFailed` | `main/index.ts` | 控件 |
| 连续跳过上限 | `skipLimit` | `main/index.ts` | 控件 |
| 双击队列策略 | `doubleClick` | `main/index.ts` | 控件 |
| 停止淡出 | `fadeStop` | `main/index.ts` | 控件、混音采样 |
| 切歌保留音效 | `keepEffects` | `main/index.ts` | 控件 |
| 启动续播 | `autoResume` | `main/index.ts` | 控件 |
| 失败换源 | `autoSwitch` | `main/index.ts` | 控件 |
| 自动升级音质 | `autoUpgrade` | `main/index.ts` | 控件 |
| 第三方解析 | `javaResolvers` | `main/index.ts` | 控件 |
| 视频结束恢复歌曲 | `resumeVideo` | `main/index.ts` | 控件 |
| 视频结束方式 | `videoMode` | `main/index.ts` | 控件、视频与字幕 |
| 音量 | `volume` | `renderer/src/audio.ts` | 播放与暂停 |
| 静音 | `mute` | `renderer/src/audio.ts` | 播放与暂停 |
| 音乐倍速 | `speed` | `renderer/src/audio.ts` | 控件 |
| 视频倍速 | `videoSpeed` | `renderer/src/audio.ts` | 控件 |
| 视频音量 | `videoVolume` | `renderer/src/audio.ts` | 键盘切换独立与共享音量 |
| 视频独立音量 | `separateVideoVolume` | `renderer/src/audio.ts` | 控件、键盘切换独立与共享音量 |
| 本地预加载 | `preload` | `renderer/src/audio.ts` | 控件 |
| 在线曲目提前准备时长 | `preloadSeconds` | `renderer/src/audio.ts` | 控件 |
| 切歌衔接 | `transition` | `renderer/src/audio.ts` | 控件、混音采样 |
| 交叉淡化时长 | `crossfadeSeconds` | `renderer/src/audio.ts` | 控件、混音采样 |
| 淡化曲线 | `crossfadeCurve` | `renderer/src/audio.ts` | 控件 |
| 平滑暂停 | `smoothPause` | `renderer/src/audio.ts` | 控件 |
| 首尾淡化 | `fade` | `renderer/src/audio.ts` | 控件 |
| 歌曲快进步长 | `seekStep` | `renderer/src/App.tsx` | 控件 |
| 视频快进步长 | `videoSeek` | `renderer/src/App.tsx` | 控件 |
| 歌曲显示剩余时间 | `remaining` | `renderer/src/Progress.tsx` | 控件 |
| 视频显示剩余时间 | `videoRemaining` | `renderer/src/Progress.tsx` | 控件 |

### 视频

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 仅视频 | `videoOnly` | `renderer/src/Video.tsx` | 控件 |
| 全屏控制栏隐藏延时 | `videoHideMs` | `renderer/src/Video.tsx` | 控件 |
| 字幕偏移 | `subtitleOffset` | `renderer/src/Video.tsx` | 控件、视频与字幕 |
| 字幕字号 | `subtitleSize` | `renderer/src/Video.tsx` | 控件、视频与字幕 |

### 音频输出

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 共享设备 | `device` | `renderer/src/audio.ts` | 控件 |
| 系统共享或 WASAPI | `output` | `renderer/src/audio.ts` | WASAPI 共享协商 |
| 自动采样率 | `autoRate` | `renderer/src/audio.ts` | 控件 |
| 处理采样率 | `rate` | `renderer/src/audio.ts` | 控件 |
| WASAPI 端点 | `nativeDevice` | `main/index.ts` | WASAPI 共享协商 |
| 低延迟 | `lowLatency` | `main/index.ts` | 控件、WASAPI 共享协商 |
| 重连后恢复所选设备 | `restoreOutput` | `main/index.ts` | 控件、模拟端点重连与 WASAPI 协商 |
| 所选设备断开时暂停 | `pauseOnDisconnect` | `main/index.ts` | 控件、播放中断开及重连后保持暂停 |
| 重采样质量 | `resampleQuality` | `main/index.ts` | 控件、WASAPI 共享协商 |
| 请求格式 | `depth` | `main/index.ts` | 控件 |

### 音效

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 音效总开关与旁路 | `effectsOn` | `renderer/src/audio.ts` | 控件、旁路和诊断状态 |
| 均衡器 | `eq` | `renderer/src/audio.ts` | 控件、均衡器图与键盘 |
| 左右平衡 | `pan` | `renderer/src/audio.ts` | 控件 |
| 高通 | `high` | `renderer/src/audio.ts` | 控件 |
| 低通 | `low` | `renderer/src/audio.ts` | 控件 |
| 单声道 | `mono` | `renderer/src/audio.ts` | 控件 |
| 变速变调联动 | `tape` | `renderer/src/audio.ts` | 控件 |
| 音高 | `pitch` | `renderer/src/dsp.ts` | 控件、音频采样 |
| 立体声宽度 | `stereo` | `renderer/src/dsp.ts` | 控件 |
| 人声消除 | `karaoke` | `renderer/src/dsp.ts` | 控件 |
| 回声延迟 | `echoDelay` | `renderer/src/dsp.ts` | 控件 |
| 回声反馈 | `echoFeedback` | `renderer/src/dsp.ts` | 控件 |
| 回声混合 | `echo` | `renderer/src/dsp.ts` | 控件 |
| 混响 | `reverb` | `renderer/src/dsp.ts` | 控件 |
| 空间大小 | `room` | `renderer/src/dsp.ts` | 控件 |
| 混响反馈 | `reverbFeedback` | `renderer/src/dsp.ts` | 控件 |
| ReplayGain | `replay` | `renderer/src/dsp.ts` | 控件 |
| 专辑增益 | `albumGain` | `renderer/src/dsp.ts` | 控件 |
| 压缩器 | `compress` | `renderer/src/dsp.ts` | 控件 |
| 压缩阈值 | `threshold` | `renderer/src/dsp.ts` | 控件 |
| 压缩比 | `ratio` | `renderer/src/dsp.ts` | 控件 |
| 限幅器 | `limiter` | `renderer/src/dsp.ts` | 控件 |
| 参数均衡开关 | `parametric` | `renderer/src/dsp.ts` | 控件 |
| 分段增益 | `peaks` | `renderer/src/dsp.ts` | 控件 |
| 中心频率 | `centers` | `renderer/src/dsp.ts` | 控件 |
| 带宽 | `widths` | `renderer/src/dsp.ts` | 控件 |
| FIR 滤波 | `fir` | `renderer/src/dsp.ts` | 控件、音频采样 |
| 滤波系数 | `taps` | `renderer/src/dsp.ts` | 控件、音频采样 |

### 本地

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 递归扫描 | `recursive` | `main/media.ts` | 控件 |
| 最短时长 | `minimum` | `main/media.ts` | 控件 |
| 记住排序 | `rememberSort` | `core/behavior.ts` | 控件、启动恢复 |
| 导入顺序和十种排序字段 | `sort` | `renderer/src/Library.tsx` | 控件、10 种字段与方向 |
| 升降序 | `desc` | `renderer/src/Library.tsx` | 控件、10 种字段与方向 |

### 下载

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 下载音质 | `downloadQuality` | `main/downloads.ts` | 控件 |
| 下载画质 | `mvDownloadQuality` | `main/downloads.ts` | 控件 |
| 并发任务数 | `concurrency` | `main/downloads.ts` | 控件 |
| 重名处理 | `duplicate` | `main/downloads.ts` | 控件、文件命名与重名 |
| 文件名模板与预设 | `downloadPattern` | `main/downloads.ts` | 文件命名与重名 |
| 随歌曲下载歌词 | `downloadLyrics` | `main/downloads.ts` | 控件、实际歌词文件 |
| 逐字原件或逐行 LRC | `verbatimTimeline` | `main/downloads.ts` | 控件、实际歌词文件 |
| 额外保存 LRC | `lyricLrcCopy` | `main/downloads.ts` | 控件、实际歌词文件 |
| 翻译与罗马音副轨 | `downloadLyricTracks` | `main/downloads.ts` | 控件、实际歌词文件 |
| 下载失败换源 | `downloadSwitch` | `main/downloads.ts` | 控件 |
| 保留自定义模板 | `customTemplate` | `renderer/src/Options.tsx` | 预设往返、模板恢复 |

### 搜索

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 默认音源 | `defaultSource` | `renderer/src/Library.tsx` | 控件 |
| 按分类记忆音源 | `rememberSources` | `renderer/src/Library.tsx` | 控件、分类记忆与批次 |
| 搜索与推荐批量大小 | `pageSize` | `renderer/src/Library.tsx` | 控件、分类记忆与批次 |
| 评论批量大小 | `commentPageSize` | `renderer/src/Library.tsx` | 控件、分类记忆与批次 |
| 输入建议 | `suggest` | `renderer/src/SearchPanel.tsx` | 控件 |
| 热搜 | `hotSearch` | `renderer/src/SearchPanel.tsx` | 控件 |

### 网络与缓存

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 媒体代理 | `proxy` | `main/index.ts` | 代理格式校验 |
| 转码清理策略 | `cachePolicy` | `main/index.ts` | 控件、读写与缓存淘汰 |
| 容量上限 | `cacheLimit` | `main/index.ts` | 控件、读写与缓存淘汰 |
| 重试次数 | `connectionRetries` | `renderer/src/audio.ts` | 控件 |
| 媒体超时 | `mediaTimeout` | `main/media.ts` | 控件 |
| 直连音频缓存 | `diskCache` | `main/mediaBuffer.ts` | 控件、读写与缓存淘汰 |
| 预读上限 | `bufferMiB` | `main/mediaBuffer.ts` | 控件 |
| 预读时长 | `bufferSeconds` | `main/mediaBuffer.ts` | 控件 |

### 快捷键

| 选项 | 偏好字段 | 生效位置 | 追加验证 |
| --- | --- | --- | --- |
| 应用内总开关 | `shortcutsOn` | `renderer/src/App.tsx` | 控件 |
| 播放暂停 | `keyToggle` | `renderer/src/App.tsx` | 控件 |
| 上一首 | `keyPrev` | `renderer/src/App.tsx` | 控件 |
| 下一首 | `keyNext` | `renderer/src/App.tsx` | 控件 |
| 快退 | `keyRewind` | `renderer/src/App.tsx` | 控件 |
| 快进 | `keyForward` | `renderer/src/App.tsx` | 控件 |
| 视频全屏 | `keyFull` | `renderer/src/App.tsx` | 控件 |
| 音量增加 | `keyUp` | `renderer/src/App.tsx` | 控件 |
| 音量减少 | `keyDown` | `renderer/src/App.tsx` | 控件 |
| 静音 | `keyMute` | `renderer/src/App.tsx` | 控件 |
| 桌面歌词 | `keyDesktop` | `renderer/src/App.tsx` | 控件 |
| 迷你播放器 | `keyMini` | `renderer/src/App.tsx` | 控件 |
| 主窗口 | `keyHome` | `renderer/src/App.tsx` | 控件 |

## 复测

另见[设备切换、弱网与后续计划](../planning/product-roadmap.md)，包含静音实测与物理设备验证范围。

- `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`。
- `node tests/e2e/settings-parity-ui.mjs` 验证控件、实际主进程状态、日语歌词、注音开关、桌面、缓存目录与重启。测试使用临时配置和静音隐藏窗口。截图及控件列表在 `.scratch/settings-audit/`。
- `node tests/e2e/setting-help-ui.mjs`、`node tests/e2e/preferences-ui.mjs`、`node tests/e2e/behavior-ui.mjs`、`node tests/e2e/features.mjs` 覆盖说明、语言、主题、导入、窗口、历史和恢复。
- `node tests/e2e/appearance.mjs` 分别加 `--settings-ui`、`--lyrics`、`--desktop`、`--mini`、`--spectrum`、`--surfaces`、`--components`、`--player-ui` 和 `--forms`。
- `node tests/e2e/transition-ui.mjs` 用本地测试录音与模拟服务核查混音、切换、缓存命中、批量加载、罗马音和本地读音修正。下载和缓存落盘由 `tests/unit/recovery.test.ts` 与 `tests/unit/settings-parity.test.ts` 使用隔离目录验证。
- `node tests/e2e/app.mjs --wasapi` 在当前 Windows 环境验证共享输出协商、音频处理和重启。共享输出曾有一次协商超时，单独复测协商为 48000 Hz、F32LE。上述测试中未切换实际独占输出、物理插拔音频设备、触发正式包自动更新或逐个访问线上音源。为防打断调试，使用隔离配置，没有重启个人播放器。
