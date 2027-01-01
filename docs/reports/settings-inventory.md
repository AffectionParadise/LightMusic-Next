# 轻音设置字段与重置范围清单

2027-01-01 · Windows · Node.js 26.15.1 · 工作区源码快照

[设置项设计与实施顺序](../architecture/settings-design.md) · [现有操作指南](../guides/settings.md) · [历史验收记录](settings-acceptance.md)

这份清单回答三个问题。某个键已经存在吗？恢复哪个页面会影响它？默认配置导出时是否包含它？用页面目录或全文搜索字段名即可定位。新增候选只在设计文档中列出。

## 统计口径

以 `9f29f459` 为参照，按盘点时的工作区读取，包含当时并行开发中的 `highlightSearchResults` 及其分组和帮助。只看该提交时，去掉这个键即为 522 个偏好、392 个普通页面重置字段。没有读取用户曲库、账号或个人配置。统计的是展开对象后的顶层键，曲目映射、效果配置、快捷键字典各计一个键，内部条目不展开。新增或移除功能后以源码为准。

| 对象 | 结果 | 判断依据 |
| --- | ---: | --- |
| 设置导航 | 20 页 | [settingsPages](../../src/renderer/src/features/settings/settingsSections.ts)，其中连接与集成、播放引擎不在普通偏好的页面重置表中 |
| 全局偏好 | 523 键 | [defaults](../../src/shared/preferences.ts) 展开各领域默认值 |
| 普通页面重置 | 18 页、59 组、393 键 | [pageGroups](../../src/shared/settingsDefaults.ts)，没有键重复或指向未知偏好。主题页还会另行处理场景背景 |
| 独立面板、播放状态等 | 130 键 | 全集减去重置表。下文按实际用途人工分组 |
| 中英文说明 | 657 个标识 | [explanations](../../src/renderer/src/features/settings/settingHelp.ts) 覆盖上述 523 键，另外 134 个是动作或其他说明标识。两种语言均非空的检查只针对偏好键，不保证入口可达或文案准确 |
| 外部连接 | 35 键 | [connectionDefaults](../../src/shared/connections.ts)，独立命名空间和重置流程 |
| 全组导出 | 172 键 | 对默认值调用 [portableFile](../../src/main/preferences/portable.ts)，外观 67、歌词 39、频谱 9、常规 20、播放 22、快捷键 15。对六组求并集 |

| 重置与迁移的交集 | 默认配置可导出 | 默认配置未导出 | 合计 |
| --- | ---: | ---: | ---: |
| 在普通页面重置表内 | 157 | 236 | 393 |
| 在普通页面重置表外 | 15 | 115 | 130 |
| 合计 | 172 | 351 | 523 |

这里的导出专指轻音偏好文件。运行时还会检查具体值和主题来源，导出非默认配置时数量可能变化。显示分享码、旧版曲库备份、音效预设和完整资料复制各有边界。键不在导出列，不足以证明它从不落盘。设置窗口的“还原设置”也另有[会话快照](../../src/main/preferences/settingsSnapshot.ts)。

## 普通页面重置表

每行对应一个重置分组。同一键只列一次，导出列以六组并集为准，不能从所在页面反推导出组。例如 `spectrumColor` 属于主题页，却随频谱组导出。表内名称沿用重置摘要，实际界面的栏目和单个控件可能使用不同名称。

### 外观 · 76

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 稍后再听浮签 | 2 | `scratchHandle` | `scratchPosition` |
| 歌曲信息卡 | 7 | `cardMode` `cardSeconds` `cardX` `cardY` `cardOnHome` `cardInPlayer` `cardInObs` | — |
| 封面选歌 | 11 | `wallFollow` `wallCard` `wallBleed` `wallSquare` `wallMinSize` `wallMinOpacity` | `wallRemember` `wallShortcut` `wallShortcutKey` `wallAction` `wallGesture` |
| 墙体与信息缝 | 18 | `wallSuite` `wallLook` `wallFinite` `wallWindows` `wallStack` `wallDirection` `wallClear` `wallStyle` `wallLyrics` `wallBlur` `wallBadge` `wallVignette` `wallTint` `wallColor` `wallTintAmount` | `wallRadioHide` `wallWide` `wallTilt` |
| 播放栏布局与指针 | 7 | `barLayout` `barLift` `hideAudioProgress` `hideAudioTools` `persistentTransport` `persistentBack` | `cursorMode` |
| 界面与歌词字体 | 2 | — | `uiFont` `lyricFont` |
| 窗口与列表 | 7 | `rememberWindow` `showSongPlays` `compact` `shadow` `corners` `wheelStep` | `windowSize` |
| 进度条与播放按钮 | 8 | `showSongSections` `showSectionSeek` `showChorus` `autoDetectChorus` `chorusAudio` `preAnalyzeChorus` `showSeekButtons` `showSheetButton` | — |
| 播放页封面 | 3 | `immersiveCover` `coverBounce` `coverTilt` | — |
| 导航与栏目 | 11 | `showTabText` `showMotto` `annualTabEnabled` `recommendTabEnabled` `rankTabEnabled` `playlistTabEnabled` `albumTabEnabled` `artistTabEnabled` `radioTabEnabled` `mvTabEnabled` `userTabEnabled` | — |

