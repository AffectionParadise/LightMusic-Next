# 从功能找到源码

[文档中心](README.md) · [开发与构建](development.md)

在包含 [package.json](../package.json) 的根目录运行命令。先找到负责改变状态的模块，再检查调用它的界面和测试。[运行架构](architecture/architecture.md)说明请求跨进程的路径，控件与窗口的行为约定见[交互规范](architecture/interaction.md)。

例如，修改「下一首」时，先在队列逻辑里确认下一首是谁。若顺序正确但没有出声，再检查播放会话和音频输出。

## 目录职责

### 从运行环境判断归属

| 要找的代码 | 入口与下一步 |
| --- | --- |
| 在线请求 | [查询入口](../src/services/providers.ts) 和 [播放入口](../src/services/online.ts) 协调多来源请求。单个来源的实现从 [注册表](../src/services/sources/registry.ts) 找到对应目录 |
| 后台任务 | [主进程调度](../src/main/worker.ts) 使用 [线程封装](../src/services/workers/task.ts)。[后台入口](../src/services/workers/) 接收消息并执行扫描、标签读写、语言转换、JSON5 解析、混音和副歌分析。原生推理单独通过 Electron 辅助进程接收消息 |
| 模型和分轨 | [模型目录](../src/services/analysis/mixCatalog.ts) 校验本地权重，[推理实现](../src/services/analysis/mixModels.ts) 计算特征，[分窗调度](../src/services/analysis/foliaWindows.ts) 维护采样顺序。播放生命周期由 [主进程](../src/main/playback/) 管理 |
| 设备和字幕 | [输出设备枚举](../src/services/media/endpoints.ts) 归媒体服务。[字幕工程解析](../src/services/lyrics/projectJson.ts) 与其他歌词格式共用时间转换逻辑 |

后台任务的**源码位置与运行文件名分别维护**。例如，扫描入口位于 `src/services/workers/scan.ts`，[构建配置](../electron.vite.config.ts) 仍将它输出为 `out/main/scan.js`。调整源码目录时同时核对入口键、运行时相对地址、动态加载和测试替身。不要从普通模块导入会立即监听消息的入口。

### 分层与大文件检查

在根目录执行 `npm run check:architecture -- --sizes`。先看报错所列的调用路径，再复核达到 500 行的文件。脚本会检查静态相对样式导入的循环和丢失文件。复查口径及分组决定见[验收记录](reports/architecture-large-files.md)。[检查脚本](../scripts/check-architecture.mjs)区分类型、同步加载、字面量动态导入和原始文本。共享层提供声明和校验，核心层依赖共享层。渲染端与预加载端不直接接触服务和主进程实现。[回归示例](../tests/integration/architecture.mjs)覆盖循环、再导出及间接引入系统模块。

| 要改动的行为 | 状态与副作用归属 |
| --- | --- |
| 命令和偏好 | [共享命令](../src/shared/command.ts)与[默认偏好](../src/shared/preferences.ts)维护字段和默认值。[命令校验](../src/main/commands.ts)先验证输入，再由[命令分组](../src/main/commandGroups.ts)供路由及处理器识别 |
| 混音和采样 | [混音服务](../src/main/playback/mixServices.ts)装配模型、分轨与扫描，[目录检查](../src/main/playback/mixInventory.ts)防止过时结果回写。[PCM 读取](../src/main/playback/pcmFrames.ts)处理短读，[频谱连接](../src/renderer/src/audio/spectrumBus.ts)随音频图切换 |
| 预览或取消搜索 | [搜索消息](../src/main/ipc/search.ts)维护当前请求、搜索历史和发布条件，[服务](../src/services/search/lookup.ts)聚合并排序响应 |
| 歌词舞台与双主题 | [舞台消息](../src/main/ipc/stage.ts)管理导出、背景和探针的生命周期。[主题命令](../src/main/integrations/foliaCommands.ts)负责会话及保存，[颜色校验](../src/shared/foliaColors.ts)和[亮度与混色](../src/shared/color.ts)供校验与预览共用 |
| 听歌报告、音效和诊断 | [报告与海报](../src/main/ipc/history.ts)、[设备音效](../src/main/ipc/effects.ts)、[开发者诊断](../src/main/ipc/diagnostics.ts)通过同一[主窗口校验入口](../src/main/ipc/mainWindow.ts)确定发送者 |
| 下载确认与落盘 | [队列](../src/main/downloads/downloads.ts)协调[预览与复核](../src/main/downloads/downloadPreview.ts)、[录音选择](../src/main/downloads/downloadRecording.ts)、[传输](../src/main/downloads/downloadTransfer.ts)、[标签、校验与发布顺序](../src/main/downloads/publishDownload.ts)、[文件占用和改名](../src/main/downloads/downloadFiles.ts)、[歌词](../src/main/downloads/downloadLyrics.ts)及[失败分类](../src/main/downloads/downloadIssue.ts) |
| 目录、歌单和队列 | [目录焦点](../src/renderer/src/features/catalogue/resultFocus.ts)保存和恢复同一结果行。[歌单操作](../src/renderer/src/features/library/PlaylistActions.tsx)使用曲库当前可见行。[队列弹层](../src/renderer/src/features/player/QueueSurface.tsx)处理锚点、退场和焦点，选择逻辑由队列面板持有 |
| 歌词舞台与提示 | [舞台状态](../src/folia/stageStatus.jsx)在实际渲染后向宿主报告结果。[工具提示](../src/renderer/src/ui/Tooltip.tsx)按文档接入[标题迁移](../src/renderer/src/ui/hintTitles.ts)，独立窗口使用自己的节点类型 |
| 下载列表选择与操作 | [可见行与范围](../src/renderer/src/features/library/downloadListModel.ts)供键鼠入口共用。[任务状态](../src/renderer/src/features/library/downloadJob.ts)同时驱动[行](../src/renderer/src/features/library/DownloadRow.tsx)和[菜单](../src/renderer/src/features/library/DownloadActions.tsx) |

