# 对照证据、复现步骤与源码索引

> 补充记录见[喜马拉雅、猫耳的 Java 实现与播放实测](java-next-spoken.md)及[桌面歌词、目录和视频等交互复核](java-next-implementation.md)。

> 2026-12-17 · 本页开头的统计归档首次审计。修复后运行记录、覆盖边界及新增测试见[迁移进度与逐项实测](java-next-implementation.md)。

[返回差异总表](java-next-comparison.md)

界面变化看[交互图册](java-next-ui.md)，导入差异查[配置清单](java-next-fields.md)，音源能力查[站点与资源](java-next-sources.md)。

## 核查范围和方法

2026-12-17 对照 Java 3.1 的 `src/main/java/net/doge`、简体中文资源和设计说明，逐组对读 Next 的源适配、领域逻辑、IPC、渲染页面、测试与已有报告。Java 侧共 1,026 个 .java 文件，其中 ui 有 320 个，sdk 有 489 个。文件统计包含辅助、废弃与可选实现，不等于用户可操作功能数。独立更新器、构建脚本、二进制资源和第三方依赖不在这个文件计数内。

以 Java 菜单动作、可见窗口、设置提交和数据写入作为行为依据。注释、只定义未分发的服务、仅存在的类名不直接认定为已上线功能。Next 一侧优先按界面操作追到 IPC 和处理器，再区分本地测试、已有网络报告和仍需实机验证的能力。覆盖范围是用户任务和界面，未穷举上游服务的每个字段和响应、每个像素或所有组合。

| 本轮检查 | 实际记录 |
| --- | --- |
| 播放、布局与重启 | `node tests/e2e/app.mjs --layout` 通过。检查 440/880 Hz、歌词、8 类频谱画布、方形封面、窄窗切换、14 个偏好分组、壁纸、Folia、兼容转码、定位、切歌、变调、FIR、标签、备份和重启进度<br>**边界**　使用临时 WAV、歌词与隔离配置。测试以静音参数运行，检查应用内部数据 |
| 设置项与歌词 | `node tests/e2e/settings-parity-ui.mjs` 通过。脚本输出 190 个控件、未变化项为空。检查排序、模板、音效旁路、缓存、五类明暗模式、三种取色、假名、翻译、罗马音、桌面歌词、取消和重启<br>**边界**　设置状态及所列行为，未涵盖所有硬件或每一参数组合 |
| 窄窗动画 | 复用 app 用例的临时数据和布局流程，增加 DOM 矩形采样。进度组初次测量左缘 −4.97，约 300 ms 后为 29，再等 900 ms 保持 29<br>**边界**　附加采样为本轮诊断，未修改自动化套件。建议按 U01 加入持续测试 |
| 迁移样本 | 用 Node 内置压缩和 Vite SSR 加载实际 decode，观察下列合成配置<br>**边界**　直接解码无磁盘写入。实际合并、选项校验、回滚还需完整集成测试 |
| 源能力集合 | 读取 Java SourceSupported 数组，去掉 ALL，与 Next 运行时 sourcesFor、songChannels 及 programOnly 对照，结果见逐行表<br>**边界**　声明和分发，不以源总数代替可用性 |
| 代码与素材 | Java 使用固定提交和仓库播放截图，Next 使用当日工作树及当日已有开发构建<br>**边界**　工作树含未提交改动。未重建 Java 运行环境、未对用户数据执行迁移、未运行六平台发布流程 |

## 可以直接复核的发现

### M01 · 旧队列记录被跳过

在 Next 根目录用 Node 加载项目已有的 Vite。以下脚本只在内存运行，无需读取真实配置。Java 的下标从 0 开始，第三项 B 为原当前项。

```js
import { createServer } from 'vite'
import { deflateSync } from 'node:zlib'
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { decode } = await server.ssrLoadModule('/src/core/legacy.ts')
  const a = { name: 'A', source: 0, id: '331', duration: 60 }
  const b = { ...a, id: '332', name: 'B' }
  const raw = {
    localPlaylists: [],
    playQueue: [a, 'bad', b, a],
    currSong: 2,
    playbackPosition: 12
  }
  const state = decode(deflateSync(JSON.stringify(raw)), true)
  const active = state.queue.find(item => item.key === state.current)
  console.log(state.queue.map(item => state.tracks[item.id].title))
  console.log(state.skipped, state.tracks[active?.id]?.title, state.time)
} finally {
  await server.close()
}
```

