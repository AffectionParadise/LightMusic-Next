# Folia 0.8.6 设置与分享码对照

[总评与复现结果](folia-086-audit.md) · [功能与设计明细](folia-086-details.md) · [分享码字段](#分享码字段)

从[页面登记表](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/index.ts#L28)回溯 17 个页面及其分组，对每处 `option()` 取唯一 ID、中文名和位置。共 235 个登记项，包含条件显示、子项及跳转按钮。编号用于定位，不代表显示顺序。控件内部的枚举值、变体和运行时动态项不单独计数。状态指用户操作的对应程度，功能可用性、视觉一致性和字段能否导入分开判断。轻音位置指向设置、模型或相近行为。

| 范围 | 记录 | 缺口 | 部分 |
| --- | ---: | ---: | ---: |
| 外观 | 10 | 1 | 4 |
| AI 服务 | 12 | 1 | 3 |
| 播放页 | 34 | 9 | 2 |
| 首页 | 29 | 12 | 2 |
| 播放 | 25 | 5 | 5 |
| 歌词 | 8 | 0 | 2 |
| 本地曲库 | 11 | 0 | 5 |
| 音源 | 6 | 0 | 3 |
| 常规 | 9 | 0 | 3 |
| 交互 | 5 | 0 | 0 |
| 集成 | 19 | 1 | 7 |
| 存储 | 15 | 1 | 3 |
| 桌面 | 14 | 0 | 3 |
| 遥控与导出 | 13 | 0 | 1 |
| 图形 | 18 | 0 | 1 |
| 模组 | 3 | 0 | 0 |
| 开发者 | 4 | 0 | 0 |
| 合计 | 235 | 30 | 44 |

| 范围 | 替代 | 已覆盖 | 待核验 | 边界 |
| --- | ---: | ---: | ---: | ---: |
| 外观 | 1 | 4 | 0 | 0 |
| AI 服务 | 0 | 7 | 1 | 0 |
| 播放页 | 3 | 17 | 2 | 1 |
| 首页 | 11 | 4 | 0 | 0 |
| 播放 | 1 | 14 | 0 | 0 |
| 歌词 | 0 | 5 | 0 | 1 |
| 本地曲库 | 1 | 5 | 0 | 0 |
| 音源 | 1 | 0 | 0 | 2 |
| 常规 | 0 | 5 | 1 | 0 |
| 交互 | 2 | 3 | 0 | 0 |
| 集成 | 0 | 11 | 0 | 0 |
| 存储 | 8 | 3 | 0 | 0 |
| 桌面 | 0 | 11 | 0 | 0 |
| 遥控与导出 | 2 | 9 | 1 | 0 |
| 图形 | 6 | 11 | 0 | 0 |
| 模组 | 0 | 0 | 0 | 3 |
| 开发者 | 0 | 4 | 0 | 0 |
| 合计 | 36 | 113 | 5 | 7 |

## 外观

- **S001** 歌词样式与背景 · [`lyricsAnimationAdjust`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L27)
  - 对应 部分
  - 轻音入口 [EffectStudio.tsx:103](../../src/renderer/src/features/lyrics/EffectStudio.tsx#L103)
  - 差异说明 现有样式、参数与背景分处不同入口，缺新版样式和整套随机池。
- **S002** 场景 · [`scene`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L28)
  - 对应 缺口
  - 轻音入口 [appearance.ts:4](../../src/shared/appearance.ts#L4)
  - 差异说明 五个界面背景分区不含三维场景窗口与场景切换。
- **S003** 声线追踪 · [`soundTracing`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L30)
  - 对应 部分
  - 轻音入口 [listening.ts:28](../../src/shared/listening.ts#L28)
  - 差异说明 有声场处理，未见随虚拟房间和座位联动的声线追踪。
- **S004** 明暗模式 · [`daylightMode`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L31)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:51](../../src/shared/settingsDefaults.ts#L51)
  - 差异说明 主题、预设、跟随系统及明暗选择有入口，预设内容各自维护。
- **S005** 配色主题预设 · [`themePreset`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L32)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:51](../../src/shared/settingsDefaults.ts#L51)
  - 差异说明 主题、预设、跟随系统及明暗选择有入口，预设内容各自维护。
- **S006** 打开主题乐园 · [`openThemePark`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L33)
  - 对应 替代
  - 轻音入口 [ThemeEditor.tsx:13](../../src/renderer/src/features/settings/ThemeEditor.tsx#L13)
  - 差异说明 本地编辑和预览替代主题乐园，示例与完整播放场景有差异。
- **S007** 主题自动切换 · [`autoSwitchSongTheme`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L34)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:36](../../src/shared/playerChoices.ts#L36)
  - 差异说明 支持单曲主题绑定与自动切换。
- **S008** 自动为播放歌曲进行主题生成 · [`autoGenerateSongTheme`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L35)
  - 对应 已覆盖
  - 轻音入口 [foliaAi.ts:17](../../src/shared/foliaAi.ts#L17)
  - 差异说明 可配置自动主题与每日使用上限。
- **S009** 主题生成来源 · [`themeGenerationSource`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L36)
  - 对应 部分
  - 轻音入口 [settingsDefaults.ts:49](../../src/shared/settingsDefaults.ts#L49)
  - 差异说明 封面配色、手选绑定与 AI 生成分开控制，来源优先顺序未逐项验证。
- **S010** 优先使用自定义主题 · [`preferCustomTheme`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/AppearancePage.tsx#L37)
  - 对应 部分
  - 轻音入口 [settingsDefaults.ts:49](../../src/shared/settingsDefaults.ts#L49)
  - 差异说明 封面配色、手选绑定与 AI 生成分开控制，来源优先顺序未逐项验证。

## AI 服务

| 编号 | 原选项与定义 |
| --- | --- |
| S166 | AI 供应商 · [`aiProvider`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L18)<br>**对应**　已覆盖<br>**轻音入口**　[foliaAi.ts:17](../../src/shared/foliaAi.ts#L17)<br>**差异说明**　有提供商、密钥、端点与模型验证，具体模型可用性另测。 |
| S167 | 站点 · [`aiEndpoint`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L19)<br>**对应**　已覆盖<br>**轻音入口**　[foliaAi.ts:17](../../src/shared/foliaAi.ts#L17)<br>**差异说明**　有提供商、密钥、端点与模型验证，具体模型可用性另测。 |
| S168 | Gemini 密钥 · [`geminiApiKey`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L20)<br>**对应**　已覆盖<br>**轻音入口**　[foliaAi.ts:17](../../src/shared/foliaAi.ts#L17)<br>**差异说明**　有提供商、密钥、端点与模型验证，具体模型可用性另测。 |
| S169 | API 密钥 · [`openaiApiKey`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L21)<br>**对应**　已覆盖<br>**轻音入口**　[foliaAi.ts:17](../../src/shared/foliaAi.ts#L17)<br>**差异说明**　有提供商、密钥、端点与模型验证，具体模型可用性另测。 |
| S170 | 接口地址 · [`openaiApiUrl`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L22)<br>**对应**　已覆盖<br>**轻音入口**　[foliaAi.ts:17](../../src/shared/foliaAi.ts#L17)<br>**差异说明**　有提供商、密钥、端点与模型验证，具体模型可用性另测。 |
| S171 | 模型 · [`openaiApiModel`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L23)<br>**对应**　已覆盖<br>**轻音入口**　[foliaAi.ts:17](../../src/shared/foliaAi.ts#L17)<br>**差异说明**　有提供商、密钥、端点与模型验证，具体模型可用性另测。 |
| S172 | 模型 · [`geminiApiModel`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L24)<br>**对应**　已覆盖<br>**轻音入口**　[foliaAi.ts:17](../../src/shared/foliaAi.ts#L17)<br>**差异说明**　有提供商、密钥、端点与模型验证，具体模型可用性另测。 |
| S173 | 温度 · [`openaiApiTemperature`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L25)<br>**对应**　部分<br>**轻音入口**　[foliaProviders.ts:30](../../src/shared/foliaProviders.ts#L30)<br>**差异说明**　有按服务设定的参数，未见自由温度调节。 |
| S174 | 流式传输 · [`openaiApiStream`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L26)<br>**对应**　缺口<br>**轻音入口**　[foliaAi.ts:302](../../src/main/integrations/foliaAi.ts#L302)<br>**差异说明**　未见可配置增量生成，传输解码分块不算模型流式输出。 |
| S175 | 为AI使用系统代理 · [`useSystemProxyAI`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L27)<br>**对应**　待核验<br>**轻音入口**　[settingsDefaults.ts:114](../../src/shared/settingsDefaults.ts#L114)<br>**差异说明**　有通用代理设置，AI 专用系统代理及实际请求路线需核实。 |
| S176 | 关键词着色 · [`aiThemeWordColors`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L28)<br>**对应**　部分<br>**轻音入口**　[Folia.tsx:205](../../src/renderer/src/features/lyrics/Folia.tsx#L205)<br>**差异说明**　能消费主题，手动调谐可调着色，缺跨样式两个独立总开关。 |
| S177 | 歌词图标 · [`aiThemeLyricsIcons`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L29)<br>**对应**　部分<br>**轻音入口**　[Folia.tsx:205](../../src/renderer/src/features/lyrics/Folia.tsx#L205)<br>**差异说明**　能消费主题，手动调谐可调着色，缺跨样式两个独立总开关。 |

## 播放页

- **S116** 播放后进入的视图 · [`playbackEntryViewChoice`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L38)
  - 对应 替代
  - 轻音入口 [playerChoices.ts:10](../../src/shared/playerChoices.ts#L10)
  - 差异说明 可保留当前、展开播放页或进入封面选歌。
- **S117** 墙面形态 · [`latticeWallForm`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L39)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 现有选歌网格没有 Lattice 形态与电台隐藏未播曲模式。
- **S118** 接下来的歌先不揭晓 · [`latticeRadioHideUpcoming`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L40)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 现有选歌网格没有 Lattice 形态与电台隐藏未播曲模式。
- **S119** 切歌时自动聚焦 · [`latticeAutoFocusOnSongChange`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L41)
  - 对应 替代
  - 轻音入口 [CoverBrowser.tsx:213](../../src/renderer/src/features/player/CoverBrowser.tsx#L213)
  - 差异说明 提供按当前歌曲跟随，范围是封面选歌。
- **S120** 边缘暗角 · [`latticeSettings`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L42)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:325](../../src/renderer/src/features/player/CoverBrowser.tsx#L325)
  - 差异说明 已有边缘衰减，未发现 Lattice 暗角、海报叠色和序号策略。
- **S121** 海报聚焦叠色 · [`latticePosterTint`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L43)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:325](../../src/renderer/src/features/player/CoverBrowser.tsx#L325)
  - 差异说明 已有边缘衰减，未发现 Lattice 暗角、海报叠色和序号策略。
- **S122** 强制使用自定义颜色 · [`latticePosterTintCustomColor`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L44)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:325](../../src/renderer/src/features/player/CoverBrowser.tsx#L325)
  - 差异说明 已有边缘衰减，未发现 Lattice 暗角、海报叠色和序号策略。
- **S123** 叠层颜色 · [`latticePosterTintColor`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L45)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:325](../../src/renderer/src/features/player/CoverBrowser.tsx#L325)
  - 差异说明 已有边缘衰减，未发现 Lattice 暗角、海报叠色和序号策略。
- **S124** 叠色强度 · [`latticePosterTintIntensity`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L46)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:325](../../src/renderer/src/features/player/CoverBrowser.tsx#L325)
  - 差异说明 已有边缘衰减，未发现 Lattice 暗角、海报叠色和序号策略。
- **S125** 只显示正在播放的序号 · [`latticeBadgeCurrentOnly`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L47)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:325](../../src/renderer/src/features/player/CoverBrowser.tsx#L325)
  - 差异说明 已有边缘衰减，未发现 Lattice 暗角、海报叠色和序号策略。
- **S126** 自动隐藏控制栏 · [`autoHidePlayerChrome`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L48)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:22](../../src/shared/playerChoices.ts#L22)
  - 差异说明 有光标模式，配合播放器自动隐藏，未比对所有延迟值。
- **S127** 同时隐藏鼠标指针 · [`autoHideCursorWithPlayerChrome`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L49)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:22](../../src/shared/playerChoices.ts#L22)
  - 差异说明 有光标模式，配合播放器自动隐藏，未比对所有延迟值。
- **S128** 空闲时隐藏鼠标指针 · [`hideCursorWhenIdle`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L50)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:22](../../src/shared/playerChoices.ts#L22)
  - 差异说明 有光标模式，配合播放器自动隐藏，未比对所有延迟值。
- **S129** 底部组件高度 · [`playerBottomBarOffset`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L51)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:28](../../src/shared/playerChoices.ts#L28)
  - 差异说明 播放栏有垂直偏移。
- **S130** 在播放页拖动调整 · [`playerBottomBarReposition`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L52)
  - 对应 缺口
  - 轻音入口 [Options.tsx:1053](../../src/renderer/src/features/settings/Options.tsx#L1053)
  - 差异说明 设置里有 0 至 96 像素上移滑块，未见播放页直接拖放和边界预览。
- **S131** 进度条按钮 · [`playerControlSlots`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L53)
  - 对应 部分
  - 轻音入口 [playerChoices.ts:6](../../src/shared/playerChoices.ts#L6)
  - 差异说明 支持六个工具调整，缺完整可选池和推荐组合。
- **S132** 进度条副歌标记 · [`progressBarChorusMarker`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L54)
  - 对应 已覆盖
  - 轻音入口 [model.ts:260](../../src/shared/model.ts#L260)
  - 差异说明 可显示副歌标记并按轻音策略检测。
- **S133** 显示方式 · [`stageTrackPillMode`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L55)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:29](../../src/shared/playerChoices.ts#L29)
  - 差异说明 可控制曲目卡显示时长、坐标、首页、播放页和 OBS。
- **S134** 显示时长 · [`stageTrackPillTimeout`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L56)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:29](../../src/shared/playerChoices.ts#L29)
  - 差异说明 可控制曲目卡显示时长、坐标、首页、播放页和 OBS。
- **S135** 调整卡片位置 · [`stageTrackPillReposition`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L57)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:29](../../src/shared/playerChoices.ts#L29)
  - 差异说明 可控制曲目卡显示时长、坐标、首页、播放页和 OBS。
- **S136** 在首页显示 · [`stageTrackPillOnHome`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L58)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:29](../../src/shared/playerChoices.ts#L29)
  - 差异说明 可控制曲目卡显示时长、坐标、首页、播放页和 OBS。
- **S137** 在浏览器源中启用 · [`stageTrackPillInObs`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L59)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:29](../../src/shared/playerChoices.ts#L29)
  - 差异说明 可控制曲目卡显示时长、坐标、首页、播放页和 OBS。
- **S138** 显示信息卡片关闭按钮 · [`showOpenPanelCloseButton`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L60)
  - 对应 待核验
  - 轻音入口 [SongCard.tsx:34](../../src/renderer/src/features/player/SongCard.tsx#L34)
  - 差异说明 区分信息面板与曲目卡，未确认独立的面板关闭键显隐设置。
- **S139** 在歌词后方显示视频 · [`videoLayerEnabled`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L61)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:50](../../src/shared/settingsDefaults.ts#L50)
  - 差异说明 支持本地静音视频背景。
- **S140** 本地视频 · [`videoLayerLocalFile`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L62)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:50](../../src/shared/settingsDefaults.ts#L50)
  - 差异说明 支持本地静音视频背景。
- **S141** 视频 URL · [`videoLayerUrl`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L63)
  - 对应 边界
  - 轻音入口 [settingsDefaults.ts:50](../../src/shared/settingsDefaults.ts#L50)
  - 差异说明 未提供任意远程视频地址作为背景。
- **S142** 不透明度 · [`videoLayerOpacity`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L64)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:50](../../src/shared/settingsDefaults.ts#L50)
  - 差异说明 支持视频背景透明度和适配。
- **S143** 填充方式 · [`videoLayerFit`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L65)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:50](../../src/shared/settingsDefaults.ts#L50)
  - 差异说明 支持视频背景透明度和适配。
- **S144** 隐藏底部控制条 · [`hidePlayerProgressBar`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L66)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:23](../../src/shared/playerChoices.ts#L23)
  - 差异说明 可隐藏进度区域。
- **S145** 隐藏底部字幕层 · [`hidePlayerTranslationSubtitle`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L67)
  - 对应 部分
  - 轻音入口 [settingsDefaults.ts:39](../../src/shared/settingsDefaults.ts#L39)
  - 差异说明 有歌词翻译开关，作用范围与单独隐藏底部字幕不同。
- **S146** 隐藏右侧按钮 · [`hidePlayerRightPanelButton`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L68)
  - 对应 替代
  - 轻音入口 [playerChoices.ts:24](../../src/shared/playerChoices.ts#L24)
  - 差异说明 用轻音播放工具整体显隐。
- **S147** 始终显示播放页左上角返回按钮 · [`alwaysShowPlayerBackButton`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L69)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:25](../../src/shared/playerChoices.ts#L25)
  - 差异说明 有常驻返回及切歌入口。
- **S148** 始终显示切歌按钮 · [`alwaysShowTrackSwitchButtons`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L70)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:25](../../src/shared/playerChoices.ts#L25)
  - 差异说明 有常驻返回及切歌入口。
- **S149** 播放页顶栏模糊背景 · [`playerHeaderBlur`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/PlayerPage.tsx#L72)
  - 对应 待核验
  - 轻音入口 [settingsDefaults.ts:53](../../src/shared/settingsDefaults.ts#L53)
  - 差异说明 播放页材质已支持，顶栏单独模糊待核。

## 首页

- **S011** 透光 · [`libraryWallLook`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L35)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S012** 每块窗数 · [`libraryWallWindows`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L36)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S013** 首页只用有限墙 · [`bravaisHomeFinite`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L37)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S014** 首页宽信息条 · [`bravaisHomeWideSeam`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L38)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S015** 集合叠页边 · [`bravaisStackEdges`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L39)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S016** 集合页倾斜 · [`bravaisCollectionTilt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L40)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S017** 信息条方向 · [`bravaisSeamDirection`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L41)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S018** 信息条始终透明 · [`bravaisSeamClear`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L42)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S019** 信息条样式 · [`bravaisSeamStyle`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L43)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S020** 墙后画面显示歌词 · [`bravaisBackdropLyrics`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L44)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S021** 墙后画面模糊 · [`bravaisBackdropBlur`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/BravaisWallGroup.tsx#L45)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:185](../../src/renderer/src/features/player/CoverBrowser.tsx#L185)
  - 差异说明 当前是有限虚拟网格，缺 Bravais 分块、信息缝、叠页与墙后联动。
- **S066** 资料库界面 · [`librarySuiteChoice`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L41)
  - 对应 缺口
  - 轻音入口 [CoverBrowser.tsx:387](../../src/renderer/src/features/player/CoverBrowser.tsx#L387)
  - 差异说明 封面选歌是局部视图，未提供三套曲库切换。
- **S067** 顶部胶囊入口 · [`homeTabsVisibility`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L42)
  - 对应 替代
  - 轻音入口 [settingsDefaults.ts:31](../../src/shared/settingsDefaults.ts#L31)
  - 差异说明 侧栏可显隐不同实体入口，未复制顶部胶囊与在线页签模型。
- **S068** 显示 Folia · [`showHomeTabFolia`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L43)
  - 对应 替代
  - 轻音入口 [settingsDefaults.ts:31](../../src/shared/settingsDefaults.ts#L31)
  - 差异说明 侧栏可显隐不同实体入口，未复制顶部胶囊与在线页签模型。
- **S069** 在线音源的页签 · [`homeOnlineTabsVisibility`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L44)
  - 对应 替代
  - 轻音入口 [settingsDefaults.ts:31](../../src/shared/settingsDefaults.ts#L31)
  - 差异说明 侧栏可显隐不同实体入口，未复制顶部胶囊与在线页签模型。
- **S070** 显示歌单 · [`showHomeTabPlaylist`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L45)
  - 对应 替代
  - 轻音入口 [settingsDefaults.ts:31](../../src/shared/settingsDefaults.ts#L31)
  - 差异说明 侧栏可显隐不同实体入口，未复制顶部胶囊与在线页签模型。
- **S071** 显示推荐 · [`showHomeTabRadio`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L46)
  - 对应 替代
  - 轻音入口 [settingsDefaults.ts:31](../../src/shared/settingsDefaults.ts#L31)
  - 差异说明 侧栏可显隐不同实体入口，未复制顶部胶囊与在线页签模型。
- **S072** 显示探索 · [`showHomeTabExplore`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L47)
  - 对应 替代
  - 轻音入口 [settingsDefaults.ts:31](../../src/shared/settingsDefaults.ts#L31)
  - 差异说明 侧栏可显隐不同实体入口，未复制顶部胶囊与在线页签模型。
- **S073** 显示专辑 · [`showHomeTabAlbums`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L48)
  - 对应 替代
  - 轻音入口 [settingsDefaults.ts:31](../../src/shared/settingsDefaults.ts#L31)
  - 差异说明 侧栏可显隐不同实体入口，未复制顶部胶囊与在线页签模型。
- **S074** 显示本地 · [`showHomeTabLocal`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L49)
  - 对应 替代
  - 轻音入口 [settingsDefaults.ts:31](../../src/shared/settingsDefaults.ts#L31)
  - 差异说明 侧栏可显隐不同实体入口，未复制顶部胶囊与在线页签模型。
- **S075** 歌单卡片样式 · [`grid3dCardStyle`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L50)
  - 对应 部分
  - 轻音入口 [CoverBrowser.tsx:175](../../src/renderer/src/features/player/CoverBrowser.tsx#L175)
  - 差异说明 独立封面选歌样式与切歌跟随，缺首页套件卡片定位语义。
- **S076** 记住主页卡片位置 · [`rememberHomeCardPosition`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L51)
  - 对应 部分
  - 轻音入口 [CoverBrowser.tsx:175](../../src/renderer/src/features/player/CoverBrowser.tsx#L175)
  - 差异说明 独立封面选歌样式与切歌跟随，缺首页套件卡片定位语义。
- **S077** 全画幅封面 · [`gridViewFullBleedCover`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L52)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:46](../../src/shared/playerChoices.ts#L46)
  - 差异说明 封面选歌可调铺满、方形及边缘缩放和透明度。
- **S078** 正方形卡片 · [`gridViewSquareCard`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L53)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:46](../../src/shared/playerChoices.ts#L46)
  - 差异说明 封面选歌可调铺满、方形及边缘缩放和透明度。
- **S079** 卡片最小尺寸 · [`gridViewMinCardScale`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L54)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:46](../../src/shared/playerChoices.ts#L46)
  - 差异说明 封面选歌可调铺满、方形及边缘缩放和透明度。
- **S080** 卡片最小透明度 · [`gridViewMinCardOpacity`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L55)
  - 对应 已覆盖
  - 轻音入口 [playerChoices.ts:46](../../src/shared/playerChoices.ts#L46)
  - 差异说明 封面选歌可调铺满、方形及边缘缩放和透明度。
- **S081** 显示左侧悬浮标签 · [`scratchpadShowHandle`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L56)
  - 对应 替代
  - 轻音入口 [Options.tsx:1160](../../src/renderer/src/features/settings/Options.tsx#L1160)
  - 差异说明 轻音用稍后再听浮签与高度设置，速记簿的整页交互另计。
- **S082** 悬浮标签高度 · [`scratchpadHandlePosition`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L57)
  - 对应 替代
  - 轻音入口 [Options.tsx:1160](../../src/renderer/src/features/settings/Options.tsx#L1160)
  - 差异说明 轻音用稍后再听浮签与高度设置，速记簿的整页交互另计。
- **S083** 悬浮标签样式 · [`scratchpadHandleStyle`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/HomePage.tsx#L58)
  - 对应 替代
  - 轻音入口 [Options.tsx:1160](../../src/renderer/src/features/settings/Options.tsx#L1160)
  - 差异说明 轻音用稍后再听浮签与高度设置，速记簿的整页交互另计。

## 播放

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
  - 轻音入口 [audio.ts:789](../../src/renderer/src/audio/audio.ts#L789)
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

## 歌词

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

## 本地曲库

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

## 音源

| 编号 | 原选项与定义 |
| --- | --- |
| S161 | 启用、只用于匹配、停用 · [`sourceStates`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L37)<br>**对应**　部分<br>**轻音入口**　[sources.ts:37](../../src/shared/sources.ts#L37)<br>**差异说明**　有来源登记与歌词偏好，未见统一启用、仅匹配和停用三态。 |
| S162 | 清除数据 · [`sourceClearData`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L38)<br>**对应**　部分<br>**轻音入口**　[StorageSettings.tsx:769](../../src/renderer/src/features/settings/StorageSettings.tsx#L769)<br>**差异说明**　可清部分缓存，未见连同音源模组数据一并清除的统一动作。 |
| S163 | 从 zip 安装音源模组 · [`sourceInstallZip`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L39)<br>**对应**　边界<br>**轻音入口**　[sources.ts:37](../../src/shared/sources.ts#L37)<br>**差异说明**　原生来源由构建登记，LX 脚本入口不等同 Folium 音源包。 |
| S164 | 安装音源模组 · [`sourceInstallMod`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L40)<br>**对应**　边界<br>**轻音入口**　[sources.ts:37](../../src/shared/sources.ts#L37)<br>**差异说明**　原生来源由构建登记，LX 脚本入口不等同 Folium 音源包。 |
| S165 | Navidrome · [`sourceNavidrome`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/SourcesPage.tsx#L41)<br>**对应**　替代<br>**轻音入口**　[Connections.tsx:1150](../../src/renderer/src/features/settings/Connections.tsx#L1150)<br>**差异说明**　在家庭媒体库及独立连接下提供 Navidrome。 |
| S218 | 匿名歌词与信息保底 · [`lyricFallbackEnabled`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/sources/LyricFallbackGroup.tsx#L23)<br>**对应**　部分<br>**轻音入口**　[playerChoices.ts:12](../../src/shared/playerChoices.ts#L12)<br>**差异说明**　有跨源补词，未将信息补全与歌词统一成同一来源状态。 |

## 常规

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

## 交互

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

## 集成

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

## 存储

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

## 桌面

- **S022** 界面缩放 · [`uiZoom`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L20)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:1](../../src/shared/desktop.ts#L1)
  - 差异说明 桌面缩放与最小化选项已存在，缩放档位和平台支持按轻音定义。
- **S023** 缩放挡位 · [`uiZoomStep`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L21)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:1](../../src/shared/desktop.ts#L1)
  - 差异说明 桌面缩放与最小化选项已存在，缩放档位和平台支持按轻音定义。
- **S024** 最小化到托盘 · [`minimizeToTray`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L22)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:1](../../src/shared/desktop.ts#L1)
  - 差异说明 桌面缩放与最小化选项已存在，缩放档位和平台支持按轻音定义。
- **S025** 关闭窗口时隐藏到托盘 · [`closeToTray`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L23)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:55](../../src/shared/settingsDefaults.ts#L55)
  - 差异说明 支持关闭行为选择。
- **S026** 隐藏任务栏图标 · [`hideTaskbarIcon`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L24)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:8](../../src/shared/desktop.ts#L8)
  - 差异说明 可配置任务栏、标题按钮方向、全屏与原生窗口按钮，有平台条件。
- **S027** 窗口按钮位置 · [`titlebarSide`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L25)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:8](../../src/shared/desktop.ts#L8)
  - 差异说明 可配置任务栏、标题按钮方向、全屏与原生窗口按钮，有平台条件。
- **S028** 隐藏全屏按钮 · [`hideFullscreenButton`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L26)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:8](../../src/shared/desktop.ts#L8)
  - 差异说明 可配置任务栏、标题按钮方向、全屏与原生窗口按钮，有平台条件。
- **S029** 使用 macOS 原生全屏按钮 · [`useNativeMacFullscreenButton`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L27)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:8](../../src/shared/desktop.ts#L8)
  - 差异说明 可配置任务栏、标题按钮方向、全屏与原生窗口按钮，有平台条件。
- **S030** 使用 macOS 原生红绿灯 · [`useNativeMacTrafficLights`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L28)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:8](../../src/shared/desktop.ts#L8)
  - 差异说明 可配置任务栏、标题按钮方向、全屏与原生窗口按钮，有平台条件。
- **S031** 壁纸模式 · [`wallpaperMode`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L29)
  - 对应 部分
  - 轻音入口 [desktop.ts:14](../../src/shared/desktop.ts#L14)
  - 差异说明 有壁纸显示、屏幕和 Dock 偏好，实际交互和窗口输入能力有差异。
- **S032** 壁纸显示器 · [`wallpaperDisplay`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L31)
  - 对应 部分
  - 轻音入口 [desktop.ts:14](../../src/shared/desktop.ts#L14)
  - 差异说明 有壁纸显示、屏幕和 Dock 偏好，实际交互和窗口输入能力有差异。
- **S033** 自动隐藏 Dock 栏 · [`wallpaperMacAutohideDock`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DesktopPage.tsx#L32)
  - 对应 部分
  - 轻音入口 [desktop.ts:14](../../src/shared/desktop.ts#L14)
  - 差异说明 有壁纸显示、屏幕和 Dock 偏好，实际交互和窗口输入能力有差异。
- **S178** 由 Folia 自己登记系统媒体控制 · [`nativeSmtc`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/desktop/SystemMediaControlsGroup.tsx#L28)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:3](../../src/shared/desktop.ts#L3)
  - 差异说明 Windows 原生 SMTC 和封面尺寸均有入口。
- **S179** 封面尺寸 · [`nativeSmtcCoverSize`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/desktop/SystemMediaControlsGroup.tsx#L29)
  - 对应 已覆盖
  - 轻音入口 [desktop.ts:3](../../src/shared/desktop.ts#L3)
  - 差异说明 Windows 原生 SMTC 和封面尺寸均有入口。

## 遥控与导出

- **S150** 打开妙控窗 · [`remoteControlOpen`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L20)
  - 对应 替代
  - 轻音入口 [model.ts:162](../../src/shared/model.ts#L162)
  - 差异说明 以迷你窗承接小窗播放，导出与主窗调整另有入口。
- **S151** 隐藏妙控窗任务栏图标 · [`hideRemoteControlTaskbarIcon`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L21)
  - 对应 已覆盖
  - 轻音入口 [windowOptions.ts:5](../../src/shared/windowOptions.ts#L5)
  - 差异说明 有小窗隐藏任务栏选项。
- **S152** 隐藏妙控窗顶部悬浮栏 · [`hideRemoteControlTitlebar`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L22)
  - 对应 待核验
  - 轻音入口 [MiniSettings.tsx:259](../../src/renderer/src/features/settings/MiniSettings.tsx#L259)
  - 差异说明 需核对隐藏顶栏后按钮唤回和触屏交互。
- **S153** 妙控窗点击穿透 · [`remoteControlClickThrough`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L23)
  - 对应 已覆盖
  - 轻音入口 [windowOptions.ts:3](../../src/shared/windowOptions.ts#L3)
  - 差异说明 小窗有穿透、封面展开与文字衬底。
- **S154** 展开封面 · [`remoteControlExpandCover`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L24)
  - 对应 已覆盖
  - 轻音入口 [windowOptions.ts:3](../../src/shared/windowOptions.ts#L3)
  - 差异说明 小窗有穿透、封面展开与文字衬底。
- **S155** 文字黑底 · [`remoteControlTextShade`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L25)
  - 对应 已覆盖
  - 轻音入口 [windowOptions.ts:3](../../src/shared/windowOptions.ts#L3)
  - 差异说明 小窗有穿透、封面展开与文字衬底。
- **S156** 歌词对数 · [`remoteLyricPairs`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L26)
  - 对应 已覆盖
  - 轻音入口 [windowOptions.ts:6](../../src/shared/windowOptions.ts#L6)
  - 差异说明 两句各配主副行，可选正文、译文或音译。
- **S157** 第一行（当前句） · [`remoteLyricRow1`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L27)
  - 对应 已覆盖
  - 轻音入口 [windowOptions.ts:6](../../src/shared/windowOptions.ts#L6)
  - 差异说明 两句各配主副行，可选正文、译文或音译。
- **S158** 第二行（当前句下方） · [`remoteLyricRow2`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L28)
  - 对应 已覆盖
  - 轻音入口 [windowOptions.ts:6](../../src/shared/windowOptions.ts#L6)
  - 差异说明 两句各配主副行，可选正文、译文或音译。
- **S159** 第三行（下一句） · [`remoteLyricRow3`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L29)
  - 对应 已覆盖
  - 轻音入口 [windowOptions.ts:6](../../src/shared/windowOptions.ts#L6)
  - 差异说明 两句各配主副行，可选正文、译文或音译。
- **S160** 第四行（下一句下方） · [`remoteLyricRow4`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/RemotePage.tsx#L30)
  - 对应 已覆盖
  - 轻音入口 [windowOptions.ts:6](../../src/shared/windowOptions.ts#L6)
  - 差异说明 两句各配主副行，可选正文、译文或音译。
- **S234** ffmpeg · [`alphaExportFfmpeg`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/videoExport/AlphaExportFfmpegGroup.tsx#L16)
  - 对应 替代
  - 轻音入口 [alphaMovie.ts:216](../../src/services/media/alphaMovie.ts#L216)
  - 差异说明 使用自身编码与封装路径，未见用户指定完整 FFmpeg 的相同流程。
- **S235** 透明格式 · [`alphaExportFormats`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/videoExport/AlphaExportFfmpegGroup.tsx#L17)
  - 对应 部分
  - 轻音入口 [movieExport.ts:115](../../src/main/playback/movieExport.ts#L115)
  - 差异说明 有透明 MOV，缺上游的多容器导出选择。

## 图形

- **S048** 性能检测 · [`perfCheck`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L42)
  - 对应 替代
  - 轻音入口 [StageCheck.tsx:1](../../src/renderer/src/features/settings/StageCheck.tsx#L1)
  - 差异说明 轻音自有舞台对比流程，指标与上游不宜直接比较。
- **S049** 静态模式 · [`enableStaticMode`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L43)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:3](../../src/shared/graphics.ts#L3)
  - 差异说明 有静态歌词和首页停动设置。
- **S050** 关闭主页动态背景 · [`disableHomeDynamicBackground`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L44)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:3](../../src/shared/graphics.ts#L3)
  - 差异说明 有静态歌词和首页停动设置。
- **S051** 开启播放页原生毛玻璃背景 · [`enablePlayerPageNativeBlur`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L45)
  - 对应 已覆盖
  - 轻音入口 [settingsDefaults.ts:53](../../src/shared/settingsDefaults.ts#L53)
  - 差异说明 可单设播放页材质，原生模糊受系统能力影响。
- **S052** 实验性动画帧率限制 · [`visualizerFrameRate`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L46)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:12](../../src/shared/graphics.ts#L12)
  - 差异说明 帧率、画布、抗锯齿和节流均有设置，范围按渲染后端。
- **S053** 限制档位 · [`visualizerFrameRateValue`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L47)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:12](../../src/shared/graphics.ts#L12)
  - 差异说明 帧率、画布、抗锯齿和节流均有设置，范围按渲染后端。
- **S054** 歌词画布分辨率 · [`lyricRenderScale`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L48)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:12](../../src/shared/graphics.ts#L12)
  - 差异说明 帧率、画布、抗锯齿和节流均有设置，范围按渲染后端。
- **S055** 歌词画布抗锯齿 · [`lyricAntialias`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L49)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:12](../../src/shared/graphics.ts#L12)
  - 差异说明 帧率、画布、抗锯齿和节流均有设置，范围按渲染后端。
- **S056** 后台节流 · [`backgroundThrottling`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L50)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:12](../../src/shared/graphics.ts#L12)
  - 差异说明 帧率、画布、抗锯齿和节流均有设置，范围按渲染后端。
- **S057** 修复 Linux 歌词动画卡死 · [`glowBlurQuantize`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L51)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:15](../../src/shared/graphics.ts#L15)
  - 差异说明 有发光量化兼容开关，Linux 显卡实际表现需另测。
- **S058** 渲染显卡 · [`gpuPreference`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L52)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:15](../../src/shared/graphics.ts#L15)
  - 差异说明 可选择 GPU 偏好及跟随系统的动画策略，实际分配另核。
- **S059** 跟随系统设置 · [`reduceMotionFollowSystem`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L53)
  - 对应 已覆盖
  - 轻音入口 [graphics.ts:15](../../src/shared/graphics.ts#L15)
  - 差异说明 可选择 GPU 偏好及跟随系统的动画策略，实际分配另核。
- **S060** 队列拼贴 · [`reduceMotionLattice`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L58)
  - 对应 部分
  - 轻音入口 [graphics.ts:41](../../src/shared/graphics.ts#L41)
  - 差异说明 有列表减动，未见 Lattice 拼贴墙专用动效分支。
- **S061** 混音过渡 · [`reduceMotionTransitionOverlay`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L59)
  - 对应 替代
  - 轻音入口 [graphics.ts:41](../../src/shared/graphics.ts#L41)
  - 差异说明 使用过渡、集合、背景、反馈与设置滚动的分区运动策略。
- **S062** 歌单展开转场 · [`reduceMotionCollectionMorph`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L60)
  - 对应 替代
  - 轻音入口 [graphics.ts:41](../../src/shared/graphics.ts#L41)
  - 差异说明 使用过渡、集合、背景、反馈与设置滚动的分区运动策略。
- **S063** Monet 背景漂移 · [`reduceMotionMonetBackground`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L61)
  - 对应 替代
  - 轻音入口 [graphics.ts:41](../../src/shared/graphics.ts#L41)
  - 差异说明 使用过渡、集合、背景、反馈与设置滚动的分区运动策略。
- **S064** 界面微动效 · [`reduceMotionUiMicroMotion`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L62)
  - 对应 替代
  - 轻音入口 [graphics.ts:41](../../src/shared/graphics.ts#L41)
  - 差异说明 使用过渡、集合、背景、反馈与设置滚动的分区运动策略。
- **S065** 设置页平滑滚动 · [`reduceMotionSettingsScroll`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/GraphicsPage.tsx#L63)
  - 对应 替代
  - 轻音入口 [graphics.ts:41](../../src/shared/graphics.ts#L41)
  - 差异说明 使用过渡、集合、背景、反馈与设置滚动的分区运动策略。

## 模组

| 编号 | 原选项与定义 |
| --- | --- |
| S096 | 模组系统 · [`enableModSystem`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ModsPage.tsx#L18)<br>**对应**　边界<br>**轻音入口**　[visualizers.mjs:23](../../third-party/folia/visualizers.mjs#L23)<br>**差异说明**　随包审核和构建，未开放运行时下载、安装、切换或授权市场。 |
| S097 | 社区模组 · [`enableCommunityMods`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ModsPage.tsx#L19)<br>**对应**　边界<br>**轻音入口**　[visualizers.mjs:23](../../third-party/folia/visualizers.mjs#L23)<br>**差异说明**　随包审核和构建，未开放运行时下载、安装、切换或授权市场。 |
| S098 | 模组市场 · [`modMarket`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/ModsPage.tsx#L20)<br>**对应**　边界<br>**轻音入口**　[visualizers.mjs:23](../../third-party/folia/visualizers.mjs#L23)<br>**差异说明**　随包审核和构建，未开放运行时下载、安装、切换或授权市场。 |

## 开发者

- **S034** 运行日志 · [`consoleLogCapture`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DeveloperPage.tsx#L25)
  - 对应 已覆盖
  - 轻音入口 [Options.tsx:2302](../../src/renderer/src/features/settings/Options.tsx#L2302)
  - 差异说明 运行日志采集和写文件，另有写入模式。
- **S035** 写入本地文件 · [`debugLogsToFile`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DeveloperPage.tsx#L26)
  - 对应 已覆盖
  - 轻音入口 [Options.tsx:2302](../../src/renderer/src/features/settings/Options.tsx#L2302)
  - 差异说明 运行日志采集和写文件，另有写入模式。
- **S036** 内存监控 · [`memoryMonitor`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DeveloperPage.tsx#L27)
  - 对应 已覆盖
  - 轻音入口 [Options.tsx:2313](../../src/renderer/src/features/settings/Options.tsx#L2313)
  - 差异说明 CPU 与内存监控可设间隔，按轻音进程分类。
- **S037** 采样间隔 · [`memoryMonitorInterval`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/DeveloperPage.tsx#L28)
  - 对应 已覆盖
  - 轻音入口 [Options.tsx:2313](../../src/renderer/src/features/settings/Options.tsx#L2313)
  - 差异说明 CPU 与内存监控可设间隔，按轻音进程分类。

## 分享码字段

按 [compressConfig](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L600) 写入的顶层键逐个比对[轻音解码表](../../src/main/preferences/foliaPreferences.ts#L9)。75 个键中识别 10 个，另外 65 个按未知字段处理。该范围仅指 `folia-theme://`，独立的设置文件、同步库和单曲主题有各自导入路径。识别后还需通过[取值校验](../../src/main/preferences/foliaPreferences.ts#L66)。未映射并不意味着轻音没有该功能，尤其要保留模组、字体与网址的导入限制。

- 键与上游定义 [`t`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L603)
  - 逻辑字段 `theme` · 轻音处理 未映射
- 键与上游定义 [`vm`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L608)
  - 逻辑字段 `visualizerMode`
  - 轻音处理 已登记样式，排除 normal
- 键与上游定义 [`rvms`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L609)
  - 逻辑字段 `randomVisualizerModePerSong`
  - 轻音处理 随机总开关，不含候选范围
- 键与上游定义 [`rvm`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L610)
  - 逻辑字段 `randomVisualizerModes`
  - 轻音处理 未映射
- 键与上游定义 [`vbm`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L611)
  - 逻辑字段 `visualizerBackgroundMode`
  - 轻音处理 未映射
- 键与上游定义 [`bo`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L612)
  - 逻辑字段 `backgroundOpacity`
  - 轻音处理 未映射
- 键与上游定义 [`ccb`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L613)
  - 逻辑字段 `useCoverColorBg`
  - 轻音处理 未映射
- 键与上游定义 [`dvgb`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L614)
  - 逻辑字段 `disableVisualizerGeometricBackground`
  - 轻音处理 未映射
- 键与上游定义 [`dvv`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L615)
  - 逻辑字段 `disableVisualizerVignette`
  - 轻音处理 未映射
- 键与上游定义 [`stm`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L616)
  - 逻辑字段 `staticMode` · 轻音处理 未映射
- 键与上游定义 [`vo`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L617)
  - 逻辑字段 `visualizerOpacity`
  - 轻音处理 需已登记样式，0.1 至 1
- 键与上游定义 [`lrq`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L619)
  - 逻辑字段 `lyricRenderQuality`
  - 轻音处理 未映射
- 键与上游定义 [`hpts`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L620)
  - 逻辑字段 `hidePlayerTranslationSubtitle`
  - 轻音处理 未映射
- 键与上游定义 [`sst`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L621)
  - 逻辑字段 `showSubtitleTranslation`
  - 轻音处理 译文开关
- 键与上游定义 [`scm`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L622)
  - 逻辑字段 `subtitleContentMode`
  - 轻音处理 未映射
- 键与上游定义 [`sovl`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L623)
  - 逻辑字段 `subtitleOverlayLayout`
  - 轻音处理 未映射
- 键与上游定义 [`sob`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L624)
  - 逻辑字段 `subtitleOverlayBackground`
  - 轻音处理 未映射
- 键与上游定义 [`sulb`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L625)
  - 逻辑字段 `subtitleUpcomingLyricsBlur`
  - 轻音处理 未映射
- 键与上游定义 [`soo`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L626)
  - 逻辑字段 `subtitleOverlayOpacity`
  - 轻音处理 未映射
- 键与上游定义 [`shs`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L627)
  - 逻辑字段 `showHarmonySubtitle`
  - 轻音处理 未映射
- 键与上游定义 [`hsb`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L628)
  - 逻辑字段 `harmonySubtitleBackground`
  - 轻音处理 未映射
- 键与上游定义 [`lfs`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L629)
  - 逻辑字段 `lyricsFontStyle`
  - 轻音处理 未映射
- 键与上游定义 [`lfn`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L630)
  - 逻辑字段 `lyricsFontScale`
  - 轻音处理 需已登记样式，0.5 至 2
- 键与上游定义 [`lfw`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L631)
  - 逻辑字段 `lyricsFontWeight`
  - 轻音处理 未映射
- 键与上游定义 [`lff`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L632)
  - 逻辑字段 `lyricsFontFallbackFamilies`
  - 轻音处理 未映射
- 键与上游定义 [`lcf`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L633)
  - 逻辑字段 `lyricsCustomFontFamily`
  - 轻音处理 未映射
- 键与上游定义 [`sfi`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L634)
  - 逻辑字段 `subtitleFontInheritsLyrics`
  - 轻音处理 未映射
- 键与上游定义 [`sfsz`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L635)
  - 逻辑字段 `subtitleFontScale`
  - 轻音处理 未映射
- 键与上游定义 [`sfs`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L636)
  - 逻辑字段 `subtitleFontStyle`
  - 轻音处理 未映射
- 键与上游定义 [`sfw`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L637)
  - 逻辑字段 `subtitleFontWeight`
  - 轻音处理 未映射
- 键与上游定义 [`sff`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L638)
  - 逻辑字段 `subtitleFontFamily`
  - 轻音处理 未映射
- 键与上游定义 [`sfff`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L639)
  - 逻辑字段 `subtitleFontFallbackFamilies`
  - 轻音处理 未映射
- 键与上游定义 [`vt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L641)
  - 逻辑字段 `visualizerTunings`
  - 轻音处理 未映射
- 键与上游定义 [`ct`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L644)
  - 逻辑字段 `classicTuning` · 轻音处理 未映射
- 键与上游定义 [`cat`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L645)
  - 逻辑字段 `cadenzaTuning` · 轻音处理 未映射
- 键与上游定义 [`pt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L646)
  - 逻辑字段 `partitaTuning` · 轻音处理 未映射
- 键与上游定义 [`ft`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L647)
  - 逻辑字段 `fumeTuning` · 轻音处理 未映射
- 键与上游定义 [`clt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L648)
  - 逻辑字段 `claddaghTuning`
  - 轻音处理 未映射
- 键与上游定义 [`cpt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L649)
  - 逻辑字段 `cappellaTuning`
  - 轻音处理 未映射
- 键与上游定义 [`tt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L650)
  - 逻辑字段 `tiltTuning` · 轻音处理 未映射
- 键与上游定义 [`dot`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L651)
  - 逻辑字段 `dioramaTuning` · 轻音处理 未映射
- 键与上游定义 [`mbt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L652)
  - 逻辑字段 `monetBackgroundTuning`
  - 轻音处理 未映射
- 键与上游定义 [`nbt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L653)
  - 逻辑字段 `nomandBackgroundTuning`
  - 轻音处理 未映射
- 键与上游定义 [`lbt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L654)
  - 逻辑字段 `latentBackgroundTuning`
  - 轻音处理 未映射
- 键与上游定义 [`sbt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L655)
  - 逻辑字段 `soraBackgroundTuning`
  - 轻音处理 未映射
- 键与上游定义 [`mt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L656)
  - 逻辑字段 `monetTuning` · 轻音处理 未映射
- 键与上游定义 [`pdt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L657)
  - 逻辑字段 `pendoloTuning` · 轻音处理 未映射
- 键与上游定义 [`snt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L658)
  - 逻辑字段 `sonnetTuning` · 轻音处理 未映射
- 键与上游定义 [`smb`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L659)
  - 逻辑字段 `smartBeat` · 轻音处理 未映射
- 键与上游定义 [`tmp`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L660)
  - 逻辑字段 `temperaTuning` · 轻音处理 未映射
- 键与上游定义 [`lmt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L661)
  - 逻辑字段 `lumiereTuning` · 轻音处理 未映射
- 键与上游定义 [`fp`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L663)
  - 逻辑字段 `foliumParams` · 轻音处理 未映射
- 键与上游定义 [`ubl`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L664)
  - 逻辑字段 `urlBackgroundList`
  - 轻音处理 未映射
- 键与上游定义 [`ubid`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L665)
  - 逻辑字段 `urlBackgroundSelectedId`
  - 轻音处理 未映射
- 键与上游定义 [`stas`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L666)
  - 逻辑字段 `songThemeAutoSwitchEnabled`
  - 轻音处理 未映射
- 键与上游定义 [`stag`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L667)
  - 逻辑字段 `songThemeAutoGenerateEnabled`
  - 轻音处理 未映射
- 键与上游定义 [`tgs`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L668)
  - 逻辑字段 `themeGenerationSource`
  - 轻音处理 未映射
- 键与上游定义 [`fst`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L669)
  - 逻辑字段 `followSystemTheme`
  - 轻音处理 跟随系统主题
- 键与上游定义 [`atd`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L671)
  - 逻辑字段 `aiThemeDecorationsEnabled`
  - 轻音处理 未映射
- 键与上游定义 [`atwc`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L672)
  - 逻辑字段 `aiThemeWordColorsEnabled`
  - 轻音处理 未映射
- 键与上游定义 [`atli`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L673)
  - 逻辑字段 `aiThemeLyricsIconsEnabled`
  - 轻音处理 未映射
- 键与上游定义 [`stp`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L674)
  - 逻辑字段 `stageTrackPillMode`
  - 轻音处理 曲目卡片显示策略
- 键与上游定义 [`stpt`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L675)
  - 逻辑字段 `stageTrackPillTimeoutSec`
  - 轻音处理 经校验的卡片时长
- 键与上游定义 [`stph`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L676)
  - 逻辑字段 `stageTrackPillOnHome`
  - 轻音处理 首页曲目卡片
- 键与上游定义 [`stpo`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L677)
  - 逻辑字段 `stageTrackPillInObs`
  - 轻音处理 未映射
- 键与上游定义 [`stpp`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L678)
  - 逻辑字段 `stageTrackPillPosition`
  - 轻音处理 0 至 1 的相对坐标转整数百分比
- 键与上游定义 [`lwse`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L679)
  - 逻辑字段 `libraryWallStackEdges`
  - 轻音处理 未映射
- 键与上游定义 [`lwsc`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L680)
  - 逻辑字段 `libraryWallSeamClear`
  - 轻音处理 未映射
- 键与上游定义 [`lwss`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L681)
  - 逻辑字段 `libraryWallSeamStyle`
  - 轻音处理 未映射
- 键与上游定义 [`lwbl`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L682)
  - 逻辑字段 `libraryWallBackdropLyrics`
  - 轻音处理 未映射
- 键与上游定义 [`lwbb`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L683)
  - 逻辑字段 `libraryWallBackdropBlur`
  - 轻音处理 未映射
- 键与上游定义 [`lwsd`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L684)
  - 逻辑字段 `libraryWallSeamDirection`
  - 轻音处理 未映射
- 键与上游定义 [`lbco`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L685)
  - 逻辑字段 `latticeBadgeCurrentOnly`
  - 轻音处理 未映射
- 键与上游定义 [`phb`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L686)
  - 逻辑字段 `playerHeaderBlur`
  - 轻音处理 未映射
- 键与上游定义 [`sphs`](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L687)
  - 逻辑字段 `scratchpadHandleStyle`
  - 轻音处理 未映射