### 大文件复查顺序

按改动时最容易漏掉的状态转换安排复查。行数由检查脚本现场统计。[逐项复查及冷启动实测](reports/architecture-large-files.md)记录本轮入口和回归条件。

- [预备轨归属](../src/main/playback/preparedRendition.ts)和[播放结果](../src/main/playback/playbackOutcomes.ts)核对当前会话与录音。[音频图](../src/renderer/src/audio/audioGraph.ts)持有节点和采样，[预热](../src/renderer/src/audio/warmAudio.ts)、[下一首预载](../src/renderer/src/audio/nextTrackPreload.ts)和[流重连](../src/renderer/src/audio/streamRecovery.ts)各自释放任务。
- [主窗口文档](../src/main/windows/playerDocument.ts)管理导航与异常关闭，[首帧](../src/main/windows/playerWindowFrames.ts)负责显示交接。[迷你窗口检测](../src/main/windows/miniSurfaceCheck.ts)与[音乐岛恢复](../src/main/windows/islandRecovery.ts)分别处理过期的画面和桌面事件。
- [录音合并](../src/main/library/mergeTrack.ts)核对新旧元数据，[曲库快照](../src/main/library/librarySnapshot.ts)选择保存字段和保留的曲目。[曲库命令](../src/renderer/src/features/library/useLibraryCommands.ts)与[历史操作](../src/renderer/src/features/history/useHistoryActions.ts)依据各自的可见列表处理选择。
- [跨窗口队列](../src/shared/queueTransfer.ts)、[听歌报告](../src/shared/listeningReport.ts)、[定时关闭](../src/shared/sleepClock.ts)、[混音](../src/shared/autoMix.ts)和[分轨分析](../src/shared/foliaAnalysis.ts)在共享层定义跨进程数据。旧的核心模块路径保留类型导出。
- [桌面歌词窗口](../src/main/windows/desktop.ts)持有拖动手势，[窗口命中和显示器裁剪](../src/main/windows/hintRegions.ts)按最新位置同步。首次悬停失败可运行[工具栏复现用例](../tests/e2e/desktop-toolbar.mjs)。[后台快捷键](../src/main/windows/backgroundShortcuts.ts)管理焦点切换和退出释放。
- [共享输出取值](../src/shared/output.ts)供设置和迁移校验使用。[设备路由](../src/renderer/src/audio/outputRoute.ts)切换采集节点，[设备监视](../src/renderer/src/audio/deviceRoute.ts)核对端点变化。队列条目和歌词行分别见[队列契约](../src/shared/queue.ts)和[歌词契约](../src/shared/lyricLine.ts)。
- [旧库预览](../src/main/library/legacyPreview.ts)读取、审计并确认导入内容。[下载维护](../src/main/downloads/downloadMaintenance.ts)核实文件、补词并修复标签。[页面合并](../src/renderer/src/features/catalogue/appendCatalogue.ts)处理重复项和榜期切换，网络取消与滚动位置仍由详情会话管理。
- [目录请求](../src/main/library/catalogueQueries.ts)管理缓存和失效时机，[目录消息](../src/main/ipc/catalogue.ts)负责窗口校验和结果发布，[展示数据](../src/main/library/catalogueView.ts)维护卡片和图片引用。[目录分页读取](../src/main/downloads/directoryReader.ts)为播放和下载提供同一快照内的有序曲目。
- [设置会话](../src/main/preferences/settingsSession.ts)核对重置与回退的原始快照。设置界面从 [Options](../src/renderer/src/features/settings/Options.tsx) 进入对应分区。渲染端通用操作类型归 [appContract](../src/renderer/src/lib/appContract.ts)，控件不依赖页面入口。
- [曲目选区](../src/renderer/src/features/tracks/trackSelection.ts)由曲库和目录复用。账号请求、身份和行投影分别见 [accountRequest](../src/main/integrations/accountRequest.ts)、[accountRows](../src/main/integrations/accountRows.ts)、[accountFeed](../src/main/integrations/accountFeed.ts)。

| 模块 | 优先核对的边界 | 验证方式 |
| --- | --- | --- |
| [主进程](../src/main/index.ts) | 在就绪前应用[启动配置](../src/main/preferences/startup.ts)，就绪后连接[消息](../src/main/ipc/application.ts)与[命令分派](../src/main/actions/router.ts)。新功能按状态所有者放置 | 对比消息名、参数、回退值，检查窗口销毁后迟到的返回值。运行[搜索回写测试](../tests/unit/search-ipc.test.ts)和[主窗口回归](../tests/e2e/app.mjs) |
| [目录](../src/renderer/src/features/catalogue/Discover.tsx)和[曲库](../src/renderer/src/features/library/Library.tsx) | 区分服务端分页、渲染批次、滚动锚点和多选范围。切换详情时让旧请求失效，返回后先恢复列表和焦点 | 运行[固定分页返回](../tests/e2e/search-return.mjs)、[懒加载](../tests/e2e/search-lazy.mjs)与[下载中心](../tests/e2e/download-center.mjs)。另用[联网恢复](../tests/e2e/search-recovery.mjs)核对真实来源的翻页与受限入口 |
| [设置](../src/renderer/src/features/settings/Options.tsx)和[账号](../src/renderer/src/features/accounts/AccountPage.tsx) | 按同一组偏好的读取、保存、恢复和回显组织页面。涉及多个窗口或账号时保留单一状态来源。设置说明表与控件编排分开复核 | 对照[设置测试](../tests/e2e/settings-defaults.mjs)，使用操作名称与作用范围共同定位同名按钮 |
| [界面控件](../src/renderer/src/ui/Controls.tsx)、[全局样式](../src/renderer/src/style.css)与[音频处理](../src/renderer/src/audio/signal.js) | [图标分组](../src/renderer/src/ui/icons/)静态导出资源，主题按样式入口的顺序生效。[音频线程](../src/renderer/src/audio/worklet/)由构建工具合为独立资源 | 复查图标映射、界面尺寸、音频工作线程加载和实际输出，避免在逐帧路径增加分配 |