按 ES 模块运行。原队列为 A、无效、B、A，旧下标 2 指向 B。修复前跳过一项后错选最后一个 A。修复后 [legacy.ts](../../src/core/legacy.ts) 按旧下标记录本次出现的队列键，输出为 1、B、12。无效项清空选中项和时间。[回归测试](../../tests/unit/java-migration.test.ts) 覆盖重复项、无效原下标、损坏记录和无效时间。[界面测试](../../tests/e2e/java-migration.mjs) 覆盖保存、重启及两次回滚。

### 同名键、模板和偏好范围

- Java 打开独立视频窗时会隐藏主窗。[导入映射](../../src/core/behavior.ts) 现在使用 videoFocus，适配内嵌视频。[视频页](../../src/renderer/src/features/video/Video.tsx) 的 videoOnly 只控制顶部资料。
- 合成 `audioOutput={mode:'EXCLUSIVE',rate:96000,bits:24,bypass:true}` 得到 exclusive、96000、S24LE、关闭 effectsOn。合成 mediaNetwork 的 timeout 和 bufferMiB 得以转换，代理不在输出中。合成 lyricType=2 初始化为繁体开、翻译和罗马音关。
- 登记目录、路由、主题、EQ 预设与 FIR 延迟已通过合成数据和持久化检查。自选图片、代理及外部设备需在本机重新检查。
- 旧库 57 种歌词样式和 Next 新增 Tune 现在可同时保留。已用临时库覆盖已有 Tune、导入、重启和重复导入。
- 合成 MV 收藏直接进入 liked，原集合同时保留。单独提供 musicList 和 collection 两个注释旧键会被解码器拒绝。Java 3.1 本身也已转向两类歌单数组，不应把这两个旧键算作当前功能遗漏。

## 源码导航

展开要排查的功能，在同一张表中查找 Java 实现、Next 实现与回归脚本。Java 链接指向固定提交，Next 链接指向工作树。文件按职责归类，同名不保证算法、渲染或文件结构相同。

本轮只运行了页首列出的脚本。表中的其他脚本供后续复测，部分用例需要网络或指定硬件。

<details>
<summary>启动、配置、语言与本地曲库</summary>

| 启动和更新 | 源码与回归入口 |
| --- | --- |
| Java | [App](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/App.java)<br>[Bootstrap](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/app/Bootstrap.java)<br>[SoftInfo](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/app/SoftInfo.java)<br>[UpdateService](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/app/update/UpdateService.java) |
| Next | [index.ts](../../src/main/index.ts)<br>[updater.ts](../../src/main/updater.ts) |
| 测试 | [app.mjs](../../tests/e2e/app.mjs) |

| 配置持久化和导入 | 源码与回归入口 |
| --- | --- |
| Java | [ConfigStore](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/ConfigStore.java)<br>[LibraryConfig](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/LibraryConfig.java)<br>[BehaviorConfig](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/BehaviorConfig.java)<br>[WindowConfig](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/WindowConfig.java) |
| Next | [legacy.ts](../../src/core/legacy.ts)<br>[behavior.ts](../../src/core/behavior.ts)<br>[library.ts](../../src/main/library/library.ts)<br>[preferences.ts](../../src/main/preferences/preferences.ts) |
| 测试 | [behavior-ui.mjs](../../tests/e2e/behavior-ui.mjs)<br>[settings-parity-ui.mjs](../../tests/e2e/settings-parity-ui.mjs) |

| 语言和说明 | 源码与回归入口 |
| --- | --- |
| Java | [I18n](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/i18n/I18n.java)<br>[SettingExplanation](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/settings/SettingExplanation.java) |
| Next | [App.tsx](../../src/renderer/src/App.tsx)<br>[SettingExplanation.tsx](../../src/renderer/src/features/settings/SettingExplanation.tsx)<br>[behavior.ts](../../src/core/behavior.ts) |
| 测试 | [setting-help-ui.mjs](../../tests/e2e/setting-help-ui.mjs) |

| 本地音乐与目录 | 源码与回归入口 |
| --- | --- |
| Java | [TrackScanner](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/library/TrackScanner.java)<br>[TrackSorter](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/library/TrackSorter.java)<br>[ManageCatalogDialog](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/library/ManageCatalogDialog.java)<br>[MetadataEditor](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/library/MetadataEditor.java) |
| Next | [metadata.ts](../../src/services/workers/metadata.ts)<br>[fileIdentity.ts](../../src/main/library/fileIdentity.ts)<br>[Library.tsx](../../src/renderer/src/features/library/Library.tsx) |
| 测试 | [library-ui.mjs](../../tests/e2e/library-ui.mjs)<br>[metadata.mjs](../../tests/e2e/metadata.mjs) |

</details>

<details>
<summary>网络、搜索推荐、详情与换源</summary>

