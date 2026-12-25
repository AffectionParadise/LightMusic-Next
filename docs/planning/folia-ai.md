# Folia 的 AI 功能与轻音移植方案

2026-12-25 · 技术调研与实施记录 · 适用 LightMusic 桌面端 · **已接入三种远程协议、自动任务和 AutoMix 拍点驱动**

[能力对照](#能力对照) · [文本服务](#文本服务) · [歌词分词](#歌词分词) · [歌曲主题](#歌曲主题) · [本地推理](#本地推理) · [数据与交互](#数据与交互) · [实施与验收](#实施与验收) · [复核记录](#复核记录)

## 先做哪两件事

1. **让用户能改歌词怎样分组。** 先在「商籁」「凝彩」预览手工断词和导入结果。两种样式都在上游调用同一个分词函数。只加词界就能验证排版收益，原有逐字时钟、跳转和导出都能保持原样。之后再让文本模型提出分词建议。
2. **让用户能预览并保存一首歌的配色。** 先用固定 JSON 验证亮暗两稿、可读性和仅绑定本曲。接通服务后，同一套草稿接收模型结果。当前的本地封面配色继续独立工作，升级不会把歌词发给第三方。

两项功能共用一套模型设置和主进程请求管理。节拍动效可以独立开发，先读现有分析结果。实时分轨调音台要改音频播放链，笔顺模型还涉及独立授权，均不作为文本功能上线的依赖。
## 当前实现状态

文本服务与音乐驱动的首轮迁移已完成。歌词分词和歌曲主题弹层都提供“远程 AI 服务”折叠面板，支持 OpenAI 兼容、Gemini 和 Anthropic 三种协议，模型发现、连接测试、取消、每日额度和按任务自动授权均由主进程管理。结构化结果先回填为可编辑草稿，自动模式只在用户开启后写入已有分词记录或歌曲主题命令。

- 只允许 HTTPS 或本机回环 HTTP 地址，拒绝 URL 凭据、查询参数、片段和重定向。OpenAI 兼容服务使用 `/v1/chat/completions`，Gemini 使用 `generateContent`，Anthropic 使用 `/v1/messages`。
- API Key 只保存在当前主进程内存，切换服务地址、协议或模型时自动清除旧 Key。偏好只保存地址、协议、模型、自动授权和额度，不保存 Key、歌词原文或模型回复。
- 分词请求最多发送 100 行和约 16 KiB 原文，主题请求最多发送 2,000 个字符。回复经过 JSON、词序、逐字还原和颜色白名单校验后才进入草稿。
- 自动分词和自动主题分别授权，每曲每任务每会话最多一次。取消使用独立 job ID，非测试请求按 UTC 日期累计并受用户设置的每日上限约束。自动任务只在主播放页运行，不在壁纸、预览、工作室或私密播放中运行。
- 已复用 AutoMix 已完成的当前曲目拍点扫描。Folia 舞台收到的是有限的只读 beat 时间数组，不触发二次解码或模型推理。鼓轨、人声包络、分轨调音台和笔顺权重仍按授权与设备负载单独评估，不伪装成已接入。
- 使用 `npm run test:folia-ai` 可在隔离资料目录中启动本地 mock 服务并验证连接、分词草稿、主题草稿和保存回读。

## 能力对照

上游以 [Folia 主分支固定提交 a5e21ea](https://github.com/chthollyphile/folia-major/tree/a5e21ea224109b714782c855e3498c132630b546) 为准。[任务枚举](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/ai/aiTasks.mjs#L4-L13)只有 `theme`、`segmentation`、`test`。前两项处理歌曲，第三项诊断连接。获取模型列表是单独的请求。本地音频和字形推理有独立的模型、线程和缓存。下表的“建议”均指轻音后续工作。

| 上游能力与证据 | 轻音当前行为 | 移植建议 |
| --- | --- | --- |
| [AI 服务设置](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/modal/settings/pages/ai/AiProviderSettings.tsx#L140-L201)、[列模型](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/electron/ai/modelDiscovery.cjs)、[测试连接](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/electron/aiTextClient.cjs#L827-L924) | 已接入主进程内存 Key、OpenAI 兼容连接测试和两项手动任务 | 后续再扩展原生协议、模型发现和自动任务 |
| [命令面板分词](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/command-palette/surfaces/LyricSegmentationSurfaceView.tsx)、[自动分词](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/hooks/useAutoLyricSegmentation.ts)、[导入和重置](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/utils/lyrics/lyricSegmentationRecord.ts) | 已有时间轴、字素切分与按词模拟，舞台未接收用户词界 | 第一批做人工校正与模型建议。自动请求另行开启 |
| [根据歌曲生成主题](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/hooks/useThemeController.ts#L700-L785)、[主题编辑器交换 JSON](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/modal/theme-park/aiThemeTransfer.tsx) | 有主题编辑、歌曲绑定、封面取色和 Folia 调色板导入 | 第一批只保存用户选中的一稿，后续支持随系统切换双主题 |
| [按歌自动生成](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/hooks/useSongThemeAutoGeneration.ts)、[同步登记](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/sync/themeSyncRegistry.ts)、[Web OBS 动态配色](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/hooks/useObsAiTheme.ts) | 主窗、壁纸、OBS 有不同的呈现路径，已有手动同步预览 | 主进程只生成一次，其他窗口消费已批准的颜色。同步保留手动确认 |
| [复制求助提示词](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/modal/AiHelpPromptModal.tsx#L36-L56) | 有帮助与诊断入口 | 可选小功能。仅复制公开文档链接、版本和用户选择的描述，复制前预览，不附日志 |
| [智能动感](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/beatFx/beatEffects.ts)、[AutoMix](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/automix/MODELS.md) | 已有 Beat This!、HTDemucs 等可选模型。歌词舞台主要接收频带和时钟 | 先复用拍点，再分别验证鼓点与人声包络 |
| [分轨调音台](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/stemMixer/stemMixerTask.ts)、[设备和播放路线判断](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/stemMixer/stemMixerAvailability.ts) | 当前分轨用于切歌交接 | 独立原型，限定可用路线，验证时延及无缝旁路 |
| [笔顺推理](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/analysis/strokesWgsl/strokesJob.ts)、[字形缓存](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/fontStrokes/index.ts) | 现有雾笺有笔画显示，不含这两份新模型 | 先保留原效果，单独核对权重授权 |
| [Folium 分析接口](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/mods/folium/analysis/service.ts)、[宿主读取](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/mods/runtime/analysis/hostAnalysis.ts) | 轻音用精简的导出上下文运行模组 | 可以借鉴只读结果结构。先只供内置效果使用 |

**范围判断。** 没有在上述文本任务与调用链中发现通用聊天、AI 翻译、续写歌词、自动打轴、AI 歌单或生图任务。Folia 的[本地歌词与封面匹配](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/README.md#L128-L136)、本机封面取色、ICU 分词和轻音的[调谐角色名](../../src/shared/tune.ts)也不计为远程模型调用。轻音已有的[语音模型管理](../../src/services/lyrics/speechModels.ts)另属字幕转写流程。此结论限于所查主仓与本地集成，不覆盖全部第三方模组和音源服务端。

### 版本与复用边界

- 轻音的[舞台构建脚本](../../scripts/folia.mjs)从 [v0.8.4 快照](../../third-party/folia/README.md)提取可视化相关代码。归档里虽然有 AI 服务源码，构建并未启动上游 Electron 主进程、Web 服务或设置页。轻音的 [HTDemucs 实现](../../src/renderer/src/audio/htdemucs/)另取自 [20381e2](https://github.com/chthollyphile/folia-major/tree/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/analysis/htdemucsWgsl)。
- 抽查快照与主分支的 11 个文本服务、分词和主题文件，Git 文件对象一致。`shared/modelManifest.json` 已变化，主分支多出两份笔顺权重。不能依据主分支菜单推断内置舞台已经支持全部效果。
- 优先复用任务协议、纯解析函数与测试思路。若引入上游源码，固定提交、保留来源与许可，在[第三方说明](../../third-party/folia/README.md)登记改动，单独核对依赖及权重。轻音的 [package.json](../../package.json) 和上游的 [LICENSE](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/LICENSE)分别可查。首版可用现有 TypeScript、Zod、Electron、Fetch 和 AbortController 完成，无须引入上游状态库、模型 SDK、云函数或原生 MNN 包。

## 文本服务

### 上游怎样发起请求

[统一入口](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/aiText.ts)在桌面走 preload，主进程负责凭据与网络。Web 端由部署方配置密钥，有 `/api/generate-theme`、`/api/generate-theme_openai`、`/api/segment-lyrics` 三条业务路由，实际可用协议受[服务端配置](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/lyricSegmentationService.mjs#L284-L310)限制。Web OBS 在自己的上下文里取新歌词、生成主题，重播可能再次消耗额度。轻音桌面无需部署这些路由。

| 协议 | Folia 注册的预设 | 轻音适配要点 |
| --- | --- | --- |
| [Gemini](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/ai/gemini.mjs) | Google Gemini | 原生生成接口，单独处理结构约束、结束原因、空候选和模型列表 |
| [OpenAI 兼容](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/ai/compatibleBody.mjs) | OpenAI、DeepSeek、智谱 GLM、Kimi、小米 MiMo、阿里云 Qwen、腾讯云 TokenHub、自定义 | 共享传输，模型目录、结构输出、温度与推理参数由各适配器声明。自定义服务从最少参数开始 |
| [Anthropic](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/ai/anthropic.mjs) | Anthropic | 使用原生消息和认证格式，独立提取文本块，复用同一业务校验器 |

[上游注册表](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/ai/providerRegistry.mjs#L116-L231)共九个具名预设和一个自定义入口。UI 保存的兼容服务分组与实际传输协议有区别，解析时还要检查地址和适配器。这里记录上游实现，未逐家验证可用性，不固化推荐模型、价格或供应商当前支持列表。

[模型发现](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/electron/ai/modelDiscovery.cjs#L10-L113)限制页数、体积和模型条数，并防止重复游标。[请求调度](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/ai/attemptRunner.mjs#L56-L95)按适配器、任务、地址、模型记住可用参数组合，对明确不支持的参数与推理预算耗尽分别处理。[任务预算](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/ai/aiTasks.mjs)把可见答案与推理开销分开。轻音应区分“可访问”“能返回文本”“能按任务返回有效结构”，连接测试仅回答前两项。

### 建议的进程分工

| 层 | 落点 | 责任 |
| --- | --- | --- |
| 契约 | `src/shared/foliaAi.ts`，接入[共享模型](../../src/shared/model.ts) | 定义连接摘要、固定任务、进度、失败枚举和结果版本。公开状态只含配置 ID、展示名、模型 ID、是否存有密钥 |
| 窗口与 IPC | [预加载](../../src/preload/index.ts)、[命令校验](../../src/main/commands.ts)、[主进程](../../src/main/index.ts) | 仅允许主窗口主框架发起任务。用独立方法写入或清除密钥。主进程从当前播放会话取数据，不接受任意 URL、提示词、文件名或 HTTP 请求体作为任务参数 |
| 调度与存储 | 新建 `src/main/integrations/ai/` | 按任务去重，持有 AbortController、连接修订号、权限和结果库。会话失效先作废任务再取消网络 |
| 协议与纯逻辑 | `src/main/integrations/foliaAi.ts`、`src/core/lyricSegmentation.ts` | 分离协议编码、响应归一、模型列表与业务校验。测试替换传输层，不绕开解析器 |
| 展示 | [设置](../../src/renderer/src/features/settings/)、[歌词](../../src/renderer/src/features/lyrics/)、[主题编辑器](../../src/renderer/src/features/settings/ThemeEditor.tsx) | 预览、差异、确认、重置和错误恢复。壁纸、迷你窗、桌面歌词、OBS、模组均不接收密钥 |

建议把“准备并确认发送”与“执行”分开。主进程为本次选中的歌词版本生成短期预览，返回字段清单、服务域名、行数、截取范围和预计请求次数。点击确认只提交预览票据。下例仅为新增契约草案。

```ts
type AiJob =
  | { op: 'models' | 'test', connectionId: string, revision: number }
  | { op: 'prepare', task: 'theme' | 'segmentation', session: number, trackId: string }
  | { op: 'run', ticket: string }
  | { op: 'cancel', jobId: string }

type AiFailure = 'noKey' | 'stale' | 'denied' | 'rateLimited' | 'timeout'
  | 'network' | 'noText' | 'truncated' | 'invalidShape' | 'cancelled'
```

票据绑定窗口、任务、播放会话、来源与曲目标识、原词版本、配置版本和有效期。单次消费，超时或变更后要求重新预览。**模型请求不进入播放的等待链。** 切歌、停用、退出账号、切换私密模式、覆盖手工草稿时，撤销票据并中断在途任务。回包后与保存前分别检查版本，即使 A → B → A 也不能用第一轮 A 的结果覆盖新草稿。已发送的请求仍可能计费。

## 歌词分词

### 上游的边界

[分词界面](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/command-palette/surfaces/LyricSegmentationSurfaceView.tsx#L105-L215)支持直接运行、复制提示词、复制当前分词和导入修正。[批处理](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/lyricSegmentationAi.ts#L28-L112)每批最多 100 行，按顺序请求。[解析器](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/lyricSegmentationPrompt.mjs#L212-L324)检查行数，对空白差异按原文重对齐，改字的行退回默认分词。批次失败可以保留其他成功批次，全部失败报告错误。

上游用播放键区分歌曲，再以[毫秒时间和原文](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/utils/lyrics/lyricSegmentationRecord.ts#L18-L85)定位行。[排版优先级](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/utils/lyrics/wordSegmentation.ts#L106-L119)是已保存的 `wordSegments`、ICU 派生的 `autoWordSegments`、通用分词。[Folia 的 .fia 文档](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/utils/lyrics/foliaLyricDocument.ts#L5-L17)可保留保存的分词。轻音首版不需要整套格式迁移。

[自动触发条件](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/utils/lyrics/autoLyricSegmentation.ts)要求样式使用词界、歌词加载完成、当前曲无保存结果且本次未尝试。判断语言时会排除署名等行，至少 2 行含汉字或假名，且达到有效行的 20%。[自动任务](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/hooks/useAutoLyricSegmentation.ts#L17-L110)等待歌词稳定约 2.5 秒。这个比例用于**判断是否触发**，不保证请求只包含中日文。轻音应单独预览真正发送的行。

### 轻音的最小实现

1. 从[取词流程](../../src/services/lyrics/songLyrics.ts)最终采用的原词生成版本键，在[显示过滤](../../src/core/lyricDisplay.ts)之前标识行。只选有时间的非空主唱原文，排除间奏、译文、注音、和声及无歌词占位。首版不改读词页、字幕和普通逐字样式。
2. 在「歌词选项 → 调整分词」与命令面板打开同一编辑器。逐行显示原词和可切换的词界，提供「当前句」「整首」「粘贴结果」「恢复默认」。可以先改一行再对照原效果，模型结果先进入草稿。只读预览时不发起请求。
3. 模型按输入顺序返回 `{ lines: string[][] }`。行数不同拒绝该批。每行只接受非空字符串数组，拼接后必须逐字等于原文。若允许空白重对齐，必须用原文切片恢复，禁止自动改字、简繁替换、删标点或跨行借词。手动导入优先使用 JSON，斜杠格式遇到歌词本身含 `/` 时提示改用 JSON。
4. 缓存只存原文摘要与字素切点。应用时用原文重建片段，得到 `wordSegments`。经 [timeline](../../src/core/lyrics.ts#L271-L302) 和 [Folia.tsx](../../src/renderer/src/features/lyrics/Folia.tsx) 送入舞台。用 [商籁](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer/sonnet/sonnetSemantic.ts#L40-L60) 和 [凝彩](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer/tempera/temperaProgram.ts#L65-L86) 检查效果。切点不参与 `words`、`subWords`、`romanWords`、`backing` 或 `isWordByWord` 的计算。
5. 保存时只更新通过校验的行。优先顺序为用户校正、已确认模型结果、本机默认。原词替换、同曲不同录音、同时间多人合唱都要重新核对。若某句不匹配，保留其他有效行，并显示跳过数和行号。

**可复查示例**（自行编写的测试短句）。原文 `夜色刚好`，模型返回 `[["夜色","刚好"]]`，记录内部切点 `[2]`。如果模型返回 `[["夜色","正好"]]`，该行的文字发生变化，保留原词与旧词界。两次都不能改变任一字的起止时间。即使某个音拖长，词界也只影响排版。长音跟唱仍由原逐字时间驱动。

建议保存格式如下。`cuts` 是基于 `Intl.Segmenter` 字素序列的内部切点，严格递增且小于字素数，禁止截断组合字符或家庭表情。毫秒值只用于匹配，原时间轴仍使用媒体秒。

```ts
type SegmentRecordV1 = {
  version: 1
  trackKey: string
  lyricRevision: string
  rows: Array<{
    startMs: number
    textDigest: string
    occurrence: number
    voice: string
    cuts: number[]
    source: 'manual' | 'accepted-ai'
  }>
}
```

[上游效果注册表目录](https://github.com/chthollyphile/folia-major/tree/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer)内有 `classic`、`hanabi`、`lumiere`、`metaphor`、`nebbia`、`partita`、`sonnet`、`tempera` 声明使用分词。轻音以[实际样式清单](../../src/shared/catalog.json)和各样式测试决定是否显示入口。不要把上游 `classic` 直接等同于轻音的普通歌词，也不要给只读整行的模组触发计费请求。

## 歌曲主题

### 上游实际生成什么

[主题控制器](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/hooks/useThemeController.ts#L700-L785)有封面取色和 AI 推断两条路径。AI 以原词为主，明确的纯音乐可使用曲名。桌面[主进程入口](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/electron/main.cjs#L8308-L8369)把歌词参数截到 2,000 个 JavaScript 字符串代码单元，不能据此假设发送到主进程前就已经截短。模型生成亮暗两份结构化主题，含颜色、字体风格、动效强度、关键词颜色和图标名等。[主题清洗器](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/themeSanitizer.ts#L121-L163)处理字段缺失和格式错误。这里生成的是参数，不需要图像生成服务。

[自动生成](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/hooks/useSongThemeAutoGeneration.ts#L30-L145)延迟约 650 毫秒并检查缓存和已尝试状态。[两个开关](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/App.tsx#L1898-L1908)共同控制按歌切换和自动生成。缺少密钥时有封面回退。上游允许将迟到结果存入原歌曲缓存，应用前再确认当前歌曲。轻音首版建议切歌直接丢弃未确认的草稿，减少过期结果和并发冲突。

### 轻音的字段映射

复用 [Folia 归档转换](../../src/main/integrations/foliaArchive.ts#L65-L100)的颜色语义。增加独立的生成结果校验，不把未校验的模型对象交给主题导入器。

| Folia 字段 | 轻音目标 | 首版策略 |
| --- | --- | --- |
| `light`、`dark` | 两个临时 [Theme](../../src/core/theme.ts) | 明暗对照预览，只保存用户选中的一套，明确提示另一稿未保留 |
| `name` | `zh`、`en` | 可编辑，去控制字符，按[保存命令](../../src/main/commands.ts#L345-L356)限制为 1 至 80 字符 |
| `backgroundColor`、`primaryColor` | `background`、`colors.textPrimary` | 只收标准六位十六进制不透明颜色，不接受图片、URL、CSS 或路径 |
| `accentColor`、`secondaryColor` | `colors.accent`、`colors.spectrum` 和 `colors.lyricHighlight` | 强调色兼作频谱色，次色用于歌词高亮。预览需核对实际舞台消费字段 |
| `wordColors`、`lyricsIcons` | 暂不写入普通主题 | 后续仅按原文命中的字面词和内置图标白名单生效。拒绝正则、远程图片、SVG 和代码 |
| `description`、`fontStyle`、`animationIntensity` | 可选说明或后续映射 | 首版保留本机字体、动效和减少动画设置，不让模型修改全局偏好 |

**保存与生效分开处理。** [现有 copyTheme](../../src/main/index.ts#L3800-L3816)会立即切换全局主题。建议抽出创建主题逻辑，给「保存并仅绑定本曲」单独的主进程命令。先复查会话、原绑定和容量，再将主题与绑定作为一次持久化操作保存。失败回滚，不留下孤立主题。只有「设为全局」才修改基础主题。歌曲主题关闭时允许只保存，另行提示如何开启手动绑定。

- [主窗口](../../src/renderer/src/App.tsx#L321-L341)已有主题预览、手选主题 ID、封面色和单曲停用标记 `-`。沿用 [bindSongTheme](../../src/shared/playerChoices.ts#L93-L106) 的 256 首上限，容量不足只淘汰派生封面色，保留手选和停用。自动生成结果不得覆盖这些决定。
- 使用[主题编辑器](../../src/renderer/src/features/settings/ThemeEditor.tsx#L58-L70)已有标准，正文对背景低于 4.5∶1 或强调色低于 3∶1 时提示调整，禁止自动应用。带图背景还要实看预览。[舞台](../../src/renderer/src/features/lyrics/Folia.tsx#L121-L140)目前会把主文字色同时传给次色，调谐也有独立关键词。首版按实况预览，后续单独适配次色，保留原色、封面色和手工关键词的优先级。
- [现有同步](../../src/main/integrations/syncThemeLibrary.ts)按当前明暗导入，`foliaRecord` 导出时会把同一调色板同时写到两侧。要无损往返，后续必须独立保存两个调色板及其关系、维护版本并验证导出再导入。不得把第一版描述为双主题无损同步。沿用 `foliaFingerprint` 的本地与网易云识别范围，其他来源不凭歌名强行匹配。
- [OBS](../../src/main/integrations/stream.ts)、壁纸及预览只消费批准后的快照。默认只传颜色，不把提取自歌词的词表随配色带出。删除沿用[归档后永久删除](../../src/main/preferences/deleteTheme.ts)并同步清除关联。撤销本曲绑定不删除主题库里仍在使用的主题。

## 本地推理

### 先复用分析结果

[上游模型清单](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/modelManifest.json#L39-L88)列出四个权重文件。前两个用于音乐分析，后两个成对用于字形。以下大小是清单中的文件字节数，不代表显存、时延或轻音安装包增量。

| 文件 | 字节 | 使用方式与轻音差距 |
| --- | ---: | --- |
| `beat_this-wgsl.bin` | 41,102,271 | 上游 [Beat This!](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/analysis/beatThis.ts) 识别拍点与小节强拍。轻音有 ONNX 版，可先复用输出，不能把两种权重直接互换 |
| `htdemucs-wgsl.bin` | 91,838,176 | 与轻音[模型登记表](../../src/services/mixCatalog.ts)中的大小和 SHA-256 一致。可复用已校验文件，须另做全曲调度和特征提取 |
| `strokes-full6-wgsl.bin` | 19,608,698 | 从字形图像估计依次书写的轨迹 |
| `strokes-own2-wgsl.bin` | 4,009,690 | 将着墨像素归给各笔画，与 full6 共同产生轨迹和进度图 |

上游 Beat This! 和 HTDemucs 的打包权重由 WebGPU 与[原生 CPU 实现](https://github.com/chthollyphile/folia-major/tree/a5e21ea224109b714782c855e3498c132630b546/native/folia-mnn)按功能复用。上游[调度器](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/analysis/scheduler.ts#L1-L24)在运算片段边界处理播放截止时间、屏上动效和后台任务。轻音已有[独立的模型执行与回退路径](../../src/services/mixModels.ts)和[下载、导入、校验机制](../guides/automix.md)。首轮保留轻音现有后端，避免增加原生库构建、签名和多架构分发工作。

### 按效果选择分析数据

| 需要的数据 | 上游效果举例 | 轻音实施要点 |
| --- | --- | --- |
| [拍点、强拍和重音](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/analysis/beatGrid.ts) | [商籁](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer/sonnet/entry.tsx#L42-L54)镜头、[镜台](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer/diorama/entry.tsx#L35-L47)涟漪、[调谐](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer/tune/entry.tsx#L39-L51)角色 | 从 `MixFeatures.beatTimes` 开始。当前 [beats](../../src/services/mixModels.ts#L75-L83) 计算了全局强拍候选，但只把选定的开头和结尾小节线放进 `intro/outro`。若需整曲闪光，另存全曲强拍，缺失时只用普通拍点 |
| [鼓点时间、类型与强度](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/analysis/drumHits.ts) | [时计](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer/pendolo/entry.tsx#L45-L59)鼓面、[町景](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer/machi/entry.tsx#L69-L88)屏幕、[凝彩](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer/tempera/entry.tsx#L43-L53)墨色 | 先分离鼓轨再检测事件。无鼓、未分析和分析失败分开记录，避免拿低频峰值冒充底鼓 |
| [人声能量与起音](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/analysis/vocalEnvelope.ts#L5-L25) | [雾笺](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/components/visualizer/nebbia/entry.tsx#L70-L100)的雨滴与车辆 | 同一轮分离共享鼓轨和人声轨。轻音现有 `vocalMask` 只覆盖交接边界，不能当全曲人声。包络用于画面，不推算歌词字时 |

建议在「设置 → 歌词 → Folia 动效」沿用上游[关闭、仅用已分析、开启](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/beatFx/smartBeatSettings.ts#L36-L59)三个档位，默认关闭。首个里程碑只交付前两档，选中“仅用已分析”不下载权重、不触发新解码，允许 AutoMix 独立运行。

- [当前 AutoMix](../../src/main/playback/autoMix.ts)保存的是过渡所需数据，[分析结构](../../src/core/mixAnalysis.ts#L1-L19)以媒体秒为单位。先按录音版本、模型摘要、算法版本与覆盖区间查询。只读命中时生成 `{session, revision, coverageSec, beatsSec, downbeatsSec?, drums?, vocal?}`。限制长度，检查时间单调、数值有限、数组对齐。缺少覆盖时保留该样式原有动效。
- [Folia 组件](../../src/renderer/src/features/lyrics/Folia.tsx)通过现有 MessagePort 按版本发送一次数据。[舞台](../../src/folia/stage.jsx)增加独立的分析消息分支，在[播放时钟](../../src/folia/playbackClock.ts)上用游标推进，拖动时二分定位。歌词用户偏移只调整文字，节拍跟随媒体时间。暂停不推进，换曲立即清空旧事件，减少动效时停止额外视觉刺激。
- 后续“开启”才允许后台补算。首期限定本地可完整解码文件，不另取在线播放地址，不用试听、直播、受限片段补全整曲。优先级为播放与即将发生的混音、当前屏幕、后台预热。AutoMix 占用设备、GPU 丢失或持续掉帧时暂停补算，模型缺失明确提示。壁纸与主窗共享已完成的结果。
- Folium 2.5 的 `getBeats`、`getDrums`、`getVocalEnvelope` 面向主上下文，只读取已存特征，公开人声数据降至 10 Hz。轻音的[模组入口](../../src/folia/stage.jsx#L22-L69)使用 `export` 上下文。若以后适配模组，只发当前歌曲的受限快照，避免开放按任意曲目查询、启动分离或读取 PCM 的接口。

### 分轨调音台与笔顺分别评估

**分轨调音台。** 上游对正在播放的歌曲分段预读，向 [AudioWorklet](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/stemMixer/stemMixer.worklet.ts) 提供原曲与鼓、贝斯、人声，剩余声部由差值计算。支持伴奏和人声独听。上游[可用性判断](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/stemMixer/stemMixerAvailability.ts)要求 WebGPU 可用且足够快，并排除 AutoMix、HiFi 和外部播放。轻音已有的 [HTDemucs Worker](../../src/renderer/src/audio/htdemucs/worker.ts) 与 [stemProcessor](../../src/renderer/src/audio/stemProcessor.js) 服务于过渡滤波。要做持续调音，还需分块解码、重叠相加、时间对齐、缓冲水位和旁路。建议先在本地普通输出做试听原型。拖动后清空旧缓冲，欠载时短淡回原曲。暂停、切换设备、切歌都释放资源。导出分轨或保存伴奏不在此方案内。

**字体笔顺。** 上游 [StrokesJob](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/analysis/strokesWgsl/strokesJob.ts#L7-L36) 每批最多 8 字、每字 256 × 256 网格，按[模型、格式、字体和字重](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/src/services/fontStrokes/fontStrokesKey.ts#L4-L8)缓存。[轻音构建](../../third-party/folia/build-renderer.mjs#L83-L89)目前使用字体骨架回退。上游[随包说明](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/build/strokesModels.LICENSE.md)将两份笔顺权重的额外分发许可限定在 Folia。[模型作者页面](https://huggingface.co/lantudou/bihua)标注 [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/)。**本方案暂不把权重加入轻音安装包或下载目录。** 若另获适用授权或选用许可明确的替代模型，再核验输出、字体变更失效、缓存上限和失去 WebGPU 后的回退。

## 数据与交互

### 连接与费用

当前连接入口位于「调整分词」和「生成歌曲主题」弹层，沿用[共享设置控件](../../src/renderer/src/ui/)和[交互规范](../architecture/interaction.md)。面板显示协议、服务地址、模型、密钥状态、模型发现、连接测试、取消、每日额度和当前任务的自动授权。手工断词、粘贴 JSON 和封面取色始终可用。设置页只保存非敏感选项，两个弹层读取同一主进程会话状态。

- 选择协议后可发现模型，模型列表不可用时允许手填。测试发送固定短句，事先提示可能计费。分别显示耗时、是否完成认证、是否返回有效正文，以及当前配置是否已验证。切换站点、协议或模型后使旧测试结果失效。列模型失败不阻止已有模型测试。
- 首次运行明确展示接收方、用途、原词行数、截取范围和本次请求上限。分词仅发送所选原文。主题按完整行和字素截取，建议至多 2,000 个 UTF-16 代码单元。纯音乐单独确认是否发送曲名。没有合适内容则只用封面。默认排除账号、路径、播放链接、图片、音频、历史、译文、注音、笔记和其他来源凭据。
- 自动任务分别授权，显示用量计数和停用入口。建议首版每次只跑 1 个文本任务，每批同时限制 100 行和 16 KiB 原词，单次最多 4 批，超出时允许手动缩小范围。自动模式每曲每任务每会话最多一次，每日请求上限由用户设置，未设置时不启用。按实际发送次数计，模型未返回用量时显示“未知”，不估算金额。
- 建议模型发现与连接测试总时限各 30 秒，生成每批 90 秒，生成响应最多 1 MiB，取消时中止读流。连接异常、认证失败、限流、推理耗尽、空正文、格式错误分开提示。仅对明确拒绝可选参数的 400/422 允许一次受预算限制的降级。401/403、429、超时和可能已计费的空响应不自动重发。失败保留当前外观、原词和手动草稿。
- 执行中显示进度和取消，部分成功显示可采用行数。Esc 关闭后焦点回到触发控件，键盘能选行及调整切点。窄窗使用单列、明暗预览切换。中英文、100% 至 200% 缩放、减少动效、失焦和快速反向操作均纳入验收。

### 隔离和保留

[Electron 的 IPC 建议](https://www.electronjs.org/docs/latest/tutorial/security)与 [safeStorage 平台说明](https://www.electronjs.org/docs/latest/api/safe-storage)是实现依据。以下为轻音建议策略，保留现有[舞台网络限制](../../src/main/playback/media.ts#L177-L192)。

| 数据 | 存放与时间 | 删除、变更和导出 |
| --- | --- | --- |
| 密钥 | 独立主进程凭据库。参照[音源会话](../../src/main/integrations/sourceSessions.ts)，加密不可用或 Linux 为 `basic_text`、`unknown` 时仅当前进程有效 | 单独清除，退出时销毁临时值。不得进入 Prefs、日志、崩溃摘要、备份或同步 |
| 连接配置 | 只存非敏感选项，凭据绑定配置 ID、协议和已确认的目标地址 | 换目标重新确认，旧密钥不能转发。删除连接同时作废票据与自动授权。设置导入不启用外发 |
| 请求、回复、未保存草稿 | 内存临时持有，任务结束释放原始响应，草稿在取消、切歌、关闭或超时后释放 | 无跨窗口广播和自动导出。日志只记录任务分类、耗时、计数和归一错误码 |
| 已确认词界与主题 | 独立版本化词界记录与现有主题库，保留至用户移除 | 「重置本曲分词」和批量清理要与普通缓存分开。主题可解除绑定、归档、永久删除。首版不自动同步词界 |
| 节拍与其他派生特征 | 首版只使用内存。后续如需落盘，建议独立限额、按最近使用淘汰，只存分析结果 | 提供「清理音频分析」。清特征不删模型，移除模型不删用户编辑。私密播放不读写跨会话记录 |

[上游密钥实现](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/electron/aiCredentialStore.cjs#L4-L25)提供目标绑定思路，但存在无可用密钥库时保留明文的兼容策略。[分词异常分支](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/electron/main.cjs#L8440-L8453)也可能记录模型原文。轻音不沿用这两处行为。服务地址仅从受控设置进入，预设锁定 HTTPS 目标，拒绝重定向、嵌入认证信息和非预期地址。自定义本机服务建议单列为显式回环配置，禁止复用云端密钥和系统代理。绝不携带音源 Cookie。

[私密状态](../../src/shared/playHistory.ts)或 `privateTrack` 生效时禁止远端任务，清掉已排队内容。账号相关曲目标识应按平台和账号作用域隔离。模型输出只按业务白名单解析，不交给脚本、命令、HTML 或资源下载器执行。保留[显示偏好白名单](../../src/main/preferences/displayTransfer.ts)。社区模组[花笺](../../third-party/folia/mods/community/huajian/client.mjs)另有 AI 导演代码，轻音明确禁用了密钥、AI 和预取。保持禁用。以后如需类似效果，可以由宿主只传校验过的情绪枚举与段落索引。

## 实施与验收

| 批次 | 可独立提交的内容 | 放行条件与回退 |
| --- | --- | --- |
| 1A · 离线分词 | 词界契约、校验器、手工编辑、单曲重置、商籁与凝彩预览 | 离线成功，非法切点被拒绝，逐字数据逐字段相同。停用后完全走现有排版 |
| 1B · 离线主题 | 双稿校验、可读性反馈、仅绑定本曲、取消恢复 | 预览不写盘，绑定失败不改全局，重新启动后保持，旧设置可读 |
| 2 · 手动模型服务（已完成） | 内存 Key、连接测试、三种协议、手动分词及主题草稿 | 本地 mock 服务覆盖请求边界、认证头、响应解析和保存回读。真实模型仍需按服务商另测 |
| 3 · 扩展连接与自动任务（已完成文本部分） | 原生协议、模型发现、自动开关、用量、独立取消、已批准主题复用 | 关闭自动任务后不产生新请求。Anthropic 模型目录由服务方提供时允许手填 |
| 4 · 音乐驱动画面（已完成首轮） | 复用当前 AutoMix 已缓存拍点，舞台按媒体时间提供轻量节拍脉冲 | 无 AutoMix 分析时维持原频谱行为，不触发二次推理。鼓点分类、人声包络和后台补算另行评估 |
| 单独评估 | 双主题无损同步、模组只读分析、实时调音台、笔顺模型 | 分别通过数据兼容、权限、设备负载和授权审查后再决定，不与首版捆绑 |

### 关键回归场景

| 场景 | 可观察结果 |
| --- | --- |
| 空歌词、纯音乐、只有译文、不同步占位、只有署名 | 不静默发送占位内容。纯音乐可选曲名或本地配色 |
| 原生逐字、行级、合唱同毫秒、重复副歌、换词源、简繁切换 | 原始字时、声部、译文、偏移与导出不变。失配行恢复默认，不串曲、不串行 |
| 组合音标、表情连字、斜杠、连续空格、混合书写方向 | 词界只在完整字素之间，拼接精确还原原文，错误定位到行 |
| 101 行、缺行、第二批超时、全部拒绝、模型夹带 URL 或脚本 | 分批进度准确，部分成功可选用，全失败不保存，不发生额外网络访问 |
| A → B → A、手工覆盖、同曲重试、多窗口同时打开、临时进入私密模式 | 单一任务拥有者，过期回包零次应用，自动重复请求为零，敏感字段不进入日志和偏好 |
| 明暗主题、低对比度、绑定已满、删除绑定主题、归档往返 | 低对比提醒可见，手动选择不被淘汰，取消不变色，销毁后无悬挂绑定，单套导出局限明确 |
| 断网、密钥库缺失、凭据换站、403、429、响应超限、用户取消 | 错误可区分，不循环重试。无明文持久化，旧密钥不会发往新站点 |
| 仅缓存、缺模型、GPU 丢失、独占输出、拖动、倍速、切歌、壁纸并行 | 仅缓存时新推理次数为零。无旧节拍重放和时钟回跳。记录开关前后帧时间 P95、音频欠载、峰值内存和混音错过截止时间的次数 |
| 按服务商实测 | 分别记录协议、模型、日期、列模型、认证、普通文本、两项结构化任务、取消与限流结果。提交脱敏结果，不提交原始请求、密钥和歌词 |

## 复核记录

**上游。** 查询了 GitHub 主分支和发布标签，按固定提交检查任务注册、界面调用、Electron 处理器、模型清单、分析消费者与测试。内置 v0.8.4 压缩包 SHA-256 与[构建脚本](../../scripts/folia.mjs)一致。按文件内容比对，以下 11 项与 `a5e21ea` 对应 Git 对象一致，这个结果只覆盖所列文件。

- `shared/ai/` 下的 `aiTasks.mjs`、`providerRegistry.mjs`、`attemptRunner.mjs`，以及 `shared/lyricSegmentationPrompt.mjs` 和 `electron/aiTextClient.cjs`。
- `src/services/` 下的 `aiText.ts`、`lyricSegmentationAi.ts`，`src/hooks/` 下的 `useThemeController.ts`、`useAutoLyricSegmentation.ts`，`src/utils/lyrics/` 下的 `wordSegmentation.ts`、`lyricSegmentationRecord.ts`。

**离线解析抽样。** 使用 Node.js 26 的权限模式，从仓库快照单独加载 [parseSegmentationResponse](https://github.com/chthollyphile/folia-major/blob/a5e21ea224109b714782c855e3498c132630b546/shared/lyricSegmentationPrompt.mjs#L273-L324)。输入是本次编写的测试字符串，未请求模型。

| 输入与返回 | 实际结果 |
| --- | --- |
| `夜色刚好` 分作 `夜色`、`刚好` | 通过，保留两段 |
| 原文 `AB  CD` 中间两个空格，模型只返回 `AB`、`CD` | 重对齐后拼接还原两个空格 |
| 两行相同原文，第二行把“刚”改成“正” | 第一行通过，第二行返回 `null` |
| 全部改字、两行只回一行、无效 JSON | 三个样例均抛错 |
| `👩‍💻` 拆为 `U+1F469` 与 `U+200D U+1F4BB` | **上游接受了两段**。字符串可还原仍可能切开一个字素，轻音需另行拒绝 |

**轻音基线。** Windows、Node.js 26.15.1、轻音 0.26.0 工作区。默认 Vitest 子进程启动遇到 `EPIPE`，改为单线程后同一组 9 个既有测试文件共 83 项通过。以下命令仅验证现有行为，未覆盖尚未实现的接口。

```powershell
npm test -- --pool=threads --maxWorkers=1 --no-file-parallelism tests/unit/folia.test.ts tests/unit/folia-clock.test.ts tests/unit/lyrics.test.ts tests/unit/lyric-vocals.test.ts tests/unit/player-choices.test.ts tests/unit/memory-sync.test.ts tests/unit/delete-theme.test.ts tests/unit/autoMix.test.ts tests/unit/autoMixTiming.test.ts
node scripts/check-docs.mjs
```

**本次实现验证。** `tests/unit/folia-ai-service.test.ts` 覆盖地址策略、Bearer 认证不进入请求体、限流错误、切换目标清除旧 Key、Gemini 与 Anthropic 响应归一、模型发现和 job ID 取消。`tests/e2e/folia-ai.mjs` 使用隔离资料目录、本地 mock HTTP 服务和临时 WAV/LRC，验证连接测试、远程分词草稿、远程主题草稿以及两次保存后的偏好回读。已通过 `npm run typecheck`、`npm run lint -- --quiet`、`npm run build`、`npm run test:folia-ai` 和 `node tests/e2e/folia-ai.mjs`。本次没有调用付费模型、发送用户歌词到真实服务、下载权重或测量设备性能。完整仓库测试仍受当前沙箱无法创建临时目录的既有环境错误影响，详见交付说明。