### 本轮大文件拆分入口

| 功能 | 入口与边界 | 复查重点 |
| --- | --- | --- |
| 应用外壳 | [App.tsx](../src/renderer/src/App.tsx)负责装配，[AppHeader](../src/renderer/src/features/shell/AppHeader.tsx)负责标题栏 | 标题栏只接收共享契约和回调，页面状态不反向进入主进程 |
| 播放历史 | [HistoryPage](../src/renderer/src/features/history/HistoryPage.tsx)组合，[historyView](../src/core/historyView.ts)计算范围，[useHistoryActions](../src/renderer/src/features/history/useHistoryActions.ts)执行动作 | 日期范围、选区、报告和渲染分别验证，乱序回包不能改写当前视图 |
| 命令面板 | [extendedCommands](../src/renderer/src/features/commands/extendedCommands.ts)注册命令，[PaletteTools](../src/renderer/src/features/commands/PaletteTools.tsx)与[SearchTypes](../src/renderer/src/features/catalogue/SearchTypes.tsx)提供参数和分类 | 空列表、无待播条目和筛选编辑共用可见行资格 |
| 曲库与账号 | [Library](../src/renderer/src/features/library/Library.tsx)编排，[libraryRoute](../src/renderer/src/features/library/libraryRoute.ts)与[useLibraryCommands](../src/renderer/src/features/library/useLibraryCommands.ts)管理入口 | 本地筛选、选区、账号任务和下一首播放通过显式参数同步 |
| 窗口管理 | [playerWindows](../src/main/windows/playerWindows.ts)协调，[playerDocument](../src/main/windows/playerDocument.ts)、[playerWindowFrames](../src/main/windows/playerWindowFrames.ts)和[playerSwitch](../src/main/windows/playerSwitch.ts)分担生命周期 | 实例替换、迟到首帧、关闭和重建都要核对角色与连接实例 |
| 音源切换 | [renditions](../src/main/playback/renditions.ts)保留公开入口，[renditionPicker](../src/main/playback/renditionPicker.ts)、[preparedRendition](../src/main/playback/preparedRendition.ts)和[renditionWarmup](../src/main/playback/renditionWarmup.ts)分别处理候选、接管与预热 | 切歌、重开、换质量和高并发下迟到回调必须释放旧任务 |

### 第九轮拆分入口

| 功能 | 入口与边界 | 复查重点 |
| --- | --- | --- |
| 扩展命令 | [extendedCommands](../src/renderer/src/features/commands/extendedCommands.ts)保留解析态入口，[commandGroups](../src/renderer/src/features/commands/commandGroups.ts)提供注册器，[queueCommands](../src/renderer/src/features/commands/queueCommands.ts)和[listCommands](../src/renderer/src/features/commands/listCommands.ts)分别管理队列与曲目列表 | 命令面板、快捷键和菜单共用可见行资格，队列视图版本和列表选区由调用方显式提供 |
| 主进程装配 | [index.ts](../src/main/index.ts)只装配服务，[appLifecycle](../src/main/lifecycle/appLifecycle.ts)管理单实例和启动，[serviceShutdown](../src/main/lifecycle/serviceShutdown.ts)管理幂等退出 | 保持原初始化顺序，退出先停止新请求，再释放通用服务和曲库缓存，迟到回调不能重新写入 |
| 账号卡片 | [AccountItems](../src/renderer/src/features/accounts/AccountItems.tsx)渲染行与卡片，[accountItemModel](../src/renderer/src/features/accounts/accountItemModel.ts)计算媒体映射、稳定资源键和动作资格 | 视频、受限、添加模式和云端喜欢状态使用同一模型，菜单和按钮不能重复判断 |
| 目录发现 | [Discover](../src/renderer/src/features/catalogue/Discover.tsx)组织视图，[discoverModel](../src/renderer/src/features/catalogue/discoverModel.ts)计算摘要、补页和末页状态 | 请求序号仍由[useCatalogueSession](../src/renderer/src/features/catalogue/useCatalogueSession.ts)持有，切换详情和后发先到不能改写当前列表 |

本轮完成后再次执行 `npm run check:architecture -- --sizes`。行数用于定位复查对象，不能通过压行或空壳文件改变职责判断。需要保留在原文件的协议表和装配顺序，应在报告中写明资源所有者与未拆分理由。

### 第十轮拆分入口

