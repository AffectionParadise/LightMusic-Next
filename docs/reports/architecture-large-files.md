# 大文件职责复查与 GStreamer 并发回归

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

本轮保留三个千行文件。主进程还需继续按窗口生命周期和播放会话拆分。涉及窗口恢复、托盘驻留、退出和播放中断的操作需一起验收。图标和音频脚本的后续拆分先验证打包资源、图标清点、离线测量和音频线程加载方式。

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
