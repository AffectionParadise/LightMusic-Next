# Folium Compound 歌词舞台移植与逐项测试

在底栏打开 **歌词选项 → 歌词样式**，按中英文名称查找舞台。要查看当前版本提供的效果和可调参数，请从[歌词样式一览](../../third-party/folia/README.md#歌词样式一览)进入。市场条目可能是调节工具、预览或独立模组，是否随应用提供以当前版本的[模组目录](../../third-party/folia/README.md#模组目录)为准。

## 市场接入核对

按[歌词动画分类](https://folium-compound.cielaniska.top/?c=visualizer)的[在线目录](https://folium-compound.cielaniska.top/catalog.json)核对 [2026-12-27 快照 6002aeb0](https://github.com/chthollyphile/folium-compound/tree/6002aeb01c0a5693614f999d9eb35a2aa62351de)。102 个市场 ID 中，96 项使用上游组件，3 项沿用轻音宿主实现适配，3 项按公开说明独立实现。全部可在轻音找到相应功能。独立实现的版本指参考版本，不能与原包互换配置。轻音原有的「流动排版」和「动感海报」另行保留。

### 本轮新增的 7 项

| 市场条目 | 轻音入口及实现 | Windows x64 隔离回归 |
| --- | --- | --- |
| K3Panel 商籁深度精调 | 歌词选项 → 歌词样式 → 商籁参数。沿用原模组，映射 11 个倍率到 Folia 0.8.6 调节接口 | 修改相机幅度、仅保存、重启读取，默认值为 1 |
| 流动字幕 · 简单配置版 | 歌词样式。轻音独立绘制，一镜到底或跟随唱词，自动选择构图、海报和进场 | 定位到不同歌词行，画面变化，参数保存后仍可读取 |
| 流动字幕 · 完全自定义 | 歌词样式。轻音独立绘制，可指定构图、海报、进场和译文样式 | 独立加载、播放和回跳，单独保存参数 |
| 随机池＋ | 歌词样式 → 样式切换。共用随机范围，一轮内每种样式一次，尽可能避开最近三首 | 连续四首遍历四种样式，跨轮和单候选另有单测 |
| BPM 歌词样式导演 | 同一入口选择 BPM 导演。沿用现有标签、测量及整曲分析，支持手动校正和区间编辑 | 拆分、合并、跨区间切歌、校正和重启恢复 |
| 智能歌词样式切换 | 同一入口。按 Huaq520 公开说明独立实现每曲随机、固定随机和单曲固定 | 点击固定与取消，切走再切回、重启读取本地记忆 |
| 超采样与多重采样抗锯齿 | 设置 → 动画与性能。仅在隔离歌词舞台中挂载 SSAA 与 MSAA，均默认关闭 | 独立与组合开关，检查实际画布倍率、WebGL 属性与播放会话 |

[七项来源及参考版本](../../third-party/folia/mods/extensions/sources.json) · [署名与许可](../../third-party/folia/mods/MARKET-NOTICE.md) · [独立排版实现](../../src/folia/motion/motionStage.mjs)。原版「流动字幕」由 Il-Kikkinu 创作，NaLuna 移植到 Folia。[原许可](../../third-party/folia/mods/extensions/lyrics-motion-custom/UPSTREAM-LICENSE.txt)限定 Folia 且禁止重新上传。轻音两款样式沿用自身分词、时钟和画布，提供 38 种排版组合、15 种海报变化和 22 种进场。没有引入原客户端或素材，画面和参数不保证逐项相同。

### 六项扩展复核与使用

对照[市场目录](https://folium-compound.cielaniska.top/catalog.json)中这六个包的公开说明、参数和预览，复核了三个独立实现和三个宿主适配。下表记录轻音的实际入口和行为。版本号是对照版本。未运行原客户端进行逐帧比对，不保证与原版像素一致或配置互通。独立实现未引入两款流动字幕的原客户端和美术资源。

| 条目 | 入口及补齐内容 | 可重复的检查 |
| --- | --- | --- |
| 流动字幕 · 简单配置版 1.5.3 | 歌词样式 → 样式参数。默认一镜到底，自动组合构图和进场。可切到跟随唱词，调整镜头、鼓点、译文、发光和主题色 | 前句留影默认 25%、1 秒，时长含退场。将时长或不透明度调至零即可关闭。跟随模式只迁移一个匹配词，默认概率 30% |
| 流动字幕 · 完全自定义 1.5.3 | 同一入口。增加独立轮换勾选、预览、字体、颜色、英文大写、位置、安全区、镜头和共词匹配范围 | 先选择「自定义」。单独预览进场使用基线构图，海报使用自身动效。预览切回「无」后恢复原勾选。英文打字跳过纯中文行 |
| 智能歌词样式切换 1.2.1 | 歌词样式 → 样式切换。样式列表的「随机」、播放页固定按钮及设置使用同一曲目标识 | 固定后切歌再返回，优先使用固定样式。取消固定后，固定随机会在范围内复用上次选择。打开参数预览不会触发新一轮抽取 |
| 随机池＋ 1.1.2 | 同一面板可选全部、仅内建、仅模组或清空范围。命令面板可启停或重抽 | 每轮不重复，尽量避开最近三首。混合范围每第四次优先选本轮剩余模组。清空后停止抽取，「全部参与」恢复 |
| BPM 歌词样式导演 1.0.0 | 选择「BPM 导演」。可拆分、合并、删除或补回空缺区间，校正半速或倍速、重新检测及立即应用 | 显示来源和检测置信度。空缺区间保持当前样式。手动切换默认接管本曲，停用时可恢复原样式。迟到的检测结果不得覆盖新曲 |
| 超采样与多重采样抗锯齿 1.1.9 | 设置 → 动画与性能。除 SSAA、MSAA 外，可调整图像平滑、导出时暂停超采样和自动重载 | 两种抗锯齿默认关闭。关闭自动重载后点「重新应用采样」或切换舞台，再用「诊断当前舞台」检查实际结果。导出结束恢复原设置，播放会话保持不变 |

**检测与数据。** 普通歌词和视频不参与自动切换。单曲固定优先。BPM 导演依次使用手动校正、标签、已有分析和缓存。缺少结果时默认允许本地检测，使用 [LingShiQwQ 的 MIT 估算器](../../third-party/folia/mods/extensions/bpm-style-director/estimator.mjs)。默认分析 60 秒，文件上限 96 MiB，置信度低于 45% 或未知时默认保持当前样式。分析时长限制的是参与计算的片段，解码前仍可能读取整个文件。线上音频额外读取默认关闭，单独开启后可能产生额外流量，仍受播放资格和当前会话约束。私密播放不启动该检测。

切换策略、区间及单曲记录保存在 `foliaDisplay.director`。固定、固定随机记忆和校正各保留最近 2000 条，检测缓存最多 500 条，按曲目标识更新。私密播放不新增自动记忆。关闭自动切换不删除记录。「清除随机记忆」及「清除检测记忆」分别清空抽取和检测结果，固定及校正可在当前歌曲上单独取消。导出 Folia 上游主题不含这些本地映射。旧配置沿用原来的切换策略。

**复现与证据。** Windows x64 独立检出使用临时资料、本地合成音频和测试歌词。先运行 `npm run build`，再依次运行下列脚本，避免并发占用构建目录。

- [逐项画面检查](../../tests/e2e/folium-motion.mjs)用 `node tests/e2e/folium-motion.mjs` 启动。通过实际参数入口传入每个选项，暂停并定位至 6 秒核对构图，定位至 3.22 秒核对海报和进场中间帧。各组检查非空、组内差异、稳定帧裁切、回跳重绘和进场归位。默认在 `.scratch/runs/folium-motion/` 生成三张带名称的对照图和 `frames.json`。画面摘要用于发现重复，需要人工核对字距、遮挡和边框。
- 首轮六词样本暴露了堆叠末行缺字、拱形跨行相撞、画框下边消失，以及推近和印章中途叠字。修复后按旋转后的文字范围留出行距，整组变换，镜头移动为外框和字缘保留空间。复查覆盖 38 种构图、15 种海报、22 种进场，以及简单版两种、自定义版六种镜头。名称和顺序见[参数登记表](../../src/folia/motion/motionSettings.mjs)。
- [扩展交互](../../tests/e2e/folium-extensions.mjs)用 `node tests/e2e/folium-extensions.mjs` 检查固定、抽取、区间、合成节拍、缓存、采样和重启。[单测](../../tests/unit/folium-parity.test.ts)另覆盖空选择、低置信度、旧会话、隐私、配置校验及导出恢复。图形能力以本机实际返回为准。此组使用本地样本。联网实测见下节。未在其他操作系统和发行安装包复测。

**与主分支的兼容性。** [样式面板回归](../../tests/e2e/folia-layout.mjs)运行 `node tests/e2e/folia-layout.mjs`。样式切换和随机范围互斥展开，回车可中断收起动画并保留触发焦点。覆盖中英文、长标题、深浅色、强制颜色、减少动效，以及 690 × 490 至 2560 × 1440 的窗口和 100% 至 200% 的应用缩放。本机设备倍率 125%，最窄实测 CSS 视口约 346 × 246。窗口和缩放由 Electron 设置，未跨物理屏幕验证。另用 `node tests/e2e/folia-presentation.mjs` 复查随机范围、重启和影厅选项，用 `node tests/e2e/folia-cinema.mjs` 复查投影、退出及降级。

复测已升级舞台时，「纸页快闪」有一次播放器时钟已更新但两张截图相同。现在 [市场回归](../../tests/e2e/folium-market.mjs) 同时检查子舞台行号、绘制帧和截图差异，保留原有时钟范围及像素门槛。可用 `node tests/e2e/folium-market.mjs --shots lizi-628-paperflash` 单独复查，用 `node tests/e2e/folium-market.mjs --updated` 验证整组。

### 真实在线音频与切歌

2026-12-27 在 Windows x64 上用独立资料和静音 Electron 联网复查。先构建，再运行 [联网回归](../../tests/live/folium-online.mjs) `node tests/live/folium-online.mjs`。也可以追加来源缩写、节拍器用例名或 `QUEUE` 单独复查，例如 `node tests/live/folium-online.mjs ME NC-120 QUEUE`。脚本会播放原站音频并产生分析流量，不使用个人账号、替代音源或下载任务。无需调整系统音量。

| 实测入口 | 观察结果与范围 |
| --- | --- |
| 酷我、网易云、酷狗、QQ 音乐、咪咕、喜马拉雅、千千音乐、5sing、汽水音乐、李志 | 使用[校准信号、环境声和口播](../../tests/helpers/native-samples.mjs)。核对来源和条目标识、真实波形、播放进度、暂停和恢复。5sing 的目录未给时长，使用解码后获得的时长 |
| 猫耳 | 猫叫音效使用原站播放器，核对原站开始播放事件、连续进度和拖动后续播。未取得音频字节，导演显示无可用音频，按配置选用备用样式。未将原站进度当作本地解码或 BPM 证据 |
| 网易云、酷狗、酷我、QQ 音乐的 120 BPM 节拍器 | 分别约 120、119.9、120、120 BPM，命中 118 至 123 的左闭右开区间。酷我第一条候选没有完整媒体，另选同站可播放的公开节拍器。环境声没有节拍真值，不能用这些样本推断一般音乐的识别准确率 |
| 三轮随机池＋和单曲记忆 | 11 个音频来源与一条节拍器组成 12 项队列。四个样式每轮各抽到一次。重启恢复策略、范围和当前样式，新进程重新建池。中断检测后切到原站播放器，再切回节拍器。重启命中缓存，手动接管、回切和单曲记忆均按当前曲目生效 |
| 视频与目录边界 | 哔哩哔哩、好看视频、发姐的样本只验证视频帧和音频波形，以及视频不触发歌词舞台和检测。豆瓣和堆糖只验证目录。未将这些结果计作独立音频测试 |
| 外部限制 | HiFiTi 返回维护状态，咕咕音乐未找到可核验的非音乐录音，音悦台的样本出现来源证书校验失败或媒体地址已失效。三者在报告中单列为 `blocked`，不计播放通过。音悦台失败后原队列、播放会话和样式保持不变 |

流动字幕用随音频时长生成的四行测试 LRC。通过真实进度条前拖、回拖和继续播放，核对播放器时钟、两版舞台时钟、实际绘制的目标行及非空画面。重启后核对曲目、位置、暂停状态、固定、校正与记忆。复测「色条揭幕」时，两次定位至 3.22 秒的缩放曾不同。暂停后清空播放器残留频谱，先更新能量再发布歌词时间。保留工作室的独立预览频谱。回归同时检查播放时有信号、暂停时无残留及同一时刻的像素摘要一致。手工导入测试文本不覆盖在线取词。除了文件选择器，测试没有替换音频、解码或网络响应。

同曲更换解码器时，已完成的检测和手动选择跟随新会话，尚未完成的任务换用新编号。原站播放器不发起额外音频读取。读取前等待账号恢复检查，缓存返回和网络重试前复核当前任务。仅在允许连接重试时，响应头到达前的临时网络错误可重试一次。咪咕白噪音的普通请求曾返回不完整媒体。分析改用与播放器相同的 `bytes=0-`，只接受覆盖整个文件的分段响应。未授权联网分析且无缓存时使用备用策略。没有稳定节拍、置信度不足、读取或分析失败分开显示。[协议单测](../../tests/unit/folium-tempo-media.test.ts)用隔离的错误响应验证身份恢复、无授权、切歌和重试边界。检测仅在测试资料中显式允许额外联网，应用默认值保持不变。

### 升级的 28 项

原有 21 个 LIZI 的场景字节未变，更新入口和清单。7 个社区舞台更新显示客户端及其所需引擎。这次更新仅纳入文字 PV 播放功能。后续单独接入了[沙箱编辑台和本机导出](folia-086-background.md#文字-pv-完整编辑器)，仍不运行上游主进程代码。原包摘要见 [LIZI 更新清单](../../third-party/folia/mods/lizi-sources.json)和[社区清单](../../third-party/folia/mods/community/sources.json)。LIZI 原场景和「失真频道」美术资源的分发范围仍待确认。

Windows x64 使用合成音频逐项核对舞台 ID、实际渲染、向前定位和回跳、画面像素变化、运行错误与离线请求。首轮 CSS 立方体读取空的逐字颜色占位时出错。修复后，有时间的字使用实际时间，其余字按原场景的句内比例计算。第二轮 28 项全部通过。

<details>
<summary>查看升级前后版本，表内 28 项均已复测通过</summary>

| 舞台与 ID | 升级前 | 升级后 |
| --- | --- | --- |
| LIZI 001 粒子歌词<br>`lizi-001-particles` | 1.0.0 | 1.0.1 |
| LIZI 002 星际歌词<br>`lizi-002-starfield` | 1.0.0 | 1.0.1 |
| LIZI 010 余烬<br>`lizi-010-embers` | 1.0.1 | 1.0.2 |
| LIZI 031 CSS 立方体<br>`lizi-031-cube` | 1.0.0 | 1.0.1 |
| LIZI 067 电蚀刻痕<br>`lizi-067-etch` | 1.0.1 | 1.0.2 |
| LIZI 083 霜花结晶<br>`lizi-083-frost` | 1.0.1 | 1.0.2 |
| LIZI 099 生物荧光<br>`lizi-099-bioluma` | 1.0.1 | 1.0.2 |
| LIZI 510 积木字墙<br>`lizi-510-blockwall` | 1.0.1 | 1.0.2 |
| LIZI 542 雷暴云砧<br>`lizi-542-thunderhead` | 1.0.0 | 1.0.1 |
| LIZI 552 烟雨江南<br>`lizi-552-rainpavilion` | 1.0.0 | 1.0.1 |
| LIZI 559 落日公路<br>`lizi-559-highway` | 1.0.0 | 1.0.2 |
| LIZI 561 波普网点<br>`lizi-561-popart` | 1.0.0 | 1.0.1 |
| LIZI 563 体素街机<br>`lizi-563-arcade` | 1.0.0 | 1.0.2 |
| LIZI 582 隧道远光<br>`lizi-582-tunnel` | 1.0.0 | 1.0.1 |
| LIZI 604 黑色电影<br>`lizi-604-noir` | 1.0.0 | 1.0.1 |
| LIZI 614 非欧传送门<br>`lizi-614-portal` | 1.0.0 | 1.0.1 |
| LIZI 617 水底教室<br>`lizi-617-underwater` | 1.0.0 | 1.0.1 |
| LIZI 621 末日高架<br>`lizi-621-overpass` | 1.0.0 | 1.0.1 |
| LIZI 628 纸页快闪<br>`lizi-628-paperflash` | 1.2.1 | 1.2.2 |
| LIZI 629 运动路径<br>`lizi-629-motionpath` | 1.0.1 | 1.0.2 |
| LIZI 631 星轨跟拍<br>`lizi-631-startrack` | 1.0.1 | 1.0.2 |
| 字潮 Word Tide<br>`zichao` | 1.5.0 | 1.5.1 |
| 巨幕歌词动画<br>`cinerama` | 1.0.0 | 1.0.1 |
| 房间<br>`room` | 1.0.0 | 1.0.1 |
| 文字PV<br>`visualizer-kinetic` | 1.1.10 | 1.1.12 |
| 文闪<br>`wenflash` | 2.0.1 | 2.0.3 |
| 活字印刷<br>`letterpress` | 1.1.8 | 1.1.9 |
| 跳一跳歌词特效<br>`visualizer-jump` | 1.2.0 | 1.3.0 |

</details>

### 复核方法

在仓库根目录运行 [`node scripts/audit-folium-market.mjs`](../../scripts/audit-folium-market.mjs)。默认只读取公开目录，可在命令后传入已保存的 `catalog.json` 路径离线复查。脚本报告缺项、版本差异、同版本的摘要差异和仅在本机注册的模组。

本次对 35 个下载包逐一校验大小和 SHA-256。市场 102 项中，100 项有同口径的来源摘要，52Hz 与 IronTime 只比对 ID 和版本。脚本将宿主适配和独立实现单列，摘要指向参考包。它不能证明分发授权。

## 上一批合入的舞台

在原有 14 项新增样式之外，合入 43 个 LIZI 场景和「失真频道」。在底栏的 **歌词选项 → 歌词样式** 中按名称选择。原有 21 个 LIZI 场景沿用各自的入口，新场景共用桥接代码。

[市场清单](../../third-party/folia/mods/market.json)用 `distribution: unconfirmed` 标记这 44 项。许可范围分别指桥接代码和引擎代码。LIZI 原场景及「失真频道」模型、贴图随轻音分发的授权仍待确认。[随包说明](../../third-party/folia/mods/MARKET-NOTICE.md)保留署名、许可与素材出处。本次合入保留原有声明，补充授权仍未确认。下文保留原核查记录。

2026-12-27 在 Windows x64 的原独立复核分支中运行 [Electron 舞台回归](../../tests/e2e/folium-market.mjs)，市场清单 58 项全部通过。逐项核对实际舞台 ID、播放时钟与从 24 秒回跳到 4 秒前后的重绘。新增 44 项的差异像素数为 208 至 15,267，统计口径同下文。另核对 43 个场景共用新版桥接，原有 21 个场景仍走原加载路径。测试覆盖本机合成样本，不代表取得了分发授权。

## 随包社区舞台核对

对 `5ca6d336` 的干净源码快照逐项检查，[社区来源清单](../../third-party/folia/mods/community/sources.json)列出的 **16 个模组全部通过文件核对**。这一组只统计该清单内的项目。独立打包的 52Hz、IronTime 和 [LIZI](../../third-party/folia/README.md#lizi) 分开登记。

| 检查项 | 结果与复查方法 |
| --- | --- |
| 标识和版本 | 16 项的目录名、清单键和 `mod.json` 的 ID 一致，版本与清单相同。 |
| 入口和许可 | 16 项的客户端入口和随包许可文件均存在且非空。实际注册规则见[加载器](../../third-party/folia/visualizers.mjs)。 |
| 来源和摘要 | 16 项均有 HTTPS 来源和 64 位十六进制摘要。仅核对字段格式，未重新下载和比对上游压缩包。 |

### 为何搜索舞台名可能找不到对应目录

界面显示名、模组目录和舞台 ID 可以不同。比如「巨幕」的目录是 [cinerama](../../third-party/folia/mods/community/cinerama/)，注册的舞台 ID 为 `cinerama-screen`。排查缺项时，先在[样式清单](../../src/shared/catalog.json)确认名称，再比对来源清单的目录键、`stage` 和版本。界面找不到入口时，先确认使用的是同一版本。

## 复查文档与运行效果

1. 在仓库根目录运行 `node scripts/check-docs.mjs`。检查[归档清单](../../scripts/source.mjs)中包含本页，并确认资料入口、文件路径和标题锚点可用。新文件随引用它的文档一起提交。
2. 在干净的检出目录运行 `npm run test:styles`，构建并轮换播放页样式。记录无法加载、切换后残留和控制台报错的舞台 ID。文件检查通过只能说明入口齐全。
3. 复查具体效果时，固定歌词样本、播放位置、渲染模式和窗口大小。依次检查首帧、暂停、向前跳转和切回普通歌词。记录实际显示的舞台及回退原因，避免把回退画面算作目标舞台通过。

## 市场新增舞台（早期记录）

2026-12-27 在 Windows x64 上对照[市场歌词动画分类](https://folium-compound.cielaniska.top/?c=visualizer)、[在线目录](https://folium-compound.cielaniska.top/catalog.json)和[固定快照](https://github.com/chthollyphile/folium-compound/tree/3794907edc69f1de89b5b55a4b5b13bdf600fc9d)核对模组 ID。该快照的分类中有 102 项，首轮移植前轻音已接入 39 项。首批加入 12 个社区舞台和 2 个轻音原创样式，此次又合入 44 个舞台。原测试数据见文末。[新增清单](../../third-party/folia/mods/market.json)记录版本、来源和下载包的 SHA-256，摘要对应上游压缩包。构建使用本地文件，无需安装市场或启动上游应用。

从播放器底栏 **歌词选项 → 歌词样式** 输入当前清单中的中英文名称。点名称立即使用，点旁边的调节图标可先预览，再选「保存并使用」。恢复单个样式时，进入该样式的参数面板，选「恢复默认」并保存。旧资料的样式 ID 和参数保持不变。启用切歌随机且选择「全部参与」时，新舞台会进入候选池。

### 移植范围

- 「K3Panel 商籁深度精调」「随机池＋」「BPM 歌词样式导演」「智能歌词样式切换」「超采样与多重采样抗锯齿」是调节、切换或后处理工具，没有增加独立歌词舞台。
- 「流动字幕」的简单配置版和完全自定义版有[单独的使用限制](https://github.com/NalunaDev/Folia-Lyrics-Motion)。没有复制这两个包的实现或素材。轻音独立设计了「流动排版」和「动感海报」，提供逐词跟随、下划线和镜头排版。两者均不能导入原模组的配置。
- [现有 LIZI 舞台](../../third-party/folia/README.md#lizi)沿用原有 21 个目录。另 43 个 LIZI 场景和「失真频道」在合入后单列授权范围。构建范围见[模组目录检查](../../third-party/folia/inventory.mjs)。
- 「像素旅途」「摘星」「月落星阶」「流麻闪粉」「糖果飞行」「话语」来自 [Zilux2](https://github.com/KaFuuChino2006/Zilux2) 的 Folium 移植。「换景」来自 Cloudy 律动。保留随包来源与许可，参数交给轻音的共享面板。
- 「动字实验台」用本地 [Yura.js](https://github.com/tacyan/Yura.js) 渲染，保留 24 套方案及常用排版选项。沿用[上游注明的 MIT 许可](https://github.com/baixiao0919/folia-motionlab/blob/ddcc3e26757a43bc7560adc031843ec7f207ce5d/README.md)，未引入独立编辑器、导出或网络服务。「言叶」只使用歌词文件中的注音、罗马音和译文，无注音时显示原文。
- 「科克托之梦」把四层噪声预计算成纹理，异步链接着色器时先显示同一舞台的二维版本。

### 分发核查

以下记录首批提交时的范围。「暂缓」表示当时未纳入，后续合入未改变原授权结论。

2026-12-27 对照上述固定快照、模组包、上游仓库和轻音实际载入的文件。下表「纳入」指首批提交的范围。原包摘要用于辨认版本，不能证明取得了分发权。各项的作者、版本、许可证和改动日期见[随包声明](../../third-party/folia/mods/MARKET-NOTICE.md)及下文逐项记录。

| 作品 | 核对依据与本批处理 |
| --- | --- |
| 像素旅途、摘星、月落星阶、流麻闪粉、话语、糖果飞行 | 纳入。前五项来自 [Zilux2 1.3.18](https://github.com/KaFuuChino2006/Zilux2/blob/3600caf11d6cea7cc681d7d3c58dfc24c8a5fbe0/THIRD-PARTY-NOTICES.md)，糖果飞行来自 [1.3.16](https://github.com/KaFuuChino2006/Zilux2/blob/bd7de60992a55e15a95e7b90d7e11c523435c42d/LICENSE)。保留 AGPL-3.0、移植者署名、引擎源码或补丁及重建说明。两份内嵌 Three.js 分别核对 [0.185.1](https://cdn.jsdelivr.net/npm/three@0.185.1/LICENSE) 和 [0.180.0](https://cdn.jsdelivr.net/npm/three@0.180.0/LICENSE)，摘星改用对应版本的 MIT 版权声明。 |
| 换景、下一站，重逢 | 纳入。换景追溯到 [Cloudy 1.5.2](https://github.com/nya-owo/cloudy/blob/16a8a442511fe5bb611fae12e5f7fc2c3cb0da5d/LICENSE)。[下一站，重逢](https://github.com/Yekong995/stellar-stub/tree/8f7a0099a6de336aa4f19aa06dc69c2676917a1f)仅纳入作者的画布绘制代码，沿用第三方权利声明。界面使用雪城、云海和霓虹夜色描述窗外场景，不附游戏素材。两项均保留 AGPL-3.0。 |
| 科克托之梦、铁树银花、言叶、动字实验台 | 纳入。前三项分别核对作者的 [MIT 文件](https://github.com/kisu-nitai/folium-cocteau-dreams/blob/06948576356eade6b06de1d37fdf4e3c357c5702/LICENSE)、[烟花许可](https://github.com/YNXLDSMJT/molten-iron-fireworks/blob/ec8160ab41a31d010f4c6b0a63e1069aafd68320/LICENSE)和[言叶许可](https://github.com/2025Bigeye/kotonoha/blob/9dcb1e64a45f83a39d588bd7587c92a9817c3868/LICENSE)。动字实验台的 MIT 授权载于作者 README，轻音补录许可全文并注明出处。另核对了 [Yura.js 0.4.0](https://cdn.jsdelivr.net/npm/yurayura@0.4.0/LICENSE)，未带入原编辑器的 Three.js。 |
| 流动排版、动感海报 | 纳入轻音自有实现，沿用项目 AGPL-3.0。两份 [Folia 限定许可](https://github.com/NalunaDev/Folia-Lyrics-Motion/blob/bef813d21a2a2309e148eccadc010c2a9925c39c/LICENSE)的原模组均未引入。 |
| 失真频道 | 暂缓。引擎代码有 AGPL 声明。[移植说明](https://github.com/furry-maimai-fork/zilux2-folia/blob/1e4e8d84a0eb7acb4b99fb6afc7a11b033f98561/mods/signal-channel/vendor/NOTICE.md)指向 [Zilux2 的场景和贴图](https://github.com/KaFuuChino2006/Zilux2/tree/3600caf11d6cea7cc681d7d3c58dfc24c8a5fbe0/web/public/signal-v5)。打包文件中含一个 GLB、14 张内嵌图和另 6 张贴图。模型元数据记录了导出工具，未标明素材原作者。需确认这些美术资源可随轻音再分发，或换成自有素材后复测。 |

### LIZI 原场景

- [移植者的授权说明](https://github.com/furry-maimai-fork/lizi-mods/tree/6d6768c384c896f60def621a6bf12f9421597772#许可)记录了保留署名后可以 Folia 模组形式公开并上架官方市场。桥接代码有 AGPL-3.0 声明。[市场条目示例](https://github.com/chthollyphile/folium-compound/blob/3794907edc69f1de89b5b55a4b5b13bdf600fc9d/mods/community/lizi-660-mirror-tide/README.md)也将场景和桥接来源分列。
- [原作者 README](https://github.com/woshi32s/liziair/tree/66f66c0bc022713af347fe59a708557796c2cf43#开源协议)明确提到 AGPL-3.0 和桌面衍生程序，同时保留非营利测试及商业使用限制。[包元数据](https://github.com/woshi32s/liziair/blob/66f66c0bc022713af347fe59a708557796c2cf43/package.json)另标 MIT。[另一移植者的授权请求](https://github.com/woshi32s/liziair/issues/4)没有作者公开答复，[补充许可的拉取请求](https://github.com/woshi32s/liziair/pull/8)核查时未合并。
- 对照 43 份市场 `stage.mjs` 和上游 `public/stages`，解出 HTML 并允许行尾差异后，24 份能与该版上游文件直接匹配，另 19 份需进一步追溯。当前证据不足以消除条款和版本疑问。首批未加入的 43 份场景、共享桥接及附属素材已在此次合入。既有 21 个场景维持原状，授权范围的疑问同样需要在后续发行前解决。另一个老模组 [504](../../third-party/folia/mods/community/lizi-imessage-504/LICENSE)由作者单独以 MIT 发布。
- 重新评估时，需核实原作者对具体版本、离线修改、随轻音源码和桌面安装包分发的许可，以及下游接收者可否按 AGPL 再分发。第三方库、字体及图片另行核对，包括 664 的六幅图和 514 的物理引擎。确认后再调整清单、恢复测试，检查源码包及渲染器的许可目录。

### 构建与发行

[目录检查](../../third-party/folia/inventory.mjs)同时用于渲染器和源码归档。清单外目录不能进入构建。归档包含上述 44 项，发行前仍需复核原场景和素材的分发范围。发布安装包时在同一发布页提供同版本的 `LightMusic-Next-source.zip`，保留构建脚本、上游代码、补丁、声明与许可。在应用归档内检查 `out/folia/licenses/folium/` 下的版本清单、变更说明及各模组许可。具体条款见 [AGPL-3.0 第 5、6 节](https://www.gnu.org/licenses/agpl-3.0.html)和 [MIT](https://opensource.org/license/mit)。

## 如何复测

构建后依次运行 `node tests/e2e/folium-market.mjs --updated`（28 项升级和 2 项独立舞台）、[工具回归](../../tests/e2e/folium-extensions.mjs) `node tests/e2e/folium-extensions.mjs` 和 `node tests/e2e/studio.mjs --all`。执行 `npm test -- tests/unit/folium-extensions.test.ts` 核对来源、参数和边界行为。以下保留此前各批次的复测方式。

1. 执行 `npm run build`。在同一工作区按顺序运行下列桌面检查，避免在测试期间替换构建产物。
2. 执行 `node tests/e2e/folium-market.mjs --shots`。可在命令后追加模组 ID，例如 `moonfall kotonoha`。脚本用独立临时资料，播放合成 WAV 和中英文测试 LRC。每次从普通歌词重新进入目标样式，核对舞台 ID、定时歌词、播放时钟、实际绘制和外部请求，再回到普通歌词。截图及 JSON 报告放在 `.scratch/runs/folium-market/`。
3. 执行 `node tests/e2e/folium-market.mjs --presets --shots` 逐套切换动字实验台的方案，验证保存的方案 ID、生效的排版、双向跳转和实际画面变化。
4. 执行 `node tests/e2e/studio.mjs --all` 逐项测试参数预览与保存，`node tests/e2e/folia-gpu.mjs --no-webgl` 模拟图形能力缺失。执行 `npm test -- tests/unit/folium-market.test.ts` 检查双语名称、注册入口、偏好恢复、参数导入导出和随机范围。

在仅含首批改动的独立构建中，14 个新增舞台和动字实验台的 24 套预设全部通过，未检测到舞台发出的外部 HTTP 请求。连续轮换 73 个动效时均有渲染内容，参数面板的预览、修改、保存及重启恢复检查通过。模拟禁用 WebGL 时，15 个需要 WebGL2 的样式显示「云阶」和回退提示，另两个对照项正常，GPU 进程退出次数为零。

首轮扩展回归通过动效轮换后，在队列快切检查等待 880 Hz 超时。设置巡检期间，18 秒的测试音可能在开启单曲循环之前播放完毕。现于首次检测到 880 Hz 时启用循环，并在动效轮换后核对曲目身份。保留原来的时限、频率、旧会话跳转和重启断言。

每行第二列依次给出绘制方式、从 24 秒的英文句回跳到 4 秒中文句前后的实际时钟，以及控制栏之外的画面缩放到 160 × 96 时的差异像素数。每个像素的 RGB 绝对差之和至少为 24，整帧至少 20 个像素变化。画面变化只能证明发生重绘，需结合截图核对文字和场景。绘制方式按实际调用记录，默认使用播放器背景，部分舞台切换背景后会使用不同渲染方式。结果仅覆盖所列样本和本机环境，不代表每种字体、所有参数组合、其他系统或发行安装包均已测试。

### 社区舞台

| 样式、版本与出处 | 画面复测 |
| --- | --- |
| [科克托之梦](../../third-party/folia/mods/community/cocteau-dreams/)<br>Cocteau Dreams<br>1.0.2 · [kisu-nitai](https://github.com/kisu-nitai/folium-cocteau-dreams) · [MIT](../../third-party/folia/mods/community/cocteau-dreams/LICENSE) | WebGL2<br>25.20 → 4.94 秒<br>差异 5341 像素 |
| [下一站，重逢](../../third-party/folia/mods/community/stellar-stub/)<br>Next Stop: Reunion<br>0.1.3 · [Yekong](https://github.com/Yekong995/stellar-stub) · [AGPL-3.0](../../third-party/folia/mods/community/stellar-stub/LICENSE) | 2D / DOM<br>25.00 → 4.94 秒<br>差异 1712 像素 |
| [像素旅途](../../third-party/folia/mods/community/pixel-journey/)<br>Pixel Journey<br>1.0.0 · [furry-maimai-fork](https://github.com/furry-maimai-fork/zilux2-folia) · [AGPL-3.0](../../third-party/folia/mods/community/pixel-journey/LICENSE) | 2D / DOM<br>24.94 → 4.94 秒<br>差异 15047 像素 |
| [动字实验台](../../third-party/folia/mods/community/visualizer-motionlab/)<br>Motion Lab<br>1.0.2 · [baixiao](https://github.com/baixiao0919/folia-motionlab) · [MIT](../../third-party/folia/mods/community/visualizer-motionlab/LICENSE) | 2D / DOM<br>24.94 → 4.98 秒<br>差异 15292 像素 |
| [换景](../../third-party/folia/mods/community/huanjing/)<br>Scene Shift<br>1.0.0 · [furry-maimai-fork](https://github.com/furry-maimai-fork/huanjing) · [AGPL-3.0](../../third-party/folia/mods/community/huanjing/LICENSE) | 2D / DOM<br>24.98 → 4.94 秒<br>差异 8938 像素 |
| [摘星](../../third-party/folia/mods/community/zhaixing/)<br>Stargazing<br>1.0.0 · [furry-maimai-fork](https://github.com/furry-maimai-fork/zilux2-folia) · [AGPL-3.0](../../third-party/folia/mods/community/zhaixing/LICENSE) | WebGL2<br>24.96 → 4.94 秒<br>差异 5166 像素 |
| [月落星阶](../../third-party/folia/mods/community/moonfall/)<br>Moonfall<br>1.4.0 · [furry-maimai-fork](https://github.com/furry-maimai-fork/zilux2-folia) · [AGPL-3.0](../../third-party/folia/mods/community/moonfall/LICENSE) | 2D / DOM<br>25.30 → 5.02 秒<br>差异 11932 像素 |
| [流麻闪粉](../../third-party/folia/mods/community/sandglint/)<br>Sandglint<br>1.4.1 · [furry-maimai-fork](https://github.com/furry-maimai-fork/zilux2-folia) · [AGPL-3.0](../../third-party/folia/mods/community/sandglint/LICENSE) | 2D / DOM<br>24.96 → 4.90 秒<br>差异 1578 像素 |
| [糖果飞行](../../third-party/folia/mods/community/candy-flight/)<br>Candy Flight<br>1.3.1 · [furry-maimai-fork](https://github.com/furry-maimai-fork/candy-flight) · [AGPL-3.0](../../third-party/folia/mods/community/candy-flight/LICENSE) | WebGL2<br>25.28 → 5.12 秒<br>差异 14436 像素 |
| [话语](../../third-party/folia/mods/community/huayu/)<br>Huayu<br>1.3.19 · [furry-maimai-fork](https://github.com/furry-maimai-fork/zilux2-folia) · [AGPL-3.0](../../third-party/folia/mods/community/huayu/LICENSE) | 2D / DOM<br>24.90 → 4.94 秒<br>差异 991 像素 |
| [铁树银花](../../third-party/folia/mods/community/molten-iron-fireworks/)<br>Molten Iron Fireworks<br>1.0.0 · [YNXLDSMJT](https://github.com/YNXLDSMJT/molten-iron-fireworks) · [MIT](../../third-party/folia/mods/community/molten-iron-fireworks/LICENSE) | 2D / DOM<br>24.92 → 4.96 秒<br>差异 487 像素 |
| [言叶](../../third-party/folia/mods/community/kotonoha/)<br>Kotonoha<br>0.4.2 · [2025Bigeye](https://github.com/2025Bigeye/kotonoha) · [MIT](../../third-party/folia/mods/community/kotonoha/LICENSE) | 2D / DOM<br>24.96 → 4.94 秒<br>差异 1066 像素 |

### 轻音原创舞台

| 样式、版本与出处 | 画面复测 |
| --- | --- |
| [流动排版](../../src/folia/motion/flow.mjs)<br>Flow Type<br>1.0.0 | 2D / DOM<br>24.94 → 4.92 秒<br>差异 1139 像素 |
| [动感海报](../../src/folia/motion/poster.mjs)<br>Motion Poster<br>1.0.0 | 2D / DOM<br>24.90 → 4.94 秒<br>差异 2037 像素 |

### 早期测试记录

<details>
<summary>查看此次合入的 44 个舞台的早期测试记录</summary>

以下数据来自清单调整前的本地构建。原测试覆盖了 43 个额外的 LIZI 场景及「失真频道」。表中数值用于追溯原测试，当前版本可从「歌词样式」进入。LIZI 的来源与授权范围见[模组作者说明](https://github.com/furry-maimai-fork/lizi-mods#许可)。

执行 `npm run test:styles` 重新构建后，在同一播放页连续切换 117 个动效，全部有渲染内容，错误数为 0，未记录到舞台对外发起 HTTP 请求。配套的队列、跳转和重启恢复检查通过。

本轮新增舞台通过 58/58，动字实验台通过 24/24。硬件渲染下，26 个新增舞台发出 WebGL2 绘制调用，5 个发出 WebGL 1 绘制调用，另有 27 个使用二维画布或 DOM。117 个动效的参数面板逐个预览、调整、保存通过，另验证普通歌词和重启后的参数恢复。模拟禁用 WebGL 后，32 个依赖 WebGL2 的舞台在预览中显示「云阶」和回退说明，另 2 个对照舞台正常，未观察到 GPU 进程退出。首轮发现的声轨锁镜二次注册、镜潮开场及科克托之梦冷启动问题均已复测。复看截图后，为话语和五款以黑色为主的舞台保留场景底色，动字实验台的网点字增加底色并去掉遮字阴影。「话语」的单行输入使用画布配套样式，已核对输入法组词期间的回车不会触发发送。

| 原样式与来源 | 当时的画面复测 |
| --- | --- |
| 失真频道<br>Signal<br>1.0.0 · [furry-maimai-fork](https://github.com/furry-maimai-fork/zilux2-folia) · AGPL-3.0 | WebGL2<br>25.02 → 4.92 秒<br>差异 12226 像素 |
| 008 静雪<br>Silent Snow<br>1.0.0 | 2D / DOM<br>25 → 4.94 秒<br>差异 2470 像素 |
| 027 代码雨<br>Code Rain<br>1.0.0 | 2D / DOM<br>24.94 → 4.96 秒<br>差异 2074 像素 |
| 305 钴蓝网格<br>Cobalt Grid<br>1.0.0 | 2D / DOM<br>25.08 → 4.96 秒<br>差异 456 像素 |
| 514 重字<br>Weight of Words<br>1.0.0 | WebGL2<br>24.93 → 4.93 秒<br>差异 2885 像素 |
| 519 琉璃幻境<br>Prism Euphoria<br>1.0.0 | WebGL2<br>24.96 → 4.89 秒<br>差异 10795 像素 |
| 558 98磁带记忆<br>Tape Memory 98<br>1.0.0 | WebGL2<br>24.94 → 4.93 秒<br>差异 5303 像素 |
| 564 暗房显影<br>Darkroom<br>1.0.0 | WebGL2<br>24.96 → 4.93 秒<br>差异 10022 像素 |
| 568 重工电锯火花<br>Chainsaw Sparks<br>1.0.0 | WebGL2<br>24.89 → 4.9 秒<br>差异 7181 像素 |
| 570 血月鸦群<br>Blood Moon Crows<br>1.0.0 | WebGL2<br>24.94 → 4.9 秒<br>差异 8186 像素 |
| 581 空间玻璃视窗<br>Spatial Glass<br>1.0.0 | WebGL2<br>24.88 → 4.93 秒<br>差异 5579 像素 |
| 584 建筑工程蓝图<br>Architectural Blueprint<br>1.0.0 | WebGL2<br>24.93 → 4.94 秒<br>差异 3519 像素 |
| 618 末班地铁<br>Last Metro<br>1.0.0 | WebGL2<br>25.16 → 4.96 秒<br>差异 7344 像素 |
| 620 烟花<br>Fireworks<br>1.0.0 | WebGL2<br>24.94 → 4.89 秒<br>差异 9161 像素 |
| 660 镜潮<br>Mirror Tide<br>1.0.0 | WebGL2<br>24.93 → 4.93 秒<br>差异 10515 像素 |
| 663 弹簧诗行<br>Spring Verse<br>1.0.0 | WebGL2<br>24.98 → 4.96 秒<br>差异 9080 像素 |
| 664 深渊标本<br>Deep Specimen<br>1.0.0 | WebGL2<br>24.9 → 4.88 秒<br>差异 13666 像素 |
| 665 彩色刊报<br>Color Gazette<br>1.0.0 | WebGL2<br>24.98 → 4.9 秒<br>差异 6836 像素 |
| 666 拼豆工坊<br>Perler Beads<br>1.0.0 | WebGL2<br>24.94 → 4.94 秒<br>差异 3730 像素 |
| 668 极性排版<br>Polarity Kinetics<br>1.0.0 | 2D / DOM<br>24.9 → 4.92 秒<br>差异 8764 像素 |
| 669 已发送 · iOS 26<br>Sent · iOS 26<br>1.0.0 | WebGL<br>25.14 → 4.92 秒<br>差异 5954 像素 |
| 671 四季林径<br>Four Seasons Trail<br>1.0.0 | WebGL2<br>24.92 → 4.9 秒<br>差异 15260 像素 |
| 672 啵啵白纸<br>Bobo Pop<br>1.0.0 | 2D / DOM<br>24.96 → 4.91 秒<br>差异 210 像素 |
| 674 霓虹雨巷<br>Neon Rain Alley<br>1.0.0 | WebGL2<br>24.94 → 4.96 秒<br>差异 2902 像素 |
| 675 手翻书剧场<br>Flipbook Theater<br>1.0.0 | WebGL2<br>24.93 → 4.94 秒<br>差异 3088 像素 |
| 678 悬塑平衡术<br>Kinetic Mobile<br>1.0.0 | WebGL2<br>24.9 → 4.89 秒<br>差异 1209 像素 |
| 679 微距终端影院<br>Macro CLI Cinema<br>1.0.0 | WebGL<br>24.9 → 4.9 秒<br>差异 696 像素 |
| 680 FL 音轨台<br>FL Track Deck<br>1.0.0 | 2D / DOM<br>24.92 → 4.94 秒<br>差异 1236 像素 |
| 681 动能排版<br>Kinetic Type<br>1.0.0 | 2D / DOM<br>24.96 → 4.96 秒<br>差异 1368 像素 |
| 683 凸镜剧场<br>Convex Mirror<br>1.0.0 | WebGL<br>24.93 → 4.96 秒<br>差异 10140 像素 |
| 685 瑞士拼贴<br>Swiss Collage<br>1.0.0 | 2D / DOM<br>25.02 → 4.93 秒<br>差异 14768 像素 |
| 686 光学狭缝<br>Slit Scan<br>1.0.0 | WebGL2<br>24.93 → 4.9 秒<br>差异 1842 像素 |
| 690 达达剪贴<br>Dada Collage<br>1.0.0 | 2D / DOM<br>24.94 → 4.94 秒<br>差异 10787 像素 |
| 696 和纸诗镜<br>Washi Poetry<br>1.0.0 | 2D / DOM<br>24.93 → 4.89 秒<br>差异 1753 像素 |
| 697 流光表情堆<br>Glitter Stack<br>1.0.0 | 2D / DOM<br>24.94 → 4.9 秒<br>差异 1898 像素 |
| 699 断时巨刃<br>Chrono Guillotine<br>1.0.0 | 2D / DOM<br>25 → 4.92 秒<br>差异 10098 像素 |
| 700 失重建筑<br>Zero Gravity<br>1.0.0 | 2D / DOM<br>24.93 → 4.98 秒<br>差异 12238 像素 |
| 701 声轨锁镜<br>DAW Tracker Lens<br>1.0.0 | WebGL<br>24.92 → 4.9 秒<br>差异 5929 像素 |
| 702 像素奇旅<br>Pixel Odyssey<br>1.0.0 | WebGL2<br>24.96 → 4.96 秒<br>差异 14669 像素 |
| 714 光栅字境<br>Optical Diffraction<br>1.0.0 | WebGL<br>24.94 → 4.92 秒<br>差异 6570 像素 |
| 715 手写<br>Handwriting<br>1.0.0 | 2D / DOM<br>24.92 → 4.96 秒<br>差异 587 像素 |
| 716 空间游走之线<br>Walking Line<br>1.0.0 | 2D / DOM<br>24.92 → 4.95 秒<br>差异 926 像素 |
| 717 暗工业档案<br>Dark Industrial Archive<br>1.0.0 | 2D / DOM<br>24.93 → 4.93 秒<br>差异 6405 像素 |
| 720 信号撕裂<br>Signal Tear<br>1.0.0 | WebGL2<br>24.89 → 4.92 秒<br>差异 4381 像素 |

</details>
