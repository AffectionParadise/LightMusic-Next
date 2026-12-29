# 大文件职责复查与并发、窗口回归

## 第七轮逐项复查 35 个文件与高并发回归

2026 年 12 月 29 日，Windows x64，Node.js 26.15.1，Electron 45.7.0。原清单包括 32 个源码和 3 个样式文件，逐项复核了访问入口、状态写入者、回调有效期、依赖和重复片段。改动其中 12 个，8 个降到 500 行以下。保留的较长文件均列出职责和后续拆分条件。

### 第七轮覆盖范围

| 版本 | 源码模块 | 样式 | 达到 500 行 | 达到 1000 行 |
| --- | ---: | ---: | ---: | ---: |
| 18 时 29 分含并行开发的初始工作区 | 1440 | 215 | 35 | 0 |
| 首次独立验证副本，基于 2bf84fc4 并加入本轮改动 | 1450 | 214 | 24 | 0 |
| 初始工作区的冻结副本合入本轮改动 | 1466 | 219 | 27 | 0 |
| 窗口复测副本，纳入截至 997efeef 的已提交改动 | 1450 | 214 | 24 | 0 |
| 菜单和编码复测副本，基于 611005f1 | 1454 | 214 | 24 | 0 |
| 19 时 21 分主工作区复查 | 1473 | 220 | 29 | 0 |

对照拆分前后使用同一个冻结工作区，避免把并行增删算作本轮效果。独立副本排除了当时尚未提交的其他功能，两个副本均保留完整源码和独立的测试运行目录。原入口减少的行数包含职责迁移。下表均采用冻结工作区口径。

| 序号 | 原入口 | 行数变化 | 处理和保留理由 |
| ---: | --- | ---: | --- |
| 1 | [src/App.tsx](../../src/renderer/src/App.tsx) | 872 | 窗口角色、页面与全局弹层共享应用状态和焦点交还顺序。保留装配，新增独立模态流程时先提取其状态和退出清理。 |
| 2 | [accounts/useAccountBrowser.ts](../../src/renderer/src/features/accounts/useAccountBrowser.ts) | 834 → 554 | 分出访问状态、请求、分页观察、导航与云盘。主钩子仍负责列表替换、返回栈和选中项。后续可单独拆播放意图。 |
| 3 | [player/Queue.tsx](../../src/renderer/src/features/player/Queue.tsx) | 822 → 484 | 抽出选择与拖放规则、键盘导航和排序。组件继续渲染虚拟行和菜单，规则统一使用队列键。 |
| 4 | [main/index.ts](../../src/main/index.ts) | 790 → 666 | 分离启动媒体、系统订阅、退出、发送方检查、曲库导入与下载队列构造。保留依赖装配和初始化顺序，新增服务时按资源归属注入。 |
| 5 | [accounts/AccountItems.tsx](../../src/renderer/src/features/accounts/AccountItems.tsx) | 741 → 616 | 分离行键盘操作和反馈菜单。保留实体卡片及当前工作区的媒体操作，待独立媒体动作的契约稳定后再拆。 |
| 6 | [history/HistoryPage.tsx](../../src/renderer/src/features/history/HistoryPage.tsx) | 727 | 历史筛选、日分组和可见行定位共用时间范围。独立报表交互增加时先拆详情区域，避免复制日期计算。 |
| 7 | [commands/extendedCommands.ts](../../src/renderer/src/features/commands/extendedCommands.ts) | 717 | 命令登记顺序决定查找和展示。保留静态定义，新动作涉及异步资源时交给领域处理器。 |
| 8 | [library/Library.tsx](../../src/renderer/src/features/library/Library.tsx) | 708 | 曲库视图路由、选区和返回焦点关联。独立的收藏或导入面板可按页面寿命再分离。 |
| 9 | [accounts/AccountPage.tsx](../../src/renderer/src/features/accounts/AccountPage.tsx) | 697 → 475 | 拆登录信息、分类及推荐的页面组合，保留栏目切换和浏览入口。复用已有实体行。 |
| 10 | [windows/playerWindows.ts](../../src/main/windows/playerWindows.ts) | 691 | 窗口实例、首次显示与关闭判定共用角色映射。保留所有权，切换动画由 playerSwitch 持有并加中断检查。 |
| 11 | [playback/renditions.ts](../../src/main/playback/renditions.ts) | 669 | 音质探测、预备轨交接与回退共用播放会话。独立增加探测策略时只拆纯判断，避免新建会话。 |
| 12 | [catalogue/HomePanel.tsx](../../src/renderer/src/features/catalogue/HomePanel.tsx) | 667 → 450 | 分出设备入口和进度组件。进度预览拥有菜单和分页入口，家庭服务入口统一发起操作。 |
| 13 | [catalogue/useCatalogueSession.ts](../../src/renderer/src/features/catalogue/useCatalogueSession.ts) | 657 → 495 | 分出头部请求、分页和响应映射。保留路由切换、历史恢复与异常反馈的协调。 |
| 14 | [downloads/downloads.ts](../../src/main/downloads/downloads.ts) | 641 → 492 | 队列保留调度和任务状态，计划、执行、文件记录、重新关联与维护分别处理。传输层独立计算网络空闲时间。 |
| 15 | [integrations/sourceAccounts.ts](../../src/main/integrations/sourceAccounts.ts) | 631 | 登录、凭据刷新和重新认证共用账号身份。后续按平台拆独立响应转换，不向界面暴露密钥。 |
| 16 | [windows/island.ts](../../src/main/windows/island.ts) | 631 | 原生条带的位置、工作区约束和唤醒共用同一窗口。新增显示器策略时优先提取矩形计算。 |
| 17 | [actions/router.ts](../../src/main/actions/router.ts) | 630 | 改为直接引用本地扫描，保留命令分组派发。参数边界仍由主进程校验器检查。 |
| 18 | [htdemucs/runtime.ts](../../src/renderer/src/audio/htdemucs/runtime.ts) | 607 | 模型、工作缓冲和设备释放共同决定显存寿命。保留同一执行上下文，新增运算后端时再划分。 |
| 19 | [nc/account.ts](../../src/services/sources/nc/account.ts) | 599 | 网易云账号协议和登录态共享平台返回值。未来按读取及写入边界分离，不提成跨来源通用字段。 |
| 20 | [player/PlaybackTools.tsx](../../src/renderer/src/features/player/PlaybackTools.tsx) | 593 | 字幕与书签共用当前曲目和浮层焦点。新增独立编辑器时分离其草稿，保留统一关闭语义。 |
| 21 | [lyrics/lyrics.tsx](../../src/renderer/src/features/lyrics/lyrics.tsx) | 578 | 歌词时钟、逐行测量与自动滚动依赖同一帧。先分离稳定的几何规则，避免另设时间源。 |
| 22 | [library/DownloadList.tsx](../../src/renderer/src/features/library/DownloadList.tsx) | 561 | 下载行、分组和批量操作共用当前可见任务。保留选区，文件核验和写回均在主进程。 |
| 23 | [island/MusicIsland.tsx](../../src/renderer/src/features/island/MusicIsland.tsx) | 553 | 条带、卡片与焦点变化共用展开状态。新增独立页面时分离内容模板，不复制显示模式。 |
| 24 | [catalogue/Discover.tsx](../../src/renderer/src/features/catalogue/Discover.tsx) | 552 | 目录卡片、实体菜单与跳转共用动作目标。保留同期布局修改，分页回退归会话。 |
| 25 | [help/appearanceHelp.ts](../../src/renderer/src/features/settings/help/appearanceHelp.ts) | 534 | 按设置键检索的外观帮助表。仅在独立语言包或按需加载时分组，保持键次序。 |
| 26 | [main/commands.ts](../../src/main/commands.ts) | 531 | 命令结构和参数检查在同一入口。保留校验与路由的分工，必要时按同类输入形状提取。 |
| 27 | [bi/account.ts](../../src/services/sources/bi/account.ts) | 526 | 哔哩哔哩当前工作区含更多动态与账号数据映射。后续按独立内容类型拆转换，保留来源会话。 |
| 28 | [catalogue/SearchPanel.tsx](../../src/renderer/src/features/catalogue/SearchPanel.tsx) | 526 → 474 | 抽出历史列表。搜索输入、提交和切换仍由面板协调，保留工作区的提示词。 |
| 29 | [library/MusicCarePanel.tsx](../../src/renderer/src/features/library/MusicCarePanel.tsx) | 520 | 曲库检查、差异比较和目标定位共用同一轮结果。后续可拆只读对比视图，写入仍用原命令。 |
| 30 | [video/video.css](../../src/renderer/src/features/video/video.css) | 518 → 191 | 视频外层保留尺寸与区域规则，控制栏、字幕及各自的断点移入专属文件，按原顺序加载。 |
| 31 | [help/effectsHelp.ts](../../src/renderer/src/features/settings/help/effectsHelp.ts) | 518 | 音效帮助按设置键组织，和外观帮助仅结构相似。保留独立数据，避免把说明合成条件分支。 |
| 32 | [annual/DatePicker.tsx](../../src/renderer/src/features/annual/DatePicker.tsx) | 508 | 日期区间、日历键盘和弹层定位依赖同一焦点。出现第二个日历入口时再共享纯区间规则。 |
| 33 | [tray/tray.css](../../src/renderer/src/features/tray/tray.css) | 508 | 托盘卡片、材质与悬停规则存在层叠关系。保留当前顺序，后续配合原生悬停和主题回归按组件拆分。 |
| 34 | [lyrics/FoliaAiConnection.tsx](../../src/renderer/src/features/lyrics/FoliaAiConnection.tsx) | 504 | 连接配置、凭据草稿与确认共用打开周期。新增独立服务后可拆字段映射，敏感值不进入日志。 |
| 35 | [catalogue/explore.css](../../src/renderer/src/features/catalogue/explore.css) | 501 → 230 | 拆目录页面和实体网格样式，原入口维持导入次序及断点。 |

### 具体缺陷和验证依据

- **账号与目录。** [账号访问测试](../../tests/unit/account-visit.test.ts)覆盖替换、续页和失效回调，修复下一页未带分类时丢失已有分类的问题。[目录分页测试](../../tests/unit/cataloguePaging.test.ts)覆盖补旧页时保留后续末页信息、相同目标再进入和失败处理。列表、详情头部与云盘各自回收请求。
- **队列。** [交互规则](../../tests/unit/queue-interactions.test.ts)使用队列键区分重复项，校验筛选、失效锚点和下一首优先级。可见范围选区操作保留仍在队列中的隐藏选择，删除过的键不会借由旧选区恢复。
- **启动、退出与扫描。** [启动恢复](../../tests/unit/startup-media.test.ts)和[退出顺序](../../tests/unit/shutdown-order.test.ts)覆盖重复退出、保存及迟到任务。[本地导入](../../tests/unit/home-import.test.ts)和曲库合并共享同一录音判断，避免同路径替换后继承旧歌词。原扫描实现的 5 个用例中有 4 个失败，包含工作线程退出码为零但无结果时一直等待。[扫描任务](../../tests/unit/scan-worker.test.ts)现只接收一次有效终态，拒绝异常消息并忽略迟到回调。实际构建检查了 `out/main/scan.js`。
- **下载状态。** [任务归属](../../tests/unit/download-ownership.test.ts)的 4 个用例修复前均失败。重叠的单项或批量选择按每个任务的最新请求生效，退出后拒绝迟到关联和新任务，异步校验期间文件被替换则丢弃旧测量。已有摘要需核对，缺少摘要的重新关联只标记未核验。
- **超时。** [传输时钟](../../tests/unit/transfer-clock.test.ts)使用临时文件、合成响应和受控时钟。原来在 1 秒网络空闲阈值下，断点、本地格式测量或限速阶段加入 1.1 秒延迟会误报超时。现在仅在等待请求和下一块数据时计时，写入背压、恢复、磁盘预检和限速不消耗网络预算。6 个用例分别检查本地等待、网络停顿、取消和截断，核对文件字节和定时器释放。该结果没有测量公网服务的延迟。
- **导出。** [导出归属测试](../../tests/unit/movie-ownership.test.ts)复现相同令牌下旧选择器影响新会话、取消过程重复清理。现在核对任务实例，重复取消共享清理过程。编码结束前复核归属，取消时保留原文件。
- **复用和依赖。** 曲库与标签入口直接调用[扫描和转换](../../src/main/playback/localConversion.ts)，去掉对播放协议入口的依赖。架构规则禁止曲库回引播放协议入口和生命周期模块导入消息装配层。对原清单和改动源码另查跨文件连续 9 行、合计至少 190 字符的相同片段，排除短行、导入和注释。这个筛查不能覆盖改名或等价实现。
- **样式。** 对照展开后的非空规则行，视频 517 行、目录 810 行顺序一致。拆分保留外层导入位置、断点和相对资源。曾在拆分中发现断点归属不符，在构建前已校正。

### 第七轮并发复测

使用[并发脚本](../../tests/integration/parallel-suites.mjs)同时执行两份完整 Vitest 与六个依次启动的 Electron 桌面场景。主副本预先构建，压力测试期间不重建产物。下表时间从脚本启动起算，单位为毫秒。重叠是脚本收到用例输出的时间落在三路进程共同运行区间，不能当作底层系统调用的精确时刻。

| 轮次 | 两份全量及进程时间 | 桌面时间和结果 | 480 秒音频读盘 | 两份共 28 次下载切源 | CPU 至少 95% 的采样 |
| --- | --- | --- | --- | --- | --- |
| 修改前，40f13c2e 与初始工作区 | 5166 项 1–192806，5387 项 20–204433 | 30–215508，6/6 | 154、207 | 28–481 | 44/44 |
| 第一次改后，独立与冻结副本 | 5215 项 3–155499，5436 项 20–157587 | 30–170676，5/6 | 80、89 | 21–97 | 27/35 |
| 窗口复测，997efeef 加本轮改动与冻结副本 | 5226 项 4–154562，5439 项 19–156595 | 28–212671，6/6 | 113、129 | 29–620 | 34/43 |
| 菜单修复后，611005f1 加本轮改动与冻结副本 | 5263/5264 项 495–197420，5440/5441 项 556–199412 | 574–214023，6/6 | 104、109 | 25–273 | 40/43 |
| VP9 修复后，同一对副本重测 | 5264 项 1–117250，5441 项 19–118171 | 33–149723，6/6 | 102、132 | 24–106 | 22/30 |

窗口复测两套分别为 382 个和 392 个测试文件。两份的 480 秒音频读盘和各 14 项切源均在三路重叠窗口内观测到。最低可用内存 30963 MiB，CPU 峰值 100%。六个场景依次为组件、桌面歌词工具栏、桌面歌词交互、桌面设置、窗口悬停和表单。全量使用项目原有 Vitest 配置，未增加超时或重试。

**VP9 超时定位。** 菜单修复后的两份套件均只在同一项 VP9 验证超过 5000 毫秒，记录为 5157、5326 毫秒。该轮最低可用内存 27547 MiB，两次读盘及各 14 次切源依然有三路重叠。额外测量用相同测试输入，探测阶段耗时曾为 1043 毫秒，取消、会话变化和扩展名检查合计约 40 毫秒，完成编码约 431 毫秒，解码约 149 毫秒。这些是另一次分段测量，不是失败当次的分解。

[VP9 管线](../../src/main/playback/vp9.ts)原来在探测时为单帧透明度额外启动一次解码进程。改为同一编码流分路，独立队列分别写入 IVF 和解码探测帧，仍检查透明、半透明和不透明三个位置。探测解码只用一个线程。正常导出不启用这条额外分支。颜色和遮罩文件并行刷新并等待两路都结束，任何一路失败都不能发布。单次复测探测 486 毫秒、整项 915 毫秒。不同时间的机器负载不同，不据此推导加速比。最终并发重测两份的 VP9 分别耗时 1309、1013 毫秒，均在三路重叠区间内。两份的读盘和各 14 次切源也都在该区间内，CPU 峰值 100%，最低可用内存 31030 MiB。重测的高占用采样占比低于失败轮次，未控制其他应用的实时调度。另跑 8 路独立 VP9 验证全部通过，耗时 1081–1348 毫秒。两项回归均保留原 5 秒上限。

前两轮两份套件分别都观察到 1 次读盘与 14 次切源重叠，CPU 峰值均为 100%，最低可用内存分别为 32376、29463 MiB。两轮读盘和切源均成功。受控超时和实际满载测量分开记录，未把耗时变化解释为固定性能提升。

首次改后 `appearance --desktop` 遇到外层桌面容器拦截点击。旧日志尾部没有保留具体目标。代码核查发现缩窗松开拖柄后可能已离开新区域，原脚本等待 320 毫秒，接近工具栏 340 毫秒的退出延迟。调整为按新边界移入阅读区一次，命中编辑状态的锁定按钮，再验证锁定效果。保留 6000 毫秒上限和独立的首次悬停测试，未使用强制点击。并发脚本增加失败阶段与目标记录。


### 窗口、界面和交付复核

- **迷你窗口。** 旧构建的 [窗口交接](../../tests/e2e/window-handoff.mjs)两次在唤醒后发现残留透明度。第二次量得主窗口位移已归零，迷你窗口内联和计算透明度均为 0，且无过渡在播放。构造移窗中断、首次显示中断、反向后旧末帧返回三条路径，[单元回归](../../tests/unit/player-switch-interrupt.test.ts)从 3 项均失败变为 3 项均通过。窗口切换开始即登记交接序号，原生调用返回和定时器回调均复核。旧日志无法确认桌面失败时具体在哪次原生调用重入。
- **快捷键。** 首次歌单按 Shift+F10 等待菜单超过 5500 毫秒。诊断版记录到焦点落在第二行，按键后 17 毫秒菜单获得焦点，8 个列表入口全部通过。正式脚本区分行焦点与队列容器代理焦点，超时记录菜单数量和窗口激活状态。后续回归复现了等待超时和关闭菜单后选区被清空。采样发现 125% 缩放下菜单已打开，列表底部被浏览器从 51.2 回调到 50.4，约 25 毫秒后菜单已关闭，快捷键可继续传给列表。另一次布局记录显示视口高度从 564 变为 565。现在仅在底部随视口变高而回调、触发节点仍有效且原纵坐标仍在行内时保留点位菜单。[滚动边界测试](../../tests/unit/menu-scroll.test.ts)另验固定高度下微滚、离开底部和横移仍关闭。账号推荐脚本首次因隔离截图目录不存在而中断，创建目录后通过。
- **桌面功能。** 账号登录与退出流程、延迟切换、推荐、视频卡片、云盘、搜索编号、懒加载、返回定位、目录重试、媒体弹窗、视频布局、家庭进度、队列计划、下载中心和托盘退出均通过。下载中心覆盖 137 个任务、批量动作和虚拟滚动。视频卡片覆盖中英文及 100% 至 200% 缩放。歌词视频验证 32 秒、768 帧、1536000 个立体声采样帧，以及 ProRes、VP9 透明度、取消和保留原文件。
- **运行方式。** 先执行 `npm run build`，再运行 `node tests/integration/parallel-suites.mjs ../latest`，其中 `../latest` 为冻结工作区副本。列表快捷键用 `node tests/e2e/list-shortcuts.mjs`，交接用 `node tests/e2e/window-handoff.mjs`。 Windows 两次交接和五档主窗口边角测试通过。随附 GStreamer 的 12 路 FLAC 管线全部成功。VP9 优化前，`node tests/integration/vp9-startup.mjs 8` 通过 8/8，耗时 1673–2690 毫秒，未见超时。 优化后重新运行 `node tests/e2e/lyric-movie.mjs`，含 240 帧 VP9、480000 个立体声 Opus 采样帧、跳转后的 Chromium 透明度和取消保留原 WebM，全部通过。菜单在 100% 和 125% 均通过滚动、键盘和焦点归还回归。
- **静态检查。** 初步合入主工作区后，类型、架构、注释和 292 项定向测试通过。独立副本与冻结副本的层间依赖检查均为 0 个问题。 以 997efeef 加本轮改动的独立版本通过生产构建、类型、lint、注释、架构和 5 组音源目录移除验证。 纳入 611005f1 和菜单修复后再次通过生产构建、类型、lint、注释、架构检查。列表快捷键连续 3 次通过全部 8 个入口，菜单指针、键盘、滚动和焦点复测通过。 VP9 进度输出清单最初未声明为非空元组，补齐类型标注后两端类型检查和受影响文件的 lint 均通过。该标注不改变运行时代码。
- **边界。** Electron 使用独立资料目录、测试数据及受控窗口拓扑，窗口、磁盘和编码器实际运行。账号与远端接口使用固定输入或模拟 IPC。未用真实账号、未测试公网播放下载、未实际插拔显示器或休眠系统，未测试 macOS 和 Linux。未打发行包。

