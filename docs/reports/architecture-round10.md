# 第十轮架构拆分与并发验收

## 范围

本轮重新扫描第九轮后的 26 个 500 行以上源码和样式文件，重点处理应用外壳、窗口协议、音频运行时和账号请求。拆分遵循状态所有者和异步边界，保留窗口实例编排、来源适配器、上游 Folia 舞台和协议表等需要整体维护的文件。

## 已完成的拆分

### 应用外壳

- `App.tsx` 从 691 行降到 612 行。
- 新增 `AppPanelLayer.tsx`，承接 Folia、设置、曲谱、队列、来源登录和播放工具等全屏面板分派。
- 新增 `appPanelModel.ts`，集中曲谱乐器编号解析、工具集合判断和设置面板缓存键。
- 面板层只接收显式 props，不读取主进程或服务实现。应用入口继续拥有窗口订阅、命令副作用和播放状态。

### 窗口协议

- 新增 `src/main/windows/islandProtocol.ts`，集中音乐岛角色、平台、动作类型和参数范围校验。
- `island.ts` 保留窗口生命周期、状态机、位置更新和销毁处理，消息在进入状态机前统一验证。
- `playerWindows.ts` 复查后保留原边界，因为它拥有窗口实例、首帧和重建时序，继续拆分会形成只转发一次的中间层。

### 音频运行时

- 新增 `runtimeContract.ts`，集中 htdemucs 模型 segment、声源索引和 `shader-f16` 设备能力校验。
- `runtime.ts` 保留计算图、缓冲区分配和公开导出。无效模型或设备参数在分配 GPU 缓冲区前拒绝。
- 公开的 `HTDEMUCS_SEGMENT`、`HTDEMUCS_SOURCES` 和类型契约保持原路径可用，调用方无需迁移。

### 账号请求

- 新增 `accountRequestModel.ts`，集中任务类型、来源与修订号身份、续页凭据和写操作判断。
- `useAccountBrowser.ts` 继续持有请求生命周期和页面状态，纯规则不再与 React 状态混合。
- 主进程 `accountRequest.ts` 仍只负责 Zod 协议校验。续页凭据只用于 page 大于 1 的 feed 请求，旧回包同时匹配来源、修订号和 active 阶段。

## 26 个大文件逐项结论

| 文件 | 结论 |
| --- | --- |
| `src/renderer/src/App.tsx` | 已抽出面板层和面板模型，入口保留应用装配与窗口订阅 |
| `src/main/index.ts` | 保留主进程服务装配，生命周期已在上一轮拆分 |
| `src/main/integrations/sourceAccounts.ts` | 保留跨来源账号聚合和来源字段映射 |
| `src/main/actions/router.ts` | 保留领域路由编排，避免建立单次转发层 |
| `src/main/windows/island.ts` | 已抽出协议校验，窗口状态机和销毁时序保留 |
| `src/renderer/src/features/accounts/AccountItems.tsx` | 上一轮已抽出动作资格模型，组件保留渲染职责 |
| `src/renderer/src/features/lyrics/lyrics.tsx` | 保留歌词页面组合，时间轴和渲染协议已有独立模块 |
| `src/renderer/src/audio/htdemucs/runtime.ts` | 已抽出运行时契约，计算图保留在原文件 |
| `src/services/sources/nc/account.ts` | 保留单一来源账号适配器，来源特有字段不能泛化 |
| `src/renderer/src/features/player/PlaybackTools.tsx` | 保留播放工具编排，共享动作已在播放器模块维护 |
| `src/renderer/src/features/catalogue/Discover.tsx` | 上一轮已抽出发现模型和分页状态 |
| `src/renderer/src/features/library/DownloadList.tsx` | 保留下载列表组合，任务状态已有独立入口 |
| `src/renderer/src/features/accounts/useAccountBrowser.ts` | 已抽出账号请求纯规则，hook 继续拥有生命周期和页面状态 |
| `src/renderer/src/features/island/MusicIsland.tsx` | 保留音乐岛界面生命周期，窗口通信经显式契约进入 |
| `src/main/windows/playerWindows.ts` | 保留窗口实例所有权和首帧交接 |
| `src/renderer/src/features/settings/help/appearanceHelp.ts` | 保留帮助文案表，按检索方式整体维护 |
| `src/main/playback/renditions.ts` | 保留音源切换公开入口，候选和预热已有独立模块 |
| `src/main/commands.ts` | 保留主进程协议表和输入校验 |
| `src/services/sources/bi/account.ts` | 保留单一来源适配器和权限状态 |
| `src/renderer/src/features/library/MusicCarePanel.tsx` | 保留曲库面板编排，后台任务通过显式参数传入 |
| `src/renderer/src/features/settings/help/effectsHelp.ts` | 保留效果帮助数据表 |
| `src/renderer/src/features/annual/DatePicker.tsx` | 保留日期选择器组合，日期规则已在核心模块 |
| `src/folia/stage.jsx` | 保留 Folia 上游舞台原件，适配边界清晰 |
| `src/renderer/src/features/tray/tray.css` | 保留托盘样式入口，导入顺序需整体验收 |
| `src/renderer/src/features/lyrics/FoliaAiConnection.tsx` | 保留 Folia AI 界面组合，连接状态由专用模型提供 |
| `src/renderer/src/features/library/Library.tsx` | 保留曲库页面装配，曲库路由和命令已经分离 |

## 架构与质量检查

执行 `npm run check:architecture -- --sizes`。

- 1507 个源码模块和 220 个样式文件参与扫描。
- 0 个跨层依赖问题。
- 26 个文件达到 500 行，0 个文件达到 1000 行。

执行 `npm run check:comments`。

- 检查 3712 个文件和 6536 条注释。
- 0 行需要人工复核。

## 验证记录

| 检查 | 结果 |
| --- | --- |
| 定向 Vitest | 8 个文件、25 项通过 |
| 新增应用、窗口、音频和账号模型 | 16 项通过 |
| `npm run typecheck` | 通过 |
| `npm run lint` | 通过 |
| `npm run check:docs` | 258 份文档、6511 个本地引用、0 个问题 |
| `npm run build` | 主副本和独立副本均通过 |
| 双副本全量 Vitest | 每份 409 文件、5517 项通过 |
| 桌面回归 | 6 组场景全部通过 |

双副本数据详见 [architecture-round10-parallel.json](data/architecture-round10-parallel.json)。两份代码从本轮工作树复制并分别生成 `out`，并发脚本以 `TZ=America/New_York` 启动。全量脚本排除了三个需要 .NET 10 SDK 和字幕引擎 NuGet 依赖的字幕测试。当前机器没有这些依赖，因此没有把它们冒充为通过，也没有使用模拟响应。

并发观测结果如下。

- VP9 用例耗时为 518 ms 和 627 ms。
- 480 秒长音频读盘为 71 ms 和 95 ms。
- 两套全量各观测到 14 个切源与下载样本重叠。
- 系统采样 27 次，峰值 CPU 96%，其中 1 次超过 95% 饱和阈值，最低可用内存 37228 MiB。该采样只说明系统瞬时负载，未对应任何失败、超时或未完成任务。

## 保留项与工作区说明

`sourceAccounts.ts`、`router.ts`、来源账号适配器、播放器工具、Folia 舞台和帮助文案表仍保留在原文件，因为它们分别承担协议聚合、领域顺序、来源特有字段、组合生命周期、上游原件或静态数据表职责。继续拆分会增加跨层转发和资源归属不清的问题。

仓库还保留其他会话产生的既有修改。本报告只记录本轮确认的拆分、修复和验证，不清理或覆盖这些并行改动。