| 功能 | 入口与边界 | 复查重点 |
| --- | --- | --- |
| 应用外壳 | [App](../src/renderer/src/App.tsx)连接共享状态和页面动作，[AppPanelLayer](../src/renderer/src/features/shell/AppPanelLayer.tsx)分派全屏面板，[appPanelModel](../src/renderer/src/features/shell/appPanelModel.ts)解析面板键 | 面板只接收显式 props，曲谱编号和设置缓存键由纯模型决定 |
| 音乐岛窗口协议 | [islandProtocol](../src/main/windows/islandProtocol.ts)校验角色、平台、动作和参数，[island](../src/main/windows/island.ts)拥有窗口生命周期 | 非法动作、平台限制、越界时间、迟到消息和销毁中的窗口都要拒绝写回 |
| htdemucs 运行时 | [runtimeContract](../src/renderer/src/audio/htdemucs/runtimeContract.ts)校验模型清单、声源和设备能力，[runtime](../src/renderer/src/audio/htdemucs/runtime.ts)执行计算图 | 分配缓冲区前拒绝错误 segment、无 shader-f16 设备和越界声源 |
| 账号请求 | [accountRequestModel](../src/renderer/src/features/accounts/accountRequestModel.ts)管理任务分类、身份、续页和写操作，[useAccountBrowser](../src/renderer/src/features/accounts/useAccountBrowser.ts)持有生命周期 | 来源、修订号和 active 阶段共同确认回包归属，续页凭据不得泄露到首屏或命令 |

第十轮拆分继续保留 [playerWindows](../src/main/windows/playerWindows.ts) 的窗口实例所有权。若拆分模块只转发单次调用，继续拆分会削弱资源归属和关闭时序，因此在报告中保留原边界与复查理由。

### 第十一轮拆分入口

| 功能 | 入口与边界 | 复查重点 |
| --- | --- | --- |
| 主进程装配 | [mainWindow](../src/main/ipc/mainWindow.ts)统一主窗口绑定和可信发送者解析，[index](../src/main/index.ts)保留连接、初始化与退出顺序 | 异步 IPC 回调前后都要重新核对窗口身份，领域模块不能拥有窗口生命周期 |
| 窗口所有权 | [windowOwnership](../src/main/windows/windowOwnership.ts)计算角色和实例发布资格，[playerWindows](../src/main/windows/playerWindows.ts)管理创建、首帧、重建和关闭 | 旧实例迟到回调不能删除或改写同角色的新窗口 |
| 播放工具 | [playbackToolsModel](../src/renderer/src/features/player/playbackToolsModel.ts)计算字幕对齐，[PlaybackTools](../src/renderer/src/features/player/PlaybackTools.tsx)负责控件和动作 | 空歌词、非法偏移、有效时间轴和手动切换都使用同一纯模型 |
| 曲库入口 | [libraryViewModel](../src/renderer/src/features/library/libraryViewModel.ts)归一化内容类名、布局和导航，[Library](../src/renderer/src/features/library/Library.tsx)编排面板 | 目录、历史、下载和账号切换不能各自维护记忆导航或跨层状态 |

第十一轮报告记录了 26 个初始大文件的逐项结论和受控双副本回归。拆分后 `Library.tsx` 低于 500 行，仍保留原页面入口和公开数据格式。

### 第十二轮拆分入口

| 用户操作 | 从哪里开始 | 状态和副作用 |
| --- | --- | --- |
| 歌词跳转与手动阅读 | [歌词页面](../src/renderer/src/features/lyrics/lyrics.tsx) · [时间与速度](../src/renderer/src/features/lyrics/lyricsModel.ts) | [滚动与重排](../src/renderer/src/features/lyrics/useLyricScroll.ts)管理跳转监听、滚动补偿和尺寸测量 |
| 筛选目录与收藏资源 | [发现页面](../src/renderer/src/features/catalogue/Discover.tsx) · [发现模型](../src/renderer/src/features/catalogue/discoverModel.ts) | [卡片](../src/renderer/src/features/catalogue/DiscoverTiles.tsx)和 [QQ 资料](../src/renderer/src/features/catalogue/QqPanel.tsx)分别消费标签和资料行 |
| 下载任务多选和键盘定位 | [下载页面](../src/renderer/src/features/library/DownloadList.tsx) · [可见行与分组](../src/renderer/src/features/library/downloadListModel.ts) | [选择与焦点](../src/renderer/src/features/library/useDownloadSelection.ts)依据[交互规则](../src/renderer/src/features/library/downloadListInteractionModel.ts)复核虚拟行 |
| 检测音源与切换版本 | [选择器](../src/main/playback/renditionPicker.ts) · [切换编排](../src/main/playback/renditions.ts) | [媒体回调契约](../src/main/playback/mediaCallbacks.ts)连接媒体请求与[回写判断](../src/main/playback/renditionProtocol.ts)，[预备轨](../src/main/playback/preparedRendition.ts)单独保存待接管结果 |

### 第十三轮拆分入口

| 用户操作 | 从哪里开始 | 状态和副作用 |
| --- | --- | --- |
| 启动、刷新和退出 | [主进程](../src/main/index.ts) · [命令装配](../src/main/assembly/commands.ts) · [媒体装配](../src/main/assembly/media.ts) | [刷新](../src/main/lifecycle/playerRefresh.ts)同步队列和预热，[停止](../src/main/lifecycle/serviceShutdown.ts)逐项释放服务 |
| 登录后读取和改动账号内容 | [账号会话](../src/main/integrations/sourceAccounts.ts) | [目录读取](../src/main/integrations/accountDirectory.ts)、[曲目动作](../src/main/integrations/accountTrackActions.ts)和[写操作](../src/main/integrations/accountMutations.ts)复用同一会话的身份验证 |
| 播放目录、MV 或下载文件 | [命令路由](../src/main/actions/router.ts) · [播放请求](../src/main/playback/requestIdentity.ts) | [目录与 MV](../src/main/actions/mediaRequests.ts)和[下载操作](../src/main/downloads/downloadActions.ts)在异步返回后确认请求仍有效 |
| 切换音乐岛来源、移动窗口 | [音乐岛](../src/main/windows/island.ts) | [媒体连接](../src/main/windows/islandPlayback.ts)筛选回调，[窗口边界](../src/main/windows/islandWindow.ts)记录请求和系统回报 |
| 打开电影图库或作者资料 | [音源注册表](../src/services/sources/registry.ts) · [用户资料映射](../src/services/catalogue/userProfile.ts) | [豆瓣图库](../src/services/sources/db/pictures.ts)与[好看视频作者](../src/services/sources/hk/author.ts)由各自适配器提供 |
| 查看队列抽屉和整页队列 | [样式入口](../src/renderer/src/features/player/queue.css) · [控件](../src/renderer/src/features/player/queueBoard.css) | [布局覆盖](../src/renderer/src/features/player/queueLayout.css)处理整页、窄行与矮窗，保留原始层叠顺序 |