### 歌词 · 44

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 歌词匹配与过滤 | 9 | `lyricPreference` `keepWordLyrics` `hideLyricCredits` | `crossLyrics` `excludedLyrics` `preferredLyrics` `lyricKeywords` `lyricPattern` `lyricRulesPaused` |
| Folia 动效 | 5 | `foliaRandom` `foliaDisplay` `foliaAutoHide` | `foliaBeatPulse` `foliaAnalysis` |
| 翻译与文字转换 | 5 | `translation` `furigana` `romaji` `traditionalLyric` `script` | — |
| 普通歌词 | 6 | `lyricAlign` `fontSize` `regularLook` | `lyricReadingFirst` `lyricHideOriginal` `follow` |
| 逐字与同步 | 3 | `wordByWord` `simulateLyrics` | `offset` |
| 桌面歌词样式 | 9 | `deskMode` `deskAlign` `deskBackground` `deskSize` `deskShade` `desktopIndependent` `desktopText` `desktopAccent` | `opacity` |
| 桌面歌词行为 | 7 | `deskSimulate` `deskCountdown` `deskTitle` | `hideDeskVideo` `deskTop` `lock` `deskReturnMotion` |

### 主题与配色 · 22

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 歌曲主题 | 2 | `songThemeMode` | `songThemes` |
| 静音视频背景 | 3 | — | `videoBackdrop` `backdropFit` `backdropOpacity` |
| 主题与配色 | 8 | `theme` `followOS` `appearanceMode` `coverAccent` `blendCover` `readable` `spectrumColor` `foliaColor` | — |
| 窗口、卡片与播放栏 | 7 | `cardMaterial` `cardTint` `barStyle` `barGlass` | `material` `playerMaterial` `glassTint` |
| 背景模糊与明暗 | 2 | — | `blur` `shade` |

### 迷你模式 · 25

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 迷你窗口与播放条 | 25 | `miniLyric` `miniLyricSize` | `miniClickThrough` `miniSkipTaskbar` `miniNext` `miniCurrentRow` `miniCurrentExtra` `miniNextRow` `miniNextExtra` `miniTextShade` `miniExpandCover` `miniTop` `miniCompatibility` `miniEdge` `miniPosition` `miniWidth` `miniHide` `miniHideDelay` `miniPeekSize` `islandLyricOnly` `islandLyricAlign` `islandLyricBackground` `islandLyricSize` `miniVolumeStep` `miniQueueRows` |

### 桌面 · 18

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 窗口、缩放与动态壁纸 | 18 | — | `close` `nativeSmtc` `systemMediaCover` `uiZoomEnabled` `uiZoomStep` `minimizeToTray` `mainCornerCompatibility` `hideTaskbarIcon` `mainTop` `titlebarSide` `hideFullscreenButton` `nativeMacTrafficLights` `nativeMacFullscreen` `wallpaperDisplay` `wallpaperStyle` `wallpaperIdle` `wallpaperShade` `wallpaperMacDock` |

### 动画与性能 · 17

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 动效、渲染与显卡 | 17 | `reduce` `reduceListMotion` `staticLyrics` `lyricRenderScale` `lyricAntialias` | `powerSave` `followSystemMotion` `stillHome` `reduceBackground` `reduceOverlays` `reduceCollections` `reduceFeedback` `reduceSettingsScroll` `visualizerFps` `glowQuantize` `backgroundThrottling` `gpuPreference` |

