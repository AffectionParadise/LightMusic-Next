# 轻音设置逐项验收

2026-12-26 · Windows · Node.js 26.15.1 · LightMusic 0.26.0 源码构建

[第三轮结论](#第三轮生效与重启验收) · [第二轮结论](#第二轮界面与重启验收) · [设置速查](../guides/settings.md) · [偏好字段清单](#偏好字段清单) · [连接选项清单](#连接选项清单) · [其他入口与动作](#其他入口与动作) · [复现方法](#复现方法)

## 第三轮生效与重启验收

2026-12-26 · Windows 125% 显示缩放 · Node.js 26.15.1 · 独立 `LIGHTMUSIC_PROFILE` · 静音 Electron 源码构建

按第二轮的 489 项清单减去已有重启记录的 178 项，剩下 **311 项**。本轮 311 项全部通过关闭进程、重新启动、逐项比对。原清单的 489 项至此均有重启证据，连接服务的 29 项仍沿用第二轮单独记录。此统计限定于原清单，不涵盖同期新增的字段。

| 这 311 项的最深验证层级 | 项数 | 如何理解 |
| --- | ---: | --- |
| 在 Electron 观察实际结果 | 193 | 观察窗口、界面、队列、播放时钟、处理器消息或图形变化。包括模拟输入、合成媒体和部分回环服务 |
| 逻辑 | 57 | 直接调用应用的处理逻辑，覆盖选择、计算、过滤、文件或服务行为。没有逐项在重启后的窗口验证最终输出 |
| 联动 | 19 | 另一入口的状态、命令开关方向或依赖控件跟随变化，未确认最终功能效果 |
| 保留 | 42 | 有界面改值和进程重启比对，尚缺逐项的运行结果对照 |

每项只计一次。下方字段表的最后一列可搜索「重启·保留」或「重启·联动」定位缺口。**这里没有把 311 项全部标成实际生效。** 前两轮的历史数字、平台模拟和服务限制维持原口径。

### 用户可见的修复

| 操作路径 | 原来的问题 | 修复后实测 |
| --- | --- | --- |
| 设置 → 播放控制 → 播放音质，或命令面板选择音质 | 开启优先无损后在设置里选 128 kbps，仍按无损优先请求 | 主动选择低于无损的档位会同时关闭优先无损。两处分别选 128 和 320 kbps 后开关一致，重开保留 320。单测逐档核对请求优先级和下载音质。没改旧配置的加载规则 |
| 命令面板 → 封面背景混色，设置 → 主题与配色 | 从主题模式直接开混色只改变混色标记，选中项仍为主题 | 直接进入融合，关闭融合回到封面，关闭封面取色回到主题。回到封面后重启仍为封面。旧资料只开混色时，命令按实际启用状态显示 |
| 播放栏、快捷键、命令面板、迷你窗口和画中画调音量 | 45% 快速发出 4 次 PageUp 只升至 50% | 主进程对最新音量逐次计算。4 次到 65%，再滚动 3 次降到 50%，重启仍为 50%。分别覆盖音乐、独立视频、迷你滚轮禁用和自定义步长 |
| 设置 → 外观 → 窗口阴影与窗口记忆 | 切换阴影会给透明歌词窗加阴影。125% 缩放时恢复 967 × 591 的主窗口变成 973 × 597 | 主窗口的阴影切换生效，歌词窗保持无阴影。启动时只纠正超出取整范围的记忆尺寸。两次恢复均为 968 × 593，关闭记忆回到 1040 档。用 Electron 改尺寸并模拟系统拖动结束，容许每条边的像素取整 |
| 命令面板 → 关闭视频后恢复原曲 | 曾误写为「记住视频进度」 | 临时视频关闭后，两种设置均返回原曲和原位置。原曲此前正在播放时，开启会续播，关闭保持暂停。它不控制视频观看进度 |

上述行为已补充中英文说明。音质可重新打开优先无损，配色可从主题与配色切回主题，窗口可关闭记忆并重选尺寸。无需重置资料。

### 生效证据和复跑入口

[逐项界面脚本](../../tests/e2e/settings-parity-ui.mjs)配合[重启校验](../../tests/helpers/settings-runtime.mjs)，记录 301 个常规控件和 14 个条件控件的实际改值。为避免相互隐藏，控件操作后先复原，再通过正常的设置和背景命令组合应用记录到的值。主界面模糊和遮罩按 `scenes.home` 核验。先启用排序记忆比对 314 项，随后单独关闭排序记忆，重启检查排序键清空、降序关闭、记忆保持关闭。315 项包含回查的启动音量模式、固定音量、座位模式和本地整曲分析。这里使用同一批配置多次重启，没有为每一行独立开关一次进程。

[跨入口脚本](../../tests/e2e/settings-sync.mjs)另逐一执行 49 个命令开关，每个都切换再切回，检查命令方向和主进程状态。对有更深入验证的项目，字段表只标记对应的深入分组。

| 字段表标记 | 观察点与复查脚本，路径相对 `tests/e2e/` |
| --- | --- |
| 界面 | `settings-sync.mjs --layout` 逐一隐藏 9 个侧栏入口，重启核对，恢复显示。另测紧凑密度、侧栏文字、格言和快进快退。`--visual` 检查首页和播放页卡片、材质、圆角、封面缩放和倾斜。结合 `player-choices.mjs`、`trending-columns.mjs`、`appearance.mjs --sections`、`local-library.mjs` 验证封面墙左滑搜索、贴边间距、最小缩放与透明度、筛选队列、热搜列数、段落和本地歌词优先级。`download-center.mjs` 在自动预览时取消，确认未创建批次，分别核对紧凑开关和列表状态 |
| 窗口 | `settings-sync.mjs --frame` 和 `--visual` 检查窗口边界、阴影、歌词窗独立色、字号、底色和对齐。`appearance.mjs --desktop`、`--mini-settings`、`window-options.mjs`、`video-pip.mjs` 覆盖歌词锁定、桌面行、迷你宽度和滚轮、画中画贴边和位置记忆 |
| 歌词 | `appearance.mjs --lyrics`、`player-choices.mjs`、逐项脚本核对翻译、罗马音和原文次序、日语注音、逐字及普通歌词、偏移、对齐、跟随与隐藏制作信息。`settings-sync.mjs --track` 验证切歌时随机变换样式、重置或保留声道平衡 |
| 性能 | `graphics.mjs` 检查系统减少动态效果、独立过渡、后台节流、Folia 画布尺寸和帧率、启动 GPU 偏好。另在已挂载的歌词舞台检查字体、原始配色、静态模式、抗锯齿和辉光量化消息。未判断物理 GPU 是否切换 |
| 播放 | `settings-sync.mjs --keys` 重开后逐个触发 12 个自定义快捷键，检查 13 秒定位、切歌、音量、主窗、迷你、桌面歌词和全屏。`--flow` 用双击命令检查加入下一首和来源队列，从约 47 秒续播及停用后归零。`--video` 核对 1.25 倍速、时间显示、字幕 31 px 和 2 秒偏移、专注状态与恢复原曲。`command-palette.mjs` 检查面板保留。`output-transitions.mjs browser --devices` 使用模拟输出端点检查选择、丢失和重连。`transition-ui.mjs` 测得无缝样本间隔 0 ms、交叉淡化重叠 848 ms 和淡出时的 16 个中间信号块。`output-transitions.mjs browser` 及 `browser pcm` 验证 HLS、WAV 及触发转换回退后的预读和交接 |
| 操作 | `history.mjs`、`history-filters.mjs`、`browse-memory.mjs`、`behavior-ui.mjs`、`storage-ui.mjs` 覆盖历史与统计范围、隐私、滚动、详情返回、来源记忆、启动页面和缓存清理。`trending-columns.mjs` 检查默认音源切换、热搜关闭再启用和输入建议撤回。`transition-ui.mjs` 检查搜索 15、30、37 条和评论 10、20、30、38 条的分批加载。来源使用测试数据 |
| 音效 | `settings-sync.mjs --graph` 观察实际 Web Audio 参数斜坡、延迟支路、反馈增益与工作线程消息，关闭再开启总开关核对旁路和恢复。`sound-controls-ui.mjs` 检查测试音频谱峰值、磁带变速、均衡器和 FIR。`appearance.mjs --spectrum` 检查 8 种样式、暂停、帧率和实际绘制透明度 25%、90%、60%。未做主观听感评价 |
| 逻辑 | `tests/unit/` 下 `settings-consumers`、`player-choices`、`playHistory`、`autoMix` 等测试覆盖记忆开关和清除、逐字歌词保留、跨源顺序、跳过阈值与过滤、滑速、保护尾段和片头跳过。下载和缓冲另参考 `download-center`、`recovery`、`player-runtime`。均使用本地样本、模拟服务或临时文件 |

按仓库根目录依次运行，避免并行覆盖同一个构建输出。

```powershell
npm run build
node tests/e2e/settings-parity-ui.mjs --restart
node tests/e2e/settings-sync.mjs
foreach ($group in 'toggles','layout','keys','burst','video','visual','frame','graph','flow','track') {
  node tests/e2e/settings-sync.mjs "--$group"
  if ($LASTEXITCODE) { throw $group }
}
npm run typecheck
npm run lint
npm test -- --maxWorkers=1
node scripts/check-docs.mjs
```

**回归与限制**　包含同期源码的隔离副本构建、类型检查和静态检查通过。并行跑全量单测时，两组视频测试的 GStreamer 插件探测触发了原有 10 秒超时。保留原断言与时限，单独串行复跑 9 项通过，随后全量串行 3,856 项通过、18 项跳过。增补背景、设置页动效和磁盘预留测试后，`settings-consumers` 定向 20 项通过，未重复计入全量结果。在 `33552a2` 上单独叠加本轮应用修改，类型与静态检查也通过。界面回归使用隐藏窗口，置顶、穿透、任务栏等受测试模式约束。未在实际独占设备、多显示器、系统更新安装、外部账号、商业服务、真实下载限速及其他操作系统上验收。音源返回的可用音质仍取决于权限。测试没有写入用户曲库或更改系统音量。

## 第二轮界面与重启验收

2026-12-26，在 Windows 上使用独立资料目录和静音的 Electron 源码构建。第一轮 488 个偏好中有 314 项已有控件改值或往返记录。本轮按清单差集补测 **174 项**，另测后来加入的「本地歌曲整曲分析」。两轮合计 **489 个偏好**有界面改值证据。单独保存的 **29 个连接选项**另计。首次验收的字段数和结果保留在下文。

| 本轮范围 | 界面与重启 | 判定依据 |
| --- | --- | --- |
| 播放栏、视频、歌词舞台和音效等独立分组 | 87 / 87 | 播放和视频 7 项，歌词及远程服务 14 项，听感与校正 12 项，ViPER 54 项。按原清单分组，远程服务的入口在「设置 → 连接」 |
| 设置页各组 | 87 / 87 | Windows 控件 84 项，另有 3 项只模拟了渲染层的平台标识。歌曲主题虽从播放页绑定，仍归入主题与配色组 |
| 新增偏好 | 1 / 1 | 「设置 → 歌词 → 本地歌曲整曲分析」切换后重启复核。未在本轮下载模型或评价分析结果 |
| 连接选项 | 29 / 29 | 逐项操作后从连接服务读回，确认改过的键恰好覆盖全量配置，再退出重开比对整个对象 |

[界面与重启脚本](../../tests/e2e/settings-live.mjs)每组先创建私有资料，通过点击、键盘、文件输入或选择器修改设置，从主进程读取变化。退出前复核各项最终值，关闭 Electron 进程并以相同资料重新启动，再次比较。测试使用本地合成的音频、视频、字幕、歌词和校正文件。全量运行还复查了第一轮的座位模式和两个启动音量选项。**改值和重启证据只说明保存链路通过**，下表单列实际观察到的效果。第一轮已操作的其余偏好没有逐项重开进程。

### 运行时观察

| 入口与脚本分组 | 观察到的效果 |
| --- | --- |
| 播放栏和播放工具 `player` | 从 55% 连按 11 次 PageDown 到精确的 0，再加至 5% 并静音。重开后滑块、取消静音按钮和单曲循环一致。隐藏系统媒体信息后浏览器媒体会话的曲名等元数据清空。关闭队列进度保存，开启长节目进度，610 秒音频跳至 180 秒，重开后位置仍在该段 |
| 常规 `startup`、视频 `video` | 固定值启动会解除静音，静音启动保留原音量，两者不覆盖独立视频音量。视频播放时从 60% 减至 55%，音乐音量不变。加载本地 SRT 后选择高对比，字幕节点应用高对比样式 |
| 音效 `effects` | 51 项操作后观察到发往音频处理器的 ViPER 配置变化。另 3 项核对卷积缓冲区已解码、湿声和对侧增益达到设定值。重开后再次播放，卷积状态就绪。没有将参数下发当作听感测量 |
| 音效 `studio` | 选择影院、拖动四项增强、调整设备、保存左右耳曲线、移动座位，核对听感处理器收到变化。导入双采样率的测试 VDC，改变余量、关闭再启用，校正参数随之变化，重开播放仍显示校正生效 |
| 播放页与歌词参数 `lyrics`、`style` | 保存分词并绑定当前歌曲主题。重启后重新进入分词编辑器，原词与两处分界一致。调谐改角色、场景和词表，关闭关键字着色，重启后仍关闭，重新启用可读到原词表。核对动效面板的 73 对应配置 0.73 |
| 远程服务 `remote` | 启用并保存协议、地址、模型、每日上限 999 和两个自动选项，重启后仍一致。测试未提供密钥，两次均无密钥。没有向商业服务提交歌词 |
| 外观、桌面和常规 | 字体切换后检查实际字体族，125% 缩放核对窗口缩放值，切换英文后检查设置导航。模拟旧配置引用已失效的输出设备，切到 WASAPI 共享并在下拉框选系统默认，重启后保留默认选择 |
| 连接 `connections` | 变更 OBS、歌词、舞台端口并检查运行状态。重启后 OBS 和歌词重新监听，歌词 HTTP 请求返回 200。使用回环样本发现并选择 PlayerCap 播放器，重启仍选中。Discord 无客户端，验证无效 ID 禁用提交及合成 ID 的配置保存 |

### 问题修复与使用说明

独立视频音量在 60% 按一次 PageDown 曾保存为 `0.5499999999999999`。从 55% 连减 11 次也可能留下非零余量。播放栏、快捷键、命令面板、迷你播放器和画中画现在使用[同一整数百分比步进](../../src/core/volume.ts)，并限制在 0 至 100%。旧值下次步进时自动对齐，无需清空资料。

「设置 → 迷你模式」选择 340 像素时，预览仍显示展开按钮。预览按钮的布局样式和窄窗规则优先级相同，样式加载次序改变了可见性。降低预览布局的优先级后，340、400 像素隐藏展开和收藏，460 像素显示展开，540、640 像素两者均显示。五档均检查了横向溢出，另测恢复默认、停靠和实际迷你窗口的滚轮调节。

画中画的音量滑块聚焦时，方向键按 1% 微调。焦点在普通按钮时，上下键按 5% 调节，滚轮也按 5% 调节。验证了 60% → 59% → 60% 和 60% → 55% → 60% 两条路径，音乐音量保持不变。命令面板也验证了 40% → 35% → 40%。

在主窗口和迷你播放器的音量滑块可查看提示，画中画滑块增加了无障碍说明。补充了中英文的启动音量、共用静音、独立视频音量、长节目续播边界、高对比字幕、跟随系统语言、调谐词表保留和远程密钥有效期。当前版本可通过类型检查，下文历史提交单独复核中的接口缺口已由后续提交补齐。

**本轮回归**　完整脚本通过 178 个偏好的进程重启核对，其中 174 项来自第一轮差集，1 项新增，3 项复查。另有 29 项连接配置通过。逐行核对表中分组与脚本日志，未发现漏项或重复字段。卷积文件在界面就绪后比对内容标识，避免读到导入前的旧值。命令面板、迷你模式、画中画和双语说明专项通过。

包含同期开发内容的隔离工作区通过类型检查、静态检查、构建和全量单测，3,802 项通过、18 项跳过。另在 `5dd3c8d` 源码上单独叠加本次修改，类型检查、静态检查、文档检查及 532 项设置和音量单测通过。单测数量按各自快照记录，未相加。

**验证边界**　3 个 macOS 选项只模拟渲染层的平台标识，主进程读写和重启仍在 Windows。没有验证 macOS 原生全屏、红绿灯或 Dock 行为。未在第二台物理音频设备、独占输出、真实系统媒体卡片、真实 Discord 或外部播放器、在线 AI、模型下载任务和安装包上验证。其余项目按清单注明的界面和重启层级验收。没有用用户资料执行重置、删除或导入。

## 验收结论

以下为第一轮记录。

在隔离的工作区副本和临时资料目录中验证。测试期间工作区有并行改动，最后一次盘点已包含罗马音优先和隐藏原文两个新选项。结果适用于这次源码快照。下表分开统计不同测试层，同一字段可能在多行出现。

| 检查 | 结果 | 怎样判定 |
| --- | --- | --- |
| 偏好值 | 488 / 488 通过 | 按字段验证命令、修改、错误输入、相邻字段不变、恢复默认、中英文说明和序列化。再把全部非默认值一起写入测试曲库，重新打开并逐项比较 |
| 独立连接选项 | 29 / 29 通过 | 逐项修改、拒绝空值、按页重置。Discord 开启测试使用合成的应用 ID |
| 界面改值 | 两套脚本去重后 314 项 | 一套通过 Electron 控件的输入、按键和点击处理器改值并回读 300 项。另一套用 Playwright 点击 127 个开关并逐个还原。交集 113 项 |
| 说明面板 | 20 个页面，362 个说明标识，累计 1360 次开合 | 遍历中英文、深浅主题和常规及条件配置，检查展开高度、关联目标、可访问状态与对应语言的文字。包括 321 个偏好和 41 个场景或动作标识 |
| 恢复与撤销 | 19 个支持重置的页面通过 | 检查重置、撤销、完成后新基线、场景和嵌套配置重启恢复。播放引擎页单独检查诊断入口 |
| 构建与回归 | 类型、lint、构建通过。全量单测 3,731 项通过，18 项跳过。设置专项 530 项通过 | 见文末命令。跳过项不计为通过 |

### 修复提交单独复核

另从 Git 提取 `51a36de`，不带工作区的并行修改。设置专项 528 项全部通过，文档检查通过。这个版本有 486 个偏好字段，尚未包含下表的 `lyricReadingFirst` 和 `lyricHideOriginal`，因此少两项。上表的桌面测试和全量单测采用包含两项新设置的工作区快照。

该提交单独运行 `npm run typecheck` 时未通过。[预加载入口](../../src/preload/index.ts)中的 `Bridge` 缺少 `openBiliDetails`、`onBiliDetails` 和 `closeBiliDetails`，报错 TS2739。父提交也存在这处缺口，设置修复没有改动相关接口。验收时完整工作区已有这三个方法，类型检查通过。单独检出该提交时应按这一差异判断构建条件。

## 发现与修复

| 现象与复现 | 原因和改动 | 回归证据 |
| --- | --- | --- |
| Folia 远程服务的每日上限设为 101 至 1000 后，重启可能变成 0，手动调用失去上限 | 读取偏好时误用普通数值上限 100。读档沿用远程服务的整数范围 0 至 1000 | 验证 0、100、101、1000，拒绝负数、小数、字符串和 1001。Electron 退出再打开仍为 1000 |
| 合规的长服务地址保存后，重启丢失 | 专用配置允许 512 个字符，原通用读档只接受 255 个字符。改为读写共用地址校验 | 512 字符的测试地址与协议重启后保留。513 字符被拒绝。测试没有向示例地址发请求 |
| 已选非默认频谱样式时，损坏的配置值将样式改回第一项 | 将解析和首次加载的默认值分开。更新时忽略未知值，兼容旧数字索引 | 逐字段错误输入及八种样式、帧率上限、暂停、预览、重置通过 |
| 歌词偏移不容易区分预览和保存 | 补充中英文说明，写清正负方向、毫秒和应用时机。修正旧测试对即时保存的假设 | 拖动后保存值不变，点击「应用偏移」后按秒回读，与毫秒预览一致 |
| 部分独立面板的字段缺少就地说明 | 补充 OBS 布局、对齐、副歌词、舞台来源、Discord ID 格式。Folia 服务字段复用双语提示，限制地址、模型和密钥输入长度 | 检查连接页、窄窗英文布局、远程配置与本机模拟服务。说明文字另做双语字段检查 |
| 回归脚本只覆盖旧的搜索结果和缓存分类 | 加入下载换源保留元数据选项和在线歌词、在线歌单、混音特征三个分类。原文也会标记为歌词轨道，改为核对三条轨道的实际顺序。加强全量写入前的断言，避免忽略更新也能通过 | 搜索结果、缓存分类、罗马音优先、隐藏及恢复原文、快捷键组合和 FIR 参数联合读写通过 |

**升级后如何核对**　曾使用长地址或较大上限时，打开设置中的 Folia 远程服务，核对地址与每日请求上限后保存，再重启查看。已经被旧版覆盖的值无法从默认值推回。歌词偏移可在「设置 → 歌词」预览，点「取消」保留旧值。没有对用户资料执行重置、迁移或清理。

## 设置页外的实际操作

下表保留第一轮的专项结果。第二轮的逐项改值和重启检查见[运行时观察](#运行时观察)。

| 入口 | 已观察到的结果 | 主要测试脚本（位于 `tests/e2e/`） |
| --- | --- | --- |
| 播放栏、播放页与命令面板 | 播放范围、持久控件、封面、启动行为、快捷键字段、冲突、清除和复位，窄窗口英文操作通过 | `player-choices.mjs`、`command-palette.mjs`、`playback-settings-stability.mjs` |
| 音效、频谱、耳机校正 | 合成信号验证频率、声道、FIR、DDC、IRS、预设与旁路，18 次场景选择。浏览器音频路径的 ViPER 矩阵 112/112 通过，连续调参测试通过 | `sound-controls-ui.mjs`、`sound-scenes.mjs`、`viper.mjs`、`effect-matrix.mjs` |
| 播放页歌词 | 在 740 × 550 窗口，52 号歌词与翻译同时启用曾使第二个声部越界，回拖时也会出现裁切。同步并行工作区的歌词定位修复后，两声部在回拖和连续播放中均留在可视区，普通动效和减少动效分别采样验证。该修复归属歌词模块的并行改动 | `appearance.mjs --lyrics` |
| 歌词舞台与单曲主题 | 57 个效果参数面板的切换、原位重置和减少动效通过。分词、单曲绑定、发现模型、取消和试连使用本机测试服务 | `studio.mjs --all`、`studio-motion.mjs`、`folia-panels.mjs`、`folia-ai.mjs` |
| 桌面、迷你、音乐岛、画中画 | 检查窗口大小、缩放隔离、边缘与位置记忆、锁定、字幕、静音、窗口交接和重启。音乐岛以未停靠状态测歌词控件 | `desktop-settings.mjs`、`appearance.mjs --mini-settings`、`island-lyrics.mjs`、`video-pip.mjs` |
| 主题、资料迁移、存储 | 浅色深色、八处颜色、预设和草稿，显示偏好预览迁移、忽略规则、离线导入导出、缓存分类清理与受保护文件通过 | `theme-colors.mjs`、`portable-settings.mjs`、`storage-ui.mjs` |
| 下载中心、列表和记忆 | 137 条测试任务下紧凑布局、预约、暂停、排序与键盘操作。滚动和筛选隔离、清除记忆保留记录通过 | `download-center.mjs`、`browse-memory.mjs`、`history-filters.mjs` |
| 连接与集成 | 本机监听、端口冲突、OBS 预览、令牌轮换、连接中断与重连、服务关闭、会话账号边界通过 | `connections.mjs` |
| 通用交互 | 100%、125%、150%、200% 下的键鼠焦点、强制色，说明展开收起、快速反向、窄窗、减少动效和提示层通过 | `browser-ui.mjs`、`tooltips.mjs`、`settings-motion.mjs`、`setting-help-ui.mjs` |

**边界**　界面脚本使用临时 `LIGHTMUSIC_PROFILE`，音效采用合成测试信号。没有用真实账号、密钥或在线付费服务验证生产请求，未把模拟热插拔、模拟平台或本机回环当作物理设备和第三方实测。未验证独占输出、真实任务栏停靠、其他系统的原生窗口与全局按键、安装包或所有设备和参数组合。操作按钮、临时状态、逐曲映射和第三方效果内部参数按入口记录，未逐一穷举每个子字段。双语校验能发现空说明和语言缺失，不等于人工审校了所有翻译。

## 偏好字段清单

下表每一行都通过了字段级测试。默认值取自[偏好模型](../../src/shared/model.ts)，按[页面重置分组](../../src/shared/settingsDefaults.ts)归类。未分入页面的 125 项按功能列出。显示的是初始存储值，界面的单位、换算和启动策略可能不同。

- **改值** 代表控件事件触发后读取到变化。主页模糊与遮罩按场景覆盖值核对。
- **往返** 代表点击开关后检查界面及主进程，再点回原值。
- **说明** 代表中英文说明面板实际展开再关闭。独立面板中的悬浮提示不计入此列。
- **重启·分组** 表示第三轮通过真实进程重启比对。分组对应上方生效证据表。「保留」和「联动」仍需进一步验证最终效果。
- **复测** 后标明第二轮脚本分组，表示该项已通过界面修改和进程重启比对。**模拟平台复测** 表示仅模拟 macOS 界面可见条件。不同脚本中的重复字段只计一次。

<details>
<summary>外观（55 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 空闲时指针 | `cursorMode` | `visible` | 改值、说明、重启·界面 |
| 隐藏播放页进度条 | `hideAudioProgress` | 关 | 改值、往返、说明、重启·界面 |
| 隐藏播放页右侧工具 | `hideAudioTools` | 关 | 改值、往返、说明、重启·界面 |
| 收起时保留播放和切歌键 | `persistentTransport` | 关 | 改值、往返、说明、重启·界面 |
| 收起时保留返回键 | `persistentBack` | 开 | 改值、往返、说明、重启·界面 |
| 底栏工具编排 | `barLayout` | 空 | 说明、复测 `appearance` |
| 底栏上移（像素） | `barLift` | `0` | 改值、说明、重启·界面 |
| 切歌时显示 | `cardMode` | `off` | 改值、说明、重启·界面 |
| 显示秒数 | `cardSeconds` | `5` | 说明、复测 `appearance` |
| 水平位置 % | `cardX` | `90` | 说明、复测 `appearance` |
| 垂直位置 % | `cardY` | `12` | 说明、复测 `appearance` |
| 浏览时显示 | `cardOnHome` | 开 | 往返、说明、重启·界面 |
| 播放页显示 | `cardInPlayer` | 开 | 往返、说明、重启·界面 |
| 在 OBS 中显示卡片 | `cardInObs` | 关 | 说明、复测 `appearance` |
| 切歌时跟随封面 | `wallFollow` | 开 | 改值、往返、说明、重启·保留 |
| 紧密铺满 | `wallBleed` | 关 | 改值、往返、说明、重启·界面 |
| 直角封面 | `wallSquare` | 关 | 改值、往返、说明、重启·界面 |
| 边缘尺寸 % | `wallMinSize` | `100` | 改值、说明、重启·界面 |
| 边缘不透明度 % | `wallMinOpacity` | `100` | 改值、说明、重启·界面 |
| 封面选歌快捷键 | `wallShortcut` | 关 | 改值、往返、说明、重启·界面 |
| 快捷字母 | `wallShortcutKey` | `S` | 说明、复测 `appearance` |
| 按键操作 | `wallAction` | `commands` | 说明、复测 `appearance` |
| 向左滑动 | `wallGesture` | `off` | 改值、说明、重启·界面 |
| 紧凑列表 | `compact` | 关 | 改值、往返、说明、重启·界面 |
| 显示侧栏文字 | `showTabText` | 开 | 改值、往返、说明、重启·界面 |
| 稍后再听浮签 | `scratchHandle` | `off` | 改值、说明、重启·界面 |
| 浮签位置 % | `scratchPosition` | `50` | 说明、复测 `appearance` |
| 显示歌曲播放量 | `showSongPlays` | 开 | 改值、往返、说明、重启·逻辑 |
| 听歌报告 | `annualTabEnabled` | 开 | 改值、往返、说明、重启·界面 |
| 推荐 | `recommendTabEnabled` | 开 | 改值、往返、说明、重启·界面 |
| 榜单 | `rankTabEnabled` | 关 | 改值、往返、说明、重启·界面 |
| 歌单 | `playlistTabEnabled` | 关 | 改值、往返、说明、重启·界面 |
| 专辑 | `albumTabEnabled` | 关 | 改值、往返、说明、重启·界面 |
| 歌手 | `artistTabEnabled` | 关 | 改值、往返、说明、重启·界面 |
| 电台 | `radioTabEnabled` | 关 | 改值、往返、说明、重启·界面 |
| MV | `mvTabEnabled` | 关 | 改值、往返、说明、重启·界面 |
| 用户 | `userTabEnabled` | 关 | 改值、往返、说明、重启·界面 |
| 主窗口尺寸 | `windowSize` | `default` | 改值、说明、重启·窗口 |
| 界面字体 | `uiFont` | `system` | 说明、复测 `appearance` |
| 歌词字体 | `lyricFont` | `inherit` | 改值、说明、重启·歌词 |
| 显示快进和快退按钮 | `showSeekButtons` | 关 | 改值、说明、重启·界面 |
| 显示歌曲片段标记 | `showSongSections` | 开 | 改值、说明、重启·界面 |
| 显示副歌 | `showChorus` | 开 | 改值、说明、重启·界面 |
| 缺少标记时自动识别副歌 | `autoDetectChorus` | 开 | 改值、说明、重启·联动 |
| 结合播放音频分析 | `chorusAudio` | 开 | 改值、说明、重启·联动 |
| 提前分析本地歌曲和完整缓存 | `preAnalyzeChorus` | 开 | 改值、说明、重启·保留 |
| 在更多操作中显示曲谱 | `showSheetButton` | 关 | 改值、说明、重启·联动 |
| 记住主窗口位置和大小 | `rememberWindow` | 开 | 改值、往返、说明、重启·窗口 |
| 侧栏显示一言 | `showMotto` | 关 | 改值、往返、说明、重启·界面 |
| 沉浸式封面 | `immersiveCover` | 关 | 改值、往返、说明、重启·界面 |
| 暂停时缩放封面 | `coverBounce` | 开 | 改值、往返、说明、重启·界面 |
| 封面随指针倾斜 | `coverTilt` | 关 | 改值、往返、说明、重启·界面 |
| 窗口阴影 | `shadow` | 开 | 改值、往返、说明、重启·窗口 |
| 界面圆角 | `corners` | `normal` | 改值、说明、重启·界面 |
| 滚轮步长（像素） | `wheelStep` | `200` | 改值、说明、重启·保留 |

</details>

<details>
<summary>歌词（42 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 本地歌曲整曲分析 | `foliaAnalysis` | 关 | 复测 `rules` |
| 同名歌词格式优先级 | `lyricPreference` | 空 | 说明、复测 `rules` |
| 在线歌曲跨源查词 | `crossLyrics` | `off` | 改值、说明、重启·逻辑 |
| 允许补查的平台 | `excludedLyrics` | 空 | 说明、复测 `rules` |
| 首选歌词源 | `preferredLyrics` | 空 | 改值、说明、重启·逻辑 |
| 保留原音源逐字歌词 | `keepWordLyrics` | 开 | 往返、说明、重启·逻辑 |
| 罗马音优先显示 | `lyricReadingFirst` | 关 | 往返、说明、重启·歌词 |
| 有译文或罗马音时隐藏原文 | `lyricHideOriginal` | 关 | 改值、往返、说明、重启·歌词 |
| 隐藏片头署名 | `hideLyricCredits` | 关 | 改值、往返、说明、重启·歌词 |
| 暂停显示过滤，可保留并重新使用已保存的规则 | `lyricRulesPaused` | 关 | 复测 `rules` |
| 过滤词 | `lyricKeywords` | 空 | 说明、复测 `rules` |
| 受限正则 | `lyricPattern` | 空 | 说明、复测 `rules` |
| 切歌时随机切换 Folia 样式 | `foliaRandom` | 关 | 改值、往返、说明、重启·歌词 |
| 自动隐藏 Folia 播放栏 | `foliaAutoHide` | 关 | 改值、往返、说明、重启·保留 |
| 跟随智能混音拍点 | `foliaBeatPulse` | 关 | 改值、说明、重启·保留 |
| 歌词偏移 | `offset` | `0` | 改值、说明、重启·歌词 |
| 桌面歌词底衬 | `deskShade` | `0` | 改值、说明、重启·窗口 |
| 移回桌面歌词时平滑移动 | `deskReturnMotion` | 开 | 改值、往返、说明、重启·保留 |
| 歌词字号 | `fontSize` | `28` | 改值、说明、重启·界面 |
| 恢复跟随（秒，0 为手动） | `follow` | `5` | 改值、说明、重启·歌词 |
| 锁定并穿透鼠标 | `lock` | 关 | 改值、说明、重启·窗口 |
| 桌面歌词字号 | `deskSize` | `32` | 改值、说明、重启·窗口 |
| 布局 | `deskMode` | `single` | 改值、说明、重启·窗口 |
| 桌面歌词透明度 | `opacity` | `95` | 改值、说明、重启·窗口 |
| 桌面歌词置顶 | `deskTop` | 开 | 改值、说明、重启·联动 |
| 桌面歌词独立配色 | `desktopIndependent` | 关 | 改值、往返、说明、重启·窗口 |
| 歌词文字 | `desktopText` | `#f2f5fa` | 改值、说明、重启·窗口 |
| 歌词高亮 | `desktopAccent` | `#83b9ff` | 改值、说明、重启·窗口 |
| 逐字高亮 | `wordByWord` | 开 | 改值、往返、说明、重启·歌词 |
| 普通歌词模拟逐字 | `simulateLyrics` | 开 | 改值、往返、说明、重启·歌词 |
| 繁体歌词 | `traditionalLyric` | 关 | 改值、往返、说明、重启·歌词 |
| 显示翻译 | `translation` | 开 | 改值、往返、说明、重启·歌词 |
| 显示罗马音 | `romaji` | 关 | 改值、往返、说明、重启·歌词 |
| 日语假名注音 | `furigana` | 关 | 改值、往返、说明、重启·歌词 |
| 主歌词字形 | `script` | `original` | 改值、说明、重启·保留 |
| 歌词对齐 | `lyricAlign` | `left` | 改值、说明、重启·歌词 |
| 对齐 | `deskAlign` | `center` | 改值、说明、重启·窗口 |
| 模拟逐字 | `deskSimulate` | 开 | 改值、往返、说明、重启·保留 |
| 首句前倒计时 | `deskCountdown` | 关 | 改值、往返、说明、重启·联动 |
| 保留歌曲名 | `deskTitle` | 关 | 改值、往返、说明、重启·歌词 |
| 看视频时隐藏 | `hideDeskVideo` | 开 | 改值、往返、说明、重启·窗口 |
| 背景 | `deskBackground` | `clear` | 改值、说明、重启·窗口 |

</details>

<details>
<summary>主题与配色（20 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 切歌自动配色 | `songThemeMode` | `off` | 改值、说明、重启·界面 |
| 仅记住本曲的主题编号或封面主色 | `songThemes` | `{}` | 复测 `lyrics` |
| 单击主题立即切换并保存，双击还会关闭窗口 | `theme` | `default` | 复测 `style` |
| 系统背景材质 | `material` | `none` | 说明、复测 `background` |
| 音频播放页背景 | `playerMaterial` | `follow` | 改值、说明、重启·界面 |
| 材质底色浓度 | `glassTint` | `125` | 改值、说明、重启·界面 |
| 播放底栏背景 | `barStyle` | `frosted` | 说明、复测 `background` |
| 播放底栏遮罩 | `barGlass` | `1` | 改值、说明、重启·界面 |
| 背景可读性保护 | `readable` | 开 | 改值、往返、说明、重启·保留 |
| 频谱配色 | `spectrumColor` | `follow` | 改值、说明、重启·界面 |
| Folia 歌词配色 | `foliaColor` | `theme` | 改值、说明、重启·歌词 |
| 明暗模式 | `appearanceMode` | `theme` | 说明、复测 `background` |
| 混合主题和封面强调色，保留主题底色 | `blendCover` | 关 | 复测 `background` |
| 让应用的深浅外观随系统变化 | `followOS` | 关 | 复测 `background` |
| 配色来源 | `coverAccent` | 关 | 说明、复测 `background` |
| 背景模糊 | `blur` | `45` | 改值、说明、重启·保留 |
| 静音视频背景 | `videoBackdrop` | 关 | 说明、复测 `background` |
| 铺满会裁切边缘，完整显示会保留原始画幅 | `backdropFit` | `cover` | 复测 `background` |
| 调整静音视频在原有背景上的覆盖程度 | `backdropOpacity` | `35` | 复测 `background` |
| 背景遮罩 | `shade` | `0` | 改值、说明、重启·保留 |

</details>

<details>
<summary>迷你模式（25 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 锁定并穿透鼠标 | `miniClickThrough` | 关 | 改值、说明、重启·保留 |
| 隐藏迷你窗口任务栏图标 | `miniSkipTaskbar` | 关 | 改值、说明、重启·保留 |
| 闲置时显示下一句 | `miniNext` | 关 | 改值、往返、说明、重启·窗口 |
| 当前句 | `miniCurrentRow` | `text` | 改值、说明、重启·保留 |
| 当前句副行 | `miniCurrentExtra` | `off` | 改值、说明、重启·窗口 |
| 下一句 | `miniNextRow` | `text` | 说明、复测 `mini` |
| 下一句副行 | `miniNextExtra` | `off` | 说明、复测 `mini` |
| 闲置文字底衬 | `miniTextShade` | 关 | 改值、往返、说明、重启·窗口 |
| 闲置时放大封面 | `miniExpandCover` | 关 | 改值、往返、说明、重启·窗口 |
| 窗口置顶 | `miniTop` | 开 | 改值、说明、重启·联动 |
| 迷你窗口兼容显示 | `miniCompatibility` | 关 | 改值、说明、重启·保留 |
| 停靠位置 | `miniEdge` | `free` | 改值、说明、重启·窗口 |
| 垂直位置 | `miniPosition` | `500` | 说明、复测 `mini` |
| 窗口宽度 | `miniWidth` | `460` | 改值、说明、重启·窗口 |
| 贴边后自动收起 | `miniHide` | 开 | 改值、说明、重启·窗口 |
| 收起延迟 | `miniHideDelay` | `500` | 改值、说明、重启·窗口 |
| 边缘保留宽度 | `miniPeekSize` | `10` | 改值、说明、重启·窗口 |
| 显示当前歌词 | `miniLyric` | 开 | 改值、往返、说明、重启·窗口 |
| 任务栏仅显示歌词 | `islandLyricOnly` | 关 | 改值、往返、说明、重启·逻辑 |
| 歌词文字对齐 | `islandLyricAlign` | `left` | 说明、复测 `mini` |
| 显示歌词背景 | `islandLyricBackground` | 开 | 往返、说明、重启·逻辑 |
| 歌词文字字号 | `islandLyricSize` | `13` | 说明、复测 `mini` |
| 迷你歌词字号 | `miniLyricSize` | `12` | 改值、说明、重启·窗口 |
| 滚轮音量步长 | `miniVolumeStep` | `5` | 改值、说明、重启·窗口 |
| 队列最多显示行数 | `miniQueueRows` | `5` | 改值、说明、重启·窗口 |

</details>

<details>
<summary>桌面（17 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 使用 Windows 原生媒体控制 | `nativeSmtc` | 关 | 说明、复测 `desktop` |
| 媒体卡片封面 | `systemMediaCover` | `off` | 说明、复测 `desktop` |
| 使用自定义缩放 | `uiZoomEnabled` | 关 | 说明、复测 `desktop` |
| 记住的比例 | `uiZoomStep` | `80` | 说明、复测 `desktop` |
| 最小化到托盘 | `minimizeToTray` | 关 | 说明、复测 `desktop` |
| 主窗口圆角兼容模式 | `mainCornerCompatibility` | 关 | 说明、复测 `desktop` |
| 隐藏任务栏图标 | `hideTaskbarIcon` | 关 | 说明、复测 `desktop` |
| 窗口按钮位置 | `titlebarSide` | `right` | 说明、复测 `desktop` |
| 隐藏全屏按钮 | `hideFullscreenButton` | 关 | 说明、复测 `desktop` |
| 使用系统的红黄绿窗口按钮，位置由 macOS 决定 | `nativeMacTrafficLights` | 关 | 模拟平台复测 `macUI` |
| 轻音的全屏命令使用独立空间 | `nativeMacFullscreen` | 开 | 模拟平台复测 `macUI` |
| 目标屏幕 | `wallpaperDisplay` | `auto` | 说明、复测 `desktop` |
| 壁纸内容 | `wallpaperStyle` | `follow` | 说明、复测 `desktop` |
| 暂停时 | `wallpaperIdle` | `dim` | 说明、复测 `desktop` |
| 壁纸遮罩强度 | `wallpaperShade` | `30` | 说明、复测 `desktop` |
| 仅在壁纸可见并能使用托盘时隐藏轻音的 Dock 图标，不修改系统 Dock 偏好 | `wallpaperMacDock` | 关 | 模拟平台复测 `macUI` |
| 关闭主窗口 | `close` | `ask` | 说明、复测 `desktop` |

</details>

<details>
<summary>动画与性能（17 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 节能模式 | `powerSave` | 关 | 改值、往返、说明、重启·性能 |
| 跟随系统减少动画 | `followSystemMotion` | 开 | 改值、说明、重启·性能 |
| 静态歌词模式 | `staticLyrics` | 关 | 改值、往返、说明、重启·性能 |
| 仅停用主页动态背景 | `stillHome` | 关 | 改值、往返、说明、重启·保留 |
| 停止动态背景 | `reduceBackground` | 关 | 改值、往返、说明、重启·逻辑 |
| 减少页面与弹窗过渡 | `reduceOverlays` | 关 | 改值、往返、说明、重启·性能 |
| 减少封面切换动画 | `reduceCollections` | 关 | 改值、往返、说明、重启·性能 |
| 减少控件反馈动画 | `reduceFeedback` | 关 | 改值、往返、说明、重启·性能 |
| 设置页即时定位 | `reduceSettingsScroll` | 关 | 改值、往返、说明、重启·逻辑 |
| Folia 帧率上限 | `visualizerFps` | `0` | 改值、说明、重启·性能 |
| 歌词画布分辨率 | `lyricRenderScale` | `1` | 改值、说明、重启·性能 |
| 歌词抗锯齿 | `lyricAntialias` | `auto` | 改值、说明、重启·性能 |
| 歌词发光兼容模式 | `glowQuantize` | `auto` | 改值、说明、重启·性能 |
| 允许后台节流 | `backgroundThrottling` | 关 | 改值、说明、重启·性能 |
| 渲染显卡 | `gpuPreference` | `auto` | 改值、说明、重启·性能 |
| 减少动画 | `reduce` | 关 | 改值、说明、重启·性能 |
| 减少列表动画 | `reduceListMotion` | 关 | 改值、往返、说明、重启·性能 |

</details>

<details>
<summary>播放控制（71 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 筛选后点歌只播放结果 | `filteredQueue` | 开 | 改值、往返、说明、重启·界面 |
| 点歌后进入 | `clickView` | `stay` | 改值、说明、重启·界面 |
| 播放音质偏好 | `playQuality` | `320000` | 改值、说明、重启·逻辑 |
| 播放时优先无损 | `preferLossless` | 关 | 改值、往返、说明、重启·逻辑 |
| MV 播放画质上限 | `mvQuality` | `720` | 改值、说明、重启·保留 |
| 平滑播放与暂停 | `smoothPause` | 关 | 改值、往返、说明、重启·联动 |
| 暂停淡出（毫秒） | `pauseFadeMs` | `75` | 说明、复测 `mix` |
| 恢复淡入（毫秒） | `resumeFadeMs` | `110` | 说明、复测 `mix` |
| 停止淡出（毫秒） | `stopFadeMs` | `200` | 说明、复测 `mix` |
| 本地音频解码失败时自动转码 | `transcodeFallback` | 开 | 改值、往返、说明、重启·播放 |
| 默认入队位置 | `queuePlacement` | `append` | 改值、说明、重启·保留 |
| 随机播放时一轮不重复 | `shuffleRoundNoRepeat` | 开 | 改值、往返、说明、重启·逻辑 |
| 播放时保持屏幕常亮 | `preventDisplaySleep` | 关 | 改值、说明、重启·逻辑 |
| 麦克风被占用时暂停播放 | `voiceInputPause` | 关 | 改值、说明、重启·逻辑 |
| 按节奏调整衔接时长 | `adaptiveMix` | 关 | 改值、往返、说明、重启·联动 |
| 过渡动画 · 屏幕圆环 | `mixRing` | 关 | 改值、往返、说明、重启·联动 |
| 过渡动画 · 歌曲卡片描边 | `mixCard` | 关 | 改值、往返、说明、重启·联动 |
| 停止播放时淡出 | `fadeStop` | 关 | 改值、往返、说明、重启·播放 |
| 切歌时保留音效参数 | `keepEffects` | 开 | 改值、往返、说明、重启·播放 |
| 显示歌曲剩余时间 | `remaining` | 关 | 改值、往返、说明、重启·联动 |
| 响度平衡 | `replay` | 关 | 改值、说明、重启·逻辑 |
| 启用 ReplayGain 后优先使用专辑增益，保留同一专辑内的强弱对比 | `albumGain` | 开 | 改值、重启·逻辑 |
| 配合 ReplayGain 使用 | `smartGain` | 关 | 复测 `mix` |
| 响度上限（LUFS） | `smartTarget` | `-14` | 说明、复测 `mix` |
| 普通切歌时在曲首渐入、曲尾渐出 | `fade` | `0` | 改值、重启·保留 |
| 记住播放进度 | `savePosition` | 开 | 改值、往返、说明、重启·播放 |
| 字幕偏移（秒） | `subtitleOffset` | `0` | 改值、说明、重启·播放 |
| 字幕字号 | `subtitleSize` | `22` | 改值、说明、重启·播放 |
| 视频结束时 | `videoMode` | `stop` | 改值、说明、重启·窗口 |
| 关闭视频后恢复原曲 | `resumeVideo` | 开 | 改值、往返、说明、重启·播放 |
| 视频播放速度 | `videoSpeed` | `1` | 改值、说明、重启·播放 |
| 快进步长（秒） | `seekStep` | `5` | 改值、说明、重启·播放 |
| 视频快进步长（秒） | `videoSeek` | `5` | 改值、说明、重启·播放 |
| 显示视频剩余时间 | `videoRemaining` | 关 | 改值、往返、说明、重启·播放 |
| 视频独立音量 | `separateVideoVolume` | 开 | 改值、往返、说明、重启·播放 |
| 隐藏视频控件（毫秒，0 为常显） | `videoHideMs` | `2400` | 改值、说明、重启·窗口 |
| 按视频比例缩放 | `pipLock` | 开 | 改值、往返、说明、重启·保留 |
| 靠近屏幕边缘时吸附 | `pipSnap` | 开 | 改值、往返、说明、重启·窗口 |
| 记住小窗位置和大小 | `rememberPip` | 开 | 改值、往返、说明、重启·窗口 |
| 双击歌曲时 | `doubleClick` | `source` | 改值、说明、重启·播放 |
| 普通模式提前缓冲下一首，等当前歌曲结束再播放 | `preload` | 开 | 改值、重启·播放 |
| 启动时自动继续播放 | `autoResume` | 关 | 改值、往返、说明、重启·播放 |
| 提前准备下一曲（秒） | `preloadSeconds` | `30` | 改值、说明、重启·保留 |
| 歌曲衔接 | `transition` | `normal` | 改值、说明、重启·播放 |
| 混音风格 | `mixStyle` | `balanced` | 说明、复测 `mix` |
| 最长重叠（秒） | `mixMax` | `32` | 说明、复测 `mix` |
| 保持音调对拍 | `mixStretch` | 开 | 往返、说明、重启·逻辑 |
| 平滑过渡到下一曲速度 | `mixGlide` | 开 | 往返、说明、重启·逻辑 |
| 最大变速幅度（%） | `mixDeviation` | `6` | 说明、复测 `mix` |
| 避开人声重叠 | `mixVocals` | 开 | 往返、说明、重启·逻辑 |
| 分轨混音 · 人声、鼓点、低频与伴奏 | `mixStems` | 关 | 说明、复测 `mix` |
| 下载或导入经过校验的 HTDemucs 权重后，在 WebGPU 上分离鼓、贝斯、伴奏与人声 | `mixNeural` | 开 | 复测 `mix` |
| 开启智能过渡与神经分轨后，每次启动最多自动尝试一次 | `mixNeuralAuto` | 关 | 复测 `mix` |
| 保护末段副歌 | `mixProtect` | 开 | 往返、说明、重启·逻辑 |
| 交接低频与滤波扫频 | `mixBass` | 开 | 往返、说明、重启·逻辑 |
| 衔接响度匹配 | `mixLevel` | 开 | 往返、说明、重启·逻辑 |
| 延迟与混响尾音 | `mixTail` | 开 | 往返、说明、重启·逻辑 |
| 允许跳过部分前奏 | `mixSkipIntro` | 关 | 往返、说明、重启·逻辑 |
| 同专辑连续播放 | `mixAlbum` | 开 | 往返、说明、重启·逻辑 |
| GPU 加速 · Beat This! | `mixGpu` | 开 | 说明、复测 `mix` |
| GPU 适配器 | `mixAdapter` | 空 | 说明、复测 `mix` |
| 暂停模型推理 | `mixSuspend` | 关 | 说明、复测 `mix` |
| 选择 Hugging Face、HF-Mirror 或填写兼容的 HTTPS 镜像地址 | `mixMirror` | `https://hf-mirror.com` | 复测 `mix` |
| 每首歌最多使用指定数量的 CPU 线程 | `mixThreads` | `3` | 复测 `mix` |
| Beat This! · 节拍 | `mixBeatModel` | 关 | 说明、复测 `mix` |
| S-KEY · 调性 | `mixKeyModel` | 关 | 说明、复测 `mix` |
| MDX-Net · 人声 | `mixVocalModel` | 关 | 说明、复测 `mix` |
| 回退淡化（秒） | `crossfadeSeconds` | `5` | 改值、说明、重启·逻辑 |
| 淡化曲线 | `crossfadeCurve` | `power` | 改值、说明、重启·保留 |
| 视频专注模式 | `videoFocus` | 关 | 改值、往返、说明、重启·播放 |
| 视频播放页隐藏专辑信息 | `videoOnly` | 关 | 改值、往返、说明、重启·播放 |

</details>

<details>
<summary>音频输出（10 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 自动选择采样率（重启生效） | `autoRate` | 开 | 改值、说明、重启·保留 |
| 处理采样率 | `rate` | `44100` | 改值、说明、重启·保留 |
| 输出设备 | `device` | 空 | 改值、说明、重启·播放 |
| 为 WASAPI 输出指定音频设备 | `nativeDevice` | 空 | 复测 `output` |
| 缩短音频缓冲以加快操作响应 | `lowLatency` | 关 | 改值、重启·保留 |
| 音源和输出采样率不同时才需要转换 | `resampleQuality` | `4` | 改值、重启·保留 |
| 输出模式 | `output` | `browser` | 说明、复测 `output` |
| 自动协商会选择设备支持的格式 | `depth` | `auto` | 改值、重启·保留 |
| 重连后恢复所选设备 | `restoreOutput` | 开 | 改值、往返、说明、重启·播放 |
| 所选设备断开时暂停 | `pauseOnDisconnect` | 关 | 改值、往返、说明、重启·播放 |

</details>

<details>
<summary>本地曲库（18 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 扫描子文件夹 | `recursive` | 关 | 改值、往返、说明、重启·保留 |
| 最短时长（秒） | `minimum` | `0` | 改值、说明、重启·保留 |
| 最近播放上限 | `historyLimit` | `500` | 改值、说明、重启·操作 |
| 记录播放历史 | `historyEnabled` | 开 | 改值、说明、重启·逻辑 |
| 计入听歌报告 | `historyReports` | 开 | 改值、说明、重启·操作 |
| 始终隐私播放 | `historyPrivate` | 关 | 改值、说明、重启·操作 |
| 明细保留时间 | `historyDays` | `0` | 改值、说明、重启·逻辑 |
| 快速跳过阈值（秒） | `historySkip` | `10` | 改值、说明、重启·逻辑 |
| 显示快速跳过的记录 | `historyShowSkips` | 开 | 改值、往返、说明、重启·逻辑 |
| 排序字段 | `sort` | 空 | 改值、说明、重启·联动 |
| 反转当前排序字段的排列方向 | `desc` | 关 | 改值、重启·联动 |
| 允许联网匹配本地歌词 | `onlineLyrics` | 开 | 改值、说明、重启·联动 |
| 歌词优先级 | `localLyricsPriority` | `local` | 改值、说明、重启·界面 |
| 歌名 | `fillTitle` | 关 | 改值、往返、说明、重启·逻辑 |
| 歌手 | `fillArtist` | 关 | 改值、往返、说明、重启·逻辑 |
| 专辑 | `fillAlbum` | 关 | 改值、往返、说明、重启·逻辑 |
| 封面 | `fillCover` | 关 | 改值、往返、说明、重启·逻辑 |
| 记住列表排序 | `rememberSort` | 开 | 改值、往返、说明、重启·界面 |

</details>

<details>
<summary>音源（10 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 使用第三方解析服务 | `javaResolvers` | 开 | 改值、说明、重启·保留 |
| 播放失败时自动换源 | `autoSwitch` | 开 | 改值、往返、说明、重启·联动 |
| 音质不足时自动换源 | `autoUpgrade` | 开 | 改值、往返、说明、重启·联动 |
| 下载失败或音质不足时自动换源 | `downloadSwitch` | 关 | 改值、往返、说明、重启·逻辑 |
| 下载换源时仅替换音频链接 | `downloadSwitchAudioOnly` | 关 | 改值、往返、说明、重启·逻辑 |
| 连续播放时跳过失败曲目 | `skipFailed` | 开 | 改值、往返、说明、重启·联动 |
| 网络重试 | `connectionRetries` | `2` | 改值、说明、重启·逻辑 |
| 连续跳过上限 | `skipLimit` | `3` | 改值、说明、重启·保留 |
| 记住各分类上次音源 | `rememberSources` | 开 | 改值、往返、说明、重启·操作 |
| 默认搜索来源 | `defaultSource` | `ALL` | 改值、说明、重启·操作 |

</details>

<details>
<summary>搜索与推荐（6 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 搜索历史上限 | `searchLimit` | `30` | 改值、说明、重启·逻辑 |
| 显示搜索建议 | `suggest` | 开 | 改值、说明、重启·操作 |
| 显示热搜 | `hotSearch` | 开 | 改值、说明、重启·操作 |
| 热搜列数 | `hotSearchColumns` | `2` | 改值、说明、重启·界面 |
| 搜索与推荐每批条数 | `pageSize` | `50` | 改值、说明、重启·操作 |
| 评论每批条数 | `commentPageSize` | `30` | 改值、说明、重启·操作 |

</details>

<details>
<summary>下载（16 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 下载音质偏好 | `downloadQuality` | `320000` | 改值、说明、重启·逻辑 |
| MV 下载画质上限 | `mvDownloadQuality` | `1080` | 改值、说明、重启·逻辑 |
| 随歌曲下载歌词 | `downloadLyrics` | 开 | 改值、往返、说明、重启·逻辑 |
| 将歌词嵌入音频文件 | `embedLyrics` | 关 | 改值、往返、说明、重启·保留 |
| 保存独立译文和罗马音 | `downloadLyricTracks` | 开 | 改值、往返、说明、重启·逻辑 |
| 保留逐字时间轴 | `verbatimTimeline` | 开 | 改值、往返、说明、重启·逻辑 |
| 额外保存逐行 LRC | `lyricLrcCopy` | 关 | 改值、往返、说明、重启·逻辑 |
| 文件名模板 | `downloadPattern` | `{artist} - {title}` | 说明、复测 `downloads` |
| 命名方式 | `customTemplate` | `{title} [{id}]` | 说明、复测 `downloads` |
| 同名文件 | `duplicate` | `rename` | 改值、说明、重启·逻辑 |
| 最大并发数 | `concurrency` | `2` | 改值、说明、重启·逻辑 |
| 总限速（KiB/s，0 不限） | `downloadLimit` | `0` | 改值、说明、重启·逻辑 |
| 紧凑下载列表 | `downloadCompact` | 关 | 改值、往返、说明、重启·界面 |
| 下载前预览 | `downloadPreview` | 关 | 改值、往返、说明、重启·界面 |
| 队列结束后 | `downloadAfter` | `none` | 改值、说明、重启·保留 |
| 预留空间（MiB） | `downloadReserve` | `100` | 改值、说明、重启·逻辑 |

</details>

<details>
<summary>常规（23 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 启动时展开播放页 | `startupPlayer` | 关 | 改值、往返、说明、重启·界面 |
| 本页使用提示 | `tipsMode` | `off` | 改值、说明、重启·界面 |
| 始终显示触屏帮助入口 | `tipsTouch` | 关 | 改值、往返、说明、重启·保留 |
| 界面语言 / Language | `language` | `zh` | 说明、复测 `preferences` |
| 按系统语言顺序选择中文或英文 | `languageSystem` | 关 | 复测 `downloads` |
| 启动后自动检查更新 | `autoCheckUpdates` | 开 | 改值、说明、重启·保留 |
| 自动下载更新，安装前询问 | `autoDownloadUpdates` | 关 | 改值、说明、重启·逻辑 |
| 启动界面 | `startup` | `restore` | 改值、说明、重启·操作 |
| 启动音量 | `volumeMode` | `last` | 改值、说明 |
| 固定音量 | `fixedVolume` | `0.9` | 改值、说明 |
| 启动页面 | `rememberLibraryPage` | 开 | 改值、说明、重启·操作 |
| 选择每次启动时打开的页面 | `fixedPage` | 空 | 复测 `preferences` |
| 固定推荐页的起始音源，其他音源保留各自的浏览状态 | `fixedSource` | 空 | 复测 `preferences` |
| 优先打开指定栏目 | `fixedSection` | 空 | 复测 `preferences` |
| 记住各页面的选项卡 | `rememberTabs` | 开 | 改值、往返、说明、重启·逻辑 |
| 记住分类和筛选条件 | `rememberFilters` | 开 | 改值、往返、说明、重启·逻辑 |
| 记住浏览位置 | `rememberScroll` | 开 | 改值、往返、说明、重启·操作 |
| 恢复上次打开的详情 | `rememberDetails` | 关 | 改值、往返、说明、重启·操作 |
| 记住设置分类和位置 | `rememberSettings` | 开 | 改值、往返、说明、重启·逻辑 |
| 记住命令面板分类 | `rememberCommandGroup` | 关 | 改值、往返、说明、重启·逻辑 |
| 恢复搜索关键词 | `rememberSearchText` | 关 | 改值、往返、说明、重启·操作 |
| 恢复页内筛选文字 | `rememberFilterText` | 关 | 改值、往返、说明、重启·逻辑 |
| 私密播放时暂停浏览记忆 | `privateBrowsing` | 开 | 改值、往返、说明、重启·逻辑 |

</details>

<details>
<summary>快捷键（15 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 暂停当前曲目，再按一次从原位置继续 | `keyToggle` | `Ctrl+F5` | 改值、重启·播放 |
| 按当前播放顺序回到上一首 | `keyPrev` | `Ctrl+ArrowLeft` | 改值、重启·播放 |
| 跳到当前播放顺序中的下一首 | `keyNext` | `Ctrl+ArrowRight` | 改值、重启·播放 |
| 按设置的步长向前回听一段，音乐和视频可分别调整步长 | `keyRewind` | `Ctrl+Alt+ArrowLeft` | 改值、重启·播放 |
| 按设置的步长跳过一段，音乐和视频可分别调整步长 | `keyForward` | `Ctrl+Alt+ArrowRight` | 改值、重启·播放 |
| 切换主窗口全屏 | `keyFull` | `F11` | 改值、重启·播放 |
| 逐步调高播放器音量 | `keyUp` | `Ctrl+ArrowUp` | 改值、重启·播放 |
| 逐步调低播放器音量 | `keyDown` | `Ctrl+ArrowDown` | 改值、重启·播放 |
| 在静音和恢复声音之间切换，保留原有音量 | `keyMute` | `Ctrl+M` | 改值、重启·播放 |
| 显示或隐藏桌面歌词浮窗，保留歌词样式 | `keyDesktop` | `Ctrl+L` | 改值、重启·播放 |
| 快速切换到迷你播放器，保留当前播放进度 | `keyMini` | `Ctrl+Shift+M` | 改值、重启·播放 |
| 调出主窗口，方便返回歌曲列表和其他功能 | `keyHome` | `Ctrl+Shift+H` | 改值、重启·播放 |
| 为命令面板和各项操作设置快捷键 | `commandKeys` | `{}` | 改值、重启·播放 |
| 启用快捷键 | `shortcutsOn` | 开 | 改值、说明、重启·播放 |
| 选歌后保留命令面板 | `queueKeepOpen` | 关 | 改值、往返、说明、重启·播放 |

</details>

<details>
<summary>网络连接（4 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 在线代理 | `proxy` | 空 | 说明、复测 `preferences` |
| 媒体连接超时（秒） | `mediaTimeout` | `15` | 改值、说明、重启·逻辑 |
| 网络缓冲容量（MiB） | `bufferMiB` | `4` | 改值、说明、重启·逻辑 |
| 预读时长（秒） | `bufferSeconds` | `0` | 改值、说明、重启·逻辑 |

</details>

<details>
<summary>存储与备份（6 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 转码容量上限（MiB） | `cacheLimit` | `512` | 说明、复测 `preferences` |
| 单独限制在线音频容量 | `streamCacheLimit` | `-1` | 改值、说明、重启·保留 |
| 转码音频清理策略 | `cachePolicy` | `trim` | 改值、说明、重启·保留 |
| 同音质重播使用内存缓存 | `memoryReplay` | 开 | 说明、复测 `preferences` |
| 短时缓存公开歌词 | `lyricMemory` | 关 | 改值、往返、说明、重启·保留 |
| 将在线音频缓存到磁盘 | `diskCache` | 关 | 改值、说明、重启·操作 |

</details>

<details>
<summary>关于（2 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 更新通道 | `updateChannel` | `stable` | 说明、复测 `preferences` |
| 跳过和延后只影响该通道的这个版本 | `updateReminder` | 空 | 复测 `downloads` |

</details>

<details>
<summary>开发者（7 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 采集运行日志 | `consoleCapture` | 开 | 说明、复测 `developer` |
| 日志写入本地文件 | `runtimeLogEnabled` | 关 | 说明、复测 `developer` |
| 追加保留当天已有内容 | `runtimeLogMode` | `append` | 复测 `developer` |
| 监控内存与 CPU | `memoryMonitor` | 关 | 说明、复测 `developer` |
| 采样写入本地文件 | `memoryLogEnabled` | 关 | 说明、复测 `developer` |
| 追加可跨启动对比 | `memoryLogMode` | `overwrite` | 复测 `developer` |
| 采样间隔 | `memoryInterval` | `2` | 说明、复测 `developer` |

</details>

<details>
<summary>播放栏、视频与媒体控制（8 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 调整音乐的播放音量 | `volume` | `0.55` | 复测 `player` |
| 暂时关闭声音，解除静音后继续使用原有音量 | `mute` | 关 | 复测 `player` |
| 控制当前歌曲结束后如何从播放队列选择下一首 | `mode` | `103` | 复测 `player` |
| 1× 为正常速度 | `speed` | `1` | 改值、重启·播放 |
| 启用视频独立音量后，单独记住观看视频时的音量 | `videoVolume` | `0.6` | 复测 `video` |
| 至少十分钟的节目可续播，跳过开头 3 秒和最后 5 秒 | `rememberLongMedia` | 开 | 复测 `player` |
| 隐藏系统媒体卡片中的曲名、专辑、歌手与封面 | `privateControls` | 关 | 复测 `player` |
| 给视频字幕加上不透明黑色底衬 | `highContrastCaptions` | 关 | 复测 `video` |

</details>

<details>
<summary>歌词舞台、分词、调谐与远程服务（14 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 保存当前歌曲的歌词分词边界，只影响本曲的歌词舞台与逐字视图 | `lyricSegments` | `{}` | 复测 `lyrics` |
| 使用 HTTPS 地址，本机回环地址也可使用 HTTP | `foliaAiEndpoint` | 空 | 复测 `remote` |
| Folia 远程服务使用的模型名称 | `foliaAiModel` | 空 | 复测 `remote` |
| 允许 Folia 发送当前歌曲的歌词原文或曲名 | `foliaAiEnabled` | 关 | 复测 `remote` |
| 选择远程 AI 协议 | `foliaAiProvider` | `openai` | 复测 `remote` |
| 只在按词排版的样式中，自动发送包含足够中文或日文的同步歌词 | `foliaAiAutoSegmentation` | 关 | 复测 `remote` |
| 仅在有同步歌词且未绑定主题时发送曲名与歌词节选，通过对比度检查后自动保存并绑定 | `foliaAiAutoTheme` | 关 | 复测 `remote` |
| 可设为 1 至 1000 次，含试连和分批请求 | `foliaAiDailyLimit` | `0` | 复测 `remote` |
| 选择播放页歌词的布局和动画 | `style` | `normal` | 复测 `style` |
| 歌词动效参数 | `foliaProfiles` | `{}` | 说明、复测 `style` |
| 选择陪听角色和场景装饰 | `tuneCharacter` | `original` | 复测 `style` |
| 跟随歌曲会按曲目自动选择场景 | `tuneScene` | `auto` | 复测 `style` |
| 让调谐的像素歌词为指定词语着色 | `tuneKeywordColors` | 开 | 复测 `style` |
| 用逗号或顿号分隔，最多采用前 16 个不同的词，每个词不超过 24 个字符 | `tuneKeywords` | `爱，梦，星，光，海，love，dream，star，light，sea` | 复测 `style` |

</details>

<details>
<summary>频谱（9 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 播放音乐时用图形展示各频段的强弱 | `spectrum` | 开 | 改值、重启·音效 |
| 选择频谱的排列方式 | `spectrumType` | `ground` | 改值、重启·音效 |
| 只绘制此频率以下的频谱 | `spectrumMax` | `10000` | 改值、重启·保留 |
| 调小可让频带排得更密，调大可让画面更简洁 | `spectrumStep` | `6` | 改值、重启·保留 |
| 平缓模式减小频带抖动，敏捷模式更快跟随鼓点 | `spectrumResponse` | `balanced` | 改值、重启·保留 |
| 让频谱的填充色逐渐变透明 | `spectrumGradient` | 开 | 改值、重启·联动 |
| 短暂保留每个频带达到的峰值，便于观察鼓点等瞬间变化 | `spectrumPeak` | 关 | 改值、重启·联动 |
| 调整频谱与背景的混合程度 | `spectrumAlpha` | `60` | 改值、重启·音效 |
| 跟随屏幕可利用高刷新率 | `spectrumFps` | `0` | 改值、重启·音效 |

</details>

<details>
<summary>音效、听感与耳机校正（40 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 选择场景会载入四项增强参数，保留均衡器、变调和设备适配 | `soundScene` | `off` | 复测 `studio` |
| 适当收敛低中频并提亮细节 | `fidelity` | `0` | 复测 `studio` |
| 加强 80 Hz 以下的低频，智能音效会根据低音能量减少过量提升 | `subBass` | `0` | 复测 `studio` |
| 利用中侧声道和短反射扩展双声道声场 | `surround` | `0` | 复测 `studio` |
| 突出短促起音并收敛持续的强音 | `punch` | `0` | 复测 `studio` |
| 耳机模拟偏离中心的听感，音箱补偿两侧声程差 | `seatMode` | `off` | 改值 |
| 以间距 2 米的双音箱为参考 | `seatPosition` | `7` | 复测 `studio` |
| 关闭时保留参数，暂停均衡器、混响等处理 | `effectsOn` | 开 | 改值、重启·音效 |
| 在当前速度下移调 | `pitch` | `0` | 改值、重启·音效 |
| 增强左右声道的差异，让声场更宽 | `stereo` | `0` | 改值、重启·音效 |
| 衰减左右声道共有的声音，常能减弱居中的人声，也可能削弱鼓和贝斯 | `karaoke` | `0` | 改值、重启·音效 |
| 设置原声和每次回声之间的毫秒数 | `echoDelay` | `300` | 改值、重启·音效 |
| 把部分回声送回延迟器 | `echoFeedback` | `25` | 改值、重启·音效 |
| 混入模拟空间反射声 | `reverb` | `0` | 改值、重启·音效 |
| 改变混响中反射声到达的间隔 | `room` | `45` | 改值、重启·音效 |
| 控制混响尾音衰减的速度 | `reverbFeedback` | `36` | 改值、重启·音效 |
| 在阈值上下各 3 dB 的范围内平滑进入压缩 | `threshold` | `-18` | 改值、重启·音效 |
| 控制超过阈值部分的压缩力度 | `ratio` | `2.5` | 改值、重启·音效 |
| 预读 128 帧，同步调节左右声道并保留约 0.5 dB 峰值余量 | `limiter` | 关 | 改值、重启·音效 |
| 十段模式调节固定频段 | `parametric` | 关 | 改值、重启·音效 |
| 设置每段中心频率的增益 | `peaks` | `[0,0,0,0,0]` | 改值、重启·音效 |
| 选定每一段需要调整的中心频率 | `centers` | `[80,250,1000,4000,12000]` | 改值、重启·音效 |
| 决定中心频率两侧受影响的范围 | `widths` | `[80,200,800,2500,6000]` | 改值、重启·音效 |
| 用一组系数对相邻采样加权，改变频率响应 | `fir` | 关 | 改值、重启·音效 |
| 按音频上下文采样率校正播放时钟和歌词，补偿 FIR 滤波器引入的延迟 | `firLatency` | `0` | 改值、重启·保留 |
| 按顺序输入系数，用逗号或空格分隔，点击应用生效 | `taps` | `[1]` | 改值、重启·音效 |
| 从左到右依次为低音、中音和高音 | `eq` | `[0,0,0,0,0,0,0,0,0,0]` | 改值、重启·音效 |
| 0 为居中，向左或向右拖动使声音偏向对应声道 | `pan` | `0` | 改值、重启·音效 |
| 衰减截止频率以下的低频 | `high` | `20` | 改值、重启·音效 |
| 衰减截止频率以上的高频 | `low` | `20000` | 改值、重启·音效 |
| 调整重复声音的音量 | `echo` | `0` | 改值、重启·音效 |
| 左右声道一起衰减强音，保留声像 | `compress` | 关 | 改值、重启·音效 |
| 将左右声道合并，单耳听歌时也能听到两侧的内容 | `mono` | 关 | 改值、重启·音效 |
| 开启后，音调随播放速度升降，暂停独立变调 | `tape` | 关 | 改值、重启·音效 |
| 按设备类型选择通用调音曲线 | `deviceVoice` | `flat` | 复测 `studio` |
| 独立启用左右耳的个人偏好曲线 | `earEnabled` | 关 | 复测 `studio` |
| 左右耳各六段，每段可调 ±4 dB | `earCurve` | `[0,0,0,0,0,0,0,0,0,0,0,0]` | 复测 `studio` |
| 按品牌和型号选择 | `ddcId` | 空 | 复测 `studio` |
| 用所选耳机型号的滤波器校正频响 | `ddcEnabled` | 关 | 复测 `studio` |
| 根据整条校正曲线的最大提升自动降低输入电平，减少叠加增强时的削波 | `ddcHeadroom` | 开 | 复测 `studio` |

</details>

<details>
<summary>ViPER 音效（54 项）</summary>

| 设置或用途 | 字段 | 默认值 | 额外界面证据 |
| --- | --- | --- | --- |
| 独立十段均衡，可与主均衡器同时工作 | `viperEq` | 关 | 复测 `effects` |
| 31 Hz 至 16 kHz 的十段增益 | `viperBands` | `[0,0,0,0,0,0,0,0,0,0]` | 复测 `effects` |
| 衰减对侧声道 | `viperBalance` | `0` | 复测 `effects` |
| 为小音箱衰减极低频并柔化高频 | `viperSpeaker` | 关 | 复测 `effects` |
| 衰减低于此频率的信号，减少小音箱的低频负担 | `viperSpeakerLow` | `140` | 复测 `effects` |
| 从此频率起轻微衰减高频，缓和尖锐感 | `viperSpeakerHigh` | `6000` | 复测 `effects` |
| 将卷积湿声送到对侧 | `viperIrCross` | `0` | 复测 `effects` |
| 校准模式按原版生成立体声混响 | `viperVerb` | 关 | 复测 `effects` |
| 在校准模式下，面积越大，反射声衰减越慢 | `viperArea` | `5` | 复测 `effects` |
| 校准模式下，宽度控制两侧反射声的分离程度 | `viperRoomWidth` | `5` | 复测 `effects` |
| 让高频在连续反射中衰减 | `viperDamping` | `32` | 复测 `effects` |
| 调整反射声电平，与卷积器湿声独立 | `viperReverbWet` | `24` | 复测 `effects` |
| 校准模式下 50% 为单位增益，100% 可增加约 6 dB | `viperDry` | `45` | 复测 `effects` |
| 压缩门限附近的过渡宽度 | `viperKnee` | `6` | 复测 `effects` |
| 增加门限附近的增益迟滞，减轻电平反复越过门限时的波动 | `viperKneeGain` | `0` | 复测 `effects` |
| 在 FET 压缩后补偿电平，默认不补偿 | `viperMakeup` | `0` | 复测 `effects` |
| 选择允许峰值高于平均电平的幅度 | `viperCrest` | `0` | 复测 `effects` |
| 根据信号持续时间自动延长恢复，减轻连续重拍带来的抽吸感 | `viperAdapt` | `0` | 复测 `effects` |
| 根据峰均比调整启动时间 | `viperAutoAttack` | 关 | 复测 `effects` |
| 信号回落后加快恢复，持续强音时放缓，减少电平晃动 | `viperAutoRelease` | 关 | 复测 `effects` |
| 根据压缩比自动设置拐点宽度，关闭后恢复手动值 | `viperAutoKnee` | 关 | 复测 `effects` |
| 按门限和压缩比计算补偿，自动补偿最多 6 dB | `viperAutoGain` | 关 | 复测 `effects` |
| 只开关本页增强，保留参数，便于对比 | `viperEnabled` | 关 | 复测 `effects` |
| 根据 ViPER4Android 2.3.4.0 的输出调整频响、动态和空间处理 | `viperReference` | 开 | 复测 `effects` |
| 默认保持低延迟 | `viperLatency` | 关 | 复测 `effects` |
| 自然提升整体低频，醇低音+结合基频和泛音 | `viperBassMode` | `natural` | 复测 `effects` |
| 自然、醇低音+和谐波以此划分低频 | `viperBassHz` | `95` | 复测 `effects` |
| 从小幅提升开始 | `viperBass` | `3` | 复测 `effects` |
| 自然提亮中高频，醇氧+增加高频泛音，XHiFi 在高频较弱时突出细节 | `viperClarityMode` | `natural` | 复测 `effects` |
| 调整选定频段的提升量 | `viperClarity` | `2` | 复测 `effects` |
| 原版响应校准下，50% 对应实测近乎透明的标准档 | `viperTube` | `0` | 复测 `effects` |
| 将一侧的低频轻微延迟后送到另一耳，减弱左右分离感 | `viperCrossfeed` | `0` | 复测 `effects` |
| 校准模式下 50% 对应原版右声道延时，更高时额外扩展声场 | `viperSurround` | `0` | 复测 `effects` |
| 差分环绕开启时生效 | `viperDelay` | `12` | 复测 `effects` |
| 模拟复古功放的圆润听感 | `viperAnalog` | `0` | 复测 `effects` |
| 从中高频合成泛音，重点补充 7.6 kHz 以上的亮度 | `viperExciter` | `0` | 复测 `effects` |
| 联动声场宽度和纵深 | `viperField` | `0` | 复测 `effects` |
| 单独调节左右声道的共同成分 | `viperCenter` | `0` | 复测 `effects` |
| 逐步将约 135 Hz 以下的低频集中到中央，减少偏向一侧的鼓声 | `viperMonoBass` | `0` | 复测 `effects` |
| 校准模式分别模拟两耳的相位、频响和反射 | `viperRoom` | `off` | 复测 `effects` |
| 低频较弱时增加厚度，低频较强时自动收回增益 | `viperDynamic` | `0` | 复测 `effects` |
| 可选择三种通用调音或 19 组设备参数 | `viperMonitor` | `buds` | 复测 `effects` |
| 实时跟随双声道平均电平，提起安静段并压低响段 | `viperAgc` | `0` | 复测 `effects` |
| 限制回放增益对安静段的最大放大倍数 | `viperMaxGain` | `4` | 复测 `effects` |
| 回放增益跟随的平均电平，以数字满幅为参考 | `viperTarget` | `-18` | 复测 `effects` |
| 用快速峰值检测和软拐点压缩突出瞬态 | `viperFet` | 关 | 复测 `effects` |
| 峰值靠近门限时逐渐压缩 | `viperThreshold` | `-18` | 复测 `effects` |
| 超过门限后的输入与输出变化之比 | `viperRatio` | `4` | 复测 `effects` |
| 缩短启动时间会更快压住鼓点，延长则保留更多起音 | `viperAttack` | `3` | 复测 `effects` |
| 控制峰值过去后压缩器恢复的速度 | `viperRelease` | `120` | 复测 `effects` |
| 两声道共用增益，限制采样点与采样间的估算峰值 | `viperCeiling` | `0` | 复测 `effects` |
| 导入 WAV 或使用 WAV 容器的 IRS | `viperImpulse` | 空 | 复测 `effects` |
| 控制卷积信号与原声的比例 | `viperWet` | `100` | 复测 `effects` |
| 调整本级输出电平 | `viperTrim` | `-3` | 复测 `effects` |

</details>

## 连接选项清单

按[独立连接配置](../../src/shared/connections.ts)列出。第一轮在内存中检查修改、非法值和重置。第二轮通过 `connections` 分组操作界面并重启。服务联调范围见[运行时观察](#运行时观察)。

| 设置 | 字段 | 默认值 | 字段校验及第二轮结果 |
| --- | --- | --- | --- |
| OBS 浏览器源 | `obs` | 关 | 字段、界面与重启通过 |
| OBS 监听端口 | `obsPort` | `32110` | 字段、界面与重启通过 |
| 透明背景 | `transparent` | 开 | 字段、界面与重启通过 |
| 显示曲名与歌手 | `showSong` | 开 | 字段、界面与重启通过 |
| 暂停时隐藏 | `hidePaused` | 关 | 字段、界面与重启通过 |
| 直播时保持主窗口动画 | `keepMotion` | 关 | 字段、界面与重启通过 |
| 单行、当前与下一行或 Folia | `layout` | `line` | 字段、界面与重启通过 |
| 直播文字对齐 | `alignment` | `center` | 字段、界面与重启通过 |
| 副歌词 | `secondary` | `translation` | 字段、界面与重启通过 |
| 主歌词字号（像素） | `size` | `54` | 字段、界面与重启通过 |
| 文字颜色 | `color` | `#ffffff` | 字段、界面与重启通过 |
| 输出延迟（毫秒） | `delay` | `0` | 字段、界面与重启通过 |
| 本机歌词服务 | `lyrics` | 关 | 字段、界面与重启通过 |
| 歌词服务端口 | `lyricsPort` | `32109` | 字段、界面与重启通过 |
| 输出译文 | `translations` | 开 | 字段、界面与重启通过 |
| 输出逐字时间 | `words` | 开 | 字段、界面与重启通过 |
| 外部歌词舞台 | `stage` | 关 | 字段、界面与重启通过 |
| 舞台端口 | `stagePort` | `32111` | 字段、界面与重启通过 |
| 外部歌词来源 | `source` | `api` | 字段、界面与重启通过 |
| PlayerCap 端口 | `capPort` | `8765` | 字段、界面与重启通过 |
| Now Playing 端口 | `nowPort` | `9863` | 字段、界面与重启通过 |
| 跟随播放器 | `player` | 空 | 字段、界面与重启通过 |
| 补偿后的时间或原始时间 | `basis` | `play_time` | 字段、界面与重启通过 |
| 保留最后的歌词 | `sticky` | 关 | 字段、界面与重启通过 |
| Discord 状态 | `discord` | 关 | 字段、界面与重启通过 |
| 应用 ID | `appId` | 空 | 字段、界面与重启通过 |
| 分享歌手 | `shareArtist` | 开 | 字段、界面与重启通过 |
| 分享专辑 | `shareAlbum` | 关 | 字段、界面与重启通过 |
| 显示播放时间 | `showTime` | 开 | 字段、界面与重启通过 |

## 其他入口与动作

下面的标识来自说明控件，包含场景参数、状态和一次性操作。每行均通过中英文说明开合检查。未将展开说明算成实际执行导入、回滚或删除等操作。

| 页面 | 控件 | 说明标识 |
| --- | --- | --- |
| 歌词 | 显示桌面歌词 | `desktop` |
| 主题与配色 | 应用到 | `scene` |
| 主题与配色 | 背景预设 | `recipes` |
| 主题与配色 | 背景来源 | `source` |
| 主题与配色 | 渲染样式 | `texture` |
| 主题与配色 | 运动方式 | `motion` |
| 主题与配色 | 自动调整对比度 | `adaptive` |
| 主题与配色 | 饱和度 | `saturation` |
| 主题与配色 | 色相 | `hue` |
| 主题与配色 | 亮度 | `brightness` |
| 主题与配色 | 对比度 | `contrast` |
| 主题与配色 | 色温 | `temperature` |
| 主题与配色 | 暗角 | `vignette` |
| 主题与配色 | 颗粒 | `grain` |
| 主题与配色 | 缩放 | `zoom` |
| 主题与配色 | 动画速度 | `motionSpeed` |
| 主题与配色 | 动态强度 | `strength` |
| 主题与配色 | 过渡时长（毫秒） | `motionFade` |
| 主题与配色 | 帧率上限 | `fps` |
| 主题与配色 | 个人背景预设 | `designs` |
| 迷你模式 | 记住位置 | `islandRemember` |
| 迷你模式 | 锁定位置 | `islandLock` |
| 桌面 | 开启动态壁纸 | `wallpaperMode` |
| 播放控制 | 工具可用范围 | `trackTools` |
| 本地曲库 | 监听全部目录 | `catalogWatch` |
| 本地曲库 | 补全缺失项 | `fillLocal` |
| 本地曲库 | 还原本地信息 | `restoreLocal` |
| 音源 | 导入后启用最后一个有效音源 | `lxSource` |
| 下载 | 音频和歌词 | `destination` |
| 下载 | MV 下载位置 | `videoDestination` |
| 存储与备份 | 媒体缓存 | `cacheUsage` |
| 存储与备份 | 缓存目录 | `cacheLocation` |
| 存储与备份 | 显示偏好 | `displayTransfer` |
| 存储与备份 | 分享与分组迁移 | `transferPrefs` |
| 存储与备份 | 导入旧版目录 | `legacyFolder` |
| 存储与备份 | 导入 LMD / JSON | `legacy` |
| 存储与备份 | 备份列表 | `backup` |
| 存储与备份 | 回滚导入 | `restore` |
| 播放引擎 | 如何看懂播放参数 | `diagnostics` |
| 播放引擎 | 解码能力 | `decoderCheck` |
| 播放引擎 | 最近播放日志 | `engineLog` |

## 复现方法

在项目根目录使用 Node.js 26 和锁文件中的依赖。共享 `out/` 的脚本按顺序执行。桌面测试会创建临时资料，连接测试会短暂使用本机回环端口。首次安装见[开发说明](../development.md)。

```powershell
npm run typecheck
npm run lint
npm test -- --maxWorkers=3
npm test -- tests/unit/settings-parity.test.ts
npm test -- tests/unit/volume-steps.test.ts
npm run build
node tests/e2e/settings-live.mjs
node tests/e2e/command-palette.mjs
node tests/e2e/video-pip.mjs
node tests/e2e/appearance.mjs --mini-settings
node tests/e2e/settings-parity-ui.mjs
node tests/e2e/settings-audit.mjs
node tests/e2e/settings-defaults.mjs
node tests/e2e/settings-revert.mjs
node tests/e2e/setting-help-ui.mjs
node tests/e2e/connections.mjs
node tests/e2e/folia-ai.mjs
node tests/e2e/effect-matrix.mjs browser wav --viper
node tests/e2e/effect-matrix.mjs browser wav --sweep
```

第二轮可按表中分组复测，例如 `node tests/e2e/settings-live.mjs player video effects studio`。完整套件按 Windows 环境设计，需要可选的 GPU 适配器和视频样本生成工具，执行连接分组时需关闭 Discord。日志中的 `PASS restart` 列出通过保存与重启比对的键，连接配置使用独立断言。

[逐字段断言](../../tests/unit/settings-parity.test.ts)从默认值枚举键。新增选项时需提供与默认值不同的合法值。界面证据可从[控件改值脚本](../../tests/e2e/settings-parity-ui.mjs)输出的 `controls.json` 复查。运行[说明与开关脚本](../../tests/e2e/settings-audit.mjs)时可将环境变量 `LIGHTMUSIC_AUDIT` 指向新的临时 JSON 文件，记录各语言的页面、标识、标签及完成往返的开关。默认只打印统计结果。不同平台和可用设备会影响可见的控件数。