| 来源与网络 | 源码与回归入口 |
| --- | --- |
| Java | [SourceSupported](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/catalog/source/SourceSupported.java)<br>[SdkCommon](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/common/SdkCommon.java)<br>[HttpClient](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/infra/http/HttpClient.java) |
| Next | [registry.ts](../../src/services/sources/registry.ts)<br>[sources.ts](../../src/shared/sources.ts)<br>[online.ts](../../src/services/online.ts) |
| 测试 | [sources-ui.mjs](../../tests/e2e/sources-ui.mjs)<br>[source-retry.mjs](../../tests/e2e/source-retry.mjs) |

| 音乐馆与推荐 | 源码与回归入口 |
| --- | --- |
| Java | [MusicHallPage](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/catalog/MusicHallPage.java)<br>[SearchController](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/catalog/SearchController.java)<br>[RecommendationPage](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/catalog/RecommendationPage.java) |
| Next | [discover.ts](../../src/services/catalogue/discover.ts)<br>[SearchPanel.tsx](../../src/renderer/src/features/catalogue/SearchPanel.tsx)<br>[Discover.tsx](../../src/renderer/src/features/catalogue/Discover.tsx) |
| 测试 | [catalog.mjs](../../tests/e2e/catalog.mjs)<br>[recommendation-ui.mjs](../../tests/e2e/recommendation-ui.mjs) |

| 详情、菜单、评论 | 源码与回归入口 |
| --- | --- |
| Java | [ResourceBrowser](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/catalog/detail/ResourceBrowser.java)<br>[ResourceHistory](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/catalog/detail/ResourceHistory.java)<br>[MusicMenu](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/catalog/menu/MusicMenu.java)<br>[CommentListModel](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/catalog/renderer/CommentListModel.java) |
| Next | [related.ts](../../src/services/catalogue/related.ts)<br>[Comments.tsx](../../src/renderer/src/features/comments/Comments.tsx)<br>[Tracks.tsx](../../src/renderer/src/features/tracks/Tracks.tsx) |
| 测试 | [related-ui.mjs](../../tests/e2e/related-ui.mjs)<br>[comments-ui.mjs](../../tests/e2e/comments-ui.mjs) |

| 匹配、音质与换源 | 源码与回归入口 |
| --- | --- |
| Java | [MusicSourceMatcher](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/catalog/match/MusicSourceMatcher.java)<br>[AudioQuality](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/playback/AudioQuality.java)<br>[VideoQuality](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/playback/VideoQuality.java) |
| Next | [match.ts](../../src/core/match.ts)<br>[sourceQuality.ts](../../src/core/sourceQuality.ts)<br>[playerSwitch.ts](../../src/main/playback/playerSwitch.ts)<br>[SourcePicker.tsx](../../src/renderer/src/features/tracks/SourcePicker.tsx) |
| 测试 | [source-chooser.mjs](../../tests/e2e/source-chooser.mjs)<br>[access-switch.mjs](../../tests/e2e/access-switch.mjs) |

</details>

<details>
<summary>播放过渡、缓冲、音效与队列</summary>

| 播放与跨曲过渡 | 源码与回归入口 |
| --- | --- |
| Java | [MusicPlayer](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/playback/MusicPlayer.java)<br>[PlaybackController](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/playback/PlaybackController.java)<br>[PlaybackPreferences](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/playback/PlaybackPreferences.java) |
| Next | [media.ts](../../src/main/playback/media.ts)<br>[transition.ts](../../src/core/transition.ts)<br>[playbackTools.ts](../../src/main/playback/playbackTools.ts) |
| 测试 | [transition-ui.mjs](../../tests/e2e/transition-ui.mjs)<br>[output-transitions.mjs](../../tests/e2e/output-transitions.mjs) |

| 缓冲与音频输出 | 源码与回归入口 |
| --- | --- |
| Java | [MediaNetworkSettings](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/playback/engine/MediaNetworkSettings.java)<br>[AudioOutputSettings](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/playback/engine/AudioOutputSettings.java) |
| Next | [mediaBuffer.ts](../../src/main/playback/mediaBuffer.ts)<br>[hlsBuffer.ts](../../src/core/hlsBuffer.ts)<br>[wasapi.ts](../../src/services/media/wasapi.ts) |
| 测试 | [audio-route.mjs](../../tests/e2e/audio-route.mjs)<br>[public-streams.mjs](../../tests/e2e/public-streams.mjs) |

**音效与诊断 · 源码与回归入口**

