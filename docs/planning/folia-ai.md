# Folia 的 AI 功能与轻音移植方案

| 关心的内容 | 阅读入口 |
| --- | --- |
| 移植范围与验证结果 | [能力对照](#能力对照)与[复核记录](#复核记录) |
| 文本处理路径 | [文本服务](#文本服务)与[歌词分词](#歌词分词) |
| 主题生成与模型运行 | [歌曲主题](#歌曲主题)与[本地推理](#本地推理) |
| 客户端如何接入和验收 | [数据与交互](#数据与交互)与[实施与验收](#实施与验收) |

## 当前实现状态

本次核对 [Folia 主仓固定提交 6b0c2ab](https://github.com/chthollyphile/folia-major/tree/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537)，覆盖桌面、Web、OBS、Folium 宿主、模型清单和可视化消费端。轻音内置的 [v0.8.4 快照](../../third-party/folia/README.md) 和上游主分支分别维护。版本号相同也要按提交检查差异。

**用户入口**

- 「设置 → 连接与集成 → Folia AI」选择协议，填服务地址和本次运行的密钥。可以先发现模型，再选模型或手填 ID，测试后点「保存配置」。试连和发现模型都不会开启自动任务。需要停用时关闭远程请求并保存，或点「清除 Key」立即结束本次授权。
- 「播放页 → 播放选项 → 调整分词」支持本地建议、逐行校正、JSON 导入和远程草稿。用「商籁」「凝彩」等按词排版的样式观察效果。「恢复默认」移除本曲分词记录。
- 「播放页 → 播放选项 → 生成歌曲主题」默认用本地配色。可请求远程草稿并修改名称和颜色。「保存并绑定」保留全局主题。「绑定并设为全局」才更换基础主题。
- 「设置 → 歌词 → Folia 动效 → 跟随智能混音拍点」默认关闭。开启后只读当前会话已有拍点。没有拍点时使用原有频谱，切换此项不会下载模型或启动分析。

- 「播放页 → 播放选项 → 分轨调音台」展开后选择伴奏、人声独听或调节四路音量。「原曲」退出分轨。首次准备期间仍播放原曲。
- 「设置 → 歌词 → 歌词样式 → 样式与参数」中找到「雾笺」，点击名称旁的调节按钮。在「雾上写字 → AI 笔顺」点击「载入笔顺模型」，同时选择有权使用的 full6 和 own2 原版文件。试写成功后立即用于雾笺预览和播放，无需保存参数。可在同一位置卸载，退出应用后自动清空。
- 「设置 → 歌词 → Folia 动效 → 本地歌曲整曲分析」默认关闭。开启后只用已安装的模型处理当前本地歌曲。开关下方显示模型缺失、混音优先、设备回退和分析结果。关闭可取消任务。

## 能力对照

上游以 [Folia 主分支固定提交 6b0c2ab](https://github.com/chthollyphile/folia-major/tree/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537) 为准。[任务枚举](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/ai/aiTasks.mjs)只有 `theme`、`segmentation`、`test`。前两项处理歌曲，第三项诊断连接。获取模型列表是单独的请求。本地音频和字形推理有独立的模型、线程和缓存。

| 上游能力与证据 | 轻音当前行为 |
| --- | --- |
| [AI 服务设置](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/modal/settings/pages/ai/AiProviderSettings.tsx)、[列模型](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/electron/ai/modelDiscovery.cjs)、[测试连接](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/electron/aiTextClient.cjs) | 三种协议、模型选择、测试、密钥清除、取消和按日限额<br>**仍有差距或后续决策**　支持具名站点、分页和按模型选择参数。密钥限本次运行 |
| [命令面板分词](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/command-palette/surfaces/LyricSegmentationSurfaceView.tsx)、[自动分词](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/hooks/useAutoLyricSegmentation.ts)、[导入和重置](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/utils/lyrics/lyricSegmentationRecord.ts) | 本地、手改、批量导入、手动远程及自动分词。原逐字时间保持不变<br>**仍有差距或后续决策**　可预览复制、按字素校对、确认部分匹配行、读写 .fia |
| [根据歌曲生成主题](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/hooks/useThemeController.ts)、[主题编辑器交换 JSON](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/modal/theme-park/aiThemeTransfer.tsx) | 明暗双稿单条绑定，兼容旧单稿，支持 JSON 交换<br>**仍有差距或后续决策**　支持字面关键词、内置图标、字体类别和动效强度 |
| [按歌自动生成](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/hooks/useSongThemeAutoGeneration.ts)、[同步登记](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/sync/themeSyncRegistry.ts)、[Web OBS 动态配色](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/hooks/useObsAiTheme.ts) | 主播放页按曲生成，OBS 使用已保存配色，同步库读写双份配色<br>**仍有差距或后续决策**　OBS 不发起额外模型请求。云端不传关键词和图标 |
| [复制求助提示词](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/modal/AiHelpPromptModal.tsx) | 在设置内展开「预览求助提示词」后复制<br>**仍有差距或后续决策**　仅包含问题引导及公开文档链接，不附日志和密钥 |
| [智能动感](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/beatFx/beatEffects.ts)、[AutoMix](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/automix/MODELS.md) | 可复用交接分析或选择本地整曲分析<br>**仍有差距或后续决策**　无分轨时不合成鼓点。保留原频谱回退 |
| [分轨调音台](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/stemMixer/stemMixerTask.ts)、[设备和播放路线判断](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/stemMixer/stemMixerAvailability.ts) | 按需四路调音、伴奏和人声独听<br>**仍有差距或后续决策**　优先 WebGPU，可回退 MNN。限普通切歌、标准输出、本地歌曲和原速 |
| [笔顺推理](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/analysis/strokesWgsl/strokesJob.ts)、[字形缓存](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/fontStrokes/index.ts) | 雾笺支持本机载入作者原版 full6 与 own2，未启用时保留字体骨架<br>**仍有差距或后续决策**　需用户拥有适用许可，模型不随包分发 |
| [Folium 分析接口](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/mods/folium/analysis/service.ts)、[宿主读取](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/mods/runtime/analysis/hostAnalysis.ts) | 舞台与模组只读取当前会话快照<br>**仍有差距或后续决策**　未向模组暴露模型、任意歌曲分析或凭据接口 |

**范围判断。** 没有在上述文本任务与调用链中发现通用聊天、AI 翻译、续写歌词、自动打轴、AI 歌单或生图任务。Folia 的[本地歌词与封面匹配](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/README.md)、本机封面取色、ICU 分词和轻音的[调谐角色名](../../src/shared/tune.ts)也不计为远程模型调用。轻音已有的[语音模型管理](../../src/services/lyrics/speechModels.ts)另属字幕转写流程。此结论限于所查主仓与本地集成，不覆盖全部第三方模组和音源服务端。

### 版本与复用边界

- 轻音的[舞台构建脚本](../../scripts/folia.mjs)从 [v0.8.4 快照](../../third-party/folia/README.md)提取可视化相关代码。归档里虽然有 AI 服务源码，构建并未启动上游 Electron 主进程、Web 服务或设置页。轻音的 [HTDemucs 实现](../../src/renderer/src/audio/htdemucs/)另取自 [20381e2](https://github.com/chthollyphile/folia-major/tree/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/analysis/htdemucsWgsl)。
- 抽查快照与主分支的 11 个文本服务、分词和主题文件，Git 文件对象一致。`shared/modelManifest.json` 已变化，主分支多出两份笔顺权重。不能依据主分支菜单推断内置舞台已经支持全部效果。
- 优先复用任务协议、纯解析函数与测试思路。若引入上游源码，固定提交、保留来源与许可，在[第三方说明](../../third-party/folia/README.md)登记改动，单独核对依赖及权重。轻音的 [package.json](../../package.json) 和上游的 [LICENSE](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/LICENSE)分别可查。笔顺和可选原生推理源码见[第三方清单](../../third-party/folia/README.md#笔顺与原生推理源码)。沿用现有 Koffi 与 Worker，不增加运行时 npm 依赖。

## 文本服务

### 上游请求与协议

[统一入口](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/aiText.ts)在桌面走 preload，主进程负责凭据与网络。Web 端由部署方配置密钥，有 `/api/generate-theme`、`/api/generate-theme_openai`、`/api/segment-lyrics` 三条业务路由，实际可用协议受[服务端配置](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/lyricSegmentationService.mjs)限制。Web OBS 在自己的上下文里取新歌词、生成主题，重播可能再次消耗额度。轻音桌面无需部署这些路由。

| 协议 | Folia 注册的预设 |
| --- | --- |
| [Gemini](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/ai/gemini.mjs) | Google Gemini<br>**轻音适配要点**　原生生成接口，单独处理结构约束、结束原因、空候选和模型列表 |
| [OpenAI 兼容](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/ai/compatibleBody.mjs) | OpenAI、DeepSeek、智谱 GLM、Kimi、小米 MiMo、阿里云 Qwen、腾讯云 TokenHub、自定义<br>**轻音适配要点**　共享传输，模型目录、结构输出、温度与推理参数由各适配器声明。自定义服务从最少参数开始 |
| [Anthropic](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/ai/anthropic.mjs) | Anthropic<br>**轻音适配要点**　使用原生消息和认证格式，独立提取文本块，复用同一业务校验器 |

[上游注册表](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/ai/providerRegistry.mjs)共九个具名预设和一个自定义入口。UI 保存的兼容服务分组与实际传输协议有区别，解析时还要检查地址和适配器。这里记录上游实现，未逐家验证可用性，不固化推荐模型、价格或供应商当前支持列表。

[模型发现](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/electron/ai/modelDiscovery.cjs)限制页数、体积和模型条数，并防止重复游标。[请求调度](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/ai/attemptRunner.mjs)按适配器、任务、地址、模型记住可用参数组合，对明确不支持的参数与推理预算耗尽分别处理。[任务预算](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/ai/aiTasks.mjs)把可见答案与推理开销分开。轻音应区分“可访问”“能返回文本”“能按任务返回有效结构”，轻音的连接测试只验证固定 JSON 回声。

### 轻音的进程边界

1. [共享命令](../../src/shared/model.ts)经[预加载](../../src/preload/index.ts)进入[主进程](../../src/main/index.ts)。
2. 主进程检查主窗口、主框架和 [Zod 参数](../../src/main/commands.ts)。
3. [任务处理](../../src/main/integrations/foliaAiGeneration.ts)重新读取当前曲目和过滤后的同步歌词。[服务适配器](../../src/main/integrations/foliaAi.ts)负责网络、用量和取消。

Folia iframe 不持有密钥，也没有自由提示词或网络代理入口。

- **`foliaAiStatus`、`foliaAiConfigure`、`foliaAiClearKey`**
  - 输入与副作用 只有保存才更新配置。地址、协议或模型变化时旧密钥失效
  - 返回和失败处理 返回配置、是否有 Key、版本、用量和脱敏失败记录。清除密钥或替换配置时终止在途请求
- **`foliaAiModels`**
  - 输入与副作用 可用未保存的地址、协议和密钥，不需要预填模型。30 秒上限
  - 返回和失败处理 最多 8 页，重复游标停止，去重后最多 200 个，允许手填。空列表、拒绝和取消分别提示
- **`foliaAiTest`**
  - 输入与副作用 使用草稿配置发送固定测试文本，要求返回 `{"ok":true}`
  - 返回和失败处理 回显耗时。成功只代表此模型能通过回声测试
- **`foliaAiGenerate`**
  - 输入与副作用 任务、曲目 ID、播放会话、任务 ID 和自动标志。发送内容由主进程决定
  - 返回和失败处理 每次 POST 最多 90 秒。手动返回结构化草稿，自动任务重新检查身份再保存
- **`foliaAiCancel`**
  - 输入与副作用 按任务 ID 取消，重复活动 ID 不可覆盖
  - 返回和失败处理 取消阻止采用结果。服务端已接收的请求仍可能计费
- **`foliaProject`**
  - 输入与副作用 主窗口传曲目、会话和可选分词草稿，主进程弹出文件选择器
  - 返回和失败处理 取消不写入。导入仅返回经校验的分词
- **`saveLyricSegments`、`saveSongTheme`**
  - 输入与副作用 按曲提交，主进程合并最新记录，复核歌曲、隐私和容量
  - 返回和失败处理 确认成功后才关闭分词编辑器或显示主题保存反馈

**协议细节**　OpenAI 兼容使用 Chat Completions 和 Bearer。Gemini 使用 `generateContent` 和 `x-goog-api-key`，按[官方模型能力字段](https://ai.google.dev/api/models)过滤明确不支持生成的模型。Anthropic 使用 Messages、`x-api-key` 和版本头，通过 [GET /v1/models](https://platform.claude.com/docs/en/api/models/list)读取目录。轻音只实现这三条传输路径。兼容协议仍须逐个核实推理参数、结构化输出、模型权限和返回字段。

[站点表与模型参数](../../src/shared/foliaProviders.ts)按服务地址和模型选择兼容参数。用户自行选择模型，切换站点清空临时密钥和模型。Gemini 用 pageToken，Anthropic 用 after_id，兼容协议只在 has_more 明确为真时用 after。所有页共用同一截止时间、请求地址和取消信号。每页独立限制 1 MiB，不跟随返回的链接。模型只返回推理过程、超长截断或限流时显示原因，用户决定是否再次请求。

**自动任务**　两个开关独立，默认都关闭，启用时要求每日上限大于零。主播放页处于播放状态、没有遮挡面板且同步歌词稳定 2.5 秒后按分词、主题顺序执行。分词不适用或失败时仍检查主题。预览、工作室、壁纸、视频和隐私播放不发起自动生成。切歌、停止、关闭页面或打开面板时取消等待或请求。每个播放会话和连接版本分别去重，已有分词、已有主题和单曲停用标记受保护。自动失败保留本地展示，可在编辑器手动重试。设置页载入时列出本次运行最近 10 次失败的时间、任务和错误类别。取消、重复和失效任务不记入。清除密钥或退出即清空。

## 歌词分词

### 上游行为

[分词界面](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/command-palette/surfaces/LyricSegmentationSurfaceView.tsx)支持直接运行、复制提示词、复制当前分词和导入修正。[批处理](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/lyricSegmentationAi.ts)每批最多 100 行，按顺序请求。[解析器](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/lyricSegmentationPrompt.mjs)检查行数，对空白差异按原文重对齐，改字的行退回默认分词。批次失败可以保留其他成功批次，全部失败报告错误。

上游用播放键区分歌曲，再以[毫秒时间和原文](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/utils/lyrics/lyricSegmentationRecord.ts)定位行。[排版优先级](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/utils/lyrics/wordSegmentation.ts)是已保存的 `wordSegments`、ICU 派生的 `autoWordSegments`、通用分词。[Folia 的 .fia 文档](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/utils/lyrics/foliaLyricDocument.ts)可保留保存的分词。轻音支持[工程往返](../../src/core/foliaProject.ts)。导出有效主行的原文、字时、译文、读音与草稿分词。跳过间奏和无效主行，不含音频、绝对路径、登录信息、额外伴唱轨或图片。导入上限 2 MiB，按顺序核对原文、起点毫秒和字素边界，匹配后只载入词界。左右方向键移动到相邻字素，空格切换词界。

[自动触发条件](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/utils/lyrics/autoLyricSegmentation.ts)要求样式使用词界、歌词加载完成、当前曲无保存结果且本次未尝试。判断语言时会排除署名等行，至少 2 行含汉字或假名，且达到有效行的 20%。[自动任务](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/hooks/useAutoLyricSegmentation.ts)等待歌词稳定约 2.5 秒。这个比例用于**判断是否触发**，不保证请求只包含中日文。轻音在提交前显示行数和预计请求次数。

### 轻音的数据流

1. [显示过滤](../../src/core/lyricDisplay.ts)先处理过滤规则。[分词输入](../../src/core/lyricSegmentation.ts)排除无有效时间、空白与间奏行。只发送主行原文，排除译文、罗马音、路径和音频。自动触发的语种判断排除冒号形署名行，使用上游的行数、比例阈值和八种按词排版的样式。
2. [输入规划](../../src/core/foliaAiInput.ts)按整行顺序拆批，每批最多 100 行，按 JSON 字符串的 UTF-8 字节和分隔符合计最多 16 KiB，不含提示词。全曲最多 512 行、6 批。超出或总额度不足时整首不发送。行数错误时拒收。手动请求遇到同批部分行校验失败时停止后续请求，只列出可恢复行供确认，未确认前不改草稿。自动任务任何一批失败均整首放弃。
3. [编辑器](../../src/renderer/src/features/lyrics/FoliaSegmentation.tsx)保留输入中的空格与暂时无效的中间状态。保存时定位首个不匹配行。含斜杠的原文可用逐字校对或 JSON 导入。「预览提示词」展示手工复制用的完整文本，实际远程请求按前述上限分批。当前草稿在等待期间被编辑时，迟到结果不能覆盖用户修改。
4. [记录](../../src/shared/lyricSegmentation.ts)按曲目、毫秒起点、原文摘要、声部和同键出现次数匹配，保存严格递增的字素切点。当前编辑主行，最多 256 首。复用旧记录，原文或起点变化后不套用旧切点。
5. [时间轴](../../src/core/lyrics.ts)只为命中的行加 `wordSegments`。保留 `words`、`isWordByWord`、译词、伴唱和罗马音。上游按词界排版，跟唱仍按原字时推进。

**可复查示例**（自行编写的测试短句）。原文 `夜色刚好`，模型返回 `[["夜色","刚好"]]`，记录内部切点 `[2]`。如果模型返回 `[["夜色","正好"]]`，该行的文字发生变化，保留原词与旧词界。两次都不能改变任一字的起止时间。即使某个音拖长，词界也只影响排版。长音跟唱仍由原逐字时间驱动。

[上游效果注册表目录](https://github.com/chthollyphile/folia-major/tree/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/visualizer)内有 `classic`、`hanabi`、`lumiere`、`metaphor`、`nebbia`、`partita`、`sonnet`、`tempera` 声明使用分词。轻音的[样式清单](../../src/shared/catalog.json)包含这八种模式。在其他样式中允许手工编辑，界面提示可切换的样式，自动分词不触发。

## 歌曲主题

[主题控制器](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/hooks/useThemeController.ts)有封面取色和 AI 推断两条路径。AI 以原词为主，明确的纯音乐可使用曲名。桌面[主进程入口](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/electron/main.cjs)把歌词参数截到 2,000 个 JavaScript 字符串代码单元，不能据此假设发送到主进程前就已经截短。模型生成亮暗两份结构化主题，含颜色、字体风格、动效强度、关键词颜色和图标名等。[主题清洗器](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/themeSanitizer.ts)处理字段缺失和格式错误。这里生成的是参数，不需要图像生成服务。

[自动生成](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/hooks/useSongThemeAutoGeneration.ts)延迟约 650 毫秒并检查缓存和已尝试状态。[两个开关](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/App.tsx)共同控制按歌切换和自动生成。缺少密钥时有封面回退。上游允许将迟到结果存入原歌曲缓存，应用前再确认当前歌曲。轻音自动路径使用与分词一致的延时，切歌后拒绝旧会话结果。

### 轻音的字段与保存规则

- [本地生成](../../src/core/foliaTheme.ts)从当前主题和封面色构建明暗两份草稿。远程最多发送曲名前 256 个 UTF-16 代码单元及不超过 2,000 个代码单元的完整歌词行。没有可用节选时只允许手动发送曲名。
- [结果类型](../../src/shared/foliaAi.ts)保留名称、`LIGHT` 或 `DARK` 模式、背景、正文、强调、歌词高亮和频谱色。颜色为 `#RRGGBB`。不载入模型指定的图片、字体文件、脚本或样式。[双主题校验器](../../src/shared/foliaColors.ts)按枚举读取字体类别和动效强度。每侧最多 12 个原文命中的高对比度短词和 6 个内置图标。可移除装饰或通过 JSON 修改。自动生成与手动保存均要求正文对背景至少 4.5∶1、歌词高亮至少 3∶1。低对比度的手动草稿可留在[编辑器](../../src/renderer/src/features/lyrics/FoliaThemePanel.tsx)修正。
- 仅复用此功能创建且只绑定本曲的非全局、无图片、未归档主题。保留手工主题、全局主题和共享主题。单曲主题原来关闭时，保存后进入手动绑定模式，已有自动模式保持不变。
- [主窗口](../../src/renderer/src/App.tsx)已有主题预览、手选主题 ID、封面色和单曲停用标记 `-`。沿用 [bindSongTheme](../../src/shared/playerChoices.ts) 的 256 首上限，容量不足只淘汰派生封面色，保留手选和停用。自动生成结果不得覆盖这些决定。
- [现有同步](../../src/main/integrations/syncThemeLibrary.ts)分别读写明暗配色，跳过歌词关键词、图标和字体。导入前列出匹配及冲突，云端写入前再次确认目标与配色。[主题包](../../src/core/theme.ts)在 v2 清单中用可选 folia 字段保留配对，手动导出主题包时含装饰关键词。沿用 `foliaFingerprint` 的本地与网易云识别范围，其他来源不凭歌名强行匹配。
- [OBS](../../src/main/integrations/stream.ts)、壁纸及预览应只消费批准后的快照。默认只传颜色，不把提取自歌词的词表随配色带出。删除沿用[归档后永久删除](../../src/main/preferences/deleteTheme.ts)并同步清除关联。撤销本曲绑定不删除主题库里仍在使用的主题。

## 本地推理

### 先复用分析结果

[上游模型清单](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/modelManifest.json)列出四个权重文件。前两个用于音乐分析，后两个成对用于字形。以下大小是清单中的文件字节数，不代表显存、时延或轻音安装包增量。

| 文件 | 字节 |
| --- | --- |
| `beat_this-wgsl.bin` | 41,102,271<br>**使用方式与轻音差距**　上游 [Beat This!](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/analysis/beatThis.ts) 识别拍点与小节强拍。轻音有 ONNX 版，已复用其拍点输出，不能把两种权重直接互换 |
| `htdemucs-wgsl.bin` | 91,838,176<br>**使用方式与轻音差距**　与轻音[模型登记表](../../src/services/analysis/mixCatalog.ts)中的大小和 SHA-256 一致。复用已校验文件，按窗口提取鼓点和人声，无额外权重 |
| `strokes-full6-wgsl.bin` | 19,608,698<br>**使用方式与轻音差距**　从字形图像估计依次书写的轨迹 |
| `strokes-own2-wgsl.bin` | 4,009,690<br>**使用方式与轻音差距**　将着墨像素归给各笔画，与 full6 共同产生轨迹和进度图 |

上游 Beat This! 和 HTDemucs 的打包权重由 WebGPU 与[原生 CPU 实现](https://github.com/chthollyphile/folia-major/tree/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/native/folia-mnn)按功能复用。上游[调度器](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/analysis/scheduler.ts)在运算片段边界处理播放截止时间、屏上动效和后台任务。轻音已有[独立的模型执行与回退路径](../../src/services/analysis/mixModels.ts)和[下载、导入、校验机制](../guides/automix.md)。原生 MNN 为可选构建，缺少运行库或加载失败时保留既有后端。

### 按效果选择分析数据

| 需要的数据 | 上游效果举例 | 轻音实施要点 |
| --- | --- | --- |
| [拍点、强拍和重音](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/analysis/beatGrid.ts) | [商籁](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/visualizer/sonnet/entry.tsx)镜头、[镜台](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/visualizer/diorama/entry.tsx)涟漪、[调谐](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/visualizer/tune/entry.tsx)角色 | 独立存储强拍与有效覆盖区间。强拍对齐拍点，候选过密时再比较相邻拍的短时能量。缺失时只用普通拍点 |
| [鼓点时间、类型与强度](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/analysis/drumHits.ts) | [时计](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/visualizer/pendolo/entry.tsx)鼓面、[町景](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/visualizer/machi/entry.tsx)屏幕、[凝彩](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/visualizer/tempera/entry.tsx)墨色 | 先分离鼓轨再检测事件。无鼓、未分析和分析失败分开记录，避免拿低频峰值冒充底鼓 |
| [人声能量与起音](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/analysis/vocalEnvelope.ts) | [雾笺](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/components/visualizer/nebbia/entry.tsx)的雨滴与车辆 | 同一轮分离共享鼓轨和人声轨。智能混音的 `vocalMask` 只覆盖交接边界。整曲任务单独计算人声包络。包络用于画面，不推算歌词字时 |

[上游智能动感](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/beatFx/beatEffects.ts)有按效果选择的消费端。轻音有两个独立开关。复用模式读取智能混音分析，整曲模式使用单独的本地任务。

- [AutoMix](../../src/main/playback/autoMix.ts)筛选曲长内的有限拍点，最多 12,000 个，按时间升序排列。[播放页](../../src/renderer/src/features/lyrics/Folia.tsx)按会话发给[内嵌舞台](../../src/folia/stage.jsx)。[拍点定位](../../src/folia/playbackClock.ts)在稳定区间复用游标，跨区间或反向拖动时二分定位。拍点使用媒体时间，歌词偏移只影响文字。脉冲与频谱使用相同量级，220 毫秒衰减后还原实时低频。暂停、缓冲或减少动效时不叠加。
- [整曲分析控制器](../../src/main/playback/foliaScan.ts)只处理非隐私、非视频、无受限标记的本地常规文件。时长 12 至 480 秒，文件不超过 128 MiB。切到智能混音或暂停模型时停止补算。切歌或关闭开关时抛弃旧任务。只在内存保留当前会话结果，写回前核对文件大小、时间和文件标识。
- Beat This! 整曲模式遍历全部帧，交接模式保留真实覆盖段。HTDemucs 每次发送一段 44.1 kHz 双声道采样，保留两端上下文，取中间 3 秒做鼓轨瞬态分类和 10 Hz 人声包络。持续掉帧时暂停交付下一段，仍未恢复则回退。没有 WebGPU 或分轨失败时，带 MNN 的版本会先尝试 CPU 分轨。最后才尝试 MDX-Net 人声估计，此时报告局部结果，鼓点留空。主窗口和壁纸共用结果。
- Folium 2.5 的 `getBeats`、`getDrums`、`getVocalEnvelope` 面向主上下文，只读取已存特征，公开人声数据降至 10 Hz。轻音的[模组入口](../../src/folia/stage.jsx)使用 `export` 上下文。通过 [analysis 快照](../../src/folia/analysisSnapshot.ts)提供上述三个只读方法，返回副本。切歌失效，不能按任意歌曲 ID 查询、启动分离或读取 PCM。

### 分轨调音台、笔顺与原生推理

**分轨调音台**

- **上游实现**　上游对正在播放的歌曲分段预读，向 [AudioWorklet](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/stemMixer/stemMixer.worklet.ts) 提供原曲与鼓、贝斯、人声，剩余声部由差值计算。支持伴奏和人声独听。上游[可用性判断](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/stemMixer/stemMixerAvailability.ts)要求 WebGPU 可用且足够快，并排除 AutoMix、HiFi 和外部播放。
- **本地解码**　轻音使用[本地音源门控](../../src/main/playback/stemSource.ts)与[音频图](../../src/renderer/src/audio/liveMixer.ts)。主进程校验当前会话与曲目，完整解码 12 至 480 秒、最多 128 MiB 的非受限本地音频，按需发放短窗口。兼容的 44.1 kHz、16 位单声道或双声道 PCM WAV 可[直接读取](../../src/main/playback/stemPcm.ts)，其他格式走通用解码器。
- **调度与回退**　44.1 kHz 双声道每块推进 3 秒。每块含上下文，保留前一块尾部的 50 毫秒作线性重叠。调度使用 AudioContext 时钟，预读约 4 秒。下一块排入后才取消原曲回升包络，缺块时自动回到原曲。
- **会话切换**　暂停释放工作线程，拖动撤销已排程块，切歌、换设备或非标准路线重置为原曲。播放器保留原有音量、均衡与限幅链路。没有分轨导出或伴奏文件写入。

**字体笔顺**

- **上游实现**　上游 [StrokesJob](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/analysis/strokesWgsl/strokesJob.ts) 每批最多 8 字、每字 256 × 256 网格，按[模型、格式、字体和字重](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/src/services/fontStrokes/fontStrokesKey.ts)缓存。[轻音宿主](../../src/renderer/src/features/lyrics/handwriting.ts)保留字体骨架回退。
- **使用范围**　上游[随包说明](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/build/strokesModels.LICENSE.md)将两份笔顺权重的额外分发许可限定在 Folia。[模型作者页面](https://huggingface.co/lantudou/bihua)标注 [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/)。
- **模型载入**　请在授权范围内使用[作者发布的固定版本](https://huggingface.co/lantudou/bihua/commit/59909dddf12ba3aadffb73dd1ecf71c48e1168b5)的 `full6/full6-folia.bin` 和 `own2/own2-folia.bin`。主进程核对[大小与 SHA-256](../../src/main/playback/strokeFiles.ts)。文件选择取消不写入，重启不保留路径、模型或字形。
- **字形绘制**　首字单独推理，后续每批最多 4 字。own2 的归属图用于剔除无墨迹轨迹，舞台使用笔画中线。字体、字重、字符共同定位，单次最多缓存 512 个字形。超限、无结果或失去设备时沿用骨架。仅主窗口雾笺接入本次运行载入的权重。

**MNN 构建与回退**

1. 使用 CMake 3.24 以上和 C++17 工具链。Windows x64 安装 [Visual Studio Build Tools](https://learn.microsoft.com/en-us/visualstudio/install/workload-component-id-vs-build-tools?view=vs-2022) 中的 MSVC x64/x86、Windows SDK 和 C++ CMake 工具。构建脚本通过 vswhere 定位随附 CMake，只对当前进程生效。已构建应用可运行 `node scripts/folia-native.mjs --check` 预检，实际编译和链接仍以完整构建为准。
2. 将 `LIGHTMUSIC_TEST_MIX_DIR` 指向含有 `htdemucs-wgsl.bin` 和 `beat_this-wgsl.bin` 的目录，版本见[固定清单](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/shared/modelManifest.json)。设置 `LIGHTMUSIC_BUILD_MNN=1` 后执行 `npm run build` 或 `npm run dist:win`。构建结束自动调用 [原生构建脚本](../../scripts/folia-native.mjs)，检查 ABI 2、模型摘要和两张图的输出。独立进程退出后再清理测试用 DLL。也可在已有应用构建后单独执行 `node scripts/folia-native.mjs`。未启用时普通构建会清空旧的原生产物。
3. 打包只携带验证过的运行库、绑定、身份清单与许可证。权重单独管理。前往「设置 → 播放 → 智能混音」的模型区域，获取或导入 Beat This! · MNN 和 HTDemucs。前者与 ONNX 版共用 `mel-filterbank.bin`，从文件导入时需一并选择。两者都已安装时，移除一个会保留滤波器。原生节拍仅用于 Folia 整曲分析，普通智能混音仍使用已有节拍模型。
4. HTDemucs 先尝试 WebGPU，失败后尝试 [MNN 子进程](../../src/services/workers/foliaNative.ts)，最后尝试 MDX-Net。MNN 每 3 秒音频生成一个分析摘要，主进程按样本偏移和尾帧长度验收。连续 30 秒未收到有效窗口即结束子进程，保留整曲 300 秒上限。切歌会丢弃未完成数据并清理临时文件。如果仅分轨超时，仍保留本次已完成的节拍，整曲标为部分结果。
5. [整曲调度](../../src/core/foliaAnalysis.ts)根据时长、可用处理器数和剩余物理内存选择模型实例数。长曲通过原生库 ABI 3 复制单线程 HTDemucs 计算图，各路共享只读权重，工作区独立。复制失败时按已有实例数执行。[分轨进程](../../src/services/analysis/foliaWindows.ts)仅按需索取当前窗口。每个实例独占输入与输出缓冲，完成后立即接下一窗，最多提前 8 窗，摘要按采样顺序提交。只有完整且顺序正确的摘要才刷新进度期限。正常结束或推理报错时，等待所有在途调用返回后先释放副本，再释放原图。模型实例和 CPU 线程各不超过 4 个。短曲、低内存和实时调音台只加载一个模型。
6. 实时调音台检测不到硬件 WebGPU、工作线程报错或反复断供时，尝试一次 [MNN 实时进程](../../src/main/playback/nativeMixer.ts)。同一会话只允许一个窗口在途，主进程校验会话、偏移和双声道长度。Windows 内置 GStreamer 首次解码本地 MP3、M4A 时只预载所需插件，未能完整解码则在原有期限内尝试常规管线。首次起播根据模型和音频准备耗时估算两次推理的余量，以当前位置和所需余量确定首窗的采样偏移，后续窗口保持同一偏移与 50 毫秒交叠。拖动或缓冲不足后按实测耗时重新选择窗口，起始预读上限 6 秒。连续播放时 MNN 可提前 8.4 秒请求下一段，WebGPU 保持 4 秒。Windows 有至少 12 个可用逻辑处理器时，仅在实时子进程优先级为普通且系统允许时，单次推理期间临时提高一级，返回结果前恢复。迟到的相邻段在交叠尚有余量时按剩余时间淡入。拖动前尚未返回的旧结果会被丢弃。暂停时终止推理进程并释放解码数据，仅在内存中保留已经排进音频图的 MNN 分轨缓冲引用，最多 12 秒。恢复时若播放位置仍有覆盖，可边听边重建模型。切换曲目、拖动、还原原曲或输出路径改变均清空这些引用。MNN 缺失、权重校验失败或持续跟不上播放时还原原曲。该路径不使用 MDX-Net。仅当系统使用软件合成且调音台正在使用 MNN 时，主播放页临时将舞台限制到 24 帧、0.5 倍渲染比例并关闭抗锯齿，背景沿用节能策略。预览与硬件合成不受影响。此限制不写入偏好，不修改音频或歌词时钟。
5. Windows x64 的安装包载荷、真实权重及本地歌曲结果见[实测记录](../reports/folia-ai-port.md#原生-mnn-与本地歌曲复测)。其他平台和签名后的产物需单独验收。

## 数据与交互

| 数据 | 存放与生命周期 | 控制和恢复 |
| --- | --- | --- |
| 服务地址、模型、协议与开关 | 本机偏好。旧资料缺字段时使用[默认值](../../src/shared/playerChoices.ts)。拍点开关见[共享设置](../../src/shared/model.ts) | 保存后生效，恢复设置时同步运行态。关掉自动开关可继续手动使用 |
| API Key | [上游凭据库](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/electron/aiCredentialStore.cjs)有持久化路径。轻音只在表单输入与本次主进程内存中使用 | 单独清除或退出失效。重启后要重新填写。状态、偏好和用量文件不含密钥 |
| 请求与响应 | 仅允许 HTTPS 或本机回环 HTTP，拒绝 URL 凭据、查询、片段和重定向。流式读取上限 1 MiB | 不附带音源凭据，不回显供应商原始错误或未校验结果。取消、配置变更和会话失效时拒收结果 |
| 用量 | 当前资料目录的 `folia-ai-usage.json`，仅 UTC 日期、请求数、输入和输出 token 总数。跨日从零计，下一次计数覆盖旧日 | POST 发出前计次，含测试、失败和已发出的取消。模型列表不计。0 表示手动不限次且无自动任务。token 只统计服务返回值，账单以服务商为准 |
| 保存结果 | 词界随偏好持久化，主题进入主题库并写单曲绑定。草稿关闭即放弃 | 分词可恢复默认。主题按主题库的归档与删除流程管理。删除绑定与删除主题分开 |

[私密状态](../../src/shared/playHistory.ts)或 `privateTrack` 生效时禁止远端任务，回写前再次检查。账号相关曲目标识应按平台和账号作用域隔离。模型输出只按业务白名单解析，不交给脚本、命令、HTML 或资源下载器执行。保留[显示偏好白名单](../../src/main/preferences/displayTransfer.ts)。社区模组[花笺](../../third-party/folia/mods/community/huajian/client.mjs)另有 AI 导演代码，轻音明确禁用了密钥、AI 和预取。保持禁用。以后如需类似效果，可以由宿主只传校验过的情绪枚举与段落索引。

## 实施与验收

| 优先级 | 已接入能力与单独评估项 | 验收重点 |
| --- | --- | --- |
| P1 | 分词复制、工程导出与无障碍逐词校对 | 预览外发内容，特殊字符与重复行往返后不改变原文和字时 |
| P1 | 服务商参数、模型分页与自动失败记录 | 固定测试响应覆盖游标重复、推理截断、取消及限流。禁止未经许可自动重试收费请求 |
| P1 | 双主题、关键词与歌词图标 | 旧主题兼容，明暗切换、导入导出与删除都能保持配对。关键词只能按原文字面命中，图标只取内置白名单 |
| P2 | 鼓点、人声、强拍与模组只读分析 | 验证本地覆盖区间、缓存失效、设备回退和显存峰值。自动混音优先，分析失败不得影响播放 |
| P2 | OBS 和主题同步 | 多窗口共享已确认配色，跨账号同步前展示范围与冲突，避免重复请求 |
| 已接入 | 实时分轨调音台、雾笺笔顺 | 本地样本检查四路重建、欠载旁路、首字、字重切换与卸载 |
| 可选构建 | 原生 MNN | Windows x64 已编译并验证两张图。其他架构、签名与正式发行仍需独立验收 |

具体测试条件、实测结果与未验证范围见[移植验证记录](../reports/folia-ai-port.md)。

## 复核记录

- 上游固定提交通过 GitHub 递归目录核对。重点检查任务注册、预设、调用和重试、分词提示与批处理、主题控制器、OBS、分析调度、分轨、笔顺及模组接口。使用 Git 对象标识核对本地快照与上游同路径源文件。模型清单只读取元数据，未下载权重。
- [分词与主题校验](../../tests/unit/folia-ai.test.ts)、[服务协议](../../tests/unit/folia-ai-service.test.ts)、[会话与自动任务](../../tests/unit/folia-ai-generation.test.ts)使用自行编写的短句和模拟服务。运行 `npm test -- tests/unit/folia-ai tests/unit/folia.test.ts`。
- [Electron 回归](../../tests/e2e/folia-ai.mjs)使用独立资料目录、临时合成音频、短句与回环 HTTP 服务。运行 `npm run test:folia-ai`。不需要正式 API Key。覆盖设置跳转、取消、模型选择、测试与保存隔离、编辑校验、主题绑定和用量回读。自动任务用例依次核对两次请求、保存结果、英文额度提示及清除密钥。
- 在 Windows 的 Node.js 26 工作区用独立进程运行全套测试，命令为 `npm test -- --pool=forks --maxWorkers=3`。线程池运行时出现了时区与账号模块的测试失败，改用独立进程复测通过。弹层另用独立资料目录检查中英文、设置定位、窄窗和焦点。
- 本轮不涉及真实付费模型、完整上游应用运行、跨设备同步、GPU 性能测试或权重再分发。上游协议和模型登记代表源码支持范围，不能推断所有账号、服务商及设备均可用。