### 第十四轮拆分入口

| 用户操作 | 从哪里开始 | 状态和副作用 |
| --- | --- | --- |
| 切换播放器、封面墙和歌词 | [播放页切换](../src/renderer/src/features/shell/usePlayerPage.ts) · [布局规则](../src/renderer/src/features/shell/playerPageModel.ts) | [应用入口](../src/renderer/src/App.tsx)组织页面，[通知](../src/renderer/src/features/shell/AppNotifications.tsx)处理反馈，[哔哩哔哩详情](../src/renderer/src/features/catalogue/BiliDetailsWindow.tsx)负责请求订阅 |
| 账号卡片、右键和批量操作 | [账号行模型](../src/renderer/src/features/accounts/accountItemModel.ts) · [菜单](../src/renderer/src/features/accounts/AccountItemMenu.tsx) | [账号契约](../src/shared/sourceAccounts.ts)分别定义批量与连续播放上限 |
| 分轨和歌词动效分析 | [模型契约](../src/renderer/src/audio/htdemucs/runtimeContract.ts) · [建图](../src/renderer/src/audio/htdemucs/runtimeGraph.ts) | [运行时](../src/renderer/src/audio/htdemucs/runtime.ts)管理资源和执行 |
| 打开媒体、封面和缓存 | [媒体协议](../src/main/playback/media.ts) · [封面响应](../src/main/playback/artworkResponse.ts) | [读流](../src/main/playback/playbackStream.ts)供协议和换源探测共用，[字节范围](../src/main/playback/mediaRange.ts)供本地文件、内存和磁盘重放共用 |
| 换源与自动升级 | [换源](../src/main/playback/renditions.ts) · [录音身份](../src/main/playback/requestIdentity.ts) | [升级控制](../src/main/playback/renditionUpgrade.ts)负责探测、拖动后重新预热及失败恢复 |
| 定时下载、文件检查和重下 | [下载中心动作](../src/main/downloads/downloadCenterActions.ts) | [任务调度](../src/main/downloads/downloads.ts)持有队列、定时器和取消控制器 |

### 第十五轮拆分入口

| 用户操作 | 从哪里开始 | 状态和副作用 |
| --- | --- | --- |
| 查看网易云私有栏目和翻页 | [账号入口](../src/services/sources/nc/account.ts) · [栏目路由](../src/services/sources/nc/accountFeed.ts) | [时间分页](../src/services/sources/nc/accountTimeline.ts)管理评论和关注作品游标，账号入口保留身份校验和写入 |
| 续页、核对失效行与从选中曲目播放 | [账号浏览](../src/renderer/src/features/accounts/useAccountBrowser.ts) · [曲目动作](../src/renderer/src/features/accounts/accountTrackCommands.ts) | [分页模型](../src/renderer/src/features/accounts/pages.ts)定义页面，[回包处理](../src/renderer/src/features/accounts/accountReplies.ts)复核访问和页序，[消息](../src/renderer/src/features/accounts/accountMessages.ts)提供双语反馈 |
| 书签、章节、转录与播放偏好 | [播放工具](../src/renderer/src/features/player/PlaybackTools.tsx) · [工具规则](../src/renderer/src/features/player/playbackToolsModel.ts) | [标记列表](../src/renderer/src/features/player/PlaybackMarks.tsx)按当前分栏筛选，[偏好页](../src/renderer/src/features/player/PlaybackPreferences.tsx)呈现分析、流状态与离线工具 |
| 音乐岛调音量、切换来源和还原位置 | [音乐岛](../src/renderer/src/features/island/MusicIsland.tsx) · [窗口交互](../src/renderer/src/features/island/useIslandSurface.ts) | [来源选择](../src/renderer/src/features/island/IslandSourcePicker.tsx)拥有选择弹层，[位置反馈](../src/renderer/src/features/island/IslandFeedback.tsx)拥有消息退场计时 |
| 直播确认、拖动进度与淡出停止 | [播放会话](../src/main/playback/session.ts) · [播放控制](../src/main/playback/sessionTransport.ts) | 会话处理选曲、输出切换与关闭，控制模块复核定时计划、取消等待并区分进度时钟与整份状态刷新 |

### 第十六轮拆分入口