### 播放控制 · 72

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 点歌范围与视图 | 2 | `filteredQueue` `clickView` | — |
| 预读、衔接与混音提示 | 9 | `crossfadeSeconds` `crossfadeCurve` `adaptiveMix` `mixRing` `mixCard` | `transition` `preload` `fade` `preloadSeconds` |
| 自动混音 | 16 | — | `mixStyle` `mixMax` `mixStretch` `mixGlide` `mixDeviation` `mixVocals` `mixStems` `mixRoll` `mixNeural` `mixNeuralAuto` `mixProtect` `mixBass` `mixLevel` `mixTail` `mixSkipIntro` `mixAlbum` |
| 分析与模型设置 | 8 | — | `mixSuspend` `mixThreads` `mixBeatModel` `mixGpu` `mixAdapter` `mixKeyModel` `mixVocalModel` `mixMirror` |
| 响度与淡入淡出 | 11 | `smoothPause` `pauseFadeMs` `resumeFadeMs` `fadeStop` `stopFadeMs` | `replay` `smartGain` `albumGain` `smartTarget` `transcodeFallback` `keepEffects` |
| 队列与播放行为 | 9 | `queuePlacement` `doubleClick` `shuffleRoundNoRepeat` `seekStep` `remaining` | `autoResume` `savePosition` `preventDisplaySleep` `voiceInputPause` |
| 音质与画质 | 3 | — | `playQuality` `preferLossless` `mvQuality` |
| 视频与字幕 | 11 | `videoFocus` `videoSeek` `videoHideMs` `videoRemaining` `subtitleSize` | `videoMode` `separateVideoVolume` `videoOnly` `resumeVideo` `videoSpeed` `subtitleOffset` |
| 视频画中画 | 3 | `pipSnap` `rememberPip` | `pipLock` |

### 音频输出 · 10

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 输出模式与设备 | 5 | — | `output` `restoreOutput` `pauseOnDisconnect` `nativeDevice` `device` |
| 延迟与采样格式 | 5 | — | `resampleQuality` `lowLatency` `depth` `autoRate` `rate` |

### 本地曲库 · 19

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 扫描与排序 | 5 | — | `recursive` `minimum` `rememberSort` `sort` `desc` |
| 信息补全与歌词 | 7 | — | `fillTitle` `fillArtist` `fillAlbum` `fillCover` `fillOrder` `onlineLyrics` `localLyricsPriority` |
| 播放历史与隐私 | 7 | — | `historyEnabled` `historyReports` `historyPrivate` `historyShowSkips` `historySkip` `historyLimit` `historyDays` |

### 音源 · 10

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 默认音源 | 2 | — | `defaultSource` `rememberSources` |
| 解析、换源与重试 | 8 | — | `javaResolvers` `autoSwitch` `autoUpgrade` `downloadSwitch` `downloadSwitchAudioOnly` `skipFailed` `skipLimit` `connectionRetries` |

### 搜索与推荐 · 7

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 热搜、建议与搜索记录 | 4 | — | `hotSearch` `hotSearchColumns` `suggest` `searchLimit` |
| 结果显示与加载 | 3 | — | `highlightSearchResults` `pageSize` `commentPageSize` |

### 下载 · 16

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 任务与下载策略 | 7 | — | `concurrency` `downloadLimit` `downloadReserve` `downloadPreview` `downloadCompact` `downloadAfter` `duplicate` |
| 命名与质量 | 4 | — | `customTemplate` `downloadPattern` `downloadQuality` `mvDownloadQuality` |
| 歌词文件 | 5 | — | `downloadLyrics` `embedLyrics` `downloadLyricTracks` `verbatimTimeline` `lyricLrcCopy` |

### 常规 · 23

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 分区教程 | 2 | — | `tipsMode` `tipsTouch` |
| 启动时进入播放页 | 1 | — | `startupPlayer` |
| 启动与音量 | 7 | `rememberLibraryPage` | `startup` `fixedPage` `fixedSource` `fixedSection` `volumeMode` `fixedVolume` |
| 浏览记忆与隐私 | 9 | `rememberTabs` `rememberFilters` `rememberScroll` `rememberDetails` `rememberSettings` `rememberCommandGroup` | `rememberSearchText` `rememberFilterText` `privateBrowsing` |
| 语言与自动更新 | 4 | `language` | `languageSystem` `autoCheckUpdates` `autoDownloadUpdates` |