- **Java** [AudioEffectsDialog](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/AudioEffectsDialog.java)<br>[EqualizerGraph](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/effects/EqualizerGraph.java)<br>[PlaybackDiagnosticsView](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/PlaybackDiagnosticsView.java)
- **Next** [SoundStudio.tsx](../../src/renderer/src/features/effects/SoundStudio.tsx)<br>[Equalizer.tsx](../../src/renderer/src/features/effects/Equalizer.tsx)<br>[EngineReport.tsx](../../src/renderer/src/features/settings/EngineReport.tsx)
- **测试** [sound-controls-ui.mjs](../../tests/e2e/sound-controls-ui.mjs)

| 播放栏、队列和选歌 | 源码与回归入口 |
| --- | --- |
| Java | [PlaybackPage](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/PlaybackPage.java)<br>[PlaybackBarLayout](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/PlaybackBarLayout.java)<br>[PlaybackQueuePanel](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/PlaybackQueuePanel.java)<br>[AlbumCoverLabel](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/AlbumCoverLabel.java) |
| Next | [PlaybackBar.tsx](../../src/renderer/src/features/player/PlaybackBar.tsx)<br>[Queue.tsx](../../src/renderer/src/features/player/Queue.tsx)<br>[CoverBrowser.tsx](../../src/renderer/src/features/player/CoverBrowser.tsx) |
| 测试 | [app.mjs](../../tests/e2e/app.mjs)<br>[player-ui.mjs](../../tests/e2e/player-ui.mjs) |

</details>

<details>
<summary>频谱、歌词、视频与文件任务</summary>

| 频谱与动态背景 | 源码与回归入口 |
| --- | --- |
| Java | [SpectrumPainter](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/SpectrumPainter.java)<br>[SpectrumPopup](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/SpectrumPopup.java)<br>[BackgroundProfiles](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/background/BackgroundProfiles.java)<br>[BackgroundRenderer](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/background/renderer/BackgroundRenderer.java) |
| Next | [spectrum.ts](../../src/core/spectrum.ts)<br>[Spectrum.tsx](../../src/renderer/src/features/spectrum/Spectrum.tsx)<br>[javaBackground.ts](../../src/core/javaBackground.ts)<br>[Ambient.tsx](../../src/renderer/src/ui/Ambient.tsx) |
| 测试 | [spectrum-ui.mjs](../../tests/e2e/spectrum-ui.mjs)<br>[background-ui.mjs](../../tests/e2e/background-ui.mjs) |

**歌词解析和标注 · 源码与回归入口**

- **Java** [LyricParser](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/lyrics/LyricParser.java)<br>[JapaneseRomanizerHelper](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/lyrics/JapaneseRomanizerHelper.java)
- **Next** [lyrics.ts](../../src/core/lyrics.ts)<br>[songLyrics.ts](../../src/services/lyrics/songLyrics.ts)<br>[language.ts](../../src/services/workers/language.ts)<br>[japanese.ts](../../src/core/japanese.ts)
- **测试** [lyrics-ui.mjs](../../tests/e2e/lyrics-ui.mjs)<br>[lyric-vocals-ui.mjs](../../tests/e2e/lyric-vocals-ui.mjs)

| 歌词画面与样式 | 源码与回归入口 |
| --- | --- |
| Java | [LyricListStyle](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/lyrics/LyricListStyle.java)<br>[LyricRowMotion](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/lyrics/LyricRowMotion.java)<br>[FoliaTimeline](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/lyrics/folia/FoliaTimeline.java) |
| Next | [lyrics.tsx](../../src/renderer/src/features/lyrics/lyrics.tsx)<br>[Folia.tsx](../../src/renderer/src/features/lyrics/Folia.tsx)<br>[lyricLayout.ts](../../src/core/lyricLayout.ts) |
| 测试 | [lyrics-ui.mjs](../../tests/e2e/lyrics-ui.mjs) |

| 视频与字幕 | 源码与回归入口 |
| --- | --- |
| Java | [VideoDialog](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/video/VideoDialog.java)<br>[VideoQueue](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/video/VideoQueue.java)<br>[SubtitleTrack](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/video/SubtitleTrack.java) |
| Next | [Video.tsx](../../src/renderer/src/features/video/Video.tsx)<br>[songVideos.ts](../../src/services/media/songVideos.ts)<br>[CaptionEditor.tsx](../../src/renderer/src/features/lyrics/CaptionEditor.tsx) |
| 测试 | [linked-video-ui.mjs](../../tests/e2e/linked-video-ui.mjs)<br>[video-sources.mjs](../../tests/e2e/video-sources.mjs) |

| 任务和文件 | 源码与回归入口 |
| --- | --- |
| Java | [DownloadQueue](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/download/DownloadQueue.java)<br>[DownloadTransfer](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/download/DownloadTransfer.java)<br>[DownloadLyrics](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/download/DownloadLyrics.java)<br>[DownloadNaming](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/download/DownloadNaming.java) |
| Next | [downloads.ts](../../src/main/downloads/downloads.ts)<br>[DownloadList.tsx](../../src/renderer/src/features/library/DownloadList.tsx)<br>[naming.ts](../../src/core/naming.ts) |
| 测试 | [download-center.mjs](../../tests/e2e/download-center.mjs)<br>[completed-download.mjs](../../tests/e2e/completed-download.mjs) |