| 用户操作 | 从哪里开始 | 状态和副作用 |
| --- | --- | --- |
| 播放、预览、切换歌词舞台 | [发送端](../src/renderer/src/features/lyrics/Folia.tsx) · [沙箱舞台](../src/folia/stage.jsx) | [模组注册](../src/folia/stageModules.js)按沙箱装配，[播放时钟](../src/folia/stageClock.ts)拥有动画帧与定时器，[待处理数据](../src/folia/stageSelections.ts)按会话和曲目标识合并 |
| 设置和测试 Folia AI 服务 | [连接面板](../src/renderer/src/features/lyrics/FoliaAiConnection.tsx) · [请求管理](../src/renderer/src/features/lyrics/foliaAiRequests.ts) | 面板持有草稿与反馈，请求管理按操作标识和状态查询版本处理取消、用量及卸载 |
| 浏览哔哩哔哩账号与同步收藏 | [账号](../src/services/sources/bi/account.ts) · [栏目](../src/services/sources/bi/accountFeed.ts) · [站内查询](../src/services/integrations/biliQuery.ts) | [动态与历史](../src/services/sources/bi/accountActivity.ts)管理游标，[音频收藏](../src/services/sources/bi/accountAudio.ts)读取目录、核对成员和管理喜欢状态 |
| 比较重复文件、恢复忽略和补全资料 | [曲库整理](../src/renderer/src/features/library/MusicCarePanel.tsx) · [文件行](../src/renderer/src/features/library/MusicCareFile.tsx) | [当前访问](../src/renderer/src/features/library/useMusicCareResults.ts)管理比较和忽略列表，[选区与解析](../src/renderer/src/features/library/musicCareModel.ts)限定当前可操作文件 |
| 切换迷你窗口、唤起工具与退出 | [窗口控制器](../src/main/windows/playerWindows.ts) · [主窗口动作](../src/main/windows/playerWindowActions.ts) | 控制器持有窗口和绑定，[文档交接](../src/main/windows/playerDocument.ts)复核首帧，[保存后退出](../src/main/windows/playerExit.ts)处理自有窗口的卸载阻塞 |

### 第十七轮拆分入口

| 维护对象 | 从哪里开始 | 如何核对 |
| --- | --- | --- |
| 命令输入 | [主进程校验](../src/main/commands.ts) · [领域协议](../src/main/commandSchemas/) | [命令测试](../tests/unit/command-schemas.test.ts)核对目录摘要、标签封面、主题、模型探测和分词 |
| 可视化启动 | [路径分派](../src/folia/visualizerStartup.mjs) · [PIXI](../src/folia/pixiStartup.mjs) · [月面引擎](../src/folia/moonfallStartup.mjs) | [补丁匹配](../src/folia/visualizerPatch.mjs)拒绝缺失和重复锚点，运行时程序仍由[花间着色器](../src/folia/huajianPrograms.ts)管理 |
| 样式切换通知 | [倒计时与关闭](../src/renderer/src/features/lyrics/FoliaNotice.tsx) · [过渡层](../src/renderer/src/ui/DialogLayer.tsx) | [动画回归](../tests/e2e/folia-notice.mjs)分别核对退场反转、完整卸载和旧计时回调 |
| 听歌报告选日期 | [选择器](../src/renderer/src/features/annual/DatePicker.tsx) · [网格与草稿](../src/renderer/src/features/annual/calendarGrid.ts) · [弹窗布局](../src/renderer/src/features/annual/useDatePickerLayout.ts) | 表单校验后才提交，格子与翻页使用同一跨度 |
| 设置帮助 | [总表](../src/renderer/src/features/settings/settingHelp.ts) · [窗口](../src/renderer/src/features/settings/help/windowHelp.ts) · [场景](../src/renderer/src/features/settings/help/sceneHelp.ts) · [混音](../src/renderer/src/features/settings/help/mixHelp.ts) · [音效](../src/renderer/src/features/settings/help/viperHelp.ts) | 对外保留外观和音效分组，键由偏好与操作契约约束 |
| 托盘菜单 | [样式入口](../src/renderer/src/features/tray/tray.css) · [播放卡片](../src/renderer/src/features/tray/trayPlayer.css) · [控制区](../src/renderer/src/features/tray/trayControls.css) · [操作区](../src/renderer/src/features/tray/trayActions.css) · [响应式规则](../src/renderer/src/features/tray/trayResponsive.css) | 断点和强制配色最后覆盖，真实窗口由 [appearance](../tests/e2e/appearance.mjs) 启动 |

### Folia 双语帮助与界面规则

- 内置标题先查[组合顺序](../src/folia/builtinHelp.js)，按控件用途维护[镜头和场景](../src/folia/help/scene.js)、[歌词排版与书写](../src/folia/help/lyrics.js)、[粒子与后期](../src/folia/help/effects.js)、[肖像与轮盘](../src/folia/help/portrait.js)。[标题索引](../src/folia/help/titleIndex.js)只做匹配，[帮助入口](../src/folia/parameterHelp.js)决定模组专有说明、编号池、曲线及缺省提示。
- 新增主题表单或原生对话框限制时改[界面规则](../scripts/lint/ui.config.mjs)，用[控件样本](../tests/unit/themed-controls.test.ts)检查目录和语法行为，运行 `npm run lint` 验证[完整配置](../eslint.config.js)与 [TypeScript 集成](../tests/integration/eslint-config.mjs)。

### 持续负载下的调用路径

- [播放器桥接入口](../src/renderer/src/audio/windowBridge.ts)让主窗口在加载页面前接收首份队列，音频和页面复用[同一接收器](../src/renderer/src/audio/playbackBridge.ts)。[面板层](../src/renderer/src/features/shell/AppPanelLayer.tsx)按需加载设置。主窗口与音乐岛共用[预加载提示事件](../src/preload/windowHints.ts)，[构建配置](../electron.vite.config.ts)保持沙箱产物独立。
- [传输策略](../src/main/downloads/transferPolicy.ts)负责空间和限速，[下载检查](../src/main/downloads/downloadInspection.ts)负责格式、音质和完整摘要。[临时平面](../src/services/media/alphaMovie.ts)和[最终 WebM 写入](../src/services/media/webmWriter.ts)分别负责中间文件与封装输出。
- [ESLint 插件准备](../scripts/lint/typescript.mjs)复用开发工具链。维护预编译时同时核对[原包对照](../tests/integration/eslint-cache.mjs)与[完整入口](../tests/integration/eslint-config.mjs)。

