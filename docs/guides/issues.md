# 提交 Issue

[文档中心](../README.md) · [先按现象排障](troubleshooting.md) · [搜索已有反馈](https://github.com/AffectionParadise/LightMusic-Next/issues?q=is%3Aissue) · [English](#report-an-issue)

先用功能名和报错关键词搜索，包括已关闭的问题。相同版本、相同步骤的补充证据可以直接回复原帖。新版再次出现已修复的问题时，请开新帖，附原帖编号和最后正常的版本。互不相关的现象分开提交。

## 选择表单

在[新建 Issue](https://github.com/AffectionParadise/LightMusic-Next/issues/new/choose) 中，按第一处异常选表单。下面的标题和数据均为演示，描述的是假设场景。

| 入口 | 标题示例 | 最有用的线索 |
| --- | --- | --- |
| [软件故障](https://github.com/AffectionParadise/LightMusic-Next/issues/new?template=01-bug.yml) | `[故障] 设置中关闭音效窗口后，原设置页也被关闭` | 版本、系统、步骤、实际与预期结果 |
| [音源与下载](https://github.com/AffectionParadise/LightMusic-Next/issues/new?template=02-source.yml) | `[音源] 酷狗专辑下载暂停后继续，进度从零开始` | 音源、失败环节、公开条目、音质、报错与发生时间 |
| [歌词、字幕与动效](https://github.com/AffectionParadise/LightMusic-Next/issues/new?template=03-lyrics.yml) | `[歌词与动效] 本地 ASS 字幕拖动后晚约 500 毫秒` | 来源、格式或样式、时间点、偏移方向 |
| [功能建议](https://github.com/AffectionParadise/LightMusic-Next/issues/new?template=04-feature.yml) | `[建议] 下载管理支持只重试选中的失败任务` | 使用场景、当前困难、怎样算完成 |
| [使用求助](https://github.com/AffectionParadise/LightMusic-Next/issues/new?template=05-question.yml) | `[求助] 如何只调整桌面歌词的时间偏移` | 想完成的操作、卡住的位置、已经试过的办法 |
| [文档纠错](https://github.com/AffectionParadise/LightMusic-Next/issues/new?template=06-docs.yml) | `[文档] 使用手册中的诊断摘要入口已改名` | 页面、小节、原文与实际界面的差异 |

保留表单预填的方括号前缀，后面写清**操作对象、触发条件、可观察到的结果**。仅特定系统受影响时，把系统名写进标题。功能建议写希望完成的操作，求助直接写问题。

## 一份可复现的报告

> **[故障] 设置中关闭音效窗口后，原设置页也被关闭**
>
> **版本与环境**　轻音 0.26.0，安装包，Windows 11 24H2 x64。
>
> **复现步骤**
> 1. 打开设置，进入音频输出页，滚动到「音效与均衡器」。
> 2. 点击「音效与均衡器」，再按一次 Esc。
>
> **实际结果**　音效和设置一起消失，回到曲库。重复三次都能复现。
>
> **预期结果**　只关闭音效，保留设置页原来的滚动位置，焦点回到「音效与均衡器」。

版本见「设置 → 关于」。若无法启动，写安装包文件名或源码提交号。无法稳定复现时，提供最后几步、频率和大致时间即可。遇到可能损坏文件的操作，请先停止，保留原件。

- **播放或声音异常**　补充输出模式、设备和采样率。若只有某个音源失败，选「音源与下载」，写明同一录音在其他来源的表现。
- **下载异常**　区分获取地址、传输、续传、写标签与写歌词。若发生换源，说明原音源和任务详情里的实际音源。
- **歌词或画面异常**　例如声音在 `00:12.000` 开始，高亮在 `00:12.500` 开始，说明高亮晚了 500 毫秒。动效卡顿可补充切换前后的样式名、显卡与缩放比例。

## 提交前检查隐私

Issue 和附件会公开显示。日志、截图、对照测试均可选。需要环境信息时，可用「设置 → 开发者 → 复制诊断摘要」，先粘贴到文本编辑器核对。只保留与故障有关的几行，遮盖个人路径、账号、设备标识、Cookie、令牌、二维码、签名链接和私有地址。

请勿上传整份曲库、配置目录、网络抓包、私有脚本或受保护的媒体。歌词可用「甲、乙」替换原文，保留能重现现象的时间标记。安全漏洞请先向维护者确认私密接收方式，勿在公开反馈中披露细节。

## Report an issue

[Search existing reports](https://github.com/AffectionParadise/LightMusic-Next/issues?q=is%3Aissue) including closed issues, then [choose a form](https://github.com/AffectionParadise/LightMusic-Next/issues/new/choose). English is welcome. Keep the suggested title prefix and describe one observable problem per issue.

For bugs, include the version from **Settings → About**, OS and architecture, steps, actual result and expected result. For online content, identify the provider, a public example and the first failing stage. For timing problems, give the timestamp and how early or late the result appears. For requests, explain the task and what a successful result would look like.

Attachments are optional and public. Review **Settings → Developer → Copy diagnostics** before posting. Remove credentials, signed links, private scripts, personal paths and identifying details. Keep vulnerability details out of public issues.
