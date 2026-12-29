# 第九轮架构拆分与并发验收

## 范围

本轮针对架构扫描列出的 27 个 500 行以上文件，优先处理扩展命令、主进程装配、账号卡片和目录发现。保留协议表、上游原件、数据展示帮助表和确实需要组合生命周期的入口文件。扫描收口后仍有 26 个文件达到 500 行，新增模型和命令组没有通过压行降低复杂度。

## 已完成的拆分

### 扩展命令

- `extendedCommands.ts` 从 719 行降到 481 行，继续保留原命令 ID、参数解析和公开入口。
- 新增 `commandGroups.ts`，只提供显式注册器和文案契约。
- 新增 `queueCommands.ts`，集中队列视图版本、待播状态和播放顺序命令。
- 新增 `listCommands.ts`，集中可见行、筛选、排序和选区命令。
- 菜单、命令面板和快捷入口沿用同一份可见行资格，避免在页面层重复判断。

### 主进程装配

- `src/main/index.ts` 保留服务装配和领域注册，单实例、唤醒和退出顺序移入 `src/main/lifecycle/appLifecycle.ts`。
- 通用服务释放与曲库缓存释放移入 `src/main/lifecycle/serviceShutdown.ts`。
- 退出流程具备幂等性，重复退出不会重复关闭资源。迟到窗口和任务回调不能重新启动已停止的服务。

### 账号卡片

- 新增 `accountItemModel.ts`，集中媒体映射、混合行排序、统计栏、稳定资源键和动作资格。
- `AccountItems.tsx` 只负责行、卡片和菜单渲染。视频行、受限行、添加模式和云端喜欢状态经过同一能力模型计算。
- 保留 `useAccountBrowser` 的访问序号与取消机制，旧账号回包仍不能写入当前列表。

### 目录发现

- 新增 `discoverModel.ts`，集中推荐布局、继续分页条件和目录尾部状态。
- `Discover.tsx` 只保留视图组织和滚动锚点。目录分页继续使用 `CataloguePaging`，详情切换和后发先到仍由现有会话序号保护。
- 移除拆分后未使用的合集状态，修复 lint 暴露的无效变量。

## 27 个初始大文件逐项结论

| 文件 | 结论 |
| --- | --- |
| `src/renderer/src/features/commands/extendedCommands.ts` | 已拆分，入口降到 481 行，队列和列表注册移入命令组 |
| `src/renderer/src/App.tsx` | 保留应用装配边界，页面状态继续由功能模块拥有 |
| `src/main/index.ts` | 已拆分启动、单实例和退出释放，服务注册仍在入口 |
| `src/main/integrations/sourceAccounts.ts` | 保留来源账号聚合，来源字段映射不适合下移到共享层 |
| `src/main/windows/island.ts` | 保留音乐岛原生窗口协议，避免跨窗口状态分散 |
| `src/main/actions/router.ts` | 保留领域路由编排，输入校验和命令分组继续分层 |
| `src/renderer/src/features/accounts/AccountItems.tsx` | 已抽出账号行模型和动作资格，组件保留渲染职责 |
| `src/renderer/src/features/lyrics/lyrics.tsx` | 保留歌词页面组合，时间轴和渲染协议已有独立模块 |
| `src/renderer/src/audio/htdemucs/runtime.ts` | 保留原生模型运行时，启动顺序依赖完整模型上下文 |
| `src/services/sources/nc/account.ts` | 保留单一来源适配器，账号协议字段不能泛化 |
| `src/renderer/src/features/player/PlaybackTools.tsx` | 保留播放工具编排，共享动作已在播放器模块维护 |
| `src/renderer/src/features/catalogue/Discover.tsx` | 已抽出发现布局和末页模型，视图只保留锚点与渲染 |
| `src/renderer/src/features/library/DownloadList.tsx` | 保留下载列表组合，行模型和任务状态已有独立入口 |
| `src/renderer/src/features/accounts/useAccountBrowser.ts` | 保留账号请求所有权和访问序号，不能拆成无状态转发层 |
| `src/renderer/src/features/island/MusicIsland.tsx` | 保留音乐岛界面生命周期，窗口通信通过显式契约进入 |
| `src/main/windows/playerWindows.ts` | 保留窗口实例所有权，首帧与文档交接继续由专门模块协作 |
| `src/renderer/src/features/settings/help/appearanceHelp.ts` | 保留帮助文案表，按检索方式组织比机械拆文件更稳定 |
| `src/main/playback/renditions.ts` | 保留音源切换公开入口，候选和预热已经分出独立模块 |
| `src/main/commands.ts` | 保留主进程输入校验，协议表与校验必须同处维护 |
| `src/services/sources/bi/account.ts` | 保留单一来源适配器，来源特有权限状态不下移 |
| `src/renderer/src/features/library/MusicCarePanel.tsx` | 保留曲库面板编排，后台任务状态通过显式参数传入 |
| `src/renderer/src/features/settings/help/effectsHelp.ts` | 保留效果帮助表，文案和检索键按同一数据表维护 |
| `src/renderer/src/features/annual/DatePicker.tsx` | 保留日期选择器组合，日期规则已由核心模块负责 |
| `src/folia/stage.jsx` | 保留 Folia 上游舞台原件，维护适配与第三方代码边界清晰 |
| `src/renderer/src/features/tray/tray.css` | 保留托盘样式入口，断点和导入顺序需要整体验收 |
| `src/renderer/src/features/lyrics/FoliaAiConnection.tsx` | 保留 Folia AI 界面编排，连接状态通过专用模型传入 |
| `src/renderer/src/features/library/Library.tsx` | 保留曲库页面装配，曲库路由和命令已分离 |

