# 运行架构与数据流

[文档中心](../README.md) · [源码地图](../project-layout.md)

本文沿界面、预加载、主进程和服务追踪数据。若问题只涉及操作反馈，先读[交互设计](interaction.md)。核对迁移范围时，用[Java 对照与实测](java-runtime.md)确认差异，[历史实现记录](runtime-history.md)保留当时的版本背景。

从一次双击播放追踪系统。列表提供曲目和队列上下文，主进程决定播放哪一项并准备媒体，主窗口解码和输出，其他窗口跟随同一条时钟。排查问题先定位哪一步没有发生。

```mermaid
flowchart TB
  UI["主窗口 · React"] -->|操作| Bridge["预加载桥"]
  Aux["迷你窗、桌面歌词、托盘菜单"] -->|操作| Bridge
  Bridge -->|命令与参数| Main["主进程 · 验证、队列、会话"]
  Main -->|快照与通知| Bridge
  Bridge -->|订阅| UI
  Bridge -->|订阅| Aux
  Main --> Store["曲库、设置、备份"]
  Main --> Service["扫描、来源、歌词、下载"]
  Service --> Files["本地文件 / 在线服务"]
  Main -->|登记媒体| Media["受控媒体协议"]
  UI --> Audio["媒体元素与 Web Audio"]
  Media --> Audio
  Audio --> Browser["浏览器输出"]
  Audio -->|可选 PCM| Endpoint["Windows 输出进程"]
  Audio -->|播放时钟| Bridge
  UI -->|MessageChannel| Folia["隔离的 Folia 舞台"]
```

## 状态由谁持有

| 对象 | 权威状态 | 避免的错误 |
| --- | --- | --- |
| 曲库、设置和备份 | [曲库管理](../../src/main/library/library.ts)统一保存版本化资料，同目录写入临时文件并保留备份 | 窗口直接改写资料文件，或把实时歌词、媒体内容、每帧时钟塞进设置 |
| 当前曲目、播放队列、输出和切换 | [播放会话](../../src/main/playback/session.ts)协调，[音源与质量](../../src/main/playback/renditions.ts)管理实际录音，[队列规则](../../src/core/queue.ts)计算行为 | 用曲目 ID 替代队列条目身份，导致重复曲目定位错误 |
| 实际播放位置与信号 | [主窗口音频图](../../src/renderer/src/audio/playbackEngine.ts)读取媒体位置，其他界面订阅状态 | 每个小窗另起解码器，或用墙上时间推断播放位置 |
| 页面筛选、滚动、弹层和选择 | [界面模块](../../src/renderer/src/features/)管理当前交互 | 迟到的旧查询写进新页面，焦点或批量操作跨页面泄漏 |
| 媒体文件和缓存 | [播放服务](../../src/main/playback/)与[下载任务](../../src/main/downloads/)管理文件和会话 | 把缓存路径、过期地址或未经确认的下载结果当作永久记录 |

[共享模型](../../src/shared/model.ts)维护状态和默认值。[命令类型](../../src/shared/command.ts)与[桥接契约](../../src/shared/bridge.ts)定义跨进程输入和返回值。[预加载层](../../src/preload/index.ts)只提供必要的调用和订阅。接收命令时主进程检查发送者、顶层页面和[参数](../../src/main/commands.ts)。新增设置同时检查默认值、旧数据转换、合法范围、显示说明与实际消费位置。

## 播放历史

[历史记录](../../src/core/playHistory.ts)由主进程持有。播放确认后创建明细，暂停或切换解码器不会增加次数。一次会话内，收听时间按有效时钟累加，完播进度按实际走过的媒体区间去重。重复练习会增加时长，覆盖范围保持不变。

曲库快照沿用旧版的 `history` 与 `listening`，同步写入 `historyLog`、无日期的 `historyLegacy` 和迁移的续听编号 `historyProgress`。首次读取旧资料时保留顺序与已有分时汇总。每条新明细只携带自己计入报告的增量，删除时可准确扣回对应时段。报告与明细共用一次快照替换，完整备份沿用原路径。明细默认长期保留，也可按本地日设置过期。大量明细会增加快照体积与保存成本。

[历史页](../../src/renderer/src/features/history/HistoryPage.tsx)通过受主窗口与参数校验的分页请求读取明细。普通状态广播只携带最近编号与修订号。追加时复用未变化的旧分页，重关联、删除和撤销会使缓存失效。筛选排序使用[派生视图](../../src/core/historyView.ts)，播放时钟不会触发逐帧重算。最近播放和继续收听使用曲目编号选择，时间轴使用单次播放编号。执行 `npm run test:history` 可在独立资料目录依次验证历史与听歌报告。

[分页读取](../../src/core/historyPages.ts)在主进程按页序列化，渲染端逐页建立日期、曲目、播放次数和片段索引。只发布同一修订的数据。冷启动可预览首批记录，完成前禁用批量操作。重新进入时先核对首页，再复用未失效的缓存。活动播放进度变化时保留日期索引和搜索文档。[搜索索引](../../src/core/historySearch.ts)用字段编号复用重复文本，工作线程按需转换拼音，结果映射回逐条播放编号。日期有序的普通时间轴按二分查找限制扫描范围，时钟倒退时回退到逐条判断。报告反查始终按计入时段匹配。[虚拟列表](../../src/core/historyLayout.ts)只保存行偏移和分组位置，滚动时分块更新可见区与预加载区。全选固定当前结果的编号，单条增删只记录与该集合的差异。