### 窗口、界面与设置

| 修改目标 | 从哪里开始 |
| --- | --- |
| 启动、托盘与窗口 | [窗口生命周期](../src/main/windows/playerWindows.ts)创建与销毁主窗口、迷你窗口和桌面歌词。[托盘](../src/main/windows/playerTray.ts)负责菜单与状态，[窗口交接](../src/main/windows/playerSwitch.ts)负责可中断的切换 |
| 系统或外部应用 | 区分[操作系统能力](../src/main/system.ts)与[外部服务集成](../src/main/integrations/) |
| 页面与路由 | [应用外壳](../src/renderer/src/App.tsx)挂载[功能页面](../src/renderer/src/features/) |
| 通用交互 | 先复用[通用控件](../src/renderer/src/ui/)，将可独立测试的规则放在[核心模块](../src/core/) |
| 新增命令 | 从[命令类型](../src/shared/command.ts)与[桥接契约](../src/shared/bridge.ts)确定输入和返回值，主进程执行前做[命令检查](../src/main/commands.ts) |
| 页面调用 | 对照[预加载桥](../src/preload/index.ts)与[设置页](../src/renderer/src/features/settings/)，检查允许的操作和回显 |
| 持久化偏好 | 在[共享模型](../src/shared/model.ts)定义字段，同步更新[设置校验](../src/main/preferences/preferences.ts)和旧配置的默认行为。提交后由[设置应用](../src/main/preferences/applySettings.ts)协调[窗口变化](../src/main/windows/preferenceEffects.ts)与播放响应 |

### 曲库、媒体与歌词

| 修改目标 | 从哪里开始 |
| --- | --- |
| 当前播放与换源 | [播放会话](../src/main/playback/session.ts)选择队列条目，[音源切换](../src/main/playback/renditions.ts)维护实际录音和交接状态，[视频探测](../src/main/playback/videoProbe.ts)与[歌词](../src/main/playback/songLyrics.ts)分别管理取消。消息接收见[音频 IPC](../src/main/ipc/audio.ts) |
| 窗口状态和实时进度 | [队列同步](../src/main/ipc/stateChannel.ts)隔离窗口增量基线，[下载存储](../src/renderer/src/lib/downloadProgress.ts)接收批次，界面通过[订阅](../src/renderer/src/features/library/downloadProgress.ts)获取最新任务 |
| 视频和导出 | [媒体流](../src/renderer/src/audio/videoStream.ts)管理连接、音轨与探测。[编码进程](../src/main/playback/movieEncoder.ts)处理取消和进度，[VP9](../src/main/playback/vp9.ts)与 [ProRes](../src/main/playback/proRes.ts)分别定义编码、检查和发布 |
| 在线媒体 | [入口](../src/services/online.ts)选择录音与候选来源，[响应与续传](../src/services/media/responseStream.ts)保留文件身份，[错误分类](../src/services/media/streamErrors.ts)解释失败 |
| 曲库注册 | [曲目登记](../src/main/library/trackRegistry.ts)恢复封面与旧元数据，[曲库动作](../src/main/library/actions.ts)处理列表、迁移与导入 |
| 扫描文件 | [扫描器](../src/services/workers/scan.ts)负责读取，主进程负责[曲库写入](../src/main/library/) |
| 导入旧数据 | [旧版读取](../src/core/legacy.ts)处理输入格式，再核对[字段转换](../src/core/behavior.ts) |
| 新增音源 | 先读[接入约定](architecture/source-modules.md)，适配器放入[音源目录](../src/services/sources/) |
| 搜索与推荐 | [搜索](../src/services/search/)和[内容目录](../src/services/catalogue/)各自维护请求与分页 |
| 在线播放 | 从[在线服务](../src/services/online.ts)追到[媒体服务](../src/services/media/)，核对资源身份和实际取流结果 |
| 曲目切换 | [队列计算](../src/core/queue.ts)决定顺序，[播放会话](../src/main/playback/)负责交接与恢复 |
| 输出与保存 | 声音问题先查[音频图](../src/renderer/src/audio/)，文件落盘问题查[下载管理](../src/main/downloads/) |
| 逐字时间错误 | 检查[取词](../src/services/lyrics/)返回的文本和[时间轴](../src/core/lyrics.ts)解析出的起止点 |
| 歌词显示异常 | 先比较[普通歌词](../src/renderer/src/features/lyrics/)与 [Folia 舞台](../src/folia/)，再确认舞台资源是否一致 |
| 改动内置模组 | 查看[上游源码](../third-party/folia/)和[资源归属](credits.md)，核对许可与构建产物 |

### 统计、测试与交付

| 修改目标 | 从哪里开始 |
| --- | --- |
| 收听时长或排行 | 对照[统计逻辑](../src/core/listening.ts)和[统计边界用例](../tests/unit/listening.test.ts) |
| 日期区间 | 先确认[时间范围用例](../tests/unit/listeningRange.test.ts)，再核对[报告与海报](../src/renderer/src/features/annual/)的显示 |
| 桌面交互 | 在[测试目录](../tests/)按功能找用例，例如[听歌报告回归](../tests/e2e/annual.mjs) |
| 图标、主题与构建 | [资源目录](../resources/)保存输入，[脚本](../scripts/)负责生成和检查 |
| 安装包缺文件 | 检查[三进程构建配置](../electron.vite.config.ts)与[发布工作流](../.github/workflows/release.yml)分别收集了哪些文件 |
| 更新失败 | 从[更新器](../src/main/updater.ts)定位失败阶段，再查[校验逻辑](../resources/update.cjs) |