### 快捷键 · 15

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 快捷键与队列行为 | 2 | `shortcutsOn` `queueKeepOpen` | — |
| 自定义按键 | 13 | `keyToggle` `keyPrev` `keyNext` `keyRewind` `keyForward` `keyFull` `keyUp` `keyDown` `keyMute` `keyDesktop` `keyMini` `keyHome` `commandKeys` | — |

### 网络连接 · 4

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 超时与缓冲 | 3 | — | `mediaTimeout` `bufferMiB` `bufferSeconds` |
| 代理服务器 | 1 | — | `proxy` |

### 存储与备份 · 6

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 歌词内存缓存 | 1 | — | `lyricMemory` |
| 缓存策略与容量 | 5 | — | `cachePolicy` `cacheLimit` `memoryReplay` `diskCache` `streamCacheLimit` |

### 关于 · 2

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 更新通道与提醒 | 2 | — | `updateChannel` `updateReminder` |

### 开发者 · 7

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 日志与内存监测 | 7 | — | `consoleCapture` `runtimeLogEnabled` `runtimeLogMode` `memoryMonitor` `memoryLogEnabled` `memoryLogMode` `memoryInterval` |

## 独立面板与运行状态

| 归属 | 数量 | 默认配置可导出的键 | 其余键 |
| --- | ---: | --- | --- |
| 逐曲歌词数据 | 2 | — | `lyricSegments` `normalLyricOffsets` |
| Folia AI 连接与调用策略 | 7 | — | `foliaAiEndpoint` `foliaAiModel` `foliaAiEnabled` `foliaAiProvider` `foliaAiAutoSegmentation` `foliaAiAutoTheme` `foliaAiDailyLimit` |
| 播放状态和当前样式 | 6 | `style` | `volume` `videoVolume` `mute` `mode` `speed` |
| 频谱面板 | 9 | `spectrum` `spectrumType` `spectrumMax` `spectrumStep` `spectrumResponse` `spectrumGradient` `spectrumPeak` `spectrumAlpha` | `spectrumFps` |
| 听感与座位 | 7 | — | `soundScene` `fidelity` `subBass` `surround` `punch` `seatMode` `seatPosition` |
| 音效器与校正 | 54 | — | `viperEq` `viperBands` `viperBalance` `viperSpeaker` `viperSpeakerLow` `viperSpeakerHigh` `viperIrCross` `viperVerb` `viperArea` `viperRoomWidth` `viperDamping` `viperReverbWet` `viperDry` `viperKnee` `viperKneeGain` `viperMakeup` `viperCrest` `viperAdapt` `viperAutoAttack` `viperAutoRelease` `viperAutoKnee` `viperAutoGain` `viperEnabled` `viperReference` `viperLatency` `viperBassMode` `viperBassHz` `viperBass` `viperClarityMode` `viperClarity` `viperTube` `viperCrossfeed` `viperSurround` `viperDelay` `viperAnalog` `viperExciter` `viperField` `viperCenter` `viperMonoBass` `viperRoom` `viperDynamic` `viperMonitor` `viperAgc` `viperMaxGain` `viperTarget` `viperFet` `viperThreshold` `viperRatio` `viperAttack` `viperRelease` `viperCeiling` `viperImpulse` `viperWet` `viperTrim` |
| 效果链、滤波和均衡 | 31 | — | `effectsOn` `pitch` `stereo` `karaoke` `tapeDrive` `tapeCrush` `tapeWow` `tapeNoise` `echoDelay` `echoFeedback` `reverb` `room` `reverbFeedback` `threshold` `ratio` `limiter` `parametric` `peaks` `centers` `widths` `fir` `firLatency` `taps` `eq` `pan` `high` `low` `echo` `compress` `mono` `tape` |
| 设备、听力与 DDC | 6 | — | `deviceVoice` `earEnabled` `earCurve` `ddcId` `ddcEnabled` `ddcHeadroom` |
| 动效配置与文字染色 | 5 | `foliaProfiles` `tuneCharacter` `tuneScene` `tuneKeywordColors` `tuneKeywords` | — |
| 播放工具及字幕 | 3 | `highContrastCaptions` | `rememberLongMedia` `privateControls` |

