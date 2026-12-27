# Folia 设置复核 · 窗口、媒体与舞台

本次复核对应[设置差异清单](folia-settings-gap.md)的九项。上游取 [Folia 20381e2](https://github.com/chthollyphile/folia-major/tree/20381e2ad5faa65f5effd6419c918ab10c8d1761)。以下列出的上游源码已按该提交的 Git 树核对文件内容。表中路径从上游仓库根目录起算，`pages/` 简写为 `src/components/modal/settings/pages/`。

## 窗口与语言

- **A7**
  - 上游文件与行为 `pages/RemotePage.tsx`、`electron/remoteControlWindowSettings.cjs`。小窗打开且穿透鼠标时才提供托盘解锁项
  - 轻音中的入口、改进与差异 [迷你模式 → 窗口与显示](../../src/renderer/src/features/settings/MiniSettings.tsx)。鼠标穿透和隐藏任务栏图标独立保存，旧配置均关闭。已修正小窗关闭后系统托盘仍显示解锁项的问题。托盘不可用时小窗保持可点击，穿透期间暂停贴边隐藏。也可在主窗命令面板解锁。macOS 没有单窗任务栏开关。轻音使用无边框迷你模式，未增加独立标题栏
- **A8**
  - 上游文件与行为 `pages/GeneralPage.tsx`、`src/i18n/config.ts`。上游提供系统语言与五种手选语言
  - 轻音中的入口、改进与差异 [常规 → 语言与更新](../../src/renderer/src/features/settings/Options.tsx)。保留已有手选设置。开启跟随后在设置页显示当前实际语言，启动和窗口重新聚焦时重读系统偏好。按顺序选取首个中文或英文区域标签，未匹配时使用英语。中文界面使用简体，未提供繁中、印尼语和越南语翻译
- **B8**
  - 上游文件与行为 `pages/RemotePage.tsx`、<code>src/utils/<wbr>remoteLyricLayout.ts</code>、`src/components/remote/remoteLyricText.ts`。当前句与下一句各自可选主副行，自动副行跟随字幕偏好
  - 轻音中的入口、改进与差异 [迷你歌词](../../src/shared/windowOptions.ts)。新增自动副行，优先使用已启用的翻译，其次音译，隐藏空行和重复正文。仅启用一组时，自动副行缺词可显示下一句。双组时下一句有独立位置。为保持原有 88 像素窗口和控制区，每组最多一个副行，手动指定的副行缺失时收起。旧配置沿用单行，封面放大与文字底衬按需开启

## 媒体、舞台与声场

- **B10**
  - 上游文件与行为 `src/components/perfCheck/perfCheckRunner.ts`。上游使用分离和节拍模型，测量逐档画面、推理与内存开销
  - 轻音中的入口、改进与差异 [动画与性能 → Folia 舞台对比](../../src/renderer/src/features/settings/StageCheck.tsx)。同场景比较渲染与叠加 AutoMix 分析，显示每档平均帧率变化、低帧率和慢帧占比，并在应用建议前列出目标参数。[分析任务](../../src/main/playback/stageProbe.ts)区分模型暂停、关闭和文件不全，记录真实完成次数与后端。每秒采样一次应用进程工作集，单列可用的 GPU 进程工作集。该值是主机内存，不能推算显存。取消和退出时停止分析与采样。轻音沿用自己的分析器与 12 秒合成音频，未测上游模型的实时倍率
- **C1**
  - 上游文件与行为 `pages/desktop/SystemMediaControlsGroup.tsx`、`src/stores/useDesktopSettingsStore.ts`、<code>src/components/<wbr>systemMediaControls/smtcArtwork.ts</code>、`electron/systemMediaControls/smtcIpc.cjs`、`electron/systemMediaControls/smtcArtwork.cjs`。区分请求、登记结果和封面档位
  - 轻音中的入口、改进与差异 [桌面 → 系统媒体控制](../../src/renderer/src/features/settings/DesktopSettings.tsx)。默认 Chromium，原生后端需 Windows PowerShell 与 WinRT，切换后重启。支持关闭封面、300、512、1024 和原尺寸，原尺寸最长边受 4096 像素上限约束。登记失败时提示回退与重试。已修正原生后端隐藏信息时连带关闭控制的问题。开启「播放工具 → 隐藏系统媒体信息」后，Windows 原生卡片只保留应用名及播放状态，清除曲目、封面和时间线，仍能播放、暂停和切歌
- **C2**
  - 上游文件与行为 `pages/PlayerPage.tsx`、`src/components/visualizer/videoLayer/VideoLayer.tsx`。上游支持本地文件和网址，视频跟随音乐时钟
  - 轻音中的入口、改进与差异 [主题与配色 → 背景 → 静音视频背景](../../src/renderer/src/features/settings/VideoBackdropSettings.tsx)。使用本地文件，支持画幅与不透明度。暂停、跳转和短视频循环由音乐时钟驱动。新增无画面或解码失败时关闭该层并保留本机文件引用，重新打开即可重试。文件发生变化后须重新选择。移除引用保留原文件。未接入外部网址，背景层不参与歌词视频导出
- **C4**
  - 上游文件与行为 `pages/IntegrationPage.tsx`、`pages/GraphicsPage.tsx`、<code>src/utils/<wbr>nativeBlurSupport.ts</code>。上游分列透明背景与原生模糊
  - 轻音中的入口、改进与差异 [主题与配色 → 音频播放页背景](../../src/renderer/src/features/settings/Appearance.tsx)。单一入口选择跟随、透明或模糊。Windows 透明窗口与系统材质互斥，已修正切回主窗材质后误报系统不支持的问题。Windows 11 内部版本 22621 起尝试原生模糊，macOS 使用系统材质，其他平台保留应用背景。透明窗口需重启，系统实际合成效果还取决于桌面环境
- **C8**
  - 上游文件与行为 `src/components/scenes/settings/SoundTracingGroup.tsx`、`src/components/scenes/settings/useSoundTracingStore.ts`、`src/components/scenes/settings/SeatMap.tsx`。上游依据场景清单选择支持音箱的场景与坐席
  - 轻音中的入口、改进与差异 [音效 → 声场与空间](../../src/renderer/src/features/effects/SeatMap.tsx)。以 3 排 5 列固定坐席模拟耳机听音位置或补偿双音箱距离差，显示双声道增益、延时和耳机交叉馈送。单声道或音效旁路时说明未生效。左右键停在当前行边界，Home 和 End 到行首行尾，配合 Ctrl 或 Command 到全图首尾。保留设备预设联动，不包含三维场景几何、占座或声线追踪

## C6 · 稍后再听与笔记

上游的 `pages/HomePage.tsx`、<code>src/stores/<wbr>useScratchpadSettingsStore.ts</code>、<code>src/components/app/<wbr>scratchpad/ScratchpadEdge.tsx</code> 和 <code>src/components/app/<wbr>scratchpad/ScratchpadHandleRest.tsx</code> 提供边缘把手及拖动操作。轻音在「外观 → 侧栏与快捷入口」提供[稍后再听浮签](../../src/renderer/src/features/library/ScratchHandle.tsx)。默认关闭。细线、圆点、几何和计数四种外观共用一套菜单，可拖动定位，松手保存。键盘可用设置页调节位置。跨页暂存、播放与移出复用命令面板和固定标识的「稍后再听」歌单，打开歌单可用已有批量操作。隐藏浮签保留清单，移出歌曲保留原有笔记。

笔记参考 `pages/storage/SongNotesTransferRows.tsx`、`src/components/song-notes/songNotesFile.ts`、`src/services/foliaPlaylist/foliaPlaylistFile.ts`。在「主菜单 → 家庭媒体库 → 进度与书签 → 预览导入」选择 `folia-song-notes` 版本 1 的 JSON 文件。查看未匹配名单和差异后逐首确认，关闭预览不会应用未确认的项目。

- [导入匹配](../../src/services/library/foliaNotes.ts)使用同源播放编号，或去掉盘符后的唯一完整目录与文件名。歌曲展示编号和播放编号冲突时，仅接受可核对的备用编号字段。跨盘路径冲突、已有文件大小或时长明显不符、无来源和无法校验的 Navidrome 项均不合并。仅凭同名不能匹配。
- 时间点以秒计。标签添加 `#` 前缀，无时间的评论与标签放在起点。长评论按书签长度分段，重导时合并相同书签，保留原播放进度。标签排序、创建与修改时间、账号和音源附带字段不写入。导出仍用轻音格式，未提供 Folia 格式回写。
- 单文件最多 4 MiB、20,000 首，每批预览最多 1,000 首有变化的曲目。未匹配显示总数和前 100 个名称。每首最多 500 个书签，超限、时间无效或超过时长的项目计入跳过数。

## 本轮验证

**复跑方式与结果**

- **离线逻辑** `npm test -- tests/unit/window-options.test.ts tests/unit/mini-settings.test.ts tests/unit/desktop-settings.test.ts tests/unit/settings-parity.test.ts tests/unit/tray.test.ts tests/unit/sound-scenes.test.ts tests/unit/stage-media.test.ts tests/unit/folia-notes.test.ts`。8 组 568 项通过。覆盖旧值、恢复默认、重复文本、模型组合、内存单位、声道与座位、冲突编号和笔记重复导入
- **Windows 合成媒体会话** `node tests/integration/smtc.mjs`。在一次性应用标识下，独立观察进程读到暂停状态与缩略图并发送播放指令。更新为匿名信息后，确认封面、歌手、专辑和时长已清空，暂停回调仍可达。测试不打开声音源，未验证实体键盘、系统媒体键竞争和发行件
- **隔离桌面窗口** 构建后依次运行 `node tests/e2e/window-options.mjs`、`node tests/e2e/stage-media.mjs`。已通过浮签拖动和四种样式、笔记预览与合并、背景视频失败与原文件重试、系统语言、迷你歌词、窗口材质重启、静音视频定位及座位切换。短测完成一轮内置分析并返回应用工作集，未检测到独立 GPU 进程读数和外部模型结果。完整负载对照可运行 `node tests/e2e/stage-media.mjs --benchmark`

隐藏测试窗口固定穿透和任务栏策略，不能据此判断实际鼠标命中或任务栏图标。可见桌面的锁定与解锁、macOS 材质、实体音箱的房间响应仍需对应设备复核。
