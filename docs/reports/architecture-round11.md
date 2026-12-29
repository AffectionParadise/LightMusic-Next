# 第十一轮架构拆分与并发验收

## 范围

本轮以第十轮提交后的工作树为基线，重新盘点 500 行以上的源码和样式文件。初始结果为 26 个文件，重点复查主进程装配、窗口所有权、播放工具和曲库入口。拆分只下移可以独立验证的契约和纯规则，窗口实例、初始化顺序、播放会话和页面装配仍由原资源所有者管理。

## 已完成的拆分

### 主进程装配

- 新增 `src/main/ipc/mainWindow.ts` 的 `createMainWindowBindings`，统一主窗口读取和可信 IPC 发送者解析。
- `src/main/index.ts` 使用该绑定装配 IPC 和领域服务，仍由入口决定 `connect()`、服务初始化和退出清理的顺序。
- `MainWindowBindings` 只暴露主窗口读取和发送者校验，不持有窗口生命周期，也不把 IPC 注册器下移到领域模块。

### 窗口所有权

- 新增 `src/main/windows/windowOwnership.ts`，提供 `ownsWindow` 和 `canPublishWindow` 两个纯判断。
- `src/main/windows/playerWindows.ts` 在当前窗口和活动窗口回调发布前复用统一判断，避免角色和实例校验在多个回调中重复。
- 窗口实例、首帧交接、重建、关闭和角色替换继续归 `playerWindows.ts`。将这些调用再包一层只会增加转发，不能独立验证资源生命周期。

### 播放工具

- 新增 `src/renderer/src/features/player/playbackToolsModel.ts`，集中字幕对齐选项的归一化和 `captionAlignment` 计算。
- `PlaybackTools.tsx` 只负责控件组合、显式动作和状态反馈。空歌词、非法偏移、负值和有效时间轴分别由纯模型处理。
- 通过 `playback-tools-model.test.ts` 覆盖默认值、边界和无效输入，保持界面和播放会话之间没有新的跨层依赖。

### 曲库入口

- 新增 `src/renderer/src/features/library/libraryViewModel.ts`，集中曲库内容类名、列布局和已记忆导航的归一化。
- `Library.tsx` 只编排目录、历史、下载和账号面板，布局判断与本地存储键不再和 JSX 分支混杂。
- `libraryViewModel.test.ts` 覆盖空状态、窄布局、未知导航和有效导航。拆分后 `Library.tsx` 已低于 500 行。

## 26 个初始大文件逐项结论

| 文件 | 结论 |
| --- | --- |
| `src/main/index.ts` | 已抽出主窗口绑定，保留服务装配、连接顺序和退出资源所有权 |
| `src/main/integrations/sourceAccounts.ts` | 保留跨来源账号聚合和来源字段映射，来源差异不能泛化 |
| `src/main/actions/router.ts` | 保留领域路由编排，避免建立单次转发层 |
| `src/main/windows/island.ts` | 保留音乐岛窗口状态机、位置更新和销毁顺序 |
| `src/renderer/src/features/accounts/AccountItems.tsx` | 保留账号卡片渲染和显式动作，能力模型已在前轮抽出 |
| `src/renderer/src/App.tsx` | 保留应用状态、命令和页面装配，面板分派已在前轮抽出 |
| `src/renderer/src/features/lyrics/lyrics.tsx` | 保留歌词页面组合，时间轴和渲染协议由独立模块管理 |
| `src/renderer/src/audio/htdemucs/runtime.ts` | 保留计算图和缓冲区生命周期，运行时契约已在前轮抽出 |
| `src/services/sources/nc/account.ts` | 保留单一来源账号适配器及来源特有字段 |
| `src/renderer/src/features/player/PlaybackTools.tsx` | 已抽出字幕对齐纯模型，组件保留播放工具交互 |
| `src/renderer/src/features/catalogue/Discover.tsx` | 保留目录视图和滚动锚点，发现模型及分页状态已有独立模块 |
| `src/renderer/src/features/library/DownloadList.tsx` | 保留下载列表组合，任务状态和可见行已有独立入口 |
| `src/renderer/src/features/accounts/useAccountBrowser.ts` | 保留请求生命周期和页面状态，账号请求纯规则已抽出 |
| `src/renderer/src/features/island/MusicIsland.tsx` | 保留音乐岛界面生命周期，窗口通信经显式契约进入 |
| `src/main/windows/playerWindows.ts` | 已抽出窗口所有权判断，实例、首帧和重建仍由该文件拥有 |
| `src/renderer/src/features/settings/help/appearanceHelp.ts` | 保留按检索方式组织的帮助文案表 |
| `src/main/playback/renditions.ts` | 保留音源切换公开入口，候选、预热和接管由播放子模块管理 |
| `src/main/commands.ts` | 保留主进程命令协议表和输入校验 |
| `src/services/sources/bi/account.ts` | 保留单一来源适配器和权限状态 |
| `src/renderer/src/features/library/MusicCarePanel.tsx` | 保留曲库面板编排，后台任务通过显式参数传入 |
| `src/renderer/src/features/settings/help/effectsHelp.ts` | 保留效果帮助数据表 |
| `src/renderer/src/features/annual/DatePicker.tsx` | 保留日期选择器组合，日期规则由核心模块维护 |
| `src/folia/stage.jsx` | 保留 Folia 上游舞台原件，轻音适配边界清晰 |
| `src/renderer/src/features/tray/tray.css` | 保留托盘样式入口，导入顺序和层叠需整体维护 |
| `src/renderer/src/features/lyrics/FoliaAiConnection.tsx` | 保留 Folia AI 界面组合，连接状态由专用模型提供 |
| `src/renderer/src/features/library/Library.tsx` | 已抽出曲库视图模型，文件降至 500 行以下 |