导出时由主进程确认目标路径。CSV 和 JSON 分块写入同目录临时文件，完成后再替换目标文件。取消保存不创建文件。

按历史生成报告时，渲染进程只传明细编号和可选的时段编号。主进程校验范围，从仍存在的记录读取计入时长，用临时统计对象计算结果。历史、报告与海报复用同一份统计口径。反查时按本地日期和六小时时段取交集，沿用报告的分段规则和当前署名。普通时间轴保留原始开始日与当时的署名。上一次打开的图表、筛选、滚动和焦点仅在当前窗口中保存。

## 听歌报告

[音频消息](../../src/main/ipc/audio.ts)验证主窗口和主框架，[播放会话](../../src/main/playback/session.ts)在播放器确认开始后绑定当前曲目。每次有效进度回调只更新这一首曲目的累计时间。暂停、定位和切歌会重置采样基线。没有推进、倒退或相隔超过 2.5 秒的时钟样本不参与累计。短暂的调度延迟可以在后续样本中补偿，长时间休眠不会变成收听时长。

[统计模块](../../src/core/listening.ts)按本地日历日及六小时时段归组，随曲库保存。日历将本地年月日编码为连续日序，计算相邻日期时不受夏令时影响。[时间范围模块](../../src/core/listeningRange.ts)计算本地日、周、月、季度、年、全部或自定义区间，并确定趋势图的分组边界。主进程在查询时生成区间内的每日总时长、星期分布、最长连续区间和榜单，逐曲分时数据留在主进程。

[报告页](../../src/renderer/src/features/annual/AnnualReport.tsx)在播放期间定期刷新。[曲目足迹](../../src/renderer/src/features/annual/ListeningInsights.tsx)复用同一份报告。主进程按区间预先计算每个日期所属的分段，遍历曲目时按段去重。首次记录读取该曲目所有保留时段的最小值。在榜单或趋势图选择明细时，历史页按实际计入报告的日期与署名筛选。[沉浸回顾](../../src/renderer/src/features/annual/AnnualStory.tsx)保留打开时的一份统计。章节进度由 CSS 动画驱动，切到后台时暂停，减少动效时手动切换。离场章节暂时保留以完成过渡，期间不接受键盘或指针输入。关闭对话框时移除可见性和动效偏好监听，焦点回到入口。

[扩展统计](../../src/core/listeningInsights.ts)复用报告查询的逐曲扫描，按日期去重，分别保留时长和天数前十、三组足迹的例曲和 28 个星期时段格。派生值不写入曲库。