### 从交互定位异步任务

| 要排查的行为 | 状态归属和入口 | 首先检查 |
| --- | --- | --- |
| 账号切换、云盘和继续加载 | [浏览状态](../src/renderer/src/features/accounts/useAccountBrowser.ts)、[请求](../src/renderer/src/features/accounts/useAccountRequests.ts)、[分页](../src/renderer/src/features/accounts/useAccountPaging.ts)、[云盘](../src/renderer/src/features/accounts/useAccountCloud.ts) | 列表被替换后，旧确认框和状态查询是否失效 |
| 队列多选、跳转与拖动 | [选区](../src/renderer/src/features/player/queueSelection.ts)、[键盘导航](../src/renderer/src/features/player/useQueueNavigation.ts)、[排序](../src/renderer/src/features/player/useQueueReorder.ts) | 是否按队列键处理，过滤后隐藏项是否保留 |
| 目录翻页、头部和错误 | [会话](../src/renderer/src/features/catalogue/useCatalogueSession.ts)、[补页](../src/renderer/src/features/catalogue/cataloguePaging.ts)、[详情头部](../src/renderer/src/features/catalogue/useCatalogueHeader.ts)、[响应](../src/renderer/src/features/catalogue/catalogueResponse.ts) | 分开查看访问序号、缺页、末页和详情请求 |
| 应用启动、唤醒与退出 | [装配](../src/main/index.ts)、[生命周期](../src/main/lifecycle/)、[窗口切换](../src/main/windows/playerSwitch.ts)、[扫描与转换](../src/main/playback/localConversion.ts) | 入口只连接依赖，按资源所有者找启动、撤销和清理 |
| 下载、重新关联与校验 | [队列](../src/main/downloads/downloads.ts)、[计划](../src/main/downloads/downloadPlan.ts)、[执行](../src/main/downloads/executeDownload.ts)、[关联](../src/main/downloads/downloadLinks.ts)、[维护](../src/main/downloads/downloadMaintenance.ts) | 对照传输阶段、任务归属、文件身份及已有摘要 |
| 目录与视频样式 | [目录入口](../src/renderer/src/features/catalogue/explore.css)、[视频入口](../src/renderer/src/features/video/video.css) | 先按导入次序查看布局、实体卡片、控制栏与字幕的规则 |

## 主要依赖

- Electron 提供 Chromium 和主进程。TypeScript、electron-vite、Vite 与 electron-builder 分别承担类型检查、编译和分发。
- React 负责视图，Lucide 提供图标。列表虚拟化、动效、国际化和三维渲染分别使用对应的界面库。排查某一控件时先检查所在功能目录的实现。
- undici、Cheerio 和 JSON5 处理请求与服务响应。music-metadata、node-taglib-sharp 分别参与媒体信息读取和标签处理。hls.js 处理分段媒体，kuromoji 和 wanakana 用于日文读音处理。
- Vitest 检查规则和边界，Playwright 驱动桌面回归。版本范围见[依赖声明](../package.json)，精确解析结果见[锁文件](../package-lock.json)。

## 本地工作目录与版本库

清理前先运行 `npm run clean:preview`，确认哪些文件可以重新生成。

- **构建依赖**　`.scratch/build`、`.scratch/cache` 和 `.scratch/tools` 存放字幕引擎构建中间文件、Folia 与 NuGet 缓存及可选 SDK。离线构建可能还需要这些文件。
- **调试实例**　`.scratch/debug-snapshots` 由启动器管理。检查 `.scratch/*profile*` 下的独立资料，保留需要的曲库与设置。
- **测试记录**　`.scratch/runs` 存放回归结果、临时截图和样本。脱敏、复核后再选入[报告](reports/)和[截图](screenshots/)。
- **发行文件**　`out` 和 `dist` 存放编译输出、解包应用和发行件。清理前备份发行包和便携版资料。

[文档中心](README.md)按任务组织指南和方案，[报告目录](reports/)按验证对象保存证据。

新增随源码发布的资料时，核对[归档清单](../scripts/source.mjs)并运行 `node scripts/check-docs.mjs`。发布说明和更新清单的路径受[签名流程](updating.md)约束。

## Java 对照仓库

日常运行无需 Java 仓库。需要对照时，按[查找逻辑](../scripts/java-root.mjs)依次使用 `LIGHTMUSIC_JAVA_ROOT`、项目内的 `LightMusic-Java` 或同级目录。编译与运行参数见[开发指南](development.md)。

若仍使用嵌套仓库并希望移至同级，先关闭参考工程的文件监视、确认目标不存在并保存工作，再于 Next 根目录执行 `node scripts/move-java-reference.mjs`。该操作会重命名同盘目录，拒绝覆盖已有目标。迁移后检查环境变量并运行 `npm run test:legacy`。

## Development layout

Run commands from the checkout root. Start with `src/shared` for contracts, `src/main` for ownership and validation, `src/preload` for the restricted bridge and `src/renderer/src/features` for views. Keep provider logic under `src/services/sources`. Use `.scratch` for local profiles, SDKs and test output. The optional Java reference is selected by `LIGHTMUSIC_JAVA_ROOT`, then the nested checkout, then its sibling. See the [build instructions](../README.en.md) and [provider guide](architecture/source-modules.md#english-summary).