## 架构与质量检查

执行 `npm run check:architecture -- --sizes`，结果为 1510 个源码模块、220 个样式文件和 0 个跨层依赖问题。初始 26 个文件经拆分后剩余 25 个文件达到 500 行，0 个文件达到 1000 行。行数变化来自职责下移，未使用压行或空壳文件。

执行 `npm run check:comments`，结果为 3719 个文件、6545 条注释和 0 行需要人工复核。新增和修改的维护注释使用简体中文。

## 验证记录

| 检查 | 结果 |
| --- | --- |
| 定向 Vitest | 9 个文件、24 项通过 |
| `npm run typecheck` | 通过 |
| `npm run lint` | 通过 |
| `npm run check:comments` | 通过 |
| `npm run check:architecture -- --sizes` | 通过，0 个依赖问题 |
| `npm run build` | 主副本和独立副本均通过 |
| 双副本受控并发全量 Vitest | 413 个文件。主副本 5528 项通过，独立副本 5527 项通过 |
| 桌面回归 | 6 组场景全部通过 |

双副本受控并发数据详见 [architecture-round11-parallel.json](data/architecture-round11-parallel.json)。两份代码使用独立目录和依赖，先分别构建，再以 `TZ=America/New_York` 同时启动。每套 Vitest 使用 `--maxWorkers=2`，仍保持两套全量和桌面回归重叠，但避免宿主机在默认并发下长期满载。

受控并发的主副本耗时 166599 ms，独立副本耗时 166501 ms。VP9 用例耗时为 803 ms 和 757 ms，480 秒长音频读盘为 75 ms 和 71 ms。两套均观察到 14 个切源和下载样本，重叠条件满足。系统采样 34 次，峰值 CPU 99.5%，其中 4 次达到 95% 饱和阈值，最低可用内存 34357 MiB。系统采样只用于解释负载，不代替单项结果。

本轮先执行过默认并发的诊断批次。该批次在 CPU 99.9% 时出现一次 Folia 定时断言和桌面启动、悬停等待超时。Folia 用例随后单独以重试运行通过，窗口场景在受控并发中全部通过。最终验收采用受控并发结果，同时保留默认并发失败作为宿主机饱和证据，没有通过扩大超时、跳过断言或模拟响应消除问题。

全量测试仍排除三个需要本机 .NET 10 SDK 和字幕引擎 NuGet 依赖的测试文件 `tests/unit/caption-corpus.test.ts`、`tests/unit/media-tools.test.ts` 和 `tests/unit/embedded-ass.test.ts`。这三项没有伪造授权响应或测试结果，其余全量测试均使用真实构建产物和本地测试资料。

## 保留项与工作区说明

`sourceAccounts.ts`、`router.ts`、来源账号适配器、应用外壳、歌词组合、音源切换、Folia 舞台和帮助文案表仍保留在原文件。它们分别承担协议聚合、领域顺序、来源特有字段、组合生命周期、上游原件或静态数据表职责。只有出现独立资源所有者或可单独验证的契约时才应继续拆分。

仓库还保留其他会话产生的既有修改。本报告只记录本轮确认的拆分、修复和验证，没有清理或覆盖这些并行改动。当前分支与上游存在分叉，因此本轮不执行推送。