- 从[播放历史](../../src/core/playHistory.ts)生成报告时，先限定明细和时段。计算足迹只比较选区内更早的记录。
- 从[星期分布](../../src/renderer/src/features/annual/WeekdayDistribution.tsx)打开明细时，保留原范围、选区、星期和时段。查代表曲时再限定曲目编号。
- 页面只接受最近一次请求的结果。返回时按曲目编号或格子恢复焦点。核对[统计边界](../planning/listening-insights.md#首版统计口径)和[验收记录](../reports/annual.md)时应使用相同的选区。

[报告对比与排行](../../src/renderer/src/features/annual/ReportPatterns.tsx)使用主进程返回的两期完整日、听歌日中位时长、曲目交并集、七日再现、跨月榜和代表曲。仅当用户展开[播放明细统计](../../src/renderer/src/features/annual/PlaybackBreakdown.tsx)时，`listening-report` 才携带 `details = true`。

[明细聚合](../../src/core/listeningDetails.ts)与历史时间轴共用分段规则，先按全部保留记录分段，再累计符合日期与选区的时长。完整报告逐曲逐时段核对覆盖，选区在生成临时汇总时同步聚合。

页面发现不一致时会[重读一次](../../src/renderer/src/features/annual/readReport.ts)。仍有差异则保留汇总并提供重试，详见 [P1 数据约定](../planning/listening-insights.md#p1-返回值与失败处理)。

[曲库分布](../../src/renderer/src/features/annual/LibraryBreakdown.tsx)和播放明细统计复用[展开控件与时长条](../../src/renderer/src/features/annual/ReportPanel.tsx)，数据来源各自独立。

- 曲库分布单独传入 `library = true`。查询时，[曲库聚合](../../src/core/listeningLibrary.ts)按曲目编号读取当前标签和收藏。明细过期后仍可使用汇总。
- 播放明细按不同事件键统计再次开播，只用完整计入的已结束音频计算覆盖和短听。手动听完状态不改变实测覆盖。详见 [P2 口径与兼容](../planning/listening-insights.md#p2-返回值与旧资料)。

[海报绘制](../../src/renderer/src/features/annual/annualArt.ts)使用本地画布。隐藏署名时只绘制替代指标。保存时直接编码预览画布，主进程检查发送者、PNG 文件头、尺寸与大小，再打开保存对话框。海报选项保留到关闭本次回顾。详见[统计口径与清理方式](../guides/annual.md)。

## 从来源到可播放媒体

1. **本地扫描**。[扫描器](../../src/services/workers/scan.ts)在工作线程遍历目录、去重并提取标签、时长和封面。主进程登记媒体身份。`light://media` 处理范围读取，错误的字节区间返回 416。定位失败时分别检查文件是否移动、范围响应和容器索引。
2. **在线浏览**。[来源清单](source-matrix.md)决定可见入口。[搜索](../../src/services/search/)与[推荐目录](../../src/services/catalogue/)分别组织请求。页面按来源、类型和原始标识识别实体。接近列表末端时追加下一批，保留来源自己的页码、偏移或游标。检查重复项时区分实体去重和队列中有意重复的条目。
3. **解析与选择**。[在线服务](../../src/services/online.ts)按来源请求媒体。[媒体适配](../../src/services/media/mediaSources.ts)与[匹配规则](../../src/core/match.ts)分别处理原站取流与其他候选。对比歌手、版本、时长等信息，保留原曲目的收藏与队列身份。下载单独解析。曲目目录质量、实际媒体和本地文件分别记录，详见[音质核验](../reports/quality-verification.md)。
4. **取流与解码**。直连媒体和 HLS 走不同路径。`light://hls` 使用会话内资源标识，本地清单的相对路径受所在目录约束。Chromium 无法解码时，兼容路径受平台和可用运行时影响。临时 PCM WAV 会占用磁盘。检查[平台支持](platforms.md)与[媒体能力](media-capabilities.md)。
5. **切换与恢复**。曲目变更后，迟到的歌词、定位和媒体结果必须按会话丢弃。自动衔接期间旧曲可以继续淡出。定位、手动切歌、预载失败和网络中断需要分别跑用例。详见[衔接与分段流](java-runtime.md#跨曲衔接)。

## 输出、歌词与视频

**声音**。音频图在输出前处理[均衡、音调与空间效果](../../src/renderer/src/audio/dsp.ts)。自动衔接时两路解码在效果前混合。[AutoMix 的执行路径](automix.md#lightmusic-的执行路径)说明如何从分析结果选择交接点、预读下一首并在可听中点推进队列。浏览器负责常规输出。Windows 的可选 WASAPI 路径在音量和淡变之后采集双声道 Float32，经会话和长度校验送往 [GStreamer 子进程](../../src/services/media/wasapi.ts)。设备枚举由[端点服务](../../src/services/media/endpoints.ts)提供。协商超时、子进程失败或管道积压时检查浏览器回退。端点协商结果只能说明软件链路这一段的格式。

**歌词与画面**。主窗口隐藏后仍保留媒体元素。普通歌词、独立桌面歌词和迷你窗围绕同一播放位置排版。频谱按可见性启停分析器。[Folia 组件](../../src/renderer/src/features/lyrics/Folia.tsx)把歌词、时钟与频谱经专用通道交给 `light://folia/index.html`。沙箱使用本地[舞台](../../src/folia/stage.jsx)与模组，独立限制资源来源和动态编译。渲染故障时先检查普通歌词和时钟，再核对舞台包与模组资源。

**视频与字幕**。排查 MV 时分开检查关联、画质取链、媒体播放、定位和关闭后的声音恢复。外部字幕的导入、时间轴、画面样式和导出存在不同保真边界。见[字幕指南](../guides/lyrics-subtitle-formats.md)与[回读结果](../parity/caption-compatibility.md)。

## 保存文件与更新

[下载管理](../../src/main/downloads/downloads.ts)在[入队前](../../src/main/downloads/downloadPreview.ts)重新核对预览时的录音、队列、目录和选项。[文件模块](../../src/main/downloads/downloadFiles.ts)为每个任务准备临时文件，检查完整性，再用同目录硬链接发布。文件系统不支持时使用排他复制，复制期间目标可能已可见。[随附歌词](../../src/main/downloads/downloadLyrics.ts)按最终文件名另存。移除记录默认保留文件，移入回收站前还会复核任务快照与实际文件。失败时保留记录供处理。用户操作见[下载指南](../guides/playback.md)。

[更新器](../../src/main/updater.ts)和[外部校验脚本](../../resources/update.cjs)核对平台、架构、版本、签名与摘要，同卷准备替换和回滚。测试更新时同时验证失败恢复和用户资料保留。[发布文档](../updating.md)说明了签名输入、清单位置与操作次序。

## 扩展时怎么验证

- 新音源按[模块指南](source-modules.md)添加声明和实现。先测模块移除，再测站内单源和聚合入口。真实播放与完整下载分别留证。
- 新界面状态按[交互检查表](interaction.md)覆盖窄窗、中英文、键盘、减少动画和迟到响应。大曲库要同时观察列表渲染与全量资料序列化开销。
- 新数据字段至少检查空库、旧版导入、保存重启、导出回读和失败回滚。选择具体脚本见[开发验证表](../development.md#按改动选择验证)。
