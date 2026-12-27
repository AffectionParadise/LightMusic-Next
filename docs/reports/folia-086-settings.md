# Folia 0.8.6 设置与分享码对照

[总评与复现结果](folia-086-audit.md) · [功能与设计明细](folia-086-details.md) · <a name="分享码字段"></a>[分享码字段](folia-086-settings-system.md#detail-分享码字段)

从[页面登记表](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/modal/settings/pages/index.ts#L28)回溯 17 个页面及其分组，对每处 `option()` 取唯一 ID、中文名和位置。共 235 个登记项，包含条件显示、子项及跳转按钮。编号用于定位，不代表显示顺序。控件内部的枚举值、变体和运行时动态项不单独计数。状态指用户操作的对应程度，功能可用性、视觉一致性和字段能否导入分开判断。轻音位置指向设置、模型或相近行为。

单击范围名称查看字段与实现。外观、AI 服务、播放页和首页保留在本页。

| 范围 | 记录 | 缺口 | 部分 |
| --- | ---: | ---: | ---: |
| [外观](#外观) | 10 | 1 | 4 |
| [AI 服务](#ai-服务) | 12 | 1 | 3 |
| [播放页](#播放页) | 34 | 9 | 2 |
| [首页](#首页) | 29 | 12 | 2 |
| <a name="播放"></a>[播放](folia-086-settings-playback.md#detail-播放) | 25 | 5 | 5 |
| <a name="歌词"></a>[歌词](folia-086-settings-playback.md#detail-歌词) | 8 | 0 | 2 |
| <a name="本地曲库"></a>[本地曲库](folia-086-settings-playback.md#detail-本地曲库) | 11 | 0 | 5 |
| <a name="音源"></a>[音源](folia-086-settings-playback.md#detail-音源) | 6 | 0 | 3 |
| <a name="常规"></a>[常规](folia-086-settings-playback.md#detail-常规) | 9 | 0 | 3 |
| <a name="交互"></a>[交互](folia-086-settings-playback.md#detail-交互) | 5 | 0 | 0 |
| <a name="集成"></a>[集成](folia-086-settings-playback.md#detail-集成) | 19 | 1 | 7 |
| <a name="存储"></a>[存储](folia-086-settings-playback.md#detail-存储) | 15 | 1 | 3 |
| <a name="桌面"></a>[桌面](folia-086-settings-system.md#detail-桌面) | 14 | 0 | 3 |
| <a name="遥控与导出"></a>[遥控与导出](folia-086-settings-system.md#detail-遥控与导出) | 13 | 0 | 1 |
| <a name="图形"></a>[图形](folia-086-settings-system.md#detail-图形) | 18 | 0 | 1 |
| <a name="模组"></a>[模组](folia-086-settings-system.md#detail-模组) | 3 | 0 | 0 |
| <a name="开发者"></a>[开发者](folia-086-settings-system.md#detail-开发者) | 4 | 0 | 0 |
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