</details>

<details>
<summary>主窗口、托盘、设置与控件</summary>

| 系统与主窗 | 源码与回归入口 |
| --- | --- |
| Java | [DesktopUtil](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/platform/DesktopUtil.java)<br>[MainFrame](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/shell/MainFrame.java)<br>[CloseWindowOptions](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/shell/CloseWindowOptions.java)<br>[ShortcutBindings](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/shell/ShortcutBindings.java) |
| Next | [system.ts](../../src/main/system.ts)<br>[App.tsx](../../src/renderer/src/App.tsx)<br>[ClosePrompt.tsx](../../src/renderer/src/ui/ClosePrompt.tsx)<br>[keys.ts](../../src/shared/keys.ts) |
| 测试 | [decisions.mjs](../../tests/e2e/decisions.mjs)<br>[app.mjs](../../tests/e2e/app.mjs) |

| 迷你、托盘和桌面窗口 | 源码与回归入口 |
| --- | --- |
| Java | [MiniDialog](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/MiniDialog.java)<br>[TrayMenu](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/shell/TrayMenu.java)<br>[DesktopLyricDialog](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/lyrics/DesktopLyricDialog.java) |
| Next | [MiniPlayer.tsx](../../src/renderer/src/features/mini/MiniPlayer.tsx)<br>[TrayMenu.tsx](../../src/renderer/src/features/tray/TrayMenu.tsx)<br>[DesktopLyrics.tsx](../../src/renderer/src/features/lyrics/DesktopLyrics.tsx) |
| 测试 | [mini-ui.mjs](../../tests/e2e/mini-ui.mjs)<br>[tray-ui.mjs](../../tests/e2e/tray-ui.mjs)<br>[desktop-ui.mjs](../../tests/e2e/desktop-ui.mjs) |

| 设置与预览 | 源码与回归入口 |
| --- | --- |
| Java | [SettingDialog](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/settings/SettingDialog.java)<br>[SettingsSearch](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/settings/SettingsSearch.java)<br>[SettingsAnchors](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/settings/SettingsAnchors.java)<br>[SettingsDraft](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/settings/SettingsDraft.java) |
| Next | [SettingsPanel.tsx](../../src/renderer/src/features/settings/SettingsPanel.tsx)<br>[Options.tsx](../../src/renderer/src/features/settings/Options.tsx)<br>[Appearance.tsx](../../src/renderer/src/features/settings/Appearance.tsx) |
| 测试 | [settings-ui.mjs](../../tests/e2e/settings-ui.mjs)<br>[settings-parity-ui.mjs](../../tests/e2e/settings-parity-ui.mjs) |

| 主题、字体与动画 | 源码与回归入口 |
| --- | --- |
| Java | [ThemeManager](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/theme/ThemeManager.java)<br>[ThemeSerializer](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/theme/resource/ThemeSerializer.java)<br>[Fonts](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/typography/Fonts.java)<br>[CoverMotion](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/core/animation/CoverMotion.java) |
| Next | [theme.ts](../../src/core/theme.ts)<br>[fontLibrary.ts](../../src/main/preferences/fontLibrary.ts)<br>[motion.ts](../../src/core/motion.ts)<br>[ThemeEditor.tsx](../../src/renderer/src/features/settings/ThemeEditor.tsx) |
| 测试 | [font-library.mjs](../../tests/e2e/font-library.mjs)<br>[appearance.mjs](../../tests/e2e/appearance.mjs) |

| 基础控件与焦点 | 源码与回归入口 |
| --- | --- |
| Java | [UiAppearance](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/UiAppearance.java)<br>[PopupPlacement](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/core/PopupPlacement.java)<br>[UiCommand](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/action/UiCommand.java) |
| Next | [Controls.tsx](../../src/renderer/src/ui/Controls.tsx)<br>[Inputs.tsx](../../src/renderer/src/ui/Inputs.tsx)<br>[Popups.tsx](../../src/renderer/src/ui/Popups.tsx)<br>[Progress.tsx](../../src/renderer/src/ui/Progress.tsx) |
| 测试 | [widgets.mjs](../../tests/e2e/widgets.mjs)<br>[components.mjs](../../tests/e2e/components.mjs) |

</details>

### 三处需联合审查的读写位置

