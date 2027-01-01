# Folia 0.8.6 · 播放、曲库与集成

[返回Folia 0.8.6 设置与分享码对照](folia-086-settings.md)。按设置页次序核对播放、歌词、本地曲库、音源、常规、交互和集成。

## <a name="detail-播放"></a>播放

- **S099** 过渡 · [`transitionEnable`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L28)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:11](../../src/shared/settingsDefaults.ts#L11)
  - 差异说明 有衔接方式和时长参数，具体混音效果另核。
- **S100** 过渡模式 · [`transitionMode`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L29)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:11](../../src/shared/settingsDefaults.ts#L11)
  - 差异说明 有衔接方式和时长参数，具体混音效果另核。
- **S101** 过渡最长时长 · [`crossfadeMaxSeconds`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L30)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:11](../../src/shared/settingsDefaults.ts#L11)
  - 差异说明 有衔接方式和时长参数，具体混音效果另核。
- **S102** 表现模式 · [`transitionPerformance`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L31)
  - 对应 部分
  - 轻音入口 [autoMix.ts:457](../../src/core/autoMix.ts#L457)
  - 差异说明 有自动混音，表演式尾音与过渡效果不全。
- **S103** 过渡动画 · [`transitionAnimation`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L32)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:12](../../src/shared/settingsDefaults.ts#L12)
  - 差异说明 圆环和信息卡有独立控制。
- **S104** 屏幕圆环 · [`transitionAnimationRing`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L33)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:12](../../src/shared/settingsDefaults.ts#L12)
  - 差异说明 圆环和信息卡有独立控制。
- **S105** 卡片描边 · [`transitionAnimationCard`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L34)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:12](../../src/shared/settingsDefaults.ts#L12)
  - 差异说明 圆环和信息卡有独立控制。
- **S106** 当前播放声卡 · [`audioOutputDevice`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L35)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:76](../../src/shared/settingsDefaults.ts#L76)
  - 差异说明 有输出设备选择。
- **S107** ReplayGain 模式 (响度平衡)  · [`replayGainSettings`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L36)
  - 对应 部分
  - 轻音入口 [playbackControl.ts:13](../../src/core/playbackControl.ts#L13)
  - 差异说明 支持响度平衡，候选优先级和时变控制有差别。
- **S108** 暂停/播放淡入淡出 · [`playbackFade`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L37)
  - 对应 已覆盖
  - 轻音入口 [播放与暂停增益](../../src/renderer/src/audio/audioGraph.ts#L133)
  - 差异说明 有播放与暂停的淡入淡出。
- **S109** 自动转换无法播放的音频 · [`transcodeFallback`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L38)
  - 对应 已覆盖
  - 轻音入口 [model.ts:236](../../src/shared/model.ts#L236)
  - 差异说明 提供不兼容格式转换回退。
- **S110** 加入队列的默认位置 · [`queueDefaultBehavior`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L39)
  - 对应 已覆盖
  - 轻音入口 [model.ts:237](../../src/shared/model.ts#L237)
  - 差异说明 可选择默认入队位置。
- **S111** 无法播放时自动跳过 · [`autoSkipUnplayable`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L40)
  - 对应 已覆盖
  - 轻音入口 [model.ts:354](../../src/shared/model.ts#L354)
  - 差异说明 支持失效时跳过及次数控制。
- **S112** 一轮不重复 · [`shuffleRoundNoRepeat`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L41)
  - 对应 替代
  - 轻音入口 [queue.ts:323](../../src/core/queue.ts#L323)
  - 差异说明 通过轻音随机队列规则避免轮内重复。
- **S113** 点歌只播放筛选结果 · [`trackClickFilteredQueue`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L42)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:8](../../src/shared/playerChoices.ts#L8)
  - 差异说明 支持筛选结果作为播放范围。
- **S114** 播放时阻止休眠 · [`preventDisplaySleepDuringPlayback`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L43)
  - 对应 已覆盖
  - 轻音入口 [playbackEnvironment.ts:56](../../src/main/playback/playbackEnvironment.ts#L56)
  - 差异说明 有显示器休眠控制。
- **S115** 语音输入时暂停播放 · [`voiceInputPause`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlaybackPage.tsx#L44)
  - 对应 部分
  - 轻音入口 [playbackEnvironment.ts:21](../../src/main/playback/playbackEnvironment.ts#L21)
  - 差异说明 有语音暂停逻辑，自进程与事件过滤条件有别。
- **S180** 本地文件和 Navidrome · [`hifiEnabled`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/hifi/options.ts#L21)
  - 对应 部分
  - 轻音入口 [settingsDefaults.ts:75](../../src/shared/settingsDefaults.ts#L75)
  - 差异说明 有原生输出，缺 mpv 与 Navidrome 的按曲分派。
- **S181** mpv 播放器 · [`hifiRuntime`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/hifi/options.ts#L22)
  - 对应 缺口
  - 轻音入口 [wasapi.ts:62](../../src/services/media/wasapi.ts#L62)
  - 差异说明 未见 mpv 运行时管理、路径和远端流专用选择。
- **S182** 指定 mpv · [`hifiMpvPath`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/hifi/options.ts#L23)
  - 对应 缺口
  - 轻音入口 [wasapi.ts:62](../../src/services/media/wasapi.ts#L62)
  - 差异说明 未见 mpv 运行时管理、路径和远端流专用选择。
- **S183** Navidrome 歌曲也用 mpv · [`hifiNavidrome`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/hifi/options.ts#L24)
  - 对应 缺口
  - 轻音入口 [wasapi.ts:62](../../src/services/media/wasapi.ts#L62)
  - 差异说明 未见 mpv 运行时管理、路径和远端流专用选择。
- **S184** 输出设备 · [`hifiAudioDevice`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/hifi/options.ts#L25)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:76](../../src/shared/settingsDefaults.ts#L76)
  - 差异说明 可选设备，后端实现不同。
- **S185** 独占模式 · [`hifiExclusive`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/hifi/options.ts#L28)
  - 对应 部分
  - 轻音入口 [wasapi.ts:38](../../src/services/media/wasapi.ts#L38)
  - 差异说明 Windows 支持独占，不能由此推断 macOS 同等能力。
- **S186** 软件音量 · [`hifiSoftwareVolume`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/hifi/options.ts#L29)
  - 对应 缺口
  - 轻音入口 [wasapi.ts:38](../../src/services/media/wasapi.ts#L38)
  - 差异说明 未见上游独立软件音量旁路或 DoP 输出档。
- **S187** DSD 输出方式 · [`hifiDsdMode`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/hifi/options.ts#L32)
  - 对应 缺口
  - 轻音入口 [wasapi.ts:38](../../src/services/media/wasapi.ts#L38)
  - 差异说明 未见上游独立软件音量旁路或 DoP 输出档。

## <a name="detail-歌词"></a>歌词

- **S088** 自动使用最佳歌词 · [`autoUseBestLyric`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/LyricsPage.tsx#L32)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:11](../../src/shared/playerChoices.ts#L11)
  - 差异说明 有自动择优、来源偏好和保留平台逐字策略。
- **S089** 歌词匹配优先级 · [`lyricMatchPriority`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/LyricsPage.tsx#L33)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:11](../../src/shared/playerChoices.ts#L11)
  - 差异说明 有自动择优、来源偏好和保留平台逐字策略。
- **S090** 保留平台自带的逐字歌词 · [`keepProviderWordTiming`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/LyricsPage.tsx#L34)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:11](../../src/shared/playerChoices.ts#L11)
  - 差异说明 有自动择优、来源偏好和保留平台逐字策略。
- **S091** 匿名歌词与信息保底 · [`lyricFallbackEnabledWeb`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/LyricsPage.tsx#L36)
  - 对应 边界
  - 轻音入口 [playerChoices.ts:12](../../src/shared/playerChoices.ts#L12)
  - 差异说明 轻音是桌面端，无对应的独立 Web 版保底开关。
- **S092** 全局时间偏移 · [`globalLyricTimelineOffset`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/LyricsPage.tsx#L37)
  - 对应 已覆盖
  - 轻音入口 [OffsetRuler.tsx:1](../../src/renderer/src/ui/OffsetRuler.tsx#L1)
  - 差异说明 有全局偏移标尺，支持预览和撤销操作。
- **S093** 歌词过滤 · [`lyricFilterRegex`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/LyricsPage.tsx#L38)
  - 对应 部分
  - 轻音入口 [playerChoices.ts:19](../../src/shared/playerChoices.ts#L19)
  - 差异说明 关键词、署名与受限正则过滤，语法兼容性需另测。
- **S094** 自动 AI 分词 · [`autoAiLyricSegmentation`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/LyricsPage.tsx#L39)
  - 对应 已覆盖
  - 轻音入口 [foliaAi.ts:17](../../src/shared/foliaAi.ts#L17)
  - 差异说明 支持自动分词，触发范围见歌词清单。
- **S095** 格式顺序 · [`localLyricFormatOrderList`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/LyricsPage.tsx#L40)
  - 对应 部分
  - 轻音入口 [playerChoices.ts:5](../../src/shared/playerChoices.ts#L5)
  - 差异说明 有八种伴随格式顺序，缺上游独立 FIA 文档优先路径。

## <a name="detail-本地曲库"></a>本地曲库

- **S207** 歌词 · [`localLibraryAutoMatchLyrics`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L15)
  - 对应 部分
  - 轻音入口 [settingsDefaults.ts:80](../../src/shared/settingsDefaults.ts#L80)
  - 差异说明 全局字段可选，另核各目录策略和逐曲重做。
- **S208** 歌名 · [`localLibraryAutoMatchTitle`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L16)
  - 对应 部分
  - 轻音入口 [settingsDefaults.ts:80](../../src/shared/settingsDefaults.ts#L80)
  - 差异说明 全局字段可选，另核各目录策略和逐曲重做。
- **S209** 歌手 · [`localLibraryAutoMatchArtists`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L17)
  - 对应 部分
  - 轻音入口 [settingsDefaults.ts:80](../../src/shared/settingsDefaults.ts#L80)
  - 差异说明 全局字段可选，另核各目录策略和逐曲重做。
- **S210** 专辑 · [`localLibraryAutoMatchAlbum`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L18)
  - 对应 部分
  - 轻音入口 [settingsDefaults.ts:80](../../src/shared/settingsDefaults.ts#L80)
  - 差异说明 全局字段可选，另核各目录策略和逐曲重做。
- **S211** 封面 · [`localLibraryAutoMatchCover`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L19)
  - 对应 部分
  - 轻音入口 [settingsDefaults.ts:80](../../src/shared/settingsDefaults.ts#L80)
  - 差异说明 全局字段可选，另核各目录策略和逐曲重做。
- **S212** 为缺失项匹配全部 · [`localLibraryFillMissing`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L20)
  - 对应 已覆盖
  - 轻音入口 [LocalLibrarySettings.tsx:431](../../src/renderer/src/features/settings/LocalLibrarySettings.tsx#L431)
  - 差异说明 提供缺失信息补查和还原本地信息。
- **S213** 全部还原为文件元数据 · [`localLibraryRestoreAll`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L21)
  - 对应 已覆盖
  - 轻音入口 [LocalLibrarySettings.tsx:431](../../src/renderer/src/features/settings/LocalLibrarySettings.tsx#L431)
  - 差异说明 提供缺失信息补查和还原本地信息。
- **S214** 本地歌曲歌词优先级 · [`localLyricsPriority`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L22)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:81](../../src/shared/settingsDefaults.ts#L81)
  - 差异说明 本地和在线歌词有优先顺序。
- **S215** 自动扫描已导入文件夹 · [`localLibraryAutoScan`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L23)
  - 对应 替代
  - 轻音入口 [LocalLibrarySettings.tsx:379](../../src/renderer/src/features/settings/LocalLibrarySettings.tsx#L379)
  - 差异说明 目录复扫与监听按轻音登记流程。
- **S216** .foliaignore 文件 · [`localLibraryIgnoreFiles`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L24)
  - 对应 已覆盖
  - 轻音入口 [IgnoreFiles.tsx:119](../../src/renderer/src/features/settings/IgnoreFiles.tsx#L119)
  - 差异说明 可编辑磁盘忽略规则。
- **S217** 在应用里忽略的文件夹 · [`localLibraryIgnoredFolders`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/localLibrary/options.ts#L25)
  - 对应 已覆盖
  - 轻音入口 [LocalLibrarySettings.tsx:152](../../src/renderer/src/features/settings/LocalLibrarySettings.tsx#L152)
  - 差异说明 提供应用内忽略规则。

## <a name="detail-音源"></a>音源

| 编号 | 原选项与定义 |
| --- | --- |
| S161 | 启用、只用于匹配、停用 · [`sourceStates`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L37)<br>**对应**　部分<br>**轻音入口**　[sources.ts:37](../../src/shared/sources.ts#L37)<br>**差异说明**　有来源登记与歌词偏好，未见统一启用、仅匹配和停用三态。 |
| S162 | 清除数据 · [`sourceClearData`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L38)<br>**对应**　部分<br>**轻音入口**　[StorageSettings.tsx:769](../../src/renderer/src/features/settings/StorageSettings.tsx#L769)<br>**差异说明**　可清部分缓存，未见连同音源模组数据一并清除的统一动作。 |
| S163 | 从 zip 安装音源模组 · [`sourceInstallZip`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L39)<br>**对应**　边界<br>**轻音入口**　[sources.ts:37](../../src/shared/sources.ts#L37)<br>**差异说明**　原生来源由构建登记，LX 脚本入口不等同 Folium 音源包。 |
| S164 | 安装音源模组 · [`sourceInstallMod`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L40)<br>**对应**　边界<br>**轻音入口**　[sources.ts:37](../../src/shared/sources.ts#L37)<br>**差异说明**　原生来源由构建登记，LX 脚本入口不等同 Folium 音源包。 |
| S165 | Navidrome · [`sourceNavidrome`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L41)<br>**对应**　替代<br>**轻音入口**　[Connections.tsx:1150](../../src/renderer/src/features/settings/Connections.tsx#L1150)<br>**差异说明**　在家庭媒体库及独立连接下提供 Navidrome。 |
| S218 | 匿名歌词与信息保底 · [`lyricFallbackEnabled`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/sources/LyricFallbackGroup.tsx#L23)<br>**对应**　部分<br>**轻音入口**　[playerChoices.ts:12](../../src/shared/playerChoices.ts#L12)<br>**差异说明**　有跨源补词，未将信息补全与歌词统一成同一来源状态。 |

## <a name="detail-常规"></a>常规

- **S038** 界面语言 · [`appLanguage`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GeneralPage.tsx#L26)
  - 对应 部分
  - 轻音入口 [Options.tsx:2117](../../src/renderer/src/features/settings/Options.tsx#L2117)
  - 差异说明 轻音支持中英文与跟随系统，未覆盖上游其余界面语言。
- **S039** 进入应用后自动播放 · [`autoPlayOnLaunch`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GeneralPage.tsx#L27)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:104](../../src/shared/settingsDefaults.ts#L104)
  - 差异说明 提供启动播放偏好。
- **S040** 启动后直接进入播放界面 · [`openPlayerOnLaunch`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GeneralPage.tsx#L28)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:9](../../src/shared/playerChoices.ts#L9)
  - 差异说明 启动进入播放页独立于手动点歌视图。
- **S041** 始终显示标题栏控制按钮 · [`alwaysShowMainWindowTitlebar`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GeneralPage.tsx#L29)
  - 对应 待核验
  - 轻音入口 [desktop.ts:10](../../src/shared/desktop.ts#L10)
  - 差异说明 标题栏布局可选，常显按钮独立开关及失焦逻辑需另核。
- **S042** 启用更新检查 · [`enableUpdateCheck`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GeneralPage.tsx#L30)
  - 对应 已覆盖
  - 轻音入口 [Options.tsx:2141](../../src/renderer/src/features/settings/Options.tsx#L2141)
  - 差异说明 支持检查、下载更新和通道，平台发版体系独立。
- **S043** 启用自动更新 · [`enableAutoUpdate`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GeneralPage.tsx#L31)
  - 对应 已覆盖
  - 轻音入口 [Options.tsx:2141](../../src/renderer/src/features/settings/Options.tsx#L2141)
  - 差异说明 支持检查、下载更新和通道，平台发版体系独立。
- **S044** 更新通道 · [`updateChannel`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GeneralPage.tsx#L32)
  - 对应 已覆盖
  - 轻音入口 [Options.tsx:2141](../../src/renderer/src/features/settings/Options.tsx#L2141)
  - 差异说明 支持检查、下载更新和通道，平台发版体系独立。
- **S045** 思索教程提示 · [`ponderHintVisibility`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GeneralPage.tsx#L33)
  - 对应 部分
  - 轻音入口 [playerChoices.ts:55](../../src/shared/playerChoices.ts#L55)
  - 差异说明 存在分区提示和触摸入口，缺 Ponder 的演示片段与章节。
- **S046** 触屏思索按钮 · [`ponderTouchButton`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GeneralPage.tsx#L34)
  - 对应 部分
  - 轻音入口 [playerChoices.ts:55](../../src/shared/playerChoices.ts#L55)
  - 差异说明 存在分区提示和触摸入口，缺 Ponder 的演示片段与章节。

## <a name="detail-交互"></a>交互

- **S047** 全局快捷键 · [`globalShortcutSlots`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GlobalShortcutsGroup.tsx#L41)
  - 对应 替代
  - 轻音入口 [commandKeys.ts:119](../../src/shared/commandKeys.ts#L119)
  - 差异说明 使用轻音命令与快捷键模型，后台注册范围另有约束。
- **S084** 快捷命令 · [`pinnedCommandSlots`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/InteractionPage.tsx#L26)
  - 对应 已覆盖
  - 轻音入口 [CommandPalette.tsx:209](../../src/renderer/src/features/commands/CommandPalette.tsx#L209)
  - 差异说明 有命令置顶入口。
- **S085** 自定义快捷键 · [`customShortcut`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/InteractionPage.tsx#L27)
  - 对应 替代
  - 轻音入口 [commandKeys.ts:119](../../src/shared/commandKeys.ts#L119)
  - 差异说明 自定义键位沿用轻音绑定表和冲突校验。
- **S086** 向左滑动打开 · [`gridSlideTarget`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/InteractionPage.tsx#L28)
  - 对应 已覆盖
  - 轻音入口 [CoverBrowser.tsx:412](../../src/renderer/src/features/player/CoverBrowser.tsx#L412)
  - 差异说明 支持墙内滑动目标、命令或检索和快捷键。
- **S087** 海报墙上用 S 键打开命令窗口 · [`gridPaletteHotkey`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/InteractionPage.tsx#L29)
  - 对应 已覆盖
  - 轻音入口 [CoverBrowser.tsx:412](../../src/renderer/src/features/player/CoverBrowser.tsx#L412)
  - 差异说明 支持墙内滑动目标、命令或检索和快捷键。

## <a name="detail-集成"></a>集成

- **S188** 连接Navidrome (实验性) · [`navidrome`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L14)
  - 对应 已覆盖
  - 轻音入口 [Connections.tsx:391](../../src/renderer/src/features/settings/Connections.tsx#L391)
  - 差异说明 服务器、用户名、凭据与连接测试有对应入口，浏览能力另计。
- **S189** 服务器地址 · [`navidromeServerUrl`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L15)
  - 对应 已覆盖
  - 轻音入口 [Connections.tsx:391](../../src/renderer/src/features/settings/Connections.tsx#L391)
  - 差异说明 服务器、用户名、凭据与连接测试有对应入口，浏览能力另计。
- **S190** 用户名 · [`navidromeUsername`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L16)
  - 对应 已覆盖
  - 轻音入口 [Connections.tsx:391](../../src/renderer/src/features/settings/Connections.tsx#L391)
  - 差异说明 服务器、用户名、凭据与连接测试有对应入口，浏览能力另计。
- **S191** 密码 · [`navidromePassword`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L17)
  - 对应 已覆盖
  - 轻音入口 [Connections.tsx:391](../../src/renderer/src/features/settings/Connections.tsx#L391)
  - 差异说明 服务器、用户名、凭据与连接测试有对应入口，浏览能力另计。
- **S192** 同步服务 · [`r2Sync`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L18)
  - 对应 部分
  - 轻音入口 [accounts.ts:93](../../src/main/integrations/accounts.ts#L93)
  - 差异说明 支持服务器连接、凭据和部分视觉参数，缺批量增量同步。
- **S193** Sync Server 地址 · [`r2SyncWorkerUrl`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L19)
  - 对应 部分
  - 轻音入口 [accounts.ts:93](../../src/main/integrations/accounts.ts#L93)
  - 差异说明 支持服务器连接、凭据和部分视觉参数，缺批量增量同步。
- **S194** Bearer Token · [`r2SyncToken`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L20)
  - 对应 部分
  - 轻音入口 [accounts.ts:93](../../src/main/integrations/accounts.ts#L93)
  - 差异说明 支持服务器连接、凭据和部分视觉参数，缺批量增量同步。
- **S195** Discord 播放状态 · [`discordRichPresence`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L21)
  - 对应 部分
  - 轻音入口 [presence.ts:31](../../src/main/integrations/presence.ts#L31)
  - 差异说明 已接入桌面状态，暂停处理与封面数据有差异。
- **S196** 上报播放记录(仅网易云) · [`scrobbleSettings`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L23)
  - 对应 缺口
  - 轻音入口 [listening.ts:1](../../src/core/listening.ts#L1)
  - 差异说明 轻音有本机听歌统计，未查到面向网易云的逐曲上报选项。与家庭服务器上报分开核对。
- **S197** 播放页透明背景 · [`transparentPlayerBackground`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L24)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:53](../../src/shared/settingsDefaults.ts#L53)
  - 差异说明 支持透明播放页材质。
- **S198** OBS 浏览器源 · [`obsBrowserSource`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L25)
  - 对应 已覆盖
  - 轻音入口 [connections.ts:4](../../src/shared/connections.ts#L4)
  - 差异说明 OBS 浏览器源与连接后保持动画已提供。
- **S199** OBS 连接时保持主窗口动画 · [`obsKeepMainWindowAnimation`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L26)
  - 对应 已覆盖
  - 轻音入口 [connections.ts:4](../../src/shared/connections.ts#L4)
  - 差异说明 OBS 浏览器源与连接后保持动画已提供。
- **S200** 歌词接口 · [`lyricApi`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L27)
  - 对应 已覆盖
  - 轻音入口 [stream.ts:298](../../src/main/integrations/stream.ts#L298)
  - 差异说明 提供只读本机歌词端点，字段差异另核。
- **S201** 舞台模式 · [`stageMode`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L28)
  - 对应 部分
  - 轻音入口 [connections.ts:20](../../src/shared/connections.ts#L20)
  - 差异说明 接入外部时钟和歌词用于直播输出，缺主窗完整接管。
- **S202** 舞台数据来源 · [`stageSource`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L29)
  - 对应 部分
  - 轻音入口 [connections.ts:20](../../src/shared/connections.ts#L20)
  - 差异说明 接入外部时钟和歌词用于直播输出，缺主窗完整接管。
- **S203** Nexus PlayerCap 地址 · [`playerCapAddress`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L30)
  - 对应 部分
  - 轻音入口 [connections.ts:23](../../src/shared/connections.ts#L23)
  - 差异说明 端口可配，地址限定在本机。
- **S204** 播放器 · [`playerCapPlayer`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L31)
  - 对应 已覆盖
  - 轻音入口 [connections.ts:25](../../src/shared/connections.ts#L25)
  - 差异说明 可选播放器、时间基准和清空时保留歌词。
- **S205** 时间轴 · [`playerCapTimeline`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L32)
  - 对应 已覆盖
  - 轻音入口 [connections.ts:25](../../src/shared/connections.ts#L25)
  - 差异说明 可选播放器、时间基准和清空时保留歌词。
- **S206** 忽略播放器清除 · [`playerCapIgnoreClear`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/integration/options.ts#L33)
  - 对应 已覆盖
  - 轻音入口 [connections.ts:25](../../src/shared/connections.ts#L25)
  - 差异说明 可选播放器、时间基准和清空时保留歌词。

## <a name="detail-存储"></a>存储

| 编号 | 原选项与定义 |
| --- | --- |
| S219 | 歌单数据 · [`cachePlaylist`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L16)<br>**对应**　替代<br>**轻音入口**　[StorageSettings.tsx:769](../../src/renderer/src/features/settings/StorageSettings.tsx#L769)<br>**差异说明**　有对应的分类缓存管理，范围和持久化方式有别。 |
| S220 | 歌词 · [`cacheLyrics`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L17)<br>**对应**　替代<br>**轻音入口**　[StorageSettings.tsx:769](../../src/renderer/src/features/settings/StorageSettings.tsx#L769)<br>**差异说明**　有对应的分类缓存管理，范围和持久化方式有别。 |
| S221 | 封面 · [`cacheCover`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L18)<br>**对应**　替代<br>**轻音入口**　[StorageSettings.tsx:769](../../src/renderer/src/features/settings/StorageSettings.tsx#L769)<br>**差异说明**　有对应的分类缓存管理，范围和持久化方式有别。 |
| S222 | 媒体文件 · [`cacheMedia`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L19)<br>**对应**　替代<br>**轻音入口**　[StorageSettings.tsx:769](../../src/renderer/src/features/settings/StorageSettings.tsx#L769)<br>**差异说明**　有对应的分类缓存管理，范围和持久化方式有别。 |
| S223 | 分析数据 · [`cacheAnalysis`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L20)<br>**对应**　替代<br>**轻音入口**　[StorageSettings.tsx:769](../../src/renderer/src/features/settings/StorageSettings.tsx#L769)<br>**差异说明**　有对应的分类缓存管理，范围和持久化方式有别。 |
| S224 | 智能平衡数据 · [`cacheVolumeBalance`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L21)<br>**对应**　替代<br>**轻音入口**　[StorageSettings.tsx:769](../../src/renderer/src/features/settings/StorageSettings.tsx#L769)<br>**差异说明**　有对应的分类缓存管理，范围和持久化方式有别。 |
| S225 | 缓存歌曲 · [`enableMediaCache`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L25)<br>**对应**　已覆盖<br>**轻音入口**　[StorageSettings.tsx:781](../../src/renderer/src/features/settings/StorageSettings.tsx#L781)<br>**差异说明**　可控媒体缓存、目录与容量。 |
| S226 | 缓存目录 · [`cacheDirectory`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L26)<br>**对应**　已覆盖<br>**轻音入口**　[StorageSettings.tsx:781](../../src/renderer/src/features/settings/StorageSettings.tsx#L781)<br>**差异说明**　可控媒体缓存、目录与容量。 |
| S227 | 缓存上限 · [`mediaCacheLimit`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L27)<br>**对应**　已覆盖<br>**轻音入口**　[StorageSettings.tsx:781](../../src/renderer/src/features/settings/StorageSettings.tsx#L781)<br>**差异说明**　可控媒体缓存、目录与容量。 |
| S228 | 复制配置码时包含的主题 · [`exportConfig`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L28)<br>**对应**　部分<br>**轻音入口**　[StorageSettings.tsx:696](../../src/renderer/src/features/settings/StorageSettings.tsx#L696)<br>**差异说明**　可交换部分外观与动效，主题图像和上游新增配置要分开验。 |
| S229 | 导入配置 · [`importConfig`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L29)<br>**对应**　部分<br>**轻音入口**　[StorageSettings.tsx:696](../../src/renderer/src/features/settings/StorageSettings.tsx#L696)<br>**差异说明**　可交换部分外观与动效，主题图像和上游新增配置要分开验。 |
| S230 | 时刻（歌的评论与标签） · [`songNotesTransfer`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L32)<br>**对应**　部分<br>**轻音入口**　[foliaNotes.ts:84](../../src/services/library/foliaNotes.ts#L84)<br>**差异说明**　可读已有曲目的部分注释，轻音导出为自身格式。 |
| S231 | 从「音乐笔记」模组导入 · [`musicNotesModImport`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L33)<br>**对应**　缺口<br>**轻音入口**　[notesExchange.ts:56](../../src/services/library/notesExchange.ts#L56)<br>**差异说明**　未见 music-notes 旧模组两版文件及数据库迁移流程。 |
| S232 | 导出全部设置 · [`allSettingsExport`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L34)<br>**对应**　替代<br>**轻音入口**　[StorageSettings.tsx:801](../../src/renderer/src/features/settings/StorageSettings.tsx#L801)<br>**差异说明**　提供轻音分组迁移和备份，不保证两端配置文件通用。 |
| S233 | 导入全部设置 · [`allSettingsImport`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/storage/options.ts#L35)<br>**对应**　替代<br>**轻音入口**　[StorageSettings.tsx:801](../../src/renderer/src/features/settings/StorageSettings.tsx#L801)<br>**差异说明**　提供轻音分组迁移和备份，不保证两端配置文件通用。 |
