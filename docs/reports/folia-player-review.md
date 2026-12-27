# 播放与歌词设置复核

[原调研清单](folia-settings-gap.md) · [逐项验收记录](folia-settings-checks.md) · [设置说明](../guides/settings.md)

逐项比对 [Folia 20381e2](https://github.com/chthollyphile/folia-major/tree/20381e2ad5faa65f5effd6419c918ab10c8d1761) 的设置页、状态管理与实际处理代码。下表的上游链接均指向该提交下的具体文件。轻音的旧偏好通过[播放器默认值与校验](../../src/shared/playerChoices.ts)读取，恢复范围由[设置分组](../../src/shared/settingsDefaults.ts)决定。

## 点歌与歌词

- **A1 筛选点歌**
  - 上游行为与源码 [library/core/collection/useCollectionView.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/library/core/collection/useCollectionView.ts#L73-L80) 在可播放结果和原集合之间选择。[默认值](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/stores/useAudioSettingsStore.ts#L380)为原集合。
  - 轻音的调整、兼容性与边界 [曲库](../../src/renderer/src/features/library/Library.tsx)让筛选前后共用同一批原始行，按照位置与歌曲编号还原重复项。旧版默认仅播结果。播放全部和批量操作仍限当前结果，网络列表仅能使用已取到的行。
- **A2 进入视图**
  - 上游行为与源码 [GeneralPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/GeneralPage.tsx#L89-L99) 单独控制启动展开。[PlayerPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/PlayerPage.tsx#L201-L213) 提供点歌后的视图。
  - 轻音的调整、兼容性与边界 [主窗口](../../src/renderer/src/App.tsx)分开处理启动和手动点歌。托盘、迷你启动保持原状，手动点歌以歌曲和会话核对目标。取消换队列或请求失败后清除待处理跳转。可停留、展开播放器或进入封面选歌。
- **A3 同名文件**
  - 上游行为与源码 [utils/lyrics/localLyricFormatOrder.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/utils/lyrics/localLyricFormatOrder.ts#L1-L44) 排列六种格式，翻译沿用对应格式优先级，Folia 的 FIA 始终优先。
  - 轻音的调整、兼容性与边界 [本地取词](../../src/services/lyrics/localLyrics.ts)保留自动择优，支持八种常见格式手动排序。译文、音译和假名采用同一顺序，补读同名 t.vtt。纯文本不遮挡旧版 LML 的有效时间轴。AMLL 归入 TTML 组，未新增 FIA 解析。
- **A4 毫秒标尺**
  - 上游行为与源码 [components/modal/settings/GlobalLyricOffsetRuler.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/GlobalLyricOffsetRuler.tsx#L7-L16) 支持拖动、滚轮和分级键盘操作。[components/modal/settings/GlobalLyricOffsetModal.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/GlobalLyricOffsetModal.tsx#L70-L128) 先预览后应用。
  - 轻音的调整、兼容性与边界 [轻音标尺](../../src/renderer/src/ui/OffsetRuler.tsx)支持拖动，聚焦后用滚轮或方向键每次调整 1 ms，按住 Shift 调整 10 ms，翻页键调整 100 ms。末句按真实结束位置推进，预览使用当前歌曲时钟。应用后仍以秒保存，取消不写入，视频延时独立。
- **B1 匹配优先级**
  - 上游行为与源码 [LyricsPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/LyricsPage.tsx#L141-L158) 提供择优、首选来源和保留逐字。[utils/lyrics/sourcePriority.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/utils/lyrics/sourcePriority.ts#L6-L14) 将首选来源前置。
  - 轻音的调整、兼容性与边界 [跨源查词](../../src/services/lyrics/songLyrics.ts)默认关闭。原平台有逐字时可直接保留，跨源候选先核对版本、歌手及时长。同一平台首条匹配无有效时间轴时，允许尝试第二条不同编号的同录音候选。仍共用单平台 3 秒、全程 9 秒的补查预算。
- **B2 补查状态**
  - 上游行为与源码 [sources/lyricFallbackStatus.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/sources/lyricFallbackStatus.ts#L8-L41) 区分平台开关、暂停、构建支持和可用路由。
  - 轻音的调整、兼容性与边界 在「歌词 → 歌词匹配与过滤」[查看并切换](../../src/renderer/src/features/settings/PlayerChoices.tsx)各平台的补查权限。停用会中止旧任务，保留原平台直接取词。更新设置时保留原画面到新结果返回。仅用歌名和歌手获取候选资料，不回写专辑信息，也不改变音频播放来源。
- **B3 行过滤**
  - 上游行为与源码 [components/modal/LyricFilterSettingsModal.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/LyricFilterSettingsModal.tsx#L21-L74) 有命中预览、署名规则和曲库扫描。
  - 轻音的调整、兼容性与边界 [显示层过滤](../../src/core/lyricDisplay.ts)保留原文本和原时间轴，隐藏的下一行仍决定上一句的结束位置。显示原文可暂停过滤，再次启用时规则仍在。全部命中自动回退。预览当前曲前 80 项，正则限固定宽度分支，未实现全库扫描和自动建议。

## 播放控件与个性化

- **A5 空闲指针**
  - 上游行为与源码 [PlayerPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/PlayerPage.tsx#L267-L280) 独立控制栏与指针。[空闲检测](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/hooks/usePlayerChromeAutoHide.ts)处理按住、失焦和重新进入。
  - 轻音的调整、兼容性与边界 [播放栏](../../src/renderer/src/features/player/PlaybackBar.tsx)在按下、拖动期间保持可见。抬起、取消、失焦或重新进入会修正按住状态，滚动和键盘操作唤回控件。普通播放页可单独隐藏指针，随栏隐藏仅适用于 Folia 紧凑栏。
- **A6 控件显隐**
  - 上游行为与源码 [PlayerPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/PlayerPage.tsx#L417-L438) 将返回、切歌常驻与进度条、右侧面板显隐分开。
  - 轻音的调整、兼容性与边界 「外观 → 播放页」可独立指定返回键和播放控制是否常驻。旧配置保留返回键。隐藏时无法误点，移动指针或使用 Esc 恢复操作。进度条和右侧工具关闭后退出键盘顺序。
- **B6 底栏编排**
  - 上游行为与源码 [player/PlayerControlLayoutEditor.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/player/PlayerControlLayoutEditor.tsx#L28-L94) 含多个布局区域。[PlayerPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/PlayerPage.tsx#L281-L305) 按窗口限制位移。
  - 轻音的调整、兼容性与边界 [编排器](../../src/renderer/src/features/settings/PlayerChoices.tsx)支持鼠标、触笔、触摸及方向键，Home 和 End 移至首尾。显示常驻和悬停项目数量。六个工具与分隔项可排序，基础播放键保留在控制组，底栏上移最高 96 像素且受窗口高度限制。
- **B7 歌曲信息卡**
  - 上游行为与源码 [PlayerPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/PlayerPage.tsx#L313-L350) 提供定位、计时和场景选择。
  - 轻音的调整、兼容性与边界 [歌曲卡片](../../src/renderer/src/features/player/SongCard.tsx)在设置内复用相同拖动、方向键和百分比坐标。计时上限拓展至 60 秒并兼容原有的 1、2 秒。悬停、键盘聚焦和弹窗遮挡时暂停计时。首页、播放页与 OBS 可单独选择，OBS 为独立的浏览器源。
- **B9 随曲主题**
  - 上游行为与源码 [AppearancePage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/AppearancePage.tsx#L103-L142) 区分自动切换、生成来源与手选优先级。
  - 轻音的调整、兼容性与边界 [关联管理](../../src/shared/playerChoices.ts)允许手选主题在容量满时置换一个自动色，保留手选绑定和停用记录。取消后能恢复自动配色，也能主动重新取色。每曲保存主题编号或本机封面色，最多 256 项，隐私播放暂停写入，不调用云端生成服务。
- **B13 分区教程**
  - 上游行为与源码 [GeneralPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/GeneralPage.tsx#L158-L172) 提供三种提示模式和触屏入口。[stores/usePonderStore.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/stores/usePonderStore.ts#L14-L58) 按目标保存已读信息。
  - 轻音的调整、兼容性与边界 [教程](../../src/renderer/src/features/settings/SectionTips.tsx)增加设置分区和音效面板七个分页。按页面保存已读状态，可独立重置，触屏入口增加可点击高度。保留旧版默认关闭，不覆盖普通提示。当前按分区提示，不逐控件播放教学演示。
- **C7 封面选歌**
  - 上游行为与源码 [HomePage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/HomePage.tsx#L148-L213) 有中心与外围差异。[InteractionPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/InteractionPage.tsx#L94-L134) 设置字母和滑动动作。
  - 轻音的调整、兼容性与边界 [封面选歌](../../src/renderer/src/features/player/CoverBrowser.tsx)保留跟随、铺满、直角、边缘缩放和淡化。快捷字母 A–Z 可选，默认保持原来的 S。快捷键和左滑分别可聚焦筛选或打开命令面板。触屏可从封面起划，并阻止误点播放。未复刻上游其他网格形态。

## 复核范围

- `npm test -- tests/unit/player-choices.test.ts tests/unit/settings-parity.test.ts` 覆盖旧偏好、字段校验、页面恢复、歌词格式与伴随译文、过滤暂停、重复候选回退、请求中断和主题容量。来源使用合成返回值。
- 构建后执行 `node tests/e2e/player-choices.mjs`。临时资料目录内用重复曲目、同名歌词和测试封面验证点歌、毫秒偏移、歌词规则、控件顺序、主题切换、卡片定位、教程和重启。另检查窄窗口、英文界面和 Folia 空闲状态。
- 本轮未使用真实平台账户、实体触摸屏、触笔或外部 OBS 直播。补查优先级和限流结果以实际来源返回为准。网络抽样条件见[原验收记录](folia-settings-checks.md)。