1. **M01**。从 [legacy.ts](../../src/core/legacy.ts) 的队列重建与旧下标取值开始，追到 [library.ts](../../src/main/library/library.ts) 的压缩配置导入分支。测试使用原队列项的出现位置作为断言。
2. **视频偏好**。依次看 [MainFrame](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/shell/MainFrame.java#L12459) 的窗口隐藏、[behavior.ts](../../src/core/behavior.ts) 的布尔映射、[Video.tsx](../../src/renderer/src/features/video/Video.tsx) 的渲染条件。仅检查导入前后的值是否相同无法发现此问题。
3. **M10**。对照 [LyricListStyle](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/lyrics/LyricListStyle.java)、[catalog.json](../../src/shared/catalog.json) 和 [behavior.ts](../../src/core/behavior.ts)，再检查 [library.ts](../../src/main/library/library.ts) 的合并上限。应准备本机收藏 Tune 且导入 Java 全部样式的交叉样本。

## Java 清点范围

目录按源文件路径去重，含子目录。此处用于定位未在正文单列的辅助实现。界面与资源操作分别在[图册](java-next-ui.md)和[逐站表](java-next-sources.md)中说明。

| 目录或文件 | 文件数 | 职责 |
| --- | ---: | --- |
| [App](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/App.java) | 1 | 应用入口 |
| [app](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/app) | 6 | 初始化、执行器、版本和更新 |
| [catalog](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/catalog) | 37 | 资源模型、来源、详情和匹配 |
| [config](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config) | 20 | 配置读写及键名 |
| [download](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/download) | 8 | 队列、任务、命名与传输 |
| [exception](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/exception) | 1 | 包异常 |
| [i18n](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/i18n) | 1 | 界面语言 |
| [infra](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/infra) | 42 | HTTP 等基础设施 |
| [library](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/library) | 8 | 扫描、排序及标签 |
| [lyrics](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/lyrics) | 11 | 歌词解析、对齐及日语读音 |
| [platform](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/platform) | 20 | 平台工具及原生集成 |
| [playback](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/playback) | 42 | 会话、引擎、质量与偏好 |
| [sdk](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk) | 489 | 跨站任务、来源分发及站点服务 |
| [ui](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui) | 320 | 窗口、视图、组件与交互 |
| [util](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/util) | 20 | 分页、异步、集合及其他工具 |
| 合计 | 1026 | 仅主源码目录 |

<details>
<summary>展开 Swing 界面文件清单，共 320 个，其中 widget 103 个</summary>

按用途归组，类名取源文件名。点目录可查看同组子目录。根目录两项单独列出，组件按控件类型继续展开。

- [ui](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui)
  - 数量 2
  - 类名 `UIPreProcessor`、`UiAppearance`
- [ui/action](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/action)
  - 数量 1 · 类名 `UiCommand`
- [ui/background](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/background)
  - 数量 18
  - 类名 `BackgroundCache`、`BackgroundEffectConstants`、`BackgroundEffectDialog`、`BackgroundManager`、`BackgroundPreset`、`BackgroundProfiles`、`BackgroundScene`、`BackgroundSettings`、`BackgroundSnapshot`、`BackgroundSource`、`BackgroundStyle`、`BackgroundTransition`、`AudioReactive`、`BackgroundAnimator`、`BackgroundFilter`、`BackgroundFilters`、`Artwork`、`BackgroundRenderer`
- [ui/catalog](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/catalog)
  - 数量 37
  - 类名 `ArtistChooser`、`CatalogText`、`KeywordRequests`、`MusicHallPage`、`MvCompSourceType`、`PageControls`、`PlaylistIdSlot`、`RecommendationPage`、`SearchController`、`SearchHistories`、`SearchToolBar`、`DetailActions`、`DetailArtwork`、`DetailContent`、`DirectResourceView`、`ResourceBrowser`、`ResourceDetails`、`ResourceHistory`、`ResourceOrderControl`、`ResourcePage`、`TrackPageModel`、`MusicMenu`、`CommentListModel`、`ItemRecommendListRenderer`、`MusicListRenderer`、`NetAlbumListRenderer`、`NetArtistListRenderer`、`NetCommentListRenderer`、`NetMusicListRenderer`、`NetMvListRenderer`、`NetPlaylistListRenderer`、`NetRadioListRenderer`、`NetRankListRenderer`、`NetSheetListRenderer`、`NetUserListRenderer`、`TrackArtwork`、`TrackBadges`
- [ui/core](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/core)
  - 数量 11
  - 类名 `IconSizes`、`PopupPlacement`、`SwingUtil`、<samp>ComponentChangeFadingAnimation</samp>、`CoverMotion`、`ComponentChangeHandler`、`HDDimension`、`BackgroundBorderLayout`、`HDFlowLayout`、`KeywordFlowLayout`、`HDInsetsUIResource`
- [ui/download](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/download)
  - 数量 4
  - 类名 `DownloadColumnLayout`、`DownloadList`、`DownloadListRenderer`、`DownloadToolBar`
- [ui/library](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/library)
  - 数量 13
  - 类名 `AddToFavoritesDialog`、`CatalogListRenderer`、`CreateLocalPlaylistDialog`、`EditInfoDialog`、`EditLocalPlaylistDialog`、`LibraryBulkAction`、`LibraryPathCheck`、`LibrarySortMenu`、`LocalPlaylistComboBoxUI`、`LocalPlaylistListRenderer`、`ManageCatalogDialog`、`MetadataEditor`、`ModelList`
- [ui/lyrics](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/lyrics)
  - 数量 27
  - 类名 `DesktopLyricDialog`、`DesktopLyricGlow`、`DesktopLyricLine`、`DesktopLyricOptions`、`DesktopLyricPlacement`、`DesktopLyricPreview`、`DesktopLyricToolbar`、`DesktopLyricView`、`HighlightLyric`、`LyricAlignment`、`LyricFrameClock`、`LyricList`、`LyricListRenderer`、`LyricListStyle`、`LyricListUI`、`LyricNavigation`、`LyricProgress`、`LyricRowMotion`、`LyricStylePicker`、`LyricTextLayout`、`LyricWordMotion`、`LyricWordPainter`、`FoliaArchive`、`FoliaLyricPanel`、`FoliaLyrics`、`FoliaObsSource`、`FoliaTimeline`
- [ui/playback](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback)
  - 数量 39
  - 类名 `AbstractMiniDialog`、`AlbumCoverLabel`、`AudioDetailsDialog`、`AudioEffectsDialog`、`EffectsLayout`、`FailedTrackSkip`、`FloatingPlaybackBar`、`MediaDetailsDialog`、`MiniDialog`、`MiniDock`、`MiniPlacement`、`PlayModeMenu`、`PlaybackActionsPanel`、`PlaybackBarLayout`、`PlaybackCover`、`PlaybackDiagnosticsView`、`PlaybackMetadata`、`PlaybackPage`、`PlaybackProgress`、`PlaybackQueuePanel`、`PlaybackSidebar`、`PlaybackTransportLayout`、`QueueSelection`、`QueueToolBar`、`SpectrumPainter`、`SpectrumPanel`、`SpectrumPopup`、`SpeedDialog`、`TimeSliderUI`、`EqualizerGraph`、`SubtitleTrack`、`VideoCanvas`、`VideoController`、`VideoDetailsDialog`、`VideoDialog`、`VideoFrames`、`VideoQueue`、`VideoRequest`、`VideoScreen`
- [ui/settings](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/settings)
  - 数量 20
  - 类名 `CacheDetailsCard`、`DownloadSettingsPage`、`EngineSettingsPage`、`LibraryBackupCard`、`OutputSettingsPage`、`PlaybackSettingsPage`、`PreferenceSettings`、`SettingControlColumn`、`SettingDialog`、`SettingExplanation`、`SettingHeading`、`SettingRowLayout`、`SettingRows`、`SettingsAnchors`、`SettingsCard`、`SettingsDraft`、`SettingsPage`、`SettingsSearch`、`ShortcutSettings`、`StorageSettingsPage`
- [ui/shell](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/shell)
  - 数量 22
  - 类名 `AboutDialog`、`CenterPaneType`、`CloseWindowOptions`、`CollectionTabIndex`、`DonateDialog`、`GuideDialog`、`InformationDialog`、`MainFrame`、`Navigator`、`PersonalMusicTabIndex`、`RecommendTabIndex`、`ShortcutBindings`、`TabIndex`、`TrayMenu`、`UiErrors`、`UiStallMonitor`、`UpdateDialog`、`WindowSize`、`WindowState`、`ChangePaneButton`、`ChangePaneButtonMouseAdapter`、`ChangePaneButtonUI`
- [ui/theme](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/theme)
  - 数量 21
  - 类名 `Colors`、`Theme`、`ThemeAware`、`ThemeColors`、`ThemeDefinition`、`ThemeIcon`、`ThemeManager`、`ThemeMode`、`ThemeTransition`、`BackgroundReadability`、`AlbumColorExtractor`、`ColorContrast`、`ColorSelection`、`OklabColor`、`ColorChooserDialog`、`CustomThemeDialog`、`ManageCustomThemeDialog`、`ThemeListRenderer`、`ThemePreviewPanel`、`ThemeRepository`、`ThemeSerializer`
- [ui/typography](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/typography)
  - 数量 2
  - 类名 `Fonts`、`SwingText`
- [ui/widget/base](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/base)
  - 数量 6
  - 类名 `ExtendedOpacitySupported`、`OpacityTransition`、`PopupHost`、`SlidingSelection`、`TextSelectionTheme`、`VerticalEdgeFade`
- [ui/widget/border](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/border)
  - 数量 2
  - 类名 `HDEmptyBorder`、`InputFocusOutline`
- [ui/widget/box](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/box)
  - 数量 1 · 类名 `CustomBox`
- [ui/widget/button](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/button)
  - 数量 9
  - 类名 `ClearTextButton`、`CustomButton`、`CustomToggleButton`、`DialogButton`、`NavigationButton`、`TabButton`、`BaseButton`、`CustomButtonMouseAdapter`、`TabButtonMouseAdapter`
- [ui/widget/checkbox](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/checkbox)
  - 数量 2
  - 类名 `AnimatedCheckBoxIcon`、`CustomCheckBox`
- [ui/widget/combobox](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/combobox)
  - 数量 12
  - 类名 `ComboPopupTrigger`、`CustomComboBox`、`LocalizedComboBoxModel`、`ComboPopupController`、`ComboPopupCoordinator`、`ComboPopupAnimation`、`CustomComboPopup`、`LocalPlaylistComboBoxRenderer`、`StringComboBoxRenderer`、`CustomComboBoxRenderer`、`StringComboBoxUI`、`CustomComboBoxUI`
- [ui/widget/dialog](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/dialog)
  - 数量 9
  - 类名 `ConfirmDialog`、`ConfirmDialogOptions`、`ImageViewDialog`、`PresetDialog`、`TipDialog`、`AbstractShadowDialog`、`AbstractTitledDialog`、`BaseDialog`、`DialogHost`
- [ui/widget/label](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/label)
  - 数量 3
  - 类名 `CustomLabel`、`PreviewIcon`、`SplitLabel`
- [ui/widget/list](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/list)
  - 数量 16
  - 类名 `CustomList`、`ListAction`、`ListHeader`、`ListLayoutMetrics`、`ListLoading`、`ListMotion`、`MusicColumnLayout`、`RendererConstants`、`ChoosableListItem`、`CoverListCellRenderer`、`CustomListCellRenderer`、`ListArtworkCache`、`ListCellView`、`ListText`、`StableCellHeightProvider`、`ListItemTransferHandler`
- [ui/widget/menu](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/menu)
  - 数量 10
  - 类名 `CustomCheckBoxMenuItem`、`CustomMenuItem`、`CustomPopupMenu`、`CustomRadioButtonMenuItem`、`CustomSeparator`、`CustomSubMenu`、`MenuCoordinator`、`CustomMenuItemUI`、`CustomPopupMenuUI`、`MenuSurface`
- [ui/widget/panel](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/panel)
  - 数量 8
  - 类名 `CustomPanel`、`FrostedSurface`、`GlobalPanel`、`KeywordsPanel`、`RoundedCard`、`SegmentedControl`、`WindowSurface`、`BasePanel`
- [ui/widget/popup](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/popup)
  - 数量 1 · 类名 `PopupMotion`
- [ui/widget/popupfactory](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/popupfactory)
  - 数量 1
  - 类名 `CustomPopupFactory`
- [ui/widget/scrollpane](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/scrollpane)
  - 数量 6
  - 类名 `CustomScrollPane`、`ScrollMotion`、`ScrollPaneBarActiveAdapter`、`CustomScrollBar`、`CustomScrollBarUI`、`CustomViewport`
- [ui/widget/slider](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/slider)
  - 数量 6
  - 类名 `CustomSlider`、`ColorSliderUI`、`FocuslessSliderUI`、`MuteSliderUI`、`TrackSliderUI`、`VerticalSliderUI`
- [ui/widget/spinner](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/spinner)
  - 数量 1 · 类名 `CustomSpinner`
- [ui/widget/tabbedpane](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/tabbedpane)
  - 数量 2
  - 类名 `CustomTabbedPane`、`CustomTabbedPaneUI`
- [ui/widget/textarea](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/textarea)
  - 数量 1 · 类名 `CustomTextArea`
- [ui/widget/textfield](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/textfield)
  - 数量 3
  - 类名 `CustomTextField`、`LimitedDocumentFilter`、`TextFieldHintListener`
- [ui/widget/toolbar](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/toolbar)
  - 数量 3
  - 类名 `CustomToolBar`、`ResponsiveToolBar`、`WrappingToolBar`
- [ui/widget/tooltip](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/tooltip)
  - 数量 1 · 类名 `CustomToolTip`

</details>