## 架构扫描结果

执行 `npm run check:architecture -- --sizes`。

- 1501 个源码模块和 220 个样式文件参与扫描。
- 0 个跨层依赖问题。
- 26 个文件达到 500 行，0 个文件达到 1000 行。
- 主进程、渲染器、服务、共享契约和音频线程的依赖方向检查全部通过。

执行 `npm run check:comments`。

- 检查 3700 个文件和 6519 条注释。
- 0 行需要人工复核。新增维护注释均使用简体中文。

## 验证记录

| 检查 | 结果 |
| --- | --- |
| 定向 Vitest | 9 个文件、72 项通过 |
| 新增命令模型和账号目录模型 | 5 项命令测试、15 项账号目录测试通过 |
| `npm run typecheck` | 通过 |
| `npm run lint` | 通过 |
| `npm run check:docs` | 257 份文档、6487 个本地引用、0 个问题 |
| `npm run build` | 主副本通过，独立副本构建通过 |
| 双副本全量 Vitest | 每份 404 文件、5501 项通过 |
| 桌面回归 | 6 组场景全部通过 |

双副本数据详见 [architecture-round9-parallel.json](data/architecture-round9-parallel.json)。两份代码均从本轮工作树复制并分别生成 `out`，并发脚本以 `TZ=America/New_York` 启动。全量脚本排除了三个需要 .NET 10 SDK 和字幕引擎 NuGet 依赖的字幕测试。当前机器没有这些依赖，因此这三项没有冒充通过，也没有使用模拟响应。其余全量测试和真实桌面回归均在实际构建产物上执行。

并发观测结果如下。

- VP9 用例耗时为 710 ms 和 667 ms。
- 480 秒长音频读盘为 76 ms 和 74 ms。
- 两套全量各观测到 14 个切源与下载样本重叠。
- 系统采样 27 次，峰值 CPU 94.8%，达到 95% 饱和阈值的采样为 0 次，最低可用内存 36610 MiB。

## 保留项与后续边界

`App.tsx`、`src/main/index.ts`、窗口协议表、来源账号适配器和上游 Folia 舞台仍可能超过 500 行。它们分别承担应用装配、原生协议顺序、来源字段映射或上游原件边界。本轮没有使用空壳文件或机械分段降低行数。后续若新增独立生命周期、可复用资格规则或跨入口请求状态，应优先沿本轮模型和生命周期目录继续拆分，并补充乱序回包与退出中取消用例。

## 工作区说明

仓库还保留其他会话产生的既有修改。本报告只记录本轮确认的拆分、修复和验证，不清理或覆盖这些并行改动。