**并行开发的影响。** 18 时 56 分工作区另有 3 项达到阈值。此后输入控件 [Inputs.tsx](../../src/renderer/src/ui/Inputs.tsx) 降到阈值以下。19 时 21 分仍有 [stage.jsx](../../src/folia/stage.jsx) 508 行和 [visualizerStartup.mjs](../../src/folia/visualizerStartup.mjs) 502 行，分别负责舞台挂载和可视化启动适配，后续应按渲染生命周期和上游适配规则复查。保留同期搜索提示、QQ 电台空结果说明和 ANGLE 软件渲染判断，分别迁入对应入口。并行工作区的 29 项不等同于独立版本的 24 项。 在独立副本定版后，分支又有其他界面和调试提交，与本轮补丁无文件重叠。本次双套件结果仅对应上述受测副本。

## 第六轮逐项复查 40 个文件与播放、窗口、曲库回归

2026 年 12 月 29 日，Windows x64，Node.js 26.15.1，Electron 45.7.0。复核原清单全部 40 项，按职责改动 19 项。**全量受测快照有 30 个源码文件和 1 个样式文件达到 500 行，随后主工作区复查为 32 个源码文件和 3 个样式文件**。原清单中的 10 项降到阈值以下。新增的 5 个复查项来自同期开发，见[主工作区差异](#主工作区差异)。本轮未改样式。没有千行文件。

### 范围与版本

以 `npm run check:architecture -- --sizes` 统计去除末尾空白后的物理行。主目录起初有 442 个已修改或新增路径，原清单有 21 项包含未提交修改。以 `67f0dda1` 建立独立副本，随后对齐 `8c8efd0c` 中的开发构建改动。独立副本只叠加本轮变更。第二份保留工作区改动，包括未提交的转场提示、采样率、音质升级、音乐岛歌词菜单和搜索提示。表中多次工作区统计来自同一轮开发的不同时点，不能把并行变化算成本轮拆分。

| 受测代码 | 源码模块 | 样式文件 | ≥500 行源码 | ≥500 行样式 | 静态依赖问题 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 初始工作区 | 1,394 | 214 | 40 | 0 | 0 |
| 独立副本 | 1,417 | 209 | 28 | 0 | 0 |
| 初次合并快照 | 1,431 | 214 | 29 | 0 | 0 |
| 更新后的合并快照 | 1,437 | 215 | 30 | 1 | 0 |
| 交付前主工作区抽查 | 1,440 | 215 | 32 | 3 | 0 |

- 共享层原有 6 个文件合计 19 行引用核心类型，现为 0。睡眠、主题、队列增量、听歌统计、混音与分轨数据在共享层声明，核心入口保留类型导出。删除整文件例外，架构用例对原 6 个文件分别构造类型导入、再导出与动态类型查询。
- 对原清单和本轮改动的源码跳过空白、短行、单行导入和单行注释，查找连续 9 行、至少 190 个字符的相同片段。两份副本都只命中账号浏览器的返回值和账号页的解构，保留这对接口。人工复核后合并音频台交换、缓冲区读取、静音、录音识别与列表选择判断。文本扫描无法证明不存在语义相同的实现。
- [托盘样式](../../src/renderer/src/features/tray/tray.css)在更新后的快照达到 508 行。窄窗口下的定时、下载和控制行共用断点，强制颜色依赖现有层叠。保留并行修改，后续独立改版时按区域分离并比对展开次序。

### 缺陷与验证

| 触发条件 | 修复与回归 |
| --- | --- |
| 预热或自然切歌就绪后，解码时长由 180 秒变为 30 秒。复用请求编号后旧播放失败 | 交换音频台前复核试听，旧失败只清理所属请求。[交接测试](../../tests/unit/handoffOwnership.test.ts)首次复现 3 项失败 |
| 相同曲库编号替换录音，视频探测时队列键改指其他曲目，失败后迟到开始通知 | 在音质回报、预备接管和视频选择前校验录音或实例，失败状态不再被旧消息清除。[会话测试](../../tests/unit/playback-ownership.test.ts)首次复现 4 项失败 |
| 同路径同大小同时间的文件更换采样指纹，或同一曲库键指向另一远端编号 | 隔离旧书签、章节、匹配和音质。保留已核验标签编辑及同一录音重扫时的用户记录。[曲库测试](../../tests/unit/library-identity.test.ts)修复前 2 项失败，增加保存重开验证。原沙箱禁止创建硬链接，移到独立临时目录后相关 6 文件 73 项通过 |
| 旧窗口延迟关闭，迷你窗口移动或缩放后旧画面迟迟未到 | 只允许当前实例处理导航和崩溃。开始移动或缩放即取消采样。[迷你检测](../../tests/unit/mini-surface-recovery.test.ts)原有两例失败，保留 1,800 毫秒截止时间 |
| 历史列表失效选择与连续重播组定位，收藏筛选时输入法使用 Esc | 按当前可见行键处理批量操作，定位时依次展开日期与重播组。输入框与窗口共用组字检查。[历史操作](../../tests/unit/history-actions.test.ts)及真实桌面回归覆盖 |
| 换曲后旧字幕对话框返回、离线任务已取消、歌词视频在追加时取消 | 对照原版本和任务实例，取消与关闭共用释放操作，迟到帧不再触发写入。[字幕测试](../../tests/unit/playback-captions.test.ts)和[导出测试](../../tests/unit/movieSession.test.ts)控制响应先后顺序 |

### 双份全量测试和桌面负载

先在独立副本完成 `npm run build`，再从该目录执行 `node tests/integration/parallel-suites.mjs ../latest`。第一次使用初始快照目录 `../work`。两份 Vitest 全量套件与 6 个 Electron 场景并行，主副本产物只读。保留既有输入、断言和截止时间。毫秒数为用例总耗时，重叠按输出抵达时刻判断。

| 轮次 | 独立副本 | 合并快照 | 480 秒读盘，毫秒 | 切源，毫秒 | 桌面 |
| --- | --- | --- | --- | --- | --- |
| 首次，与静态检查部分重叠 | 5,067 通过 | 5,264 通过，4 失败 | 121 / 83 | 25–180 | 6/6 |
| 第二次，更新合并快照 | 5,067 通过 | 5,293 通过，1 失败 | 114 / 110 | 30–296 | 6/6 |
| 第三次，QQ 与歌词均通过 | 5,067 通过，1 失败 | 5,295 通过，1 失败 | 128 / 163 | 59–630 | 5/6 |
| 第四次，重建修复后的产物 | 5,072 通过 | 5,300 通过 | 136 / 150 | 28–469 | 5/6 |
| 第五次，桌面场景全部通过 | 5,069 通过，3 失败 | 5,290 通过，10 失败 | 182 / 125 | 44–1,416 | 6/6 |
| 第六次，同一产物，记录系统负载 | 5,072 通过 | 5,300 通过 | 185 / 301 | 94–737 | 6/6 |
| 第七次，恢复任务共用完成通知 | 5,076 通过 | 5,304 通过 | 343 / 201 | 71–519 | 6/6 |

首次套件进程分别运行在第 0–143,521 和 11–146,103 毫秒，桌面至第 156,835 毫秒。两套各观察到 1 个读盘、14 个下载切源用例重叠。旧快照中的 4 个失败全部来自正在接入的 LDDC、Advanced LRC 和 LAB 歌词格式，另有频谱和背景动效 3 处类型错误、歌词测试 1 处未用导入。新快照已包含并行开发补齐的实现，先复测歌词文件 19 项通过，再跑全量。未将这些并行修复计为本人改动。

第二次两套进程分别运行在第 0–114,334 和 10–142,337 毫秒，桌面至第 149,015 毫秒，两套均观测到 1 个读盘和 14 个切源。单独重跑同样复现 QQ 目录的 `schema id`。合并快照已区分数字歌手编号与 MID，旧的曲目来源映射样本只给出歌单内容，没有正式歌手 MID。通用映射用例改用有明确身份的歌手 MID，另验数字和 MID 两入口拒绝错误响应。只在支持该分支的合并快照中加做数字编号正常、错号、纯数字 MID 及缺少 MID 的离线请求验证。定向 46 项通过，未放宽生产校验。

第三次在第 0–187,970 和 14–190,837 毫秒运行两套，桌面至第 202,593 毫秒，包含静态检查负载。两套各观察到 1 个读盘和 14 个切源。原目标均通过，另有三个失败。复核如下。

- 恢复强 ETag 下载后轮询活动数仍为 1，整例耗时 2,079 毫秒。改用与切源测试共享的[完成通知](../../tests/helpers/download-idle.ts)，订阅时立即检查，并保留每段 1,000 毫秒的截止时间与请求头、源、续传字节、文件内容断言。失败日志不能单独证明磁盘或调度器卡在某一步。
- VP9 整例 5,599 毫秒，超过 5,000 毫秒。此用例还包含探测、取消、会话变更、三次相同 WAV 的解码和产物核验。未将整例耗时归因于单次编码。现在[导出读取](../../src/main/playback/movieAudio.ts)只对固定 44 字节头、长度与文件相符的 48 kHz 双声道 PCM16 单数据块 WAV 直接分块读取。复用分轨格式检查与帧读取，检查取消和文件变化。其余输入沿用原解码器。新增[逐字节对照](../../tests/unit/moviePcm.test.ts)，同样内容带额外块时走 GStreamer。复测 VP9 八路均成功，1,682–2,276 毫秒，保留 5,000 毫秒时限。
- 迷你音量输入框等不到校验提示，6,500 毫秒超时。窗口交接和编辑框入场就绪后，对聚焦且无效的输入框派发指针离开事件，旧产物稳定复现。指针离开时保留键盘校验，真正失焦仍关闭。原始现场未记录指针事件，这次重现证明该路径足以触发同一症状。保留真实输入、可见提示、文案、焦点和无障碍关联断言。

再次构建独立副本后执行同一并发入口。另在主目录复测下载、切源与 PCM 三个文件共 119 项，全部通过。

第四次两份套件分别在第 0–155,154 和 13–156,343 毫秒完成，桌面至第 218,917 毫秒。各有 1 个读盘和 14 个切源用例发生重叠。第三次的下载、VP9 和表单问题均通过。桌面设置恢复壁纸后等待页头超过 7,000 毫秒。原实现选取第一个窗口，不能确定其身份。改为识别主窗口的 `#main` 标记，与页头可见性共用原时限。现场未记录首个窗口身份，不能据此断定壁纸窗口一定先加载。最后一轮保留相同构建产物和并发入口。

第五次两套分别在第 0–254,968 和 25–264,085 毫秒运行，桌面至第 267,245 毫秒。两套各观测到 1 个读盘和 14 个切源，主窗口识别和表单回归通过。独立副本出现 VP9、60 帧静音视频和同长度标签替换超时。合并快照在断点恢复、6 个来源的切换、重新匹配、标签替换和 VP9 失败。部分下载在超时现场已显示完成，另有恢复任务还在校验。首次日志最多显示前 12 行失败摘要，不能为未显示的用例逐一确定阻塞阶段。

第六次两套在第 0–265,533 和 20–270,649 毫秒运行，桌面至第 292,221 毫秒。两套各观测到 1 个读盘和 14 个切源。每 5 秒采样并在结束时补测一次，59 次采样中有 54 次系统 CPU 使用率达到 95%，最低可用内存 27,860 MiB。系统负载包含其他进程，不能据此归因单个请求。此次未改变代码或时限，两套和桌面全部通过。它说明第五次失败具有间歇性，不足以证明所有超时都由系统负载引起。

检查任务结束顺序后单独挂起容量查询，复现 4 项失败。原实现发布并清理文件后仍会等待剩余空间返回，显示已完成时活动数还是 1。旧查询还会覆盖后来取得的容量、切换目录后再次回到原目录的状态、关闭后的数据。现在[下载队列](../../src/main/downloads/downloads.ts)将容量显示与槽位释放分开，[曲库](../../src/main/library/library.ts)核对目录与请求次序，退出后丢弃结果。传输前的空间检查、标签核验、摘要、发布和临时文件清理仍按原顺序执行。4 例修复前全部失败，修复后随下载、恢复和 PCM 专项 236 项全部通过。第五次现场没有逐步骤计时，此验证只能确认其中一种可能的阻塞路径。

第七次重建后使用同等负载入口。重新匹配的 4 处轮询改用真实队列完成通知，保留原 1,000 毫秒预算。[并发脚本](../../tests/integration/parallel-suites.mjs)分别保留用例名称和错误阶段，每 5 秒采集整体系统负载，结束时再采集一次。

最终两套分别有 369 和 381 个测试文件，进程时间为第 2–203,381 和 25–207,587 毫秒，桌面至第 219,682 毫秒。两套各有 1 个读盘和 14 个切源用例在三路同时运行时完成。均无失败或跳过。系统 CPU 使用率峰值 100%，44 次采样中有 40 次达到 95%，最低可用内存 31,738 MiB。合并快照的总数包含 1 个仅在临时目录运行的数字歌手编号专项用例。

### 桌面与静态检查

本轮另行顺序运行 19 个桌面入口，19/19 退出成功。第七次并发验收后，再用新构建复跑下载中心和歌词视频，两个入口均通过。各项使用独立资料，未改用户资料或系统音量。

| 方向 | 入口 | 观察结果 |
| --- | --- | --- |
| 窗口与音乐岛 | `window-handoff`、`tray-quit`、`appearance --island`、`island-position`、`island-access` | 主窗、迷你、桌面歌词、画中画和音乐岛恢复。托盘退出后进程不再存活且实例锁释放。音乐岛位置 20 次往返、重启、写入失败与重试通过 |
| 曲库与命令 | `library-ui`、`list-shortcuts`、`search-return`、`favorites`、`quick-start`、`command-palette` | 实际键鼠、组字、菜单、收藏混合筛选、引导、重启与同名不同来源。命令面板覆盖 514 个命令和对应快捷键字段 |
| 历史 | `history`、`history-filters`、`history-playlist`、`history-scale` | 5 万条记录、过滤、日期与重播组、报告往返、焦点归还、删除撤销和重启通过 |
| 播放与下载 | `playback-controls`、`queue-plan`、`download-center` | 队列优先级、重复条目、重启、拖动取消、双向排序和批次操作通过 |
| 歌词导出 | `lyric-movie` | 整段 32 秒、768 帧、1,536,000 个立体声采样。ProRes 4444 和 WebM VP9 各 240 帧，核对透明通道及取消后保留旧文件。中英文及五档缩放通过 |

另在主目录执行 GStreamer 启动与 VP9 回归。12 路 FLAC 管线冷启动 2,768–2,894 毫秒，复用清单 136–219 毫秒。VP9 并发 8/8 成功，2,209–2,463 毫秒，0 超时。拆分后独立副本与更新后的合并快照均通过类型、ESLint、中文注释、11 项架构测试及 5 组移除音源的验证。5 个新增模块整理格式后另比对 esbuild 去空白转译结果，一致。

桌面运行真实 Electron，屏幕拓扑和部分来源响应由测试控制。PCM、编解码和落盘使用本地合成样本。部分会话、探测、音频时钟和取消顺序使用测试替身。未验证公网授权、真实多屏、独占声卡或其他操作系统。

### 主工作区差异

合并后逐文件比对最初 92 个代码及测试路径，恢复被第二次合并覆盖的搜索提示。快照之外主目录仍有并行开发，单列主目录复查结果，避免将冻结版本的全量结果套用到后续变更。

主目录后续并行更新了内嵌歌词实现和用例。先发现导出的函数尚未就绪，更新后又发现未提交的 MP3 测试样本缺少必填的 `format`。仅补全该字段，文件保留在工作区，未将其他人的未跟踪测试纳入提交。复验主目录类型、该文件 23 项和 ESLint 均通过。另复验主工作区的目录测试 45 项均通过。工作区仍有并行开发。

在 `a152a3bd` 后叠加本轮修复复查主目录。第七次受测代码与主目录分开统计，主目录复验类型、中文注释、相关文件 ESLint 和下载中心、恢复、切源及 PCM 的 237 项用例，全部通过。主目录比独立副本多 1 项并行开发的下载测试。交付前的主目录复查没有重新运行两份全量。对照受测合并快照，新增的 4 个复查对象均为同时编辑的文件。此处只做静态复核，保留原改动。

| 新增文件 | 行数 | 责任边界和复测要求 |
| --- | ---: | --- |
| [视频样式](../../src/renderer/src/features/video/video.css) | 513 | 播放控制的收起、减少动效和影院窗口的宽高断点共同决定可见性。分离控制条前先检查级联次序、焦点和矮窗口。 |
| [日期选择](../../src/renderer/src/features/annual/DatePicker.tsx) | 508 | 弹层定位、双月视图和日期区间编辑共存。后续优先分离定位订阅，覆盖窄宽切换、键盘游标与起止日期回写。 |
| [发现页样式](../../src/renderer/src/features/catalogue/explore.css) | 501 | 实体卡片、按钮、触摸设备和不同列宽的布局互相影响。提取卡片时需核对悬停、焦点、菜单和列宽断点。 |
| [歌词连接设置](../../src/renderer/src/features/lyrics/FoliaAiConnection.tsx) | 500 | 连接草稿、模型查询与生成共用状态。后续优先分离异步请求，核对切换服务、取消和旧请求返回后草稿不被覆盖。 |

### 逐项处置

原始、独立和合并列分别是初始工作区、独立副本与更新后的合并快照行数。链接指向原入口，拆出的实现按[源码地图](../project-layout.md#大文件复查顺序)查找。

| 序号 | 原入口 | 原始 | 独立 | 合并 | 处置和后续边界 |
| ---: | --- | ---: | ---: | ---: | --- |
| 1 | [src/App.tsx](../../src/renderer/src/App.tsx) | 872 | 745 | 872 | 保留。装配不同窗口和全局弹层，窗口订阅另有入口。下次分离主界面弹层宿主，避免影响并行的背景改动。 |
| 2 | [library/Library.tsx](../../src/renderer/src/features/library/Library.tsx) | 866 | 708 | 708 | 拆分全局按键、命令面板、收藏焦点和新手定位。主页保留页面路由，后续可独立处理历史报告往返。 |
| 3 | [audio/audio.ts](../../src/renderer/src/audio/audio.ts) | 849 | 462 | 491 | 拆出节点连线、增益、时钟、下一首预载与断流重连。接入与解绑仍由同一个播放实例执行。 |
| 4 | [accounts/useAccountBrowser.ts](../../src/renderer/src/features/accounts/useAccountBrowser.ts) | 834 | 794 | 834 | 保留。请求、返回栈和账号确认依赖访问序号。继续拆分时先隔离云盘写入，复测切账号。 |
| 5 | [history/HistoryPage.tsx](../../src/renderer/src/features/history/HistoryPage.tsx) | 826 | 727 | 727 | 拆出筛选快照及按行键解析的批量操作。下一步可按详情、报表入口拆出展示。 |
| 6 | [windows/playerWindows.ts](../../src/main/windows/playerWindows.ts) | 823 | 691 | 691 | 拆出建窗参数、首帧交接与文档事件。旧主窗口导航、失效和关闭不能断开新实例。 |
| 7 | [windows/island.ts](../../src/main/windows/island.ts) | 822 | 622 | 631 | 拆开原生窗口和桌面恢复。保留条、卡片与专注窗口的共同位置与会话，下一步核对菜单命令。 |
| 8 | [player/Queue.tsx](../../src/renderer/src/features/player/Queue.tsx) | 820 | 820 | 820 | 保留。队列展开交接、选区和拖动按出现键关联。若再扩展行操作，优先独立键盘选择并复测重复曲目。 |
| 9 | [commands/extendedCommands.ts](../../src/renderer/src/features/commands/extendedCommands.ts) | 792 | 717 | 717 | 分离偏好开关的名称、图标、可用状态和写入，保留原命令顺序。下一步分开列表命令与窗口命令。 |
| 10 | [main/index.ts](../../src/main/index.ts) | 790 | 787 | 790 | 保留服务装配和退出顺序。窗口与播放的回调已在各自领域处理。退出协议另需覆盖初始化中断和保存失败。 |
| 11 | [playback/session.ts](../../src/main/playback/session.ts) | 749 | 491 | 493 | 拆出站点播放、视频探测、交接位置和播放结果。拒绝改指其他录音的键和失败后的迟到开始事件。 |
| 12 | [accounts/AccountItems.tsx](../../src/renderer/src/features/accounts/AccountItems.tsx) | 741 | 587 | 741 | 保留。账号卡片、菜单和权限共用同一条目，工作区正扩展实体类型。待路由稳定后按实体抽取操作。 |
| 13 | [playback/renditions.ts](../../src/main/playback/renditions.ts) | 727 | 657 | 669 | 分离预备轨探测、质量回报及接管。当前音质升级、候选探测与并行改动相交，后续单独验证。 |
| 14 | [playback/playbackTools.ts](../../src/main/playback/playbackTools.ts) | 706 | 397 | 397 | 分离字幕编辑、导出与离线推理，核验对话框返回时的版本及取消状态。 |
| 15 | [accounts/AccountPage.tsx](../../src/renderer/src/features/accounts/AccountPage.tsx) | 697 | 647 | 697 | 保留。界面按账号会话呈现分区与重试。后续对照共享目录拆出专属分区操作，保留焦点来源。 |
| 16 | [catalogue/HomePanel.tsx](../../src/renderer/src/features/catalogue/HomePanel.tsx) | 649 | 649 | 649 | 保留。家庭媒体连接、确认与登录共用弹窗，后续按连接类型拆表单，复测凭据清除与连接切换。 |
| 17 | [library/library.ts](../../src/main/library/library.ts) | 644 | 497 | 497 | 分离录音合并及快照字段。曲库负责索引发布、写入版本、备份和恢复。 |
| 18 | [catalogue/useCatalogueSession.ts](../../src/renderer/src/features/catalogue/useCatalogueSession.ts) | 636 | 636 | 652 | 保留。分页、预览及补页共用请求代号，后续先分离各来源返回值的合并规则。 |
| 19 | [downloads/downloads.ts](../../src/main/downloads/downloads.ts) | 635 | 641 | 641 | 分离完成后的容量显示与队列槽位，保持入队、暂停、重试和发布的任务身份。后续优先抽取升级与重新关联的操作资格。 |
| 20 | [integrations/sourceAccounts.ts](../../src/main/integrations/sourceAccounts.ts) | 631 | 570 | 631 | 保留。登录窗口、会话恢复和来源请求关联，先验证退出和窗口重建，再拆分轮询。 |
| 21 | [actions/router.ts](../../src/main/actions/router.ts) | 630 | 615 | 630 | 保留。命令分组与 IPC 校验独立。后续优先迁出仍在分发函数内执行的目录播放流程。 |
| 22 | [library/DownloadList.tsx](../../src/renderer/src/features/library/DownloadList.tsx) | 610 | 561 | 561 | 分离拖动捕获、目标命中、取消和释放。批量操作仍共用可见行，后续可独立批次标题。 |
| 23 | [htdemucs/runtime.ts](../../src/renderer/src/audio/htdemucs/runtime.ts) | 607 | 607 | 607 | 保留 Folia 移植的计算图和 GPU 缓冲释放边界。新增网络图或独立资源周期再拆分。 |
| 24 | [nc/account.ts](../../src/services/sources/nc/account.ts) | 599 | 599 | 599 | 保留网易云适配器。订阅和评论操作与只读分页可分离，需逐项覆盖受限与空响应。 |
| 25 | [player/PlaybackTools.tsx](../../src/renderer/src/features/player/PlaybackTools.tsx) | 586 | 575 | 586 | 保留播放器工具界面。主进程的字幕和离线任务已分离，下轮按工具页独立按钮组。 |
| 26 | [lyrics/MovieSettings.tsx](../../src/renderer/src/features/lyrics/MovieSettings.tsx) | 569 | 474 | 474 | 分离透明编码探测和导出会话。取消后即使追加成功也不再写帧或封装。 |
| 27 | [lyrics/lyrics.tsx](../../src/renderer/src/features/lyrics/lyrics.tsx) | 559 | 559 | 559 | 保留。歌词定位、手动滚动与逐行测量共用时钟。新滚动模式应先独立测量和复位。 |
| 28 | [playback/autoMix.ts](../../src/main/playback/autoMix.ts) | 553 | 491 | 491 | 分离混音输入缓存与读取，失效的响应不能写回，保留当前会话的决策发布。 |
| 29 | [island/MusicIsland.tsx](../../src/renderer/src/features/island/MusicIsland.tsx) | 553 | 552 | 553 | 保留。位置菜单、时钟和时间线已有独立入口，主进程已独立处理恢复。新增交互时再核查焦点边界。 |
| 30 | [catalogue/Discover.tsx](../../src/renderer/src/features/catalogue/Discover.tsx) | 545 | 622 | 553 | 保留。详情资源操作与并行的导航改动相交，待入口稳定后复用目录操作资格。 |
| 31 | [history/HistoryList.tsx](../../src/renderer/src/features/history/HistoryList.tsx) | 543 | 395 | 395 | 拆出视口、折叠、滚动锚点及动画清理，定位重播组内记录时展开外层日期。 |
| 32 | [help/appearanceHelp.ts](../../src/renderer/src/features/settings/help/appearanceHelp.ts) | 534 | 510 | 534 | 保留。按设置键检索的外观帮助表，新分区稳定后再按栏目拆分。 |
| 33 | [main/commands.ts](../../src/main/commands.ts) | 531 | 522 | 531 | 保留。命令结构是输入校验边界。扩展领域时按判别字段分组验证非法载荷。 |
| 34 | [bi/account.ts](../../src/services/sources/bi/account.ts) | 526 | 176 | 526 | 保留。哔哩哔哩账号接入在工作区扩展，独立基线仅 176 行。后续按只读列表与写操作分别验证。 |
| 35 | [catalogue/SearchPanel.tsx](../../src/renderer/src/features/catalogue/SearchPanel.tsx) | 521 | 487 | 515 | 分离最近搜索的键盘、焦点和外部点击订阅。工作区增加自动切源提示后再次超过阈值。 |
| 36 | [library/MusicCarePanel.tsx](../../src/renderer/src/features/library/MusicCarePanel.tsx) | 520 | 519 | 520 | 保留。文件比较、引用和忽略共用一组选择，后续先分离文件行并核对范围选择。 |
| 37 | [audio/audioHandoff.ts](../../src/renderer/src/audio/audioHandoff.ts) | 519 | 448 | 452 | 分离同曲预热任务，合并音频台交换、静音和缓冲区读取。接管前复核时长。 |
| 38 | [help/effectsHelp.ts](../../src/renderer/src/features/settings/help/effectsHelp.ts) | 518 | 518 | 518 | 保留。按参数检索的音效帮助表，无独立生命周期。按新增设备或效果分类复查。 |
| 39 | [windows/miniDock.ts](../../src/main/windows/miniDock.ts) | 505 | 459 | 459 | 拆出迷你窗口取样和重试。移动或缩放开始后旧采样不再触发异常恢复。 |
| 40 | [catalogue/KugouPanel.tsx](../../src/renderer/src/features/catalogue/KugouPanel.tsx) | 505 | 404 | 404 | 分离酷狗曲谱分类、乐器和谱单筛选，详情壳与导航沿用原入口。 |

## 第五轮逐项复查 54 个文件与并发读盘、下载切换

2026 年 12 月 28 日，Windows x64，Node.js 26.15.1，Electron 45.7.0。**原清单 54 项中改动 30 项，14 项降至 500 行以下。** 工作区复查仍有 40 项达到阈值，均是原清单中的源码。没有新增同规模文件、千行文件或达到阈值的样式表。具体去留见本节末尾逐项表。

### 清单与版本

按 `npm run check:architecture -- --sizes` 的物理行数复核，计入恰好 500 行的文件。初始清单中 26 项有未提交改动。第一份是从 `1b2a2d32` 建立、随后对齐 `fbce2621` 和 `7c37b42f` 的独立副本，只叠加本轮变化。第二份是含并行开发的工作区快照。主目录在快照后仍有其他改动，因此分别列数。

| 扫描对象 | 源码 | 样式 | ≥500 行源码 | ≥500 行样式 | 静态依赖问题 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 开始时的工作区 | 1,353 | 211 | 53 | 1 | 0 |
| 独立副本 | 1,374 | 208 | 39 | 0 | 0 |
| 第二份全量测试的快照 | 1,383 | 213 | 40 | 0 | 0 |
| 主目录复查 | 1,384 | 213 | 40 | 0 | 0 |

### 两条超时路径

- **长音频。** 上轮曾在双份全量与桌面回归并发时超过 5 秒。本轮修改前用相同负载重跑，未再次触发原超时。44.1 kHz、16 位、双声道、480 秒共有 21,168,000 帧，数据区 84,672,000 字节。[帧读取](../../src/main/playback/pcmFrames.ts)按帧而非按零散字节调度，整段和区间共用。完整返回时，单次最多读 1,048,576 帧，双声道读取由上轮的 81 次降至 21 次。短读按真实字节数续读，次数可以更多。单声道倒序展开到最终缓冲区，读前读后检查取消。[可控读入测试](../../tests/unit/pcmFrames.test.ts)检查同一个底层数组、跨块、奇数字节短读、截断、取消和非法区间。[真实磁盘测试](../../tests/unit/folia-inference.test.ts)用本地合成 WAV 检查边界和最后一帧。
- **下载切换。** 原回归每 50 毫秒轮询一次，失败和开启切源后的重试各等一次。现在从队列释放运行槽位后的刷新获知完成，超时报告来源及阶段。每次操作保留 1,000 毫秒上限，并核对实耗。发布前，[传输](../../src/main/downloads/downloadTransfer.ts)只传递最终成功候选的实测格式。[发布](../../src/main/downloads/publishDownload.ts)遇标签替换就重新解析，即使文件等长。[完整摘要](../../src/main/downloads/transferPolicy.ts)和续传文件检查共用流式读取，块上限为 1 MiB。最终文件仍按全部字节计算摘要。
- **实际校验。** [下载回归](../../tests/unit/download-failover.test.ts)使用离线来源应答和 120 秒合成 WAV，调用真实解析器并在临时目录完成传输、改名、读回和 SHA-256 比对。拒绝时没有多余请求，开启切源后原曲目身份保留，实际来源按交付方记录。另以绑定录音测试时长校验。原文件未变时只解析一次，模拟标签工作线程把等长标题从 A 写成 B 后实际解析两次，最终摘要随文件内容变化。最初的普通切源样本只在发布时测量，无法覆盖复用路径，故增加这两条用例。
- **证据边界。** 读请求数、解析次数及轮询开销可以直接复核。历史超时没有当时的磁盘排队和进程调度跟踪，不能断言其中某项是唯一原因。各轮负载有波动，实测时间用于核对截止条件。未放宽测试时限、降低工作进程数或删减原有文件及来源断言。

### 并发验收

两个独立且可信的副本均准备项目依赖，主副本先完成 `npm run build`，再用 `node tests/integration/parallel-suites.mjs ../LightMusic-Next-peer`，参数替换成第二份目录。每份运行完整 Vitest 配置，Windows 每份最多 4 个工作进程。主副本同时依次执行组件、桌面歌词首次悬停、桌面歌词界面、桌面设置、窗口悬停和表单六个 Electron 场景。各用例使用独立资料或临时文件，构建不覆盖正在运行的测试产物。[并发入口](../../tests/integration/parallel-suites.mjs)记录进程区间与用例输出抵达时刻。时刻反映结果在三路重叠时被观察到，不能据此推算单次 I/O 时长。

| 阶段 | 独立副本 | 工作区快照 | 480 秒整例耗时，毫秒 | 切源整例耗时，毫秒 | 桌面结果 |
| --- | --- | --- | --- | --- | --- |
| 修复前 | 4,972 通过 | 5,078 通过，9 失败 | 132 / 91 | 108–177 | 6/6 |
| 首次复查 | 4,978 通过 | 5,128 通过 | 90 / 96 | 25–351 | 5/6，选项面板已自动收起 |
| 增加焦点和重叠检查 | 4,978 通过 | 5,128 通过 | 204 / 233 | 34–233 | 6/6 |
| 对齐新增音源和标签用例 | 4,997 通过 | 5,152 通过，1 失败 | 109 / 113 | 26–735 | 4/6，窗口悬停、表单失败 |
| 补齐依赖及清单 | 4,997 通过 | 5,153 通过 | 113 / 90 | 26–314 | 5/6，全屏退出未完成 |
| 最终同负载 | 4,997 通过 | 5,153 通过 | 83 / 84 | 22–148 | 6/6 |

最终独立副本 352 个测试文件，工作区快照 360 个，均无失败或跳过。两个套件进程与桌面场景重叠约 89 秒。两份各有 1 个目标长音频用例和 14 个切源用例在重叠期间完成。整轮含桌面尾部用时约 140 秒。音频与切源用例在五轮修复后验收中未超时，压力最高的一轮切源整例达到 735 毫秒。

### 回归与异常处理

- 修复前现场的 9 项失败位于音质回退和续传恢复。独立副本没有相同失败。更新并行开发中的代码和测试后不再出现，未计为本轮修复。后来工作区新增的精度用例直接读取本级 `node_modules/pixi.js`，不能只靠父目录解析。补齐与工作区文件摘要一致的本地依赖后重测。
- [桌面歌词](../../tests/e2e/desktop-ui.mjs)点击已成功，面板样式也已检查，读取位置时却报 `locator.boundingBox: Timeout 6000ms exceeded`。独立探针记录到原生窗口增高时，即使未继续移动鼠标也可能收到坐标为负一的离开事件，触发 340 毫秒的自动关闭。保留鼠标点击，按 Tab 后确认窗口和可见焦点，再测量中间高度、最终边界及阅读行基线。首次指针移入、真实移出、Esc、失焦回归独立执行。
- [滑动选中标记](../../tests/helpers/slide-mark.mjs)实际左边为 103.35 像素，旧用例把按钮读成 103。页签反向切换也曾比较 183.25 与 183。改为同帧比较实际边缘，每条边按 1/32 CSS 像素核对误差，仍检查中间帧、打断和邻项稳定。命令面板和共享页签重新通过。
- [表单图标](../../tests/e2e/forms.mjs)曾固定为 20 个。新增 WM 后按各音源的 manifest 对照编号，并核对全部来源入口、图标非空和唯一性。首次并发时另有一次窗口悬停脚本非零退出，当时未收齐异常上下文。新入口保留失败脚本的尾部日志，后续在同等负载下复查。另一次桌面设置在 F11 后立即发送 Esc，主进程已进入全屏但处理按键的页面可能尚未更新。现在原等待预算内同时核对原生状态、主进程快照与渲染按钮，再按 Esc 并核对三个退出状态。
- 工作区独有的账号选择器在从报告切往收藏时可能采到尚未退场的“云端记录”。等待目标按钮可访问名称后仍检查唯一触发器和完整菜单。独立副本没有这个开发中的脚本，现场副本的 100%、125%、200% 三种设备缩放模拟均通过，包含长昵称、英文与退出登录。
- 扩展 Electron 场景覆盖主窗口、队列计划、搜索返回、曲库、历史、播放控件、浏览器控件、工具提示、普通歌词和年度报告。工作室逐个检查 119 个效果编辑器和重启后的设置独立性，另含普通模式共 120 个面板检查复位和减少动效。展开拆出的两个 CSS 导入后，两份副本与各自原样式非空行逐行相同。
- 主目录一次构建因路径切换命令有误在并行修改时遇到 `canImproveAudio` 导出不匹配，随后主目录和两份隔离副本均构建成功。测试未覆盖发布包、真实跨屏、外部平台授权或物理音频设备。模拟 DPI 与离线数据独立记账。
- `npm run typecheck`、`npm run lint`、`npm run build`、`npm run test:source-modules`、`npm run check:docs`、`git diff --check` 均通过。新增共享模块从核心层反向导入类型也会被架构检查拒绝。旧有六个文件的类型兼容仍在，动态构造的外部依赖需另外人工核查。

### 主目录增量复测

并发验收完成后，主目录出现新的普通歌词校时字段、音频时钟及游客音质变更。直接运行 `npm test` 的首轮 5,176 项中有 6 项失败。单曲校时缺少非默认的往返样本和中英文说明，现已补齐正负毫秒偏移、重置和保留上限说明。另外 3 项游客音质用例随并行改动恢复，本轮没有修改游客授权判断。

校时、设置往返与游客音质专项 587 项通过。主目录再次运行全量测试，5,180 项全部通过，类型与静态检查通过。此时扫描 1,388 个源码模块和 214 个样式文件，仍有 40 项达到 500 行。此处计数包含开发中的代码，不能和上方双份验收相加。账号选择器回归中的目标页等待、校时样本与帮助说明随对应开发中功能保留在工作区，未将其余并行修改纳入本轮架构提交。

### 逐文件复核

按开始时顺序列出工作区快照。行数变化包括被移入独立模块的内容。原清单中的 `renditions.ts` 和普通歌词 `lyrics.tsx` 随其他开发变更增长，本轮保持其已有差异。

| 序号 | 文件 | 之前 | 之后 | 处理 | 复核结果 |
| ---: | --- | ---: | ---: | --- | --- |
| 1 | [features/library/Library.tsx](../../src/renderer/src/features/library/Library.tsx) | 920 | 866 | 调整 | 歌单来源计数、筛选和菜单移到 PlaylistActions，列表仍拥有选择、锚点和滚动复位。 |
| 2 | [App.tsx](../../src/renderer/src/App.tsx) | 888 | 872 | 调整 | 独立的 WindowControls 处理原生窗口按钮。弹层、路由和播放状态仍在应用根部汇合。 |
| 3 | [audio/audio.ts](../../src/renderer/src/audio/audio.ts) | 871 | 842 | 调整 | 按音频图实例连接 spectrumBus，预览和频谱不再加载整张音频图。旧图释放不能清除后来的连接。 |
| 4 | [features/player/Queue.tsx](../../src/renderer/src/features/player/Queue.tsx) | 869 | 820 | 调整 | QueueSurface 持有触发位置、焦点、尺寸监听和关闭操作。浮窗与完整队列沿用 QueueBoard，避免两套选择上下文。 |
| 5 | [main/index.ts](../../src/main/index.ts) | 863 | 790 | 调整 | 混音模型、分轨、扫描和自动过渡交给 mixServices 装配。mixInventory 拒绝过期扫描，入口仍协调启动与退出。 |
| 6 | [main/windows/playerWindows.ts](../../src/main/windows/playerWindows.ts) | 854 | 823 | 调整 | 窗口材质交给 playerSurface。重建、显隐和窗口身份仍由 playerWindows 管理，避免异步回调各自替换实例。 |
| 7 | [features/accounts/useAccountBrowser.ts](../../src/renderer/src/features/accounts/useAccountBrowser.ts) | 840 | 834 | 调整 | 喜欢列表和歌单页共用 useMemberCooldown。按服务截止时间计算剩余等待，并为过长的定时器分段重算。 |
| 8 | [features/history/HistoryPage.tsx](../../src/renderer/src/features/history/HistoryPage.tsx) | 826 | 826 | 保留 | 检查播放、详情、批量移除与报告入口。继续共用当前视图的选中集和恢复记录，聚合与索引在核心层。 |
| 9 | [main/windows/island.ts](../../src/main/windows/island.ts) | 822 | 822 | 保留 | 核对预留区、前台进程变化、移屏恢复和销毁。音乐岛位置与系统停靠共用一个窗口和恢复任务，保留同一生命周期。 |
| 10 | [features/accounts/AccountItems.tsx](../../src/renderer/src/features/accounts/AccountItems.tsx) | 794 | 741 | 调整 | 卡片网格的方向键、跨行定位和焦点移动由 accountGridKeys 处理，点击仍按原实体执行。 |
| 11 | [features/commands/extendedCommands.ts](../../src/renderer/src/features/commands/extendedCommands.ts) | 792 | 792 | 保留 | 扩展命令表保留命令编号、开关和可执行条件。使用记录移入面板侧的独立模块，不在登记表内持久化。 |
| 12 | [main/playback/session.ts](../../src/main/playback/session.ts) | 749 | 749 | 保留 | 切歌、失败恢复、自然结束和历史写入依赖同一会话号。继续由会话统一判定旧事件失效。 |
| 13 | [shared/model.ts](../../src/shared/model.ts) | 718 | 406 | 调整 | 默认偏好和 Prefs 移入 preferences。收藏、曲库页、队列等共用数据结构下移到共享契约，保留原导出。 |
| 14 | [main/playback/renditions.ts](../../src/main/playback/renditions.ts) | 715 | 721 | 保留 | 核查候选探测、切源、下一首预热和取消。保留同一会话的候选状态，避免打断并行的音质回退开发。 |
| 15 | [main/downloads/downloads.ts](../../src/main/downloads/downloads.ts) | 712 | 635 | 调整 | 保留调度和槽位回收。publishDownload 统一标签、最终校验、命名和附属文件，复用成功候选的格式测量。 |
| 16 | [main/playback/playbackTools.ts](../../src/main/playback/playbackTools.ts) | 706 | 706 | 保留 | 核查章节、字幕离线任务和播放工具命令。命令应用依赖当前曲目及工具实例，离线安装与加载仍是后续拆分点。 |
| 17 | [features/accounts/AccountPage.tsx](../../src/renderer/src/features/accounts/AccountPage.tsx) | 697 | 697 | 保留 | 账号页面保留页签、账号状态和登录入口。项目展示与按键由 AccountItems 和网格模块负责。 |
| 18 | [features/catalogue/useCatalogueSession.ts](../../src/renderer/src/features/catalogue/useCatalogueSession.ts) | 669 | 636 | 调整 | resultFocus 成对维护目录行编号、控件位置和屏幕偏移。历史栈、筛选和请求取消保留在目录会话。 |
| 19 | [main/actions/router.ts](../../src/main/actions/router.ts) | 653 | 630 | 调整 | 收藏、历史、目录、混音和存储分组集中到 commandGroups，路由和处理器不再重复列举命令。 |
| 20 | [services/sources/nc/account.ts](../../src/services/sources/nc/account.ts) | 653 | 599 | 调整 | 网易云账号的请求封装、喜欢列表、按编号还原歌曲和订阅核对移入 accountLookup。分页与操作分派留在适配器。 |
| 21 | [features/catalogue/HomePanel.tsx](../../src/renderer/src/features/catalogue/HomePanel.tsx) | 649 | 649 | 保留 | 核查家庭媒体凭证、设备列表、远控与导入预览。保持同一连接状态和确认路径，连接表单仍可独立演进。 |
| 22 | [main/library/library.ts](../../src/main/library/library.ts) | 644 | 644 | 保留 | 检查快照、写入失效、导入、恢复和提交。保留唯一写入者，文件消费不反向进入页面。 |
| 23 | [main/integrations/sourceAccounts.ts](../../src/main/integrations/sourceAccounts.ts) | 631 | 631 | 保留 | 账号修订、失效、登录窗口关闭和目录读取继续共享会话身份。平台字段解析只由各音源负责。 |
| 24 | [features/library/DownloadList.tsx](../../src/renderer/src/features/library/DownloadList.tsx) | 610 | 610 | 保留 | 核对排序、选择、任务阶段与菜单。沿用 downloadListModel 和 downloadJob，未再复制任务操作资格。 |
| 25 | [audio/htdemucs/runtime.ts](../../src/renderer/src/audio/htdemucs/runtime.ts) | 607 | 607 | 保留 | 核对 WebGPU 绑定、调度和资源回收。保留有上游来源与许可的运行时，未变更推理内核。 |
| 26 | [features/library/MusicCarePanel.tsx](../../src/renderer/src/features/library/MusicCarePanel.tsx) | 606 | 520 | 调整 | 章节读取和分组操作分别交给 MusicChapters、MusicGrouping，两者复用已有曲库工具契约。 |
| 27 | [features/player/PlaybackTools.tsx](../../src/renderer/src/features/player/PlaybackTools.tsx) | 595 | 586 | 调整 | 睡眠计时器与播放工具共用 ToolsDialog 的遮罩、关闭、焦点和无障碍属性。保留各自滚动容器。 |
| 28 | [main/commands.ts](../../src/main/commands.ts) | 580 | 525 | 调整 | 无参数命令清单复用于共享类型和运行时校验。有参数命令仍单独校验结构与取值。 |
| 29 | [folia/stage.jsx](../../src/folia/stage.jsx) | 574 | 494 | 调整 | stageStatus 接管实际渲染后的模式提交、就绪探测和错误回报。保留本地适配及许可，未修改上游副本。 |
| 30 | [features/lyrics/lyrics.tsx](../../src/renderer/src/features/lyrics/lyrics.tsx) | 574 | 602 | 保留 | 普通歌词的滚动、拖动和逐字时钟仍由同一舞台驱动。保留并行开发中的行高和调参变更。 |
| 31 | [features/lyrics/MovieSettings.tsx](../../src/renderer/src/features/lyrics/MovieSettings.tsx) | 569 | 569 | 保留 | 检查时间范围、透明画布探测、进度和取消。保留与当前导出令牌绑定的面板，编码仍由后台处理。 |
| 32 | [features/settings/AutoMixPanel.tsx](../../src/renderer/src/features/settings/AutoMixPanel.tsx) | 556 | 494 | 调整 | BlendPreview 单独绘制混音预览，设置页面只管理配置和预览输入。 |
| 33 | [main/playback/autoMix.ts](../../src/main/playback/autoMix.ts) | 553 | 553 | 保留 | 核查候选对、预测、淡入淡出和撤销。服务装配移出主入口，过渡时序保留一个执行者。 |
| 34 | [features/island/MusicIsland.tsx](../../src/renderer/src/features/island/MusicIsland.tsx) | 553 | 553 | 保留 | 检查桥接订阅、布局、主题取色与表面。独立窗口保留单一时钟和销毁路径。 |
| 35 | [features/catalogue/SearchPanel.tsx](../../src/renderer/src/features/catalogue/SearchPanel.tsx) | 552 | 521 | 调整 | searchTarget 负责链接识别与搜索目标校验。输入、结果呈现与导航留在面板。 |
| 36 | [core/playHistory.ts](../../src/core/playHistory.ts) | 548 | 496 | 调整 | historyRecord 校验旧历史行、数值与结束原因。实时累计、结束和会话去重仍由 playHistory 负责。 |
| 37 | [features/catalogue/Discover.tsx](../../src/renderer/src/features/catalogue/Discover.tsx) | 545 | 545 | 保留 | 目录浏览共用 Station、详情头与目录会话。核对返回及空结果，未增加平台专用页面。 |
| 38 | [features/history/HistoryList.tsx](../../src/renderer/src/features/history/HistoryList.tsx) | 543 | 543 | 保留 | 历史列表保留行选择、键盘移动和定位。聚合、索引与筛选仍在核心层。 |
| 39 | [features/commands/CommandPalette.tsx](../../src/renderer/src/features/commands/CommandPalette.tsx) | 527 | 495 | 调整 | useCommandUsage 管理置顶、最近使用、频次及本地恢复。只保存命令标识和计数，未写入搜索文本。 |
| 40 | [services/sources/bi/account.ts](../../src/services/sources/bi/account.ts) | 526 | 526 | 保留 | 核查哔哩哔哩账号刷新、动态与音频合集。现场副本含独立开发的扩展，保留其接口和分页约束。 |
| 41 | [features/annual/annualArt.ts](../../src/renderer/src/features/annual/annualArt.ts) | 525 | 330 | 调整 | posterBackgrounds 负责海报底图绘制。统计内容和布局仍按原风格渲染。 |
| 42 | [features/annual/DatePicker.tsx](../../src/renderer/src/features/annual/DatePicker.tsx) | 525 | 499 | 调整 | calendarGrid 统一网格起点、月份、边界和周期标题。焦点、草稿与选择仍在日期控件中。 |
| 43 | [audio/audioHandoff.ts](../../src/renderer/src/audio/audioHandoff.ts) | 519 | 519 | 保留 | 检查音频交接和取消。旧节点释放、渐变和新路由接管继续按同一交接状态处理。 |
| 44 | [features/settings/help/appearanceHelp.ts](../../src/renderer/src/features/settings/help/appearanceHelp.ts) | 518 | 518 | 保留 | 外观帮助按设置键和中英文对照维护，属于可检索的数据表，保持原有检索顺序。 |
| 45 | [features/settings/help/effectsHelp.ts](../../src/renderer/src/features/settings/help/effectsHelp.ts) | 518 | 518 | 保留 | 音效帮助同样按字段组织，未把静态说明混入运行时音频图。 |
| 46 | [services/sources/qq/account.ts](../../src/services/sources/qq/account.ts) | 516 | 481 | 调整 | QQ 账号的不感兴趣条目过滤交给 accountFilters，保留该来源的字段规则。 |
| 47 | [features/catalogue/PlaylistHeader.tsx](../../src/renderer/src/features/catalogue/PlaylistHeader.tsx) | 513 | 420 | 调整 | 评论用户资料卡与头像交给 CommentProfile，目录页头仍负责实体信息和操作区。 |
| 48 | [core/historyView.ts](../../src/core/historyView.ts) | 510 | 335 | 调整 | historyIndex 管理历史行索引、分组和派生视图构造。原入口保留查询接口。 |
| 49 | [main/windows/miniDock.ts](../../src/main/windows/miniDock.ts) | 505 | 505 | 保留 | 复核迷你窗口停靠、边界恢复和移屏，继续由同一表面持有原生位置。 |
| 50 | [features/catalogue/KugouPanel.tsx](../../src/renderer/src/features/catalogue/KugouPanel.tsx) | 505 | 505 | 保留 | 核查酷狗专用结果的分类与打开动作。保留来源特有字段，通用实体仍走目录详情。 |
| 51 | [features/lyrics/studio.css](../../src/renderer/src/features/lyrics/studio.css) | 505 | 231 | 调整 | 按原顺序拆出 studioShell 与 studioPreview，主样式保留选择列表及容器适配，逐行复核层叠结果。 |
| 52 | [services/sources/kg/feeds.ts](../../src/services/sources/kg/feeds.ts) | 504 | 434 | 调整 | 酷狗收藏视频读取移入 accountVideos，保留列表身份和来源专有字段。 |
| 53 | [ui/Popups.tsx](../../src/renderer/src/ui/Popups.tsx) | 500 | 432 | 调整 | menuPlacement 统一菜单锚点、可用空间、子菜单翻转和退出位置。弹层仍处理焦点与输入。 |
| 54 | [ui/Tooltip.tsx](../../src/renderer/src/ui/Tooltip.tsx) | 500 | 445 | 调整 | hintTitles 管理原生标题与迟到的 SVG 标题。观察器和节点类型来自实际文档，提示生命周期仍由 Hints 持有。 |

## 第四轮逐项复查 77 个文件与桌面歌词工具栏

2026 年 12 月 28 日，在 Windows x64、Node.js 26.15.1、Electron 45.7.0 下复查。**原清单 77 项中，44 项发生了本轮代码或样式改动，24 项降至 500 行以下。** 当前工作区仍有 54 项达到阈值，其中 53 项来自原清单。没有千行文件。上一轮记录的桌面歌词首次悬停超时已复现并修复。

### 范围和结果

运行 `npm run check:architecture -- --sizes`。沿用第三轮的物理行口径，恰好 500 行计入。工作区开始时有 40 个目标文件已带改动。独立副本最初基于 `b70a7e99`。先后对齐画中画、圆角、媒体和反馈表单提交，随后合入普通歌词与表单修订，最终代码核对基于 `28b47a3b`，只叠加本轮改动。两份代码都做检查，以区分既有差异、并行开发和本轮影响。表中行数记录本次工作区快照，入口缩短包含移往新文件的内容。

| 快照 | 扫描源码 | 扫描样式 | ≥500 行源码 | ≥500 行样式 | 静态依赖问题 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 完成拆分的工作区 | 1,351 | 211 | 53 | 1 | 0 |
| 独立副本 | 1,340 | 206 | 50 | 1 | 0 |

原清单四份样式均低于 500 行。另行复查并行修改后达到 505 行的 [studio.css](../../src/renderer/src/features/lyrics/studio.css)。它按工作室容器、预览和参数区共同约束短窗口布局。本轮保留其层叠关系，已回测普通歌词参数与预览。新拆出的文件均未达到阈值。

### 首次移入后工具栏未显示

1. **复现。** 隔离资料启动 Electron，将桌面歌词在 320 与 400 像素宽之间切换。高度先设为 136，等到内容区等于阅读区高度加工具条高度。分别在就位时、下一帧、再过四帧只移动一次指针，共 5、5、3 轮。旧构建在原 3.5 秒时限内通过 9 轮，超时 4 轮。
2. **原因。** [主进程](../../src/main/windows/hintRegions.ts)把移动和尺寸变更合并到 16 毫秒后的回调。一次跟踪中，3,914 毫秒收到原生移动，3,918 毫秒命中阅读区，3,919 毫秒前一轮布局同步按系统指针坐标补发移出。阅读区收到坐标为负一的移出，取消了 100 毫秒的进入等待。自动化指针与系统指针的位置可以不同。
3. **修复。** 同步等待期间，Chromium 在当前内容区内收到移动、进入或按下时确认这一次边界，保留显示器裁剪同步。窗口外移动不确认命中，下一次位置变化仍检查指针。拖动中由[桌面窗口](../../src/main/windows/desktop.ts)保留捕获。移除组件用例中固定等待四帧的补偿，原时限不变。
4. **复测。** 同一探针 13/13 通过。加入透明度与指针可操作性断言后，修复构建连续三组共 39/39 通过。补上窗口外坐标判断后，独立副本与实际工作区各通过 13/13。合并圆角改动后独立副本又通过 13/13。[计时测试](../../tests/unit/windowHintRegions.test.ts)覆盖裁剪、再次移动、拖动和关闭取消。[组件测试](../../tests/e2e/components.mjs)实际点击字号和显示选项。运行 `npm run test:desktop` 可复测，已有构建可单跑 `node tests/e2e/desktop-toolbar.mjs`。

### 依赖与行为核对

- [共享输出取值](../../src/shared/output.ts)统一迁移、偏好校验、设置、音频图和 WASAPI 的采样率与位深。偏好校验解除对原生进程启动模块的依赖。[路由回归](../../tests/unit/outputRoute.test.ts)使用可控节点验证就绪前切换、旧会话、暂停、设备切换和关闭。实体音频设备能力另行验证。
- [队列](../../src/shared/queue.ts)和[歌词行](../../src/shared/lyricLine.ts)的跨层数据类型独立于算法。[架构回归](../../tests/integration/architecture.mjs)新增音源反向依赖调度、下载和集成引用 IPC、音频引用控件的反例。静态规则不推断运行时拼接的路径。
- [导入预览](../../src/main/library/legacyPreview.ts)等待确认后，曲库按提交时的收藏重建索引。回归在确认期间新增同一收藏，提交后和重新加载后都只有一份。[目录追加](../../tests/unit/appendCatalogue.test.ts)分别覆盖有序歌单重复、缺失位置、榜期变化、重复搜索页和无结果失败。
- 两份代码各比对 4 组按相对导入顺序展开并归一化空白的样式文本，拆分前后相同。[Folia 缓存](../../scripts/folia.mjs)递归登记相对样式导入。两份代码中 HTDemucs 原模块与拆分版本各 49 组导出值及函数参数组合逐项相等，覆盖单精度与半精度生成文本。未据此推断 GPU 实测性能。
- [封面浏览器](../../src/renderer/src/features/player/coverBrowser.css)的常规标题最多两行，紧凑布局为单行。原测试统一要求单行省略，分开验证后，在 Segoe UI、100% 缩放、短中文标题上发现两种布局都有像素差异。负字距会使字形越过裁剪边缘。沿行内方向等量增加内边距并扣除外边距，保持行宽和垂直裁剪。125% 缩放下思源字体英文样本的下伸笔画仍缺 7 个设备像素，标题改用封面文字区相同的 1.46 倍行高。对照放开裁剪的截图，并检查超长标题行数和溢出。导航测试分别核对固定行标记的平移和可换行标记的四个位置、尺寸属性，逐一比较时长和曲线。
- 迷你窗口挂载后，原生过渡仍可能在继续。提示测试曾在“展开主窗口”处超时，现与窗口悬停测试共用[交接检查](../../tests/helpers/mini-ready.mjs)。在主窗口隐藏、迷你窗口屏幕位置和渲染透明度就位后操作。该用例验证稳态，独立的桌面歌词测试仍覆盖刚改完尺寸的首次进入。
- [长音频读取](../../src/main/playback/stemPcm.ts)在两份全量套件与桌面脚本并行时，480 秒样本曾超过默认 5 秒时限。44.1 kHz 双声道 16 位文件直接分块读入预分配数组，84,672,000 字节的数据区从 646 次读调用降至 81 次，未增加整段复制。单声道继续小块展开。返回前复核取消状态，[边界测试](../../tests/unit/folia-inference.test.ts)新增末帧左右声道逐值检查。

### 验收记录

| 检查 | 结果与证据 |
| --- | --- |
| 静态检查 | 分阶段在两份代码上运行 `npm run typecheck`、`npm run lint` 和 `npm run check:architecture -- --sizes`。架构 9 项、中文注释规则 5 项通过。首次检查暴露的重复诊断、旧路径、再导出、测试字节类型与多余导入已修正。 |
| 构建 | 两份代码均通过 `npm run build`。在独立副本单独修改选择器子样式时，Folia 的缓存键改变。恢复原内容后缓存键复原。构建保留第三方依赖的 Rollup 注解提示。 |
| 全量自动化 | 独立副本 346 个文件、4,970 项通过。工作区 352 个文件、5,063 项通过。两边各自运行 `npm test`，使用项目默认配置，未跳过用例。 |
| 媒体用例 | 并行修改后的工作区首轮有 5 项失败。4 项网易云离线成功样本缺当次下载许可，补齐字段后保留拒绝与缺少许可用例。QQ 二跳限制在运行期间更新，在新代码单测和全量中复核。后续发现酷狗备用镜像的旧样本只有 ID3 标记，无法读取时长，改用 4 秒本地合成波形和真实长度，保留中断、续传、变更版本、字节和校验和断言。四个相关文件定向 212 项通过。 |
| 音源可移除性 | 两份代码的 `npm run test:source-modules` 各通过 5 组，覆盖单一、多个和全部来源目录缺失。 |
| 桌面歌词和窗口 | 实测首次悬停、选项点击、预览、设置、拖动、交接、窗口圆角、音乐岛、迷你窗口、画中画退出与循环重开。双语导航在改变方向和减少动效下均通过。提示测试覆盖混合 DPI 模拟、缩放、失焦、移动、内嵌参数页和首次错误。 |
| 页面与交互 | 主界面、表单、控件、设置分组、队列、历史、听歌报告、曲库、LX、菜单、面板、行操作、普通歌词、播放器和工作室均有实窗回归。曲库脚本改用模块解析定位 Pixi，适配上层依赖目录。工作室逐一打开 119 个效果设置，含普通歌词的 120 个面板验证重置与动效。折叠场景 machi 曾只采到 2 个高度，原断言单独复测采到 4 个，位置偏差为零。 |
| 视口 | [视口测试](../../tests/e2e/viewport-layout.mjs)共 14 组中英文、设备和应用缩放组合，最小 CSS 视口 345×245。设备及页面缩放均覆盖 100%、125%、150%、175%、200%。[文字像素](../../tests/e2e/text-edges.mjs)按 5 档缩放、5 种字体和 59 个标签检查中英文及长文本。[封面浏览器](../../tests/e2e/player-choices.mjs)按 1366×768、1920×1080、2560×1440、1100×800、950×720 依次设置上述五档应用缩放，实际 CSS 视口分别为 1367×770、1536×865、1706×961、628×458、475×361，均未检出裁切，重开和重启状态通过。 |
| 文档和差异 | 运行 `npm run check:docs`，核对本轮文件链接、原有报告、命令及表单。分组检查 `git diff --check`，独立副本的前四批共 144 个代码、样式、配置与测试文件逐项比对待提交内容，后补的音源样本类型约束单独核对。 |

### 失败复现和测试范围

- 双份全量与 Electron 回归同时运行时，独立副本的 480 秒 PCM 边界用例超过 5 秒，工作区下载切换有 5 项在原等待时限内未完成。保留时限和断言，后续分别运行。未重复双份套件叠加桌面脚本的相同压力，不能据此推断任意负载下均无超时。
- 工作区有并行修改。一次测试启动后新增了 WM 音源目录，运行中的清单和磁盘一度不一致，5,061 项中有 1 项失败。随后的定向回归尚缺 WM 下载切换样本，另有 1 项失败。480 秒 PCM 在此次定向回归中耗时 64 毫秒。并行开发补齐登记后，目录、长音频与下载切换 48 项复测通过。随后全量 5,063 项中余 1 项缺 WM 离线搜索样本。补入仅用于目录解析的虚构元数据，按 SourceId 检查样本表，避免再把漏登误报为服务不可用。WM 适配器及配套样本留在并行工作区。独立副本只提交通用类型约束，补充约束后独立复测 28 项搜索相关测试通过，双方均复核类型。
- 在工作区复查规范时，Electron Vite 自动生成的临时配置文件头被当作手写注释。按构建器的根目录、文件名、13 位毫秒时间戳和后缀限定范围，保留正式配置、本地配置和子目录脚本的检查。保留生成文件复测，增加[正反例](../../tests/integration/comments.mjs)。
- 36 组桌面测试入口分阶段执行。独立副本主要覆盖 `appearance` 的桌面、组件、表单、设置与音乐岛模式，以及 `desktop-toolbar`、`desktop-settings`、`main-corners`、`window-hover`、`window-handoff`、`app`、`queue-plan`、`history`、`library-ui`、`settings-organization`、`lx-ui`、`normal-lyrics`、`regular-motion` 和 `viewport-layout`。补测 `row-actions`、`ui-motion`、`navigation-motion`、`vertical-navigation`、`menu-motion`、`list-feedback`、`list-panels`、`browser-ui`、`tooltips`、`studio --all`、`studio-motion`、`history-filters`、`history-playlist` 和 `annual`。`lx-batch` 只在工作区存在，按工作区版本验证。`text-edges` 与 `player-choices` 在修正标题后用工作区构建通过。复现入口为 `node tests/e2e/<脚本名>.mjs`，参数放在文件名后。

桌面回归使用隔离资料和本地样本。界面测试用 Electron 与 Playwright 操作实际窗口，自动化输入、设备缩放和窗口环境各有局限。没有实测物理跨屏、外接独占音频设备、第三方账号登录、在线录音播放下载、跨系统安装包和发行流程。未将模拟服务响应或本地波形作为平台授权或联网成功的证据。高并发编解码器数据沿用前几轮原始记录。

### 逐文件复核

按开始时行数排序。行数相同的文件可能调整了依赖或接线。未改动的复杂控制器仍列出应优先关注的边界。

| 序号 | 文件 | 起始行数 | 复查行数 | 处理 | 结论 |
| ---: | --- | ---: | ---: | --- | --- |
| 1 | [App.tsx](../../src/renderer/src/App.tsx) | 963 | 888 | 调整 | 将主菜单交给 MainMenu，窗口外壳保留面板栈、快捷键装配和播放页切换。后续可按窗口角色继续分离。 |
| 2 | [features/library/Library.tsx](../../src/renderer/src/features/library/Library.tsx) | 939 | 920 | 调整 | 提取 usePlaylistOrder，侧栏读取同一初始排序。路由、返回焦点和曲目选区仍共用当前页面。 |
| 3 | [features/history/HistoryPage.tsx](../../src/renderer/src/features/history/HistoryPage.tsx) | 921 | 826 | 调整 | 提取 useHistoryMemory 和 HistoryStatus，区分普通浏览记忆与报告返回快照。列表和抽屉仍由页面协调。 |
| 4 | [audio/audio.ts](../../src/renderer/src/audio/audio.ts) | 908 | 864 | 调整 | 将设备切换、PCM 采集和故障恢复交给 outputRoute，复用共享采样率。计时、切歌和交接仍共用会话。 |
| 5 | [features/player/Queue.tsx](../../src/renderer/src/features/player/Queue.tsx) | 908 | 869 | 调整 | 提取 QueueSearch，方向键复用 rowDestination。保留队列独有的条目键、置顶和移动语义。 |
| 6 | [main/index.ts](../../src/main/index.ts) | 906 | 863 | 调整 | 后台快捷键按焦点注册和释放，触发时重读当前状态。入口继续编排服务就绪和退出顺序。 |
| 7 | [main/windows/playerWindows.ts](../../src/main/windows/playerWindows.ts) | 854 | 854 | 调整 | 让桌面窗口向命中同步提供拖动状态。窗口表仍统一检查实例身份、切换与销毁。 |
| 8 | [features/accounts/useAccountBrowser.ts](../../src/renderer/src/features/accounts/useAccountBrowser.ts) | 840 | 840 | 保留 | 保留账号路由、请求序号与返回快照的共同所有者。云端写操作仍与导航耦合，扩展时先分离确认与回写。 |
| 9 | [main/windows/island.ts](../../src/main/windows/island.ts) | 822 | 822 | 保留 | 保留音乐岛主体、卡片与菜单的共同恢复和收起顺序。换屏恢复与手势耦合仍重，新增策略先提取几何计算。 |
| 10 | [ui/forms.css](../../src/renderer/src/ui/forms.css) | 797 | 82 | 调整 | 按字段表面、下拉选择、复选与开关、滑块分开，入口维持层叠次序和滚动条。内嵌页按实际导入更新缓存。 |
| 11 | [features/accounts/AccountItems.tsx](../../src/renderer/src/features/accounts/AccountItems.tsx) | 794 | 794 | 保留 | 复查账号列表键盘、焦点与实体操作，保留目录和视频网格两套命中语义。下一种实体先复用现有行映射。 |
| 12 | [features/commands/extendedCommands.ts](../../src/renderer/src/features/commands/extendedCommands.ts) | 792 | 792 | 保留 | 命令登记依赖同一上下文及排序，保留集中注册。新动作不得复制权限判断或独立派发实现。 |
| 13 | [ui/Popups.tsx](../../src/renderer/src/ui/Popups.tsx) | 783 | 500 | 调整 | 移出 DialogLayer 的弹层挂载、焦点约束和退场清理。菜单仍共享锚点测量，原导出继续可用。 |
| 14 | [main/integrations/lx.ts](../../src/main/integrations/lx.ts) | 779 | 483 | 调整 | 分离 LX 脚本结构、文件批次与隔离工作线程宿主。脚本选择和取消归入口，保留消息校验与原始资源引用。 |
| 15 | [main/downloads/downloads.ts](../../src/main/downloads/downloads.ts) | 777 | 712 | 调整 | 将校验、歌词补写、封面与标签维护交给 downloadMaintenance，等待确认后再查任务归属。队列持有并发和取消。 |
| 16 | [services/sources/nc/account.ts](../../src/services/sources/nc/account.ts) | 777 | 653 | 调整 | 提取网易云账号卡片转换和分页大小。凭据续期、游标与账号请求仍在原适配器内。 |
| 17 | [main/library/library.ts](../../src/main/library/library.ts) | 774 | 644 | 调整 | 将读档、回退、审计及导入确认分给 legacyPreview。提交前重新建立收藏索引，同步备份与失败恢复仍在曲库。 |
| 18 | [features/lyrics/lyrics.tsx](../../src/renderer/src/features/lyrics/lyrics.tsx) | 765 | 574 | 调整 | LyricRows 处理单行声部、复制、跳转与预览限制，容器保留阅读位置与滚动，保留 TextLine 导出。 |
| 19 | [features/island/MusicIsland.tsx](../../src/renderer/src/features/island/MusicIsland.tsx) | 761 | 553 | 调整 | 时间线与播放时钟订阅单独维护。主体仍管理窗口状态、手势和事件派发。 |
| 20 | [main/playback/session.ts](../../src/main/playback/session.ts) | 749 | 749 | 保留 | 按会话统一处理选曲、失败回退及结束上报，避免多个模块独立推进队列。外部播放生命周期仍是后续拆分点。 |
| 21 | [features/catalogue/useCatalogueSession.ts](../../src/renderer/src/features/catalogue/useCatalogueSession.ts) | 744 | 669 | 调整 | appendCatalogue 负责追加、缺页、重复项与榜期判断。请求取消、回到第一页及滚动仍归目录会话。 |
| 22 | [features/player/PlaybackTools.tsx](../../src/renderer/src/features/player/PlaybackTools.tsx) | 738 | 595 | 调整 | CaptionOverlay 管理字幕呈现，播放工具页保留面板选择、操作与关闭行为。 |
| 23 | [shared/model.ts](../../src/shared/model.ts) | 718 | 718 | 调整 | 队列条目、视图和计时歌词转为共享契约。旧路径保留类型再导出，其他领域派生类型仍是纯类型引用。 |
| 24 | [features/library/QuickStart.tsx](../../src/renderer/src/features/library/QuickStart.tsx) | 716 | 200 | 调整 | 拆出引导步骤、曲目提示与播放提示，统一由原向导决定当前任务和完成状态。 |
| 25 | [main/playback/renditions.ts](../../src/main/playback/renditions.ts) | 715 | 715 | 保留 | 音质切换、预热和录音探测共用当前候选与失效序号。新增匹配策略时先提取纯排序规则。 |
| 26 | [main/playback/playbackTools.ts](../../src/main/playback/playbackTools.ts) | 706 | 706 | 保留 | 保留章节、书签、定时器和字幕任务共用的当前录音。字幕转换扩展时应分离任务存储与取消。 |
| 27 | [features/accounts/AccountPage.tsx](../../src/renderer/src/features/accounts/AccountPage.tsx) | 697 | 697 | 保留 | 账号页负责会话栏、入口和操作面板装配，数据请求由账号浏览会话持有。保留通用实体详情入口。 |
| 28 | [audio/htdemucs/kernels.ts](../../src/renderer/src/audio/htdemucs/kernels.ts) | 688 | 459 | 调整 | 分离分组统计和傅里叶变换，归约屏障只维护一份。保留上游出处、许可、绑定顺序及原导出。 |
| 29 | [ui/Tooltip.tsx](../../src/renderer/src/ui/Tooltip.tsx) | 683 | 500 | 调整 | 拆分提示文字与可见区域定位。触发、关闭与指针订阅保留在 Tooltip，内嵌构建跟踪两个新依赖。 |
| 30 | [main/actions/router.ts](../../src/main/actions/router.ts) | 653 | 653 | 保留 | 主命令派发仍统一失效下载、目录及播放请求。继续拆分前先为跨操作取消建立单一序号持有者。 |
| 31 | [features/catalogue/HomePanel.tsx](../../src/renderer/src/features/catalogue/HomePanel.tsx) | 649 | 649 | 保留 | 家庭媒体库连接、目录和返回操作共用当前服务端。新增协议应进入服务层，避免页面处理认证细节。 |
| 32 | [features/history/HistoryList.tsx](../../src/renderer/src/features/history/HistoryList.tsx) | 642 | 543 | 调整 | 虚拟窗口、分组行测量和按位置绘制移入 HistoryWindow，历史动作保留原入口。 |
| 33 | [services/online.ts](../../src/services/online.ts) | 640 | 263 | 调整 | 搜索和候选排序与链接解析、时长核验及流缓存分开。只暴露候选标记操作，保留音质标签和播放入口。 |
| 34 | [main/integrations/sourceAccounts.ts](../../src/main/integrations/sourceAccounts.ts) | 631 | 631 | 保留 | 保留登录窗口、账号修订与会话失效的一致性。新增来源的字段解析仍应留在来源适配器。 |
| 35 | [services/sources/qq/account.ts](../../src/services/sources/qq/account.ts) | 629 | 516 | 调整 | QQ 首页推荐、资料缓存和卡片补全移入 homeFeed，账号写操作保留在原模块。 |
| 36 | [features/comments/Comments.tsx](../../src/renderer/src/features/comments/Comments.tsx) | 624 | 327 | 调整 | 分离 CommentRow 的富文本、作者入口和楼层回复，页面只协调排序、翻页和选中的资源。 |
| 37 | [features/library/DownloadList.tsx](../../src/renderer/src/features/library/DownloadList.tsx) | 610 | 610 | 保留 | 下载列表筛选、焦点和拖动共享当前任务集合。详情与批量命令已分离，重排不能引用筛选前序号。 |
| 38 | [audio/htdemucs/runtime.ts](../../src/renderer/src/audio/htdemucs/runtime.ts) | 607 | 607 | 保留 | 保留模型管线创建、缓冲复用和销毁顺序，计算着色器已独立。新增设备后端需单独验证资源释放。 |
| 39 | [features/library/MusicCarePanel.tsx](../../src/renderer/src/features/library/MusicCarePanel.tsx) | 606 | 606 | 保留 | 保留本地曲目检查、选择与修复确认的批次一致性。章节和分组已有独立组件，新增修复规则应留在核心层。 |
| 40 | [main/playback/media.ts](../../src/main/playback/media.ts) | 597 | 494 | 调整 | 本地扫描和转码移入 localConversion，协议与会话响应仍通过媒体入口访问。 |
| 41 | [main/commands.ts](../../src/main/commands.ts) | 580 | 580 | 保留 | 保留严格命令联合校验和范围约束，复用字段规则时须保留不同操作的必填条件。 |
| 42 | [folia/stage.jsx](../../src/folia/stage.jsx) | 574 | 574 | 保留 | 保留 Folia 舞台注册、错误边界和连接顺序，遵守上游适配边界。新效果算法与舞台挂载分开。 |
| 43 | [features/lyrics/EffectStudio.tsx](../../src/renderer/src/features/lyrics/EffectStudio.tsx) | 571 | 363 | 调整 | 效果预览、示例与普通歌词预览独立，工作室负责参数与面板协调。预览仍禁止跳转真实录音。 |
| 44 | [core/chorusTiming.ts](../../src/core/chorusTiming.ts) | 569 | 256 | 调整 | 提取节拍网格、局部估算及权重计算，时间校正保留原入口。以相同单位和边界验证。 |
| 45 | [features/lyrics/MovieSettings.tsx](../../src/renderer/src/features/lyrics/MovieSettings.tsx) | 569 | 569 | 保留 | 导出范围、预览、提交及取消共用同一次任务快照，新增编码参数应进入共享契约。 |
| 46 | [services/sources/bi/account.ts](../../src/services/sources/bi/account.ts) | 560 | 526 | 调整 | 提取哔哩哔哩账号媒体列表映射。登录及历史游标留在适配器，不改变接口权限。 |
| 47 | [features/tracks/ScoreLibrary.tsx](../../src/renderer/src/features/tracks/ScoreLibrary.tsx) | 560 | 341 | 调整 | ScoreReader 承担版本选择与图谱阅读，曲谱索引和资源选择留在曲库页面。 |
| 48 | [features/settings/AutoMixPanel.tsx](../../src/renderer/src/features/settings/AutoMixPanel.tsx) | 556 | 556 | 保留 | 保留混音设置与过渡预览的共用取值，音频分析和模型安装不进入页面。新增预览优先独立组件。 |
| 49 | [main/playback/autoMix.ts](../../src/main/playback/autoMix.ts) | 553 | 553 | 保留 | 保留下一录音、分窗任务和预热失效的统一管理，防止过期窗口写入新会话。 |
| 50 | [core/listening.ts](../../src/core/listening.ts) | 552 | 474 | 调整 | 将时段、曲目和分段统计移入 listeningBreakdown，事件累计、存储和报告入口继续由原模块拥有。 |
| 51 | [features/catalogue/SearchPanel.tsx](../../src/renderer/src/features/catalogue/SearchPanel.tsx) | 552 | 552 | 保留 | 保留搜索输入、历史与跨来源状态的协调，结果页继续使用目录会话，后续按请求和视觉反馈分层。 |
| 52 | [core/playHistory.ts](../../src/core/playHistory.ts) | 548 | 548 | 保留 | 历史索引、撤销和持久快照共用事件身份，避免删除与恢复分属不同写入者。查询投影已独立。 |
| 53 | [services/catalogue/comments.ts](../../src/services/catalogue/comments.ts) | 547 | 396 | 调整 | 拆出网易云楼层和豆瓣网页评论解析，共用分页参数。聚合层继续校验资源、来源与游标。 |
| 54 | [features/catalogue/Discover.tsx](../../src/renderer/src/features/catalogue/Discover.tsx) | 545 | 545 | 保留 | 保留路由、普通结果和详情壳，分页合并已抽离。不同来源继续使用统一详情导航。 |
| 55 | [features/accounts/accountDetails.css](../../src/renderer/src/features/accounts/accountDetails.css) | 539 | 290 | 调整 | 将账号记录、封面与列表项样式分离，保留页头、会话操作与小窗口滚动顺序。 |
| 56 | [features/settings/SettingsPanel.tsx](../../src/renderer/src/features/settings/SettingsPanel.tsx) | 539 | 431 | 调整 | 将分区声明、检索和显示分离，搜索只读分区模型，避免为建立索引挂载未打开的预览。 |
| 57 | [features/lyrics/regularLyrics.css](../../src/renderer/src/features/lyrics/regularLyrics.css) | 538 | 208 | 调整 | 按阅读视口、行与字词、响应式跟随拆分。保留对唱、滚动留白及减少动效顺序。 |
| 58 | [features/settings/MiniSettings.tsx](../../src/renderer/src/features/settings/MiniSettings.tsx) | 532 | 167 | 调整 | 音乐岛设置和迷你窗口预览独立，原页面保留迷你模式设置，继续共用控件和偏好。 |
| 59 | [features/commands/CommandPalette.tsx](../../src/renderer/src/features/commands/CommandPalette.tsx) | 527 | 527 | 保留 | 保留命令面板的输入、固定、过滤和焦点状态。动作登记仍走命令模块，防止两条派发路径。 |
| 60 | [features/annual/annualArt.ts](../../src/renderer/src/features/annual/annualArt.ts) | 525 | 525 | 保留 | 各海报画法共用画布、排版和导出尺寸，保留集中绘制。新增主题可按画法拆分。 |
| 61 | [features/annual/DatePicker.tsx](../../src/renderer/src/features/annual/DatePicker.tsx) | 525 | 525 | 保留 | 保留日期选择、键盘移动和月份翻页的焦点逻辑，日期范围计算复用核心方法。 |
| 62 | [features/library/DownloadTools.tsx](../../src/renderer/src/features/library/DownloadTools.tsx) | 520 | 209 | 调整 | 拆出 DownloadDetails 与 JobTools，区分单任务信息和批量操作。列表与菜单共用任务资格。 |
| 63 | [features/lyrics/FoliaSync.tsx](../../src/renderer/src/features/lyrics/FoliaSync.tsx) | 520 | 259 | 调整 | 分离 FoliaMatches 和 FoliaTiming，匹配列表、偏移编辑和同步会话各自负责呈现与状态。 |
| 64 | [audio/audioHandoff.ts](../../src/renderer/src/audio/audioHandoff.ts) | 519 | 519 | 保留 | 双播放台预热、交叉淡化、提升与回收共用交接令牌，保留单一取消顺序。 |
| 65 | [features/settings/PlayerChoices.tsx](../../src/renderer/src/features/settings/PlayerChoices.tsx) | 519 | 276 | 调整 | 顺序编辑和底栏预览交给 OrderEditor，规则与偏移编辑保留各自的校验和保存语义。 |
| 66 | [features/settings/help/appearanceHelp.ts](../../src/renderer/src/features/settings/help/appearanceHelp.ts) | 518 | 518 | 保留 | 按设置键组织的帮助条目，保留双语索引。新增项核对实际默认值与入口。 |
| 67 | [features/settings/help/effectsHelp.ts](../../src/renderer/src/features/settings/help/effectsHelp.ts) | 518 | 518 | 保留 | 按效果设置键组织的帮助条目，保留参数单位和依赖说明，避免另建平行文案表。 |
| 68 | [features/effects/Equalizer.tsx](../../src/renderer/src/features/effects/Equalizer.tsx) | 517 | 173 | 调整 | 拆出 EqualizerGraph 与 EqualizerPresets，设置写入仍走原入口。检查拖动捕获、撤销及键盘步进。 |
| 69 | [features/catalogue/PlaylistHeader.tsx](../../src/renderer/src/features/catalogue/PlaylistHeader.tsx) | 513 | 513 | 保留 | 保留通用实体头与关联操作，用户头像和评论资料已有独立组件。来源差异不能再生成详情壳。 |
| 70 | [core/historyView.ts](../../src/core/historyView.ts) | 510 | 510 | 保留 | 历史范围、索引和视图投影共享筛选语义。事件持久化不进入视图，扩展筛选时先验证索引与直查结果。 |
| 71 | [features/island/IslandPosition.tsx](../../src/renderer/src/features/island/IslandPosition.tsx) | 510 | 305 | 调整 | 移出 useIslandMove 处理拖动、键盘和令牌，页面保留屏幕布局及确认控件。 |
| 72 | [main/windows/miniDock.ts](../../src/main/windows/miniDock.ts) | 505 | 505 | 保留 | 吸附、裁剪和校验共用当前窗口和位置序号，保留关闭、换屏及迟到结果处理。 |
| 73 | [features/catalogue/KugouPanel.tsx](../../src/renderer/src/features/catalogue/KugouPanel.tsx) | 505 | 505 | 保留 | 保留酷狗功能入口、分类选择和返回协调。目录分页复用会话，来源限制和解析仍在服务层。 |
| 74 | [services/sources/kg/feeds.ts](../../src/services/sources/kg/feeds.ts) | 504 | 504 | 保留 | 保留酷狗账号推荐、收藏视频和电台的来源特有分页。扩展社交接口时再按游标和授权边界提取。 |
| 75 | [features/tracks/trackRow.css](../../src/renderer/src/features/tracks/trackRow.css) | 503 | 298 | 调整 | 抽离通用行列与操作区，断点规则保留原位置。虚拟行高与普通目录换行策略分别核对。 |
| 76 | [features/settings/EngineReport.tsx](../../src/renderer/src/features/settings/EngineReport.tsx) | 502 | 328 | 调整 | 诊断采样、输出重开原因与统计计算移到 engineDiagnostics，页面负责选择和显示。 |
| 77 | [services/media/meAudio.ts](../../src/services/media/meAudio.ts) | 501 | 357 | 调整 | 将媒体清单、字节范围与分片规则移入 meManifest，清单消费者直接引用类型。会话读取与释放保留原入口。 |

## 第三轮复核 500 行及以上的源码和样式

2026 年 12 月 28 日，在 Windows x64、24 个逻辑处理器、Node.js 26.15.1 和 Electron 45.7.0 下复查。**工作区最初有 110 个文件达到 500 行，复查时有 76 个，均不足 1,000 行。** 同机 28 路 VP9 压测由 26 路超时降至两轮均无超时。测试仍使用原来的 5 秒单项时限。

### 盘点范围和取舍

运行 `npm run check:architecture -- --sizes`。统计 `src/` 下的 JS、TS、JSX、TSX、相应模块扩展名和 CSS，文件末尾去除空白后按物理行计数，含注释与中间空行。测试脚本、第三方源码和构建产物不计入。逐项核对调用者、状态写入者、异步取消边界、重复片段与样式顺序。下表保留复查时的快照。

| 范围 | 达到 500 行的源码 | 达到 500 行的样式 | 合计 |
| --- | ---: | ---: | ---: |
| 开始时的工作区 | 91 | 19 | 110 |
| 复查时的工作区 | 72 | 4 | 76 |
| `d8bf27fd` 加本轮剩余差异的独立副本 | 68 | 4 | 72 |

初始清单中有 55 个文件已带工作区修改。复查时共扫描 1,291 个源码文件和 203 个样式文件。原清单中 35 个已降至 500 行以下，另有一个新提取的自动混音面板达到阈值。并行开发期间会有独立增删，原入口缩短的行数包含移动到新模块的代码。以下逐文件数字均用同一工作区口径。

- **主进程与窗口。** [状态通道](../../src/main/ipc/stateChannel.ts)按窗口管理队列增量基线和下载进度。窗口与渲染内容分别检查销毁状态，防止原生窗口仍存在时向失效页面发送。重载后先传完整队列。[命令分组](../../src/main/commandGroups.ts)供路由和处理器复用，保留 IPC 参数与发送端校验。
- **播放和页面。** 分段媒体读取归[音频层](../../src/renderer/src/audio/videoStream.ts)，消除音频模块对功能页面的三处反向引用。[下载进度](../../src/renderer/src/lib/downloadProgress.ts)独立维护订阅，行组件按任务消费。[架构检查](../../scripts/check-architecture.mjs)覆盖音频层反向依赖、相对样式引用缺失与循环。动态生成的路径和选择器的实际优先级仍需运行时检查。
- **曲库和服务。** 曲目元数据保留、对外字段映射与写入事务分别维护。媒体响应流和错误分类从候选选择中移出，字幕时序、TTML 与人声边界分开测试。酷狗曲目详情与书架拆分。哔哩哔哩账号共用[请求及错误处理](../../src/services/sources/bi/accountRequest.ts)，保留布尔响应、对象数据和续期失败的不同语义。
- **界面和样式。** 分离收藏状态、筛选与混合结果，拆开桌面歌词工具栏、阅读视图、设置面板和迷你队列。曲库引导、分类选项和 Folia 请求反馈各自复用。15 个样式入口按组件相对导入。将各入口按导入顺序展开，再用 PostCSS 逐条对比 `d8bf27fd` 对应的选择器、声明、注释与媒体查询，规则内容和顺序一致。
- **后续拆分条件。** 若应用外壳新增独立弹层生命周期、列表引入第二种选择状态、音频图增加独立设备会话，先把对应状态和释放逻辑一起迁出。命令登记、字段说明和算法步骤仍按其检索或执行顺序放在一起。出现第二个消费者或独立变更周期时再提取共享规则。

### VP9 并发超时的复现与修复

同一条 [VP9 用例](../../tests/unit/movie-audio.test.ts)在独立 Vitest 进程中同时运行，使用随附 GStreamer 和本地生成的样本。每路检验实际输出、扩展名、音频长度和取消行为。表中为成功用例自身的耗时范围，不含测试框架启动。失败的 26 路触及 5 秒上限，未计入成功耗时。

| 条件 | 并发进程 | 通过 | 超时 | 成功用例耗时 |
| --- | ---: | ---: | ---: | ---: |
| 修改前 | 6 | 6 | 0 | 1,756–1,843 ms |
| 修改前 | 20 | 20 | 0 | 3,892–4,197 ms |
| 修改前 | 28 | 2 | 26 | 4,796–4,855 ms |
| 修改后，沿用原驱动 | 28 | 28 | 0 | 1,158–3,678 ms |
| 修改后，逐进程校验 JSON 报告 | 28 | 28 | 0 | 2,905–3,853 ms |

原实现对有声视频顺序启动三个编码进程，负载增大时每次初始化和调度的等待时间累加。[VP9 编码](../../src/main/playback/vp9.ts)现在一次启动颜色、透明度和可选音轨分支，各自使用独立的文件读取、解复用与输出，避免分支互相等待。保留透明度解码回读和 WebM 封装。此对照验证了减少编码进程启动的效果，未单独量化系统调度、磁盘和插件初始化各自的占比。

[共用编码器监视](../../src/main/playback/movieEncoder.ts)汇总所有输出文件的字节进度，保留 60 秒无进展终止、主动取消与临时文件清理。编码前及目标替换前再次校验会话。测试覆盖进入编码前会话已换、编码后发布前会话失效和主动取消，检查原目标不被覆盖、临时目录被清理。生产进度监视与单项测试时限分别生效。

Windows 安装项目依赖与随附运行时后，在仓库根目录顺序执行以下检查。压测按本机容量选择并发数，28 路是本次复现负载。

```powershell
node tests/integration/vp9-startup.mjs 28
node --test tests/integration/gstreamer-startup.mjs
npm run build
node tests/e2e/lyric-movie.mjs
```

### 验收结果

| 检查 | 结果与边界 |
| --- | --- |
| 静态检查、全量单测及构建 | 工作区与独立副本的 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 均通过。工作区 347 个测试文件、5,035 项，独立副本 342 个测试文件、4,945 项，均无失败或跳过。两个样本集有重叠，数量不相加。 |
| 架构和来源 | 8 项架构回归、窗口状态通道与账号请求用例通过。`npm run test:source-modules` 的五种音源裁剪组合全部通过。账号用例使用本地受控响应。 |
| 编解码 | 12 路 FLAC 冷启动 319–354 ms，热启动 82–142 ms。Windows Electron 整段导出 32 秒、768 帧和 1,536,000 个立体声采样。WebM 240 帧和 480,000 个立体声 Opus 采样，Chromium 多次定位后透明度正常。ProRes 4444 的 240 帧与 10 秒 PCM 对照通过。两种格式取消后原文件均保留。另验 FLAC 选取与 60 帧竖版区间。 |
| 进度与跨窗 | 空闲、单任务和双任务各 60 秒，进度批次分别为 0、118、117，样本分别为 0、118、234。额外状态广播与写盘均为 0。应用启动、窗口交接、桌面歌词、定时关闭、脚本界面和设置同步通过。 |
| 界面 | 曲库、收藏、浏览器控件、表单、存储、听歌报告、账号 500 组布局和 14 组视口通过。收藏混排首次悬停被 `.fav-visit` 按钮拦截。改为按封面位置悬停实际接收事件的按钮，保留命中、图标和可见性断言，重新跑完整收藏用例通过。 |
| 组件复测 | 工作区一次调整桌面歌词窗口后等待 `.desktop.editing` 超过 3.5 秒。保留相同时限和断言，工作区连续两轮及独立构建复测通过。独立窗口悬停、失焦恢复和桌面歌词拖动测试通过。未稳定复现首次等待超时，仍需跟踪。 |
| 设置与窗口 | 独立副本验证 20 个页面、344 个独立设置行，覆盖设置链接、恢复默认、撤销、选项搜索、保存重启、窗口圆角、迷你播放与偏好。桌面窗口另验输入焦点、失焦恢复和锁定。 |
| 窄窗与缩放 | 690×490 内容区缩窗后，回顶按钮曾拦截读音词典右下角的原生拖柄。改为按实际可用高度计算文本框和滚动锚点。200% 下 CSS 视口为 346×246，列表可见高度仅 68 像素。编辑器和按钮无法上下排开时，将小尺寸回顶按钮靠近滚动条并校正文本框位置。100%、125%、150%、175%、200% 五档缩放及反向拖动、选择范围、滚轮、最小化与恢复均通过。系统显示器缩放为 125%，密度变化、断开重连与睡眠为模拟。 |
| 设置动效 | 先前切换停止淡出时出现约 7 像素位移。逐帧定位到前一项平滑暂停的高度过渡未结束。原 1,100 ms 观测上限内增加过渡结束断言，保留原位移和溢出限制。`node tests/e2e/settings-motion.mjs` 两组各 58 次变化及反向、键盘、焦点和滚动恢复通过。 |
| 回顶与面板 | `node tests/e2e/textarea-motion.mjs`、`node tests/e2e/list-feedback.mjs` 和 `node tests/e2e/list-panels.mjs` 通过。普通歌词参数面板采用侧停靠，原断言把右侧独立留位误判为越界。现要求按钮完整位于对应区域，保留五点命中、末项无遮挡、键盘与返回位置检查。 |

复测时，表单用例曾在旧构建里找不到新加入的时间条缓冲段。固定测试与源码版本并重新构建后通过。独立副本另一次因系统只有 .NET 运行时，字幕夹具在单测开始前停止。显式使用仓库已有 .NET 10.0.405 SDK 和本地包缓存后，全量重跑通过。上述统计只取完整执行结果。

桌面用例使用隔离资料和本地样本。组件、表单、桌面歌词和定时关闭通过 `node tests/e2e/appearance.mjs` 分别带 `--components`、`--forms`、`--desktop`、`--sleep-timer` 执行。未将直接加载辅助模块计为通过。本次未实测平台登录及联网媒体、外接独占音频设备、物理跨屏、其他操作系统和发行安装包。

### 初始清单逐项结论

按初始行数降序排列，路径从 `src/` 起算，`features/` 省略了前缀 `renderer/src/`。原入口行数包含并行修改。

| 序号 | 文件 | 初始行数 | 复查行数 | 处理与保留理由 |
| ---: | --- | ---: | ---: | --- |
| 1 | [features/library/Favorites.tsx](../../src/renderer/src/features/library/Favorites.tsx) | 984 | 452 | 拆开收藏状态、分类工具和混合结果。useFavorites 保存筛选和滚动，FavoriteResults 负责虚拟行、空态与反馈。 |
| 2 | [features/annual/story.css](../../src/renderer/src/features/annual/story.css) | 977 | 379 | 按 storyChapter、storyEditor 和翻页动效分开，保持编辑器先于动画规则。 |
| 3 | [main/index.ts](../../src/main/index.ts) | 964 | 906 | 将各窗口的队列基线、增量编码、统计和下载进度发送交给 ipc/stateChannel。入口仍负责启动、刷新与退出排序。 |
| 4 | [features/island/island.css](../../src/renderer/src/features/island/island.css) | 964 | 237 | 分开播放器表面、控件和紧凑读数。保留原有高度与模式覆盖顺序。 |
| 5 | [main/library/library.ts](../../src/main/library/library.ts) | 963 | 774 | 把元数据清理放在 trackMetadata，把本地目录缓存和对外映射放在 publicTrack。导入、快照与恢复仍共享 Library 写入事务。 |
| 6 | [services/online.ts](../../src/services/online.ts) | 954 | 640 | 分离响应续传、文件身份与错误分类，保留 online 的对外导出。切换候选和流选择共用一次请求的候选身份。 |
| 7 | [renderer/src/App.tsx](../../src/renderer/src/App.tsx) | 953 | 962 | 保留窗口外壳的面板组合和快捷入口。面板渲染与播放栏共享弹层栈，后续优先把独立面板的参数收窄。 |
| 8 | [features/library/Library.tsx](../../src/renderer/src/features/library/Library.tsx) | 939 | 939 | 保留曲库页面导航、搜索返回和多选焦点协调。快捷键与命令面板仍需共用当前所选行。 |
| 9 | [features/history/HistoryPage.tsx](../../src/renderer/src/features/history/HistoryPage.tsx) | 921 | 921 | 保留历史过滤、抽屉返回和报告跳转。跨页恢复依赖同一时间范围与选择集，统计查询归 historyView。 |
| 10 | [features/player/Queue.tsx](../../src/renderer/src/features/player/Queue.tsx) | 908 | 908 | 保留队列拖放、搜索前后光标和虚拟列表定位。移动和撤销依赖同一条目键与队列版本。 |
| 11 | [renderer/src/audio/audio.ts](../../src/renderer/src/audio/audio.ts) | 899 | 908 | 改从 audio/videoStream 直接加载分段媒体。主图、切歌、关闭继续由同一音频实例协调。 |
| 12 | [features/annual/annual.css](../../src/renderer/src/features/annual/annual.css) | 896 | 233 | 把总览、趋势图和排行榜样式分别放在 annualOverview、annualCharts，外层保留断点和动效。 |
| 13 | [features/lyrics/DesktopLyrics.tsx](../../src/renderer/src/features/lyrics/DesktopLyrics.tsx) | 878 | 284 | 分离 DesktopToolbar、DesktopLyricView 与实时窗口。预览和实窗仍共用歌词测量与排版。 |
| 14 | [features/accounts/accounts.css](../../src/renderer/src/features/accounts/accounts.css) | 877 | 365 | 分开账号总览、列表条目和会话同步。保留窄窗口下对操作区的覆盖。 |
| 15 | [features/settings/PlaybackSettings.tsx](../../src/renderer/src/features/settings/PlaybackSettings.tsx) | 857 | 308 | 抽出 AutoMixPanel，播放设置只装配输出概况、增益和各节。新增模块的复查见表后。 |
| 16 | [main/windows/playerWindows.ts](../../src/main/windows/playerWindows.ts) | 853 | 853 | 保留首帧、窗口重建、原生事件与退出的同实例判断。各窗口队列基线交给状态通道。 |
| 17 | [features/player/CoverBrowser.tsx](../../src/renderer/src/features/player/CoverBrowser.tsx) | 843 | 461 | 封面墙的网格、轨道索引和虚拟化归 CoverWall，外层处理菜单、打开和关闭。 |
| 18 | [features/settings/SettingsPanel.tsx](../../src/renderer/src/features/settings/SettingsPanel.tsx) | 839 | 539 | 抽出 FontPicker 负责字体预览与选择。搜索命中、分区导航和原位置恢复仍在原页。 |
| 19 | [features/catalogue/mediaDialog.css](../../src/renderer/src/features/catalogue/mediaDialog.css) | 838 | 270 | 分开 mediaHub、mediaPodcasts 和设备与适配规则。播客卡片不再与表单基础样式交错。 |
| 20 | [features/accounts/useAccountBrowser.ts](../../src/renderer/src/features/accounts/useAccountBrowser.ts) | 836 | 836 | 保留账号路由、分页请求、返回位置和取消号的协调。返回对象的构造与解构是契约的两端。 |
| 21 | [features/catalogue/SearchPanel.tsx](../../src/renderer/src/features/catalogue/SearchPanel.tsx) | 823 | 552 | 来源选择、类别图标和搜索类型归 SearchTypes。链接识别、提交与请求反馈留在搜索页。 |
| 22 | [main/windows/island.ts](../../src/main/windows/island.ts) | 822 | 822 | 保留音乐岛原生窗口控制，位置、显示器和鼠标穿透共用窗口句柄与销毁边界。 |
| 23 | [features/settings/StorageSettings.tsx](../../src/renderer/src/features/settings/StorageSettings.tsx) | 817 | 243 | 抽出 CacheDetails、CachePolicy。保留备份、恢复和设置分区装配，容量读取只由一个订阅维护。 |
| 24 | [features/catalogue/explore.css](../../src/renderer/src/features/catalogue/explore.css) | 807 | 496 | 将搜索控件和热词规则移到 searchControls。浏览导航与结果区保留容器断点。 |
| 25 | [features/accounts/AccountItems.tsx](../../src/renderer/src/features/accounts/AccountItems.tsx) | 794 | 794 | 保留账号列表行、授权能力与选中项映射。播放与进入详情使用不同动作，不合并点击处理。 |
| 26 | [features/effects/studio.css](../../src/renderer/src/features/effects/studio.css) | 793 | 395 | 工作室控件与均衡图分别归 studioControls、equalizerGraph。保留效果面板的响应式覆盖。 |
| 27 | [features/commands/extendedCommands.ts](../../src/renderer/src/features/commands/extendedCommands.ts) | 792 | 792 | 保留命令登记表，按当前窗口、播放和选择状态决定可执行动作。重复调用登记函数没有独立副作用。 |
| 28 | [services/lyrics/decodeLyrics.ts](../../src/services/lyrics/decodeLyrics.ts) | 784 | 446 | 提取 subtitleTiming 的时间与字幕行处理、ttml 的文档解析，入口保留格式判断、回退和质量选择。 |
| 29 | [main/integrations/lx.ts](../../src/main/integrations/lx.ts) | 779 | 779 | 保留插件实例、候选令牌和当前脚本的关联。插件配置命令改用类型受约束的统一分组。 |
| 30 | [renderer/src/ui/widgets.css](../../src/renderer/src/ui/widgets.css) | 779 | 117 | 提取 popupMenus、playbackWidgets，保留队列面板规则。已核对并行滑块动效修改。 |
| 31 | [main/downloads/downloads.ts](../../src/main/downloads/downloads.ts) | 777 | 777 | 保留下载泵、排队、暂停和恢复。任务代次与控制器须由同一个调度器核对，进度广播已独立。 |
| 32 | [services/sources/nc/account.ts](../../src/services/sources/nc/account.ts) | 777 | 777 | 保留该来源的收藏、分页和写入权限映射。不同接口的分页游标和失效状态不能复用统一翻页条件。 |
| 33 | [renderer/src/ui/forms.css](../../src/renderer/src/ui/forms.css) | 767 | 797 | 保留表单控件的层叠与强制颜色规则，嵌入式 Folia 也跟踪此入口。单独拆分时需同步构建缓存清单。 |
| 34 | [features/lyrics/lyrics.tsx](../../src/renderer/src/features/lyrics/lyrics.tsx) | 763 | 763 | 保留歌词行的阅读位置、滚动和逐字时钟。光标与定位共用布局测量，避免引入额外逐帧订阅。 |
| 35 | [features/island/MusicIsland.tsx](../../src/renderer/src/features/island/MusicIsland.tsx) | 761 | 761 | 保留音乐岛模式切换、时间线和交互反馈。原生窗口行为由主进程持有。 |
| 36 | [main/playback/session.ts](../../src/main/playback/session.ts) | 749 | 749 | 保留切歌、暂停、重试和取消的会话所有权。音源实际录音和预备轨归 renditions。 |
| 37 | [renderer/src/ui/Popups.tsx](../../src/renderer/src/ui/Popups.tsx) | 745 | 783 | 保留模态焦点栈与嵌套菜单的归还顺序。尺寸观察、菜单定位和退场需共享层级关系。 |
| 38 | [features/catalogue/useCatalogueSession.ts](../../src/renderer/src/features/catalogue/useCatalogueSession.ts) | 744 | 744 | 保留目录搜索、详情、分页和回退的请求序号。预览、查询与返回路径不能相互取消。 |
| 39 | [core/chorusAlignment.ts](../../src/core/chorusAlignment.ts) | 739 | 322 | 拆出 vocalEdges 的人声边界与多轨协调，原模块保留句尾和声部对齐。 |
| 40 | [features/library/QuickStart.tsx](../../src/renderer/src/features/library/QuickStart.tsx) | 739 | 716 | 与 LibraryDialogs 共用 LibraryGuideLinks。空库提示、繁忙时禁用与跳转目标仍由入口决定。 |
| 41 | [features/settings/Appearance.tsx](../../src/renderer/src/features/settings/Appearance.tsx) | 737 | 405 | 桌面背景选取和字段定义移到 Background，调色、表面与外观入口保留。 |
| 42 | [features/player/PlaybackTools.tsx](../../src/renderer/src/features/player/PlaybackTools.tsx) | 732 | 738 | 保留字幕叠层与工具面板的共同退出条件。两层复用对话框控件，触发点和关闭后的焦点不同。 |
| 43 | [features/accounts/AccountDetails.tsx](../../src/renderer/src/features/accounts/AccountDetails.tsx) | 727 | 407 | 把账号卡片、个人曲目、布局识别和媒体标识抽到 AccountCards，批量操作和详情继续消费这些能力。 |
| 44 | [features/annual/AnnualStory.tsx](../../src/renderer/src/features/annual/AnnualStory.tsx) | 724 | 318 | 把唱片、日历、仪表和章节绘制移到 StoryChapter，翻页、暂停与导出仍由阅读器管理。 |
| 45 | [shared/model.ts](../../src/shared/model.ts) | 718 | 718 | 保留持久状态契约与初始值。命令类型经独立契约导出，避免重复声明默认配置。 |
| 46 | [main/playback/renditions.ts](../../src/main/playback/renditions.ts) | 715 | 715 | 保留换源、预热、接管和出错回退。多个请求对同一录音的判断须共享会话与候选身份。 |
| 47 | [main/playback/playbackTools.ts](../../src/main/playback/playbackTools.ts) | 706 | 706 | 保留离线工具安装、进度与取消的任务登记。模型装载与曲目分析共用资源释放路径。 |
| 48 | [features/accounts/AccountPage.tsx](../../src/renderer/src/features/accounts/AccountPage.tsx) | 696 | 696 | 保留账号导航和当前页装配。useAccountBrowser 返回的分组在这里解构，未复制分页请求。 |
| 49 | [renderer/src/audio/htdemucs/kernels.ts](../../src/renderer/src/audio/htdemucs/kernels.ts) | 688 | 688 | 保留 GPU 内核源码及编译参数。正反变换的工作组布局接近，输入步长、归一化和输出地址不同。 |
| 50 | [main/actions/router.ts](../../src/main/actions/router.ts) | 683 | 653 | 外观、插件和 Folia 命令复用 commandGroups，配置变动按刷新策略执行。保留队列与播放组合动作的先后顺序。 |
| 51 | [renderer/src/ui/Tooltip.tsx](../../src/renderer/src/ui/Tooltip.tsx) | 683 | 683 | 保留提示定位、可访问名称和悬停事件的单文档订阅。避免出现两套提示跟随指针。 |
| 52 | [features/settings/Connections.tsx](../../src/renderer/src/features/settings/Connections.tsx) | 672 | 214 | 外部播放器输入、输出及地址控件提取到 ExternalPlayer。连接设置保留其他服务及分区。 |
| 53 | [features/catalogue/HomePanel.tsx](../../src/renderer/src/features/catalogue/HomePanel.tsx) | 649 | 649 | 保留首页卡片编排与点击目标。播放和打开详情有不同权限条件，沿用已共享的实体控件。 |
| 54 | [services/sources/kg/explore.ts](../../src/services/sources/kg/explore.ts) | 644 | 349 | 拆出 songDetails 和 bookShelf，保留榜单、视频和目标分派，分页参数继续遵循来源契约。 |
| 55 | [features/history/HistoryList.tsx](../../src/renderer/src/features/history/HistoryList.tsx) | 642 | 642 | 保留历史虚拟行、时间分组和展开测量。由 HistoryPage 决定筛选与选择动作。 |
| 56 | [features/mini/MiniPlayer.tsx](../../src/renderer/src/features/mini/MiniPlayer.tsx) | 634 | 437 | 抽出 MiniQueue，窗口外壳只装配迷你设置、播放与面板入口。 |
| 57 | [features/settings/ConnectionAccounts.tsx](../../src/renderer/src/features/settings/ConnectionAccounts.tsx) | 632 | 316 | 把服务器曲库配置与测试移到 ServerLibrary，账号卡和 Folia 配置继续使用同一设置入口。 |
| 58 | [main/integrations/sourceAccounts.ts](../../src/main/integrations/sourceAccounts.ts) | 631 | 631 | 保留来源登录、恢复、变更和冷却的协调。签出与旧请求返回需按相同的账号代次处理。 |
| 59 | [services/sources/qq/account.ts](../../src/services/sources/qq/account.ts) | 629 | 629 | 保留该来源账号的卡片补全、首页流与权限判断。收藏能力和来源身份不能按标题推断。 |
| 60 | [features/mini/mini.css](../../src/renderer/src/features/mini/mini.css) | 625 | 337 | 迷你播放条移至 miniStrip，抽屉、列表和偏好面板规则留在 mini。 |
| 61 | [features/comments/Comments.tsx](../../src/renderer/src/features/comments/Comments.tsx) | 624 | 624 | 保留评论富文本、回复状态与线程行的交互。翻页和收起时按评论键归还焦点。 |
| 62 | [services/sources/bi/account.ts](../../src/services/sources/bi/account.ts) | 623 | 560 | 统一 accountRequest 中的请求、取消和响应解析。布尔结果、对象结果、普通写入和续期错误各有断言。 |
| 63 | [features/library/MusicCarePanel.tsx](../../src/renderer/src/features/library/MusicCarePanel.tsx) | 618 | 606 | 保留曲库维护、章节和分组的预览流程。批量修改须对应同一次预览的条目与选择。 |
| 64 | [features/settings/LocalLibrarySettings.tsx](../../src/renderer/src/features/settings/LocalLibrarySettings.tsx) | 618 | 211 | 抽出 LibraryFolders 维护目录卡片与选择状态，匹配选项、分区说明仍由设置入口装配。 |
| 65 | [features/comments/comments.css](../../src/renderer/src/features/comments/comments.css) | 612 | 423 | 把计数与评论编辑栏抽到 commentComposer，回复、嵌入与窄布局保留原级联。 |
| 66 | [features/library/DownloadList.tsx](../../src/renderer/src/features/library/DownloadList.tsx) | 610 | 610 | 保留任务筛选、列表多选和工具条。实时字节更新由独立存储提供，避免重绘整页。 |
| 67 | [renderer/src/audio/htdemucs/runtime.ts](../../src/renderer/src/audio/htdemucs/runtime.ts) | 607 | 607 | 保留计算设备、管线缓存和显存归还。着色器与资源生命周期分别由 kernels 和运行时持有。 |
| 68 | [features/player/SleepTimer.tsx](../../src/renderer/src/features/player/SleepTimer.tsx) | 600 | 240 | 提取 SleepEditor。倒计时显示和修改定时任务仍共享当前时钟。 |
| 69 | [main/playback/media.ts](../../src/main/playback/media.ts) | 597 | 597 | 保留协议请求、范围读取与失败响应的一次性处理。媒体来源与续传落在服务层，协议入口仍需审查新增分支。 |
| 70 | [features/library/MusicTools.tsx](../../src/renderer/src/features/library/MusicTools.tsx) | 591 | 362 | 过滤条件、选项与标签归 MusicFilters，目录导入、布局及浮窗留在工具模块。 |
| 71 | [main/commands.ts](../../src/main/commands.ts) | 580 | 580 | 保留 IPC 命令结构与取值校验。commandGroups 只负责合法命令分组，不替代参数与来源检查。 |
| 72 | [folia/stage.jsx](../../src/folia/stage.jsx) | 574 | 574 | 保留 Folia 挂载、就绪和卸载的适配。未改动第三方舞台代码与生成副本。 |
| 73 | [core/chorusTiming.ts](../../src/core/chorusTiming.ts) | 569 | 569 | 保留局部时间网格、音节释放和尾部修正的算法顺序。局部窗口及呼吸点共享时间单位。 |
| 74 | [features/lyrics/MovieSettings.tsx](../../src/renderer/src/features/lyrics/MovieSettings.tsx) | 569 | 569 | 保留歌词视频参数和进度反馈。真实探测、原生进程和发布校验均在主进程。 |
| 75 | [features/tracks/ScoreLibrary.tsx](../../src/renderer/src/features/tracks/ScoreLibrary.tsx) | 560 | 560 | 保留曲谱画廊与阅读器切换时的定位、缩放和退出。模态表面相同，预览与工具按钮的关闭目标不同。 |
| 76 | [features/lyrics/desktop.css](../../src/renderer/src/features/lyrics/desktop.css) | 559 | 205 | 分离 desktopWindow 和 desktopView。缩放预览与实窗仍共用画布规则，工具栏单独处理原生命中区。 |
| 77 | [features/lyrics/EffectStudio.tsx](../../src/renderer/src/features/lyrics/EffectStudio.tsx) | 554 | 555 | 保留效果编辑、预览与撤销的同一配置快照，避免预览提前写入持久设置。 |
| 78 | [main/playback/autoMix.ts](../../src/main/playback/autoMix.ts) | 553 | 553 | 保留混音分析任务、当前曲目和候选曲目的关联。切歌要同时取消不再适用的计算。 |
| 79 | [core/listening.ts](../../src/core/listening.ts) | 552 | 552 | 保留收听区间、去重和累计时间边界。导出与显示不参与播放时钟的更新。 |
| 80 | [core/playHistory.ts](../../src/core/playHistory.ts) | 548 | 548 | 保留历史恢复、分页索引和清空策略。导入恢复时不补造条目时间。 |
| 81 | [services/catalogue/comments.ts](../../src/services/catalogue/comments.ts) | 547 | 547 | 保留评论来源适配、楼层映射与分页游标。回复和主评论的目标身份及空页语义不同。 |
| 82 | [features/catalogue/Discover.tsx](../../src/renderer/src/features/catalogue/Discover.tsx) | 545 | 545 | 保留目录路由和实体页面装配，搜索与实体导航不再直接管理流媒体连接。 |
| 83 | [features/library/music.css](../../src/renderer/src/features/library/music.css) | 542 | 354 | 将工具条与视图切换样式移到 musicToolbar，筛选、导入面板继续共用对话框尺寸。 |
| 84 | [features/accounts/accountDetails.css](../../src/renderer/src/features/accounts/accountDetails.css) | 539 | 539 | 保留账号详情的操作、短视口与返回规则。共用实体卡片的容器级覆盖须留在详情作用域。 |
| 85 | [features/video/Video.tsx](../../src/renderer/src/features/video/Video.tsx) | 537 | 363 | 分离 VideoStats，播放器直接订阅 audio/videoStream，跨页面的媒体模块不再由详情页面拥有。 |
| 86 | [features/settings/MiniSettings.tsx](../../src/renderer/src/features/settings/MiniSettings.tsx) | 532 | 532 | 保留音乐岛、迷你条和停靠预览共用的窗口设置入口。实际交互由窗口控制器处理。 |
| 87 | [features/catalogue/chartLeaders.css](../../src/renderer/src/features/catalogue/chartLeaders.css) | 528 | 371 | 榜单预览卡移至 chartPreview。榜单弹层与小窗口、强制颜色适配继续使用原作用域。 |
| 88 | [features/commands/CommandPalette.tsx](../../src/renderer/src/features/commands/CommandPalette.tsx) | 527 | 527 | 保留命令面板的过滤、键盘与焦点返回。命令定义和可执行性留在登记模块。 |
| 89 | [features/annual/annualArt.ts](../../src/renderer/src/features/annual/annualArt.ts) | 525 | 525 | 保留同一海报画布的五种绘制方案，尺寸、像素比和导出顺序共用。 |
| 90 | [features/annual/DatePicker.tsx](../../src/renderer/src/features/annual/DatePicker.tsx) | 525 | 525 | 保留日期草稿、月视图和年份键盘导航。跨年和取消行为须使用同一草稿。 |
| 91 | [features/settings/PreferenceTransfer.tsx](../../src/renderer/src/features/settings/PreferenceTransfer.tsx) | 523 | 267 | 分组说明、示例和选择面板移到 TransferGroups。读写配置与恢复原值留在外层。 |
| 92 | [features/library/DownloadTools.tsx](../../src/renderer/src/features/library/DownloadTools.tsx) | 520 | 520 | 保留下载摘要、定时栏和任务详情操作。任务级进度由 useJob 按键订阅。 |
| 93 | [features/lyrics/FoliaSync.tsx](../../src/renderer/src/features/lyrics/FoliaSync.tsx) | 520 | 520 | 保留缺词检索、匹配、时轴预览和确认。同一轨道会话决定是否允许回写。 |
| 94 | [renderer/src/audio/audioHandoff.ts](../../src/renderer/src/audio/audioHandoff.ts) | 519 | 519 | 交接改用 audio/videoStream，与主播放器共享流信息。当前轨和预备轨的清理顺序保持独立。 |
| 95 | [features/settings/PlayerChoices.tsx](../../src/renderer/src/features/settings/PlayerChoices.tsx) | 519 | 519 | 保留播放栏顺序与歌词规则的配置入口。编辑排序与定位微调使用各自的控件状态。 |
| 96 | [features/settings/help/appearanceHelp.ts](../../src/renderer/src/features/settings/help/appearanceHelp.ts) | 518 | 518 | 保留外观设置说明字典。键与字段一一对应，按设置检索比拆成多个片段更易核对。 |
| 97 | [features/settings/help/effectsHelp.ts](../../src/renderer/src/features/settings/help/effectsHelp.ts) | 518 | 518 | 保留效果说明字典。文案、单位和作用范围由同一组配置键定位。 |
| 98 | [features/effects/Equalizer.tsx](../../src/renderer/src/features/effects/Equalizer.tsx) | 517 | 517 | 保留频段图、滑动、键盘和预设联动。拖动预览与提交使用相同频点映射。 |
| 99 | [features/lyrics/foliaReading.css](../../src/renderer/src/features/lyrics/foliaReading.css) | 517 | 425 | 将阅读遮罩与说明移到 readingOverlay，保留同步面板和断点覆盖。 |
| 100 | [features/catalogue/PlaylistHeader.tsx](../../src/renderer/src/features/catalogue/PlaylistHeader.tsx) | 513 | 513 | 保留用户、歌单和收藏夹的统一信息卡。不同来源复用头像、能力与详情导航。 |
| 101 | [core/historyView.ts](../../src/core/historyView.ts) | 510 | 510 | 保留历史索引、日期筛选和分段行生成。衍生视图不回写播放历史。 |
| 102 | [features/island/IslandPosition.tsx](../../src/renderer/src/features/island/IslandPosition.tsx) | 510 | 510 | 保留位置选择与拖动状态。设备独立像素和实际窗口坐标在切屏时需要一起核对。 |
| 103 | [features/catalogue/KugouPanel.tsx](../../src/renderer/src/features/catalogue/KugouPanel.tsx) | 509 | 505 | 统一曲谱与听书的分类选项生成，保留不同的默认项、目标编号和跳转参数。 |
| 104 | [features/lyrics/regularLyrics.css](../../src/renderer/src/features/lyrics/regularLyrics.css) | 508 | 530 | 保留逐字、注音、偏移和滚动交互的覆盖顺序。时间轴样式与定位由同一阅读器控制。 |
| 105 | [renderer/src/ui/components.css](../../src/renderer/src/ui/components.css) | 507 | 284 | 提取 settingsRows、desktopPreview，共享步进器和裁切边缘状态留在组件入口。 |
| 106 | [services/sources/kg/feeds.ts](../../src/services/sources/kg/feeds.ts) | 504 | 504 | 保留来源推荐、已保存视频和分类流分派。分页方式与详情标识跟随每种来源能力。 |
| 107 | [features/tracks/trackRow.css](../../src/renderer/src/features/tracks/trackRow.css) | 503 | 503 | 保留虚拟行列宽、操作命中区和容器断点。同一列表需按窄宽和普通布局一起检查。 |
| 108 | [features/settings/EngineReport.tsx](../../src/renderer/src/features/settings/EngineReport.tsx) | 502 | 502 | 保留诊断列表、检查结果和操作反馈。检测入口仍按当前播放环境展示，不保存探测结果为偏好。 |
| 109 | [services/media/meAudio.ts](../../src/services/media/meAudio.ts) | 501 | 501 | 保留音频分段读取、区间应答和中断清理。分段长度与上游实际字节必须由同一读取过程核实。 |
| 110 | [features/lyrics/FoliaAiConnection.tsx](../../src/renderer/src/features/lyrics/FoliaAiConnection.tsx) | 500 | 497 | 两处请求反馈复用同一段 Reveal 与状态提示，保留展开、收起和错误反馈。 |

新增的 [AutoMixPanel](../../src/renderer/src/features/settings/AutoMixPanel.tsx) 为 556 行。自动混音的选择、预览和参数调整共用当前配置与候选状态，保留在同一面板。若增加独立预听会话，先把预听的请求、取消和释放交给专用模块。

### 交付前增量复核

工作区仍有并行开发。20 时 55 分复扫 1,292 个源码模块和 203 个样式文件，达到 500 行的有 73 个源码文件和 4 个样式文件，共 77 个。以下两项是初始清单之外在复查期间跨过阈值的文件，和上面的自动混音面板分别记录。前文全量单测与独立副本统计保留各自执行时的范围。

- [歌词工作室样式](../../src/renderer/src/features/lyrics/studio.css)由 497 行增至 501 行。合并列表和条目的同值滚动留白，以及窄窗和矮窗共用的工具栏定位后为 496 行。原有预览、列表和参数面板共用同一外框，继续保留其响应式布局顺序。用 PostCSS 遍历 16 档宽度和 8 档高度，含 920 和 530 像素断点两侧，去除相邻完全相同的声明后，128 组选择器与声明一致。此项为静态对照。
- [迷你窗口停靠](../../src/main/windows/miniDock.ts)由 498 行增至 505 行。并行修改让圆角裁切和指针命中读取相同的半径。显示器选择、动画帧、裁切和销毁共用同一个窗口，几何计算继续由 [core/mini](../../src/core/mini.ts) 提供。保留窗口内的协调逻辑。若新增独立的窗口恢复策略，优先分离可见性检查和取消流程。此处仅核对代码和依赖，未把并行圆角改动纳入本轮提交。

增量构建后工作区再次通过 5,035 项单测和 lint。真实窗口执行 `node tests/e2e/list-panels.mjs` 及 `node tests/e2e/list-feedback.mjs`。工作区的普通歌词参数页改用工具栏回顶，已验证按键、按钮启停、内层回顶和外层位置，原侧停靠路径保留独立副本的验证结果。音源配置列表会在末行进入视口时用实测高度替换预估高度。仅在内容增高时继续滚向新终点，新增最终距离断言，保留末项无遮挡和按钮五点命中检查。完整复测通过。

## 第二轮复核剩余三个文件

2026 年 12 月 28 日在 Windows x64、Node.js 26.15.1、Electron 45.7.0 上复查。以下数字对应工作区执行时的快照，包含并行开发中的账号、歌词和插件改动。独立验证副本仅叠加这轮要提交的差异，主进程入口为 961 行。原有 21 个文件的历史记录保留在下文。

| 入口 | 拆分前 | 复查时 | 目前的职责 |
| --- | ---: | ---: | --- |
| [主进程](../../src/main/index.ts) | 4,389 | 964 | 运行环境、初始化顺序、依赖装配、状态刷新和退出协调。分开[启动配置](../../src/main/preferences/startup.ts)、[命令路由](../../src/main/actions/router.ts)、[消息校验](../../src/main/ipc/application.ts)、[曲目登记](../../src/main/library/trackRegistry.ts)与[更新调度](../../src/main/preferences/updateChecks.ts)。 |
| [控件](../../src/renderer/src/ui/Controls.tsx) | 1,652 | 76 | 保留控件 API、类型推导和队列预热。[四个分组](../../src/renderer/src/ui/icons/)静态导出 SVG，去掉重复手写的键表。 |
| [音频处理器](../../src/renderer/src/audio/signal.js) | 1,469 | 214 | 保留采样调度和两个处理器注册。[设备校正、滤波、空间效果、动态保护、时序和响度](../../src/renderer/src/audio/worklet/)独立维护，Vite 构建成单个脚本供 AudioWorklet 加载。 |

`node scripts/check-architecture.mjs --sizes` 检查 1,253 个源码模块，依赖违规和达到 1,000 行的源码、样式均为 0。这个范围由[检查脚本](../../scripts/check-architecture.mjs)决定，不含测试、文档、第三方快照和构建产物。按字面量对比重构前后的入口，原有 32 个具名 IPC 通道与 206 个分支标识全部保留。合入并行提交 `9854c299` 中的插件搜索、取消和播放后，独立副本对当时基线的 209 个分支标识再次逐项核对。动态注册、权限判断、返回值和实际行为另用回归验证。

### 缺陷、处理与复现

| 复现场景 | 处理及证据 |
| --- | --- |
| 主窗口置顶命中两处同步，调音量时也会再次设置迷你窗口置顶 | [设置应用](../../src/main/preferences/applySettings.ts)复核确认会话后再写入。[窗口副作用](../../src/main/windows/preferenceEffects.ts)按归一化前后的实际变化分组。同一批桌面配置只同步一次，回写原值和音量变化均不触发置顶。 |
| 窗口销毁与重建交错，或主渲染进程退出时视频探测还在等待 | [窗口控制器](../../src/main/windows/playerWindows.ts)按角色和实例核对首帧、交接与关闭，关闭旧实例不会删除新实例。渲染进程退出时停止输出、探测与换源，退出保存后仅处理自有窗口的卸载阻塞。 |
| 同一曲目重开后，旧媒体地址的失败原因可能传给新会话。重复预览也可能串用错误提示 | [播放会话](../../src/main/playback/session.ts)管理切歌、失败与外部播放。[音源切换](../../src/main/playback/renditions.ts)共用会话核验，保留已接管的预备轨身份。[视频预览](../../src/main/playback/videoProbe.ts)独立校验探测编号。 |
| 歌词加载时重开解码器，旧结果失效后界面仍可能等待。手动歌词原先只在部分重开路径保留 | [歌词请求](../../src/main/playback/songLyrics.ts)取消旧查询并以新会话接续。手动歌词跟随同一录音，切到其他条目后重新获取。 |
| 领域层直接注册消息，主进程和渲染入口难以独立验证 | [音频 IPC](../../src/main/ipc/audio.ts)和应用 IPC 集中校验发送方。主窗和迷你窗交接迁入[窗口目录](../../src/main/windows/playerSwitch.ts)。新增[架构用例](../../tests/integration/architecture.mjs)拒绝反向导入入口、消息装配层与音频线程以外的相对依赖。 |

[新增 5 个单测](../../tests/unit/main-sessions.test.ts)使用可控请求与窗口替身覆盖乱序完成、同曲重试、关闭和原值回写。真实桌面检查覆盖窗口切换、退出和设置恢复，未在物理设备上强制制造每一种竞态。

### 构建、音频和桌面验收

- 工作区 `npm test` 覆盖 **344 个测试文件，5,021 项全部通过**，无跳过。独立副本以 `2203cef3` 为基线，339 个测试文件、4,936 项通过。再以 `9854c299` 为基线验证合并插件命令后的独立副本，339 个文件、4,934 项全部通过。 各轮结果不相加。两边的类型、静态检查与生产构建均通过。工作区还通过来源裁剪的 5 组配置和 12 路 GStreamer 并发回归，冷启动 480–960 毫秒，热启动 136–308 毫秒。
- [图标清点](../../tests/helpers/icon-inventory.mjs)比对静态导出、汇总分组、重复键、重复文件和漏注册资源。按键对照原文件，工作区 786 个、独立副本 782 个 SVG 的路径全部一致。工作区生产构建实测 786 个项目图标、248 个 Lucide 图标、87 个标识资源，覆盖 16、24、32 像素和 3 种背景。
- 使用[压力样本](../../tests/audio/viper-reference/phase-stress.mjs)的合成立体声输入，在 44.1、48、96、192 kHz 和 5 种房间下比较拆分前源码、拆分后打包源码与生产脚本。20 组共 2,851,200 个采样帧，左右声道浮点缓冲逐字节一致。注册名仍为 `light-signal` 与 `light-tap`。Electron 另测变调、静音、滤波与效果预设。
- 拆分后在同一份工作区生产构建上按顺序执行 [tests/e2e](../../tests/e2e/) 下的 `appearance.mjs --mini-settings`、`settings-revert`、`settings-sync`、`window-controls`、`window-handoff`、`playback-settings-stability`、`tray-quit`、`app`、`restore-buffer`、`queue-plan`、`viper`、`action-icons`、`browser-ui` 和 `viewport-layout`。14 组桌面回归全部通过。其中视口检查覆盖 14 组中英文、窗口尺寸和应用与模拟设备缩放组合，最窄视口为 345 × 245 CSS 像素。 独立副本另跑迷你设置、主窗口、跨入口同步与托盘退出。仅导出函数的 `mini-settings.mjs` 直接执行不计入验收。
- 合并插件命令后重新构建，独立副本另测 `lx-ui`，本地脚本搜索、取消、旧结果失效、播放及切换来源均通过。首轮桌面回归另覆盖 `settings-defaults`、`normal-lyrics`、`playback-controls`、`preferences-ui`、`storage-ui` 和 `window-hover`。使用真实 Electron 与独立资料，窗口交接和缩放含模拟工作区，音频使用本地样本。未验证 macOS、Linux、物理多屏、外接独占设备、真实平台账号或发行安装包。

### 失败与复测条件

首次全量运行中新增的同名测试辅助模块被优先解析，6 个文件共 116 项失败。删除重复入口后，离线测量和单测共用[同一编译器](../../tests/helpers/audio-worklet.ts)，6 个文件的 124 项全部复测通过。并行插件开发期间曾缺少组件与样式文件，并有一项插件目录字段映射失败。相关文件就绪后重新构建，插件目录 4 项通过，本轮仅保留既有命令语义并迁移其入口，插件实现的改动由独立提交维护。

两套全量单测、桌面回归与来源裁剪同时运行时，工作区 VP9 编码、解码和取消用例触及 5 秒限制。独立运行同一用例耗时 3,279 毫秒。随后保持原断言、超时和默认并发参数复测。该记录只能证明重叠负载下出现过超时，无法据此判定编解码器本身故障。本次将两套全量测试分开复测，另用专门用例验证原生并发。

独立副本不继承项目本地工具目录。重建时有一次在测试收集前因系统 `dotnet` 未找到 SDK 而退出。让该进程使用仓库 `.scratch/tools/dotnet` 内的 .NET 10 和既有 NuGet 缓存后生成 349 份字幕样本，未更改测试选择或机器级配置。

## 第一轮复核 21 个文件

本轮按 [源码地图](../project-layout.md) 和 [协作规范](../../AGENTS.md#拆分与复用的验收标准) 排查。基准是 2026 年 12 月 28 日开始检查时的工作区快照，包含当时尚未提交的并行修改。表中仅统计原入口，提取到新模块的实现仍在项目中。可在仓库根目录执行 `npm run check:architecture -- --sizes` 复查当前分支。

## 逐项结果

| 文件 | 原行数 | 复查时行数 | 职责与决定 |
| --- | ---: | ---: | --- |
| [main/index.ts](../../src/main/index.ts) | 5548 | 4389 | 提取目录请求、图片映射、目录 IPC、导入与重新关联、设置会话、主题、历史、缓存和模型命令。入口仍拥有应用启动、原生窗口、播放和设置副作用排序。 |
| [Options.tsx](../../src/renderer/src/features/settings/Options.tsx) | 2548 | 271 | 保留设置导航、搜索与分区装配。独立输出、主题、歌词、通用、曲库与下载分区，设备枚举只由输出页订阅。 |
| [Library.tsx](../../src/renderer/src/features/library/Library.tsx) | 2280 | 939 | 搜索请求、可见行与虚拟滚动、侧栏、工具栏、曲目菜单分别维护。与目录共用按位置选择的规则。 |
| [style.css](../../src/renderer/src/style.css) | 2268 | 45 | 按原顺序加载基础控件、主窗口、曲库、播放栏、歌词、弹层和设置主题。 |
| [Discover.tsx](../../src/renderer/src/features/catalogue/Discover.tsx) | 2264 | 545 | 分离目录请求与返回锚点、工具栏、详情头、选区和歌曲列表。保留单独的摘要与列表请求。 |
| [AccountPage.tsx](../../src/renderer/src/features/accounts/AccountPage.tsx) | 2079 | 696 | 拆出浏览、分页、菜单、焦点及选区管理，账号身份随请求传递。 |
| [settingHelp.ts](../../src/renderer/src/features/settings/settingHelp.ts) | 2024 | 31 | 保留帮助查询和分组装配，键约束与六组文案分离。逐键核对改动时的中英文说明。 |
| [App.tsx](../../src/renderer/src/App.tsx) | 1996 | 953 | 分开窗口订阅、外观、命令、反馈与播放控件。窗口事件读取最新导航状态。渲染契约移到 lib/appContract.ts。 |
| [history.css](../../src/renderer/src/features/history/history.css) | 1801 | 431 | 按历史概览、明细等区域组织，保留原有选择器优先级。 |
| [Controls.tsx](../../src/renderer/src/ui/Controls.tsx) | 1652 | 1652 | 保留。主要体量来自 SVG 静态导入和键表。资源清点、类型推导及队列图标预热共用这份注册表。 |
| [playback.css](../../src/renderer/src/features/player/playback.css) | 1536 | 7 | 拆出曲目信息、材质和 Folia 等播放区规则。 |
| [signal.js](../../src/renderer/src/audio/signal.js) | 1469 | 1469 | 保留。AudioWorklet 以单独资源加载，离线测量工具也直接编译同一文件。未改变音频线程或引入逐帧分配。 |
| [Connections.tsx](../../src/renderer/src/features/settings/Connections.tsx) | 1352 | 672 | 拆出连接会话、服务卡片和账号列表，旧轮询结果不能覆盖当前状态。 |
| [Queue.tsx](../../src/renderer/src/features/player/Queue.tsx) | 1322 | 908 | 分离队列检索和菜单。键鼠操作与展示共用可见行映射。 |
| [lyrics.tsx](../../src/renderer/src/features/lyrics/lyrics.tsx) | 1267 | 810 | 拆出共享时钟采样与逐词绘制，保留原有 TextLine 对外入口。 |
| [sourceAccounts.ts](../../src/main/integrations/sourceAccounts.ts) | 1180 | 631 | 分离请求校验、身份检查、分页投影及收藏同步。异步补全后再次核对曲目来源。 |
| [search.css](../../src/renderer/src/features/catalogue/search.css) | 1154 | 217 | 分开搜索历史与结果区域，保留断点顺序。 |
| [settings.css](../../src/renderer/src/features/settings/settings.css) | 1066 | 298 | 按设置页布局和功能区组织样式。 |
| [downloads.css](../../src/renderer/src/features/library/downloads.css) | 1059 | 220 | 拆分下载概览与明细，入口负责按顺序加载。 |
| [comments.ts](../../src/services/catalogue/comments.ts) | 1001 | 547 | 拆出评论树和酷狗、QQ 的协议适配。咪咕详情直接引用所属模块。 |
| [AnnualReport.tsx](../../src/renderer/src/features/annual/AnnualReport.tsx) | 1000 | 466 | 拆分排名、趋势日历及书签恢复，面板操作复用同一份逻辑。 |

第一轮复核时保留三个千行文件。主进程还需继续按窗口生命周期和播放会话拆分。涉及窗口恢复、托盘驻留、退出和播放中断的操作需一起验收。图标和音频脚本的后续拆分先验证打包资源、图标清点、离线测量和音频线程加载方式。

## 复现与回归

- 设置页打开后切换到输出，插拔设备并让先发出的枚举最后返回。只接收最新结果，离开分区后释放订阅。重置或回退等待确认期间，关闭再打开同编号会话，旧操作失效。见[设备测试](../../tests/unit/settings-output-devices.test.ts)与[会话测试](../../tests/unit/settings-session.test.ts)。
- 选择两条重复曲目，排序改变行号后仍保留两次选中。见[选区测试](../../tests/unit/catalogue-library-rows.test.ts)。目录请求未完成时重建窗口，旧响应不得写入新窗口的曲库和历史。见[目录消息测试](../../tests/unit/catalogue-ipc.test.ts)。
- 账号分页混入其他来源，或异步补全后歌曲身份改变时拒绝回写。见[账号测试](../../tests/unit/account-playback.test.ts)。
- 清空缓存、清理内存记录和按范围清理在同一曲库共用占用标记，确认、取消和异常返回后释放。修复前同库入口可重复操作，独立曲库反而相互阻塞。见[清理命令测试](../../tests/unit/storage-commands.test.ts)。
- 六个样式入口分别在工作区和基准版本展开，比较换行归一化后的原文和 Vite 预处理后的 PostCSS 树。12 组结果一致。该比较验证规则及层叠顺序，视觉和键盘行为另用桌面用例检查。

## GStreamer 冷启动

在 Windows x64、Node.js 26.15.1 使用随附的 GStreamer。每个进程使用不同的空目录和插件清单，超时保持 10 秒。插件加载日志中一次 `gstmediafoundation.dll` 初始化从 0.447 秒持续到 7.619 秒。并发扫描放大了这段等待。

| 验证 | 结果 |
| --- | --- |
| 原始全插件扫描，单进程空管线 | 冷启动 4,581 毫秒，复用清单 113 毫秒 |
| 原始全插件扫描，12 路空管线 | 沙箱外 12 路均超时 |
| 同一探针，仅排除 Media Foundation | 12 路通过，410–891 毫秒 |
| 使用离线插件清单，12 路空管线 | 12 路通过，冷启动 585–737 毫秒，热启动 144–306 毫秒 |
| 12 路静音 PCM → FLAC → PCM | 逐字节相等，冷启动 492–745 毫秒，热启动 211–381 毫秒 |

执行 `node --test tests/integration/gstreamer-startup.mjs` 复查最后一项。耗时是样本值，受机器负载影响。[离线运行时](../../src/main/playback/mediaRuntime.ts) 为软件解码和转封装单独指定插件及清单，避免旧设备枚举结果复用。WASAPI、系统安装的运行时和明确需要硬件编码器的样本保留原路径。此测试不经过扬声器，不代表独占输出或跨平台硬件实测。

## 验收范围

在 Windows x64 上使用独立资料目录。先比较重构前后的主进程分支与注册点，176 个命令及相关判断标签、39 处 IPC 注册表达式均保留。目录、搜索和旧版搜索共用首屏去重规则。共享控件、基础模块和功能代码不再从应用入口反向导入类型，新增[自动检查](../../tests/integration/architecture.mjs)。

- 工作区 `npm test` 全部通过，342 个测试文件共 5,015 项，无跳过。较早一轮与生产构建、类型检查同时运行的 5,003 项也全部通过。两次都保留原来的媒体探测时限和并发设置。
- `npm run typecheck`、`npm run lint`、`npm run build`、`npm run test:source-modules` 通过。来源裁剪覆盖五组配置，包含全部来源移除。`npm run lint` 包含中文注释和架构检查。
- 设置组织检查覆盖两种配置、20 个页面和 347 个不同设置行。目录导航覆盖 16 个音源的 28 条详情路由，检查吸顶、返回和迟到响应。账号布局检查覆盖四种窗口及缩放组合，共 500 个分区布局。
- 视频导出从生成的本地样本读取完整 32 秒、768 帧与 1,536,000 个立体声采样帧。另核对 ProRes 4444、WebM VP9 透明通道、取消、保留旧文件及临时文件清理。
- 桌面测试使用真实 Electron 进程。目录和账号用例含固定 IPC 数据。没有访问真实账号、下载平台歌曲、实测外部音频设备或验证 macOS、Linux、跨物理屏幕和发行安装包。

## 并行改动与复测

为隔离其他工作区修改，另在已提交代码上只叠加本轮重构运行单测。合入同期的列表回顶、视频背景、歌词取色与 QQ 空评论修复后，该副本 337 个测试文件共 4,927 项通过。工作区与副本的其他测试文件不同，两个数字不相加。并发单测及桌面回归期间再跑三轮各 12 路 FLAC，36 次冷启动为 355–999 毫秒，36 次热启动为 110–306 毫秒，无超时或采样差异。

真实 Electron 使用独立资料。`node tests/e2e/viewport-layout.mjs` 验证 14 组窗口、应用缩放和模拟设备缩放，其中最窄视口为 345×245 CSS 像素。`node tests/e2e/browser-ui.mjs` 覆盖键盘、鼠标和强制颜色。连同下表共 25 个本地脚本通过，文件均在 [tests/e2e](../../tests/e2e/) 下。

| 场景 | 通过的脚本 |
| --- | --- |
| 应用和设置 | `app`、`settings-defaults`、`settings-revert`、`settings-organization`、`preferences-ui`、`setting-help-ui`、`storage-ui` |
| 曲库和目录 | `library-ui`、`list-shortcuts`、`search-return`、`search-lazy`、`detail-navigation` |
| 账号和队列 | `source-account-layout`、`source-account-tracks`、`queue-plan`、`account-surfaces` |
| 窗口和媒体 | `command-palette`、`mini-settings`、`normal-lyrics`、`lyric-movie`、`annual`、`stage-media`、`window-hover` |

初次 `account-surfaces` 因 Node.js 直接加载 TypeScript 构造器参数属性而中断。改为显式字段并新增[账号契约加载用例](../../tests/integration/architecture.mjs)，复测 10 组配置共 599 个分区和 127 个菜单，未报告问题。初次 `stage-media` 的视频背景遮罩检查使用了早于同期样式改动的构建。重新构建后保留原有断言，验证局部遮罩、静音、暂停定位、移除和透明字幕导出。`window-hover` 通过 21 项检查，包括指针移出桌面歌词选项后按 Esc 的键盘焦点。此前其他批次报告过该操作偶发失焦，本次未复现。

工作区与纯净副本均执行了类型检查、静态检查与构建。隔离源码包检查确认包含新的渲染契约、目录消息模块、并发回归和本报告，不含临时资料。测试仅覆盖上述环境与样本，未穷举所有可选的联网、性能及发布脚本。