- 在[播放工具](../../src/renderer/src/features/player/PlaybackPreferences.tsx)、[字幕选项](../../src/renderer/src/features/player/CaptionSettings.tsx)和[频谱](../../src/renderer/src/features/spectrum/SpectrumSettings.tsx)能找到相应的独立控件。`spectrumFps` 在节能或减少动效时还受[实际刷新策略](../../src/renderer/src/features/spectrum/Spectrum.tsx)限制。
- [设备音效](../../src/main/preferences/deviceEffects.ts)、[动效配置](../../src/shared/effectProfiles.ts)和[Folia AI](../../src/main/integrations/foliaCommands.ts)各有专用操作。不要把设备曲线、每首歌的修正、模型连接或当前播放状态一并加入常规重置。
- 播放页样式可随显示设置迁移，当前音量不会因此一起迁移。单页重置不含某个键，也不说明它必然排除在打开设置时的快照之外。

## 连接与集成

下面的键来自 `connectionReset` 返回的实际分组。只统计连接选项，排除服务器列表、凭据、运行状态和音源登录。连接设置的 `source` 与播放或搜索音源无关。

| 独立分组 | 数量 | 字段 |
| --- | ---: | --- |
| 直播叠加层 | 15 | `obs` `obsPort` `transparent` `showSong` `hidePaused` `keepMotion` `layout` `alignment` `secondary` `size` `color` `obsPalette` `obsAccent` `obsBackground` `delay` |
| 歌词服务与舞台 | 13 | `lyrics` `lyricsPort` `translations` `words` `stage` `stagePort` `stagePlayerRead` `source` `capPort` `nowPort` `player` `basis` `sticky` |
| Discord 动态 | 7 | `discord` `appId` `shareArtist` `shareAlbum` `sharePaused` `shareCover` `showTime` |

## 如何复查

在已安装依赖的仓库根目录打开 Node.js 26 的交互终端，粘贴下面的完整代码块。通过 Vite 解析项目的模块清单，无需启动轻音或读取个人资料。脚本只在内存内构造默认配置并调用导出函数，不写入偏好文件。`connectionReset` 的对照对象用空值标记差异，仅供取分组，不提交给设置处理器。

```js
{
  const { createServer } = await import('vite')
  const server = await createServer({
    configFile: false, appType: 'custom',
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true }, logLevel: 'error'
  })
  try {
    const load = file => server.ssrLoadModule('/src/' + file + '.ts')
    const { defaults } = await load('shared/preferences')
    const { pageGroups, connectionReset } = await load('shared/settingsDefaults')
    const { connectionDefaults } = await load('shared/connections')
    const { settingsPages } = await load('renderer/src/features/settings/settingsSections')
    const { explanations } = await load('renderer/src/features/settings/settingHelp')
    const { portableFile } = await load('main/preferences/portable')
    const { portableIds } = await load('shared/portable')
    const all = Object.keys(defaults)
    const groups = Object.values(pageGroups).flat()
    const reset = groups.flatMap(g => g.keys)
    const independent = all.filter(k => !reset.includes(k))
    const exported = new Set(portableIds.flatMap(id =>
      Object.keys(JSON.parse(portableFile(defaults, [id])).settings)))
    const keys = Object.keys(connectionDefaults)
    const integrations = connectionReset(Object.fromEntries(keys.map(k => [k, null]))).items
    console.log({
      pages: Object.keys(settingsPages).length, fields: all.length,
      resetPages: Object.keys(pageGroups).length, groups: groups.length,
      reset: reset.length, duplicate: reset.length - new Set(reset).size,
      unknown: reset.filter(k => !Object.hasOwn(defaults, k)),
      help: Object.keys(explanations).length,
      missingHelp: all.filter(k => ![0, 1].every(i => explanations[k]?.[i]?.trim())),
      exported: exported.size, inPage: reset.filter(k => exported.has(k)).length,
      independent: independent.length, connections: keys.length
    })
    console.table(Object.entries(pageGroups).map(([page, rows]) =>
      ({ page, keys: rows.flatMap(g => g.keys).length })))
    console.log(independent, integrations)
  } finally {
    await server.close()
  }
}
```

对照 [偏好逐键测试](../../tests/unit/settings-parity.test.ts)、[页面重置](../../tests/unit/settings-defaults.test.ts)、[导入导出](../../tests/unit/portable-settings.test.ts)再判断是否需要迁移。这里没有逐一操作 523 个字段，也没有把运行时注册数量当作可见控件数量。
