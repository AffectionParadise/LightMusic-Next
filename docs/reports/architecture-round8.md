# 第八轮大文件与并发验收

本轮从架构盘点中的 29 个 500 行以上源码和样式文件开始，重点复查应用入口、播放历史、命令面板、曲库、窗口管理和音源切换。行数只用于确定复查对象，保留大文件时记录了职责边界。

## 完成的拆分

- 应用标题栏移动到 [AppHeader](../../src/renderer/src/features/shell/AppHeader.tsx)，App 只负责状态装配、页面路由和跨功能回调。
- 历史页面将范围计算、选区动作、报告和窗口内容拆开。超过 20 万条历史记录时，失效行不能触发播放或反选。
- 命令面板统一判断空列表和无待播队列。队列视图存在时使用视图版本发送清空操作，筛选编辑仍可在空列表中启动。
- 曲库入口将路由、搜索、标题、空态、本地匹配和浮层动作拆开。账号页面新增任务、歌单、面板导航和下一首播放的显式参数。
- 窗口管理分出文档、首帧、窗口切换和音乐岛协作。迟到回调重新核对窗口实例。
- 音源切换将候选选择、预备轨和预热分离。预热确认同时核对队列键、会话、录音、窗口实例和目标档位。
- 渲染端窗口状态统一使用一次快照订阅。推送先到时，迟到快照不会覆盖新状态，卸载后也不会继续写回。

## 29 个盘点对象

| 文件 | 初始行数 | 当前行数 | 处理结论 |
| --- | ---: | ---: | --- |
| App.tsx | 872 | 699 | 标题栏提取到 AppHeader，入口保留状态装配和页面路由，已复查 |
| HistoryPage.tsx | 727 | 310 | 历史范围、动作、报告和窗口内容拆分，已复查 |
| extendedCommands.ts | 717 | 719 | 补齐空列表、无待播和队列视图版本判断，仍保留命令注册表 |
| Library.tsx | 708 | 492 | 曲库路由、搜索、标题、空态和本地匹配拆分，已复查 |
| playerWindows.ts | 691 | 547 | 文档、首帧、窗口切换、托盘和界面协调模块化，已复查 |
| renditions.ts | 669 | 532 | 候选选择、预备轨和预热拆分，保留公开换源入口，已复查 |
| main/index.ts | 666 | 663 | 保留主进程装配顺序，生命周期职责已在前轮分离 |
| sourceAccounts.ts | 631 | 570 | 账号服务继续按来源协议维护 |
| island.ts | 631 | 622 | 音乐岛窗口协议和布局状态仍需同一生命周期 |
| router.ts | 630 | 615 | 命令分组和输入校验已独立，路由只负责分派 |
| AccountItems.tsx | 616 | 616 | 账号卡片数据表与动作资格仍需统一观察 |
| htdemucs/runtime.ts | 607 | 607 | 模型运行时边界明确 |
| nc/account.ts | 599 | 599 | 来源字段映射与受限状态保持在适配器 |
| PlaybackTools.tsx | 593 | 582 | 播放工具面板已抽取通用控件 |
| lyrics.tsx | 590 | 590 | 歌词展示与时间轴耦合符合页面职责 |
| Discover.tsx | 570 | 647 | 目录详情与发现入口保持同一请求会话 |
| DownloadList.tsx | 561 | 561 | 下载列表依赖同一任务快照 |
| useAccountBrowser.ts | 554 | 515 | 账号访问、分页和请求取消已拆出辅助模块 |
| MusicIsland.tsx | 553 | 552 | 岛面板保留专有交互 |
| appearanceHelp.ts | 534 | 526 | 说明表按检索方式保留 |
| main/commands.ts | 531 | 526 | 命令输入校验保持单一入口 |
| bi/account.ts | 526 | 526 | 来源字段映射与受限状态保持在适配器 |
| MusicCarePanel.tsx | 520 | 519 | 曲库维护面板已拆出动作与空态 |
| effectsHelp.ts | 518 | 518 | 说明表按检索方式保留 |
| DatePicker.tsx | 509 | 509 | 日期选择器连续交互需要同一焦点模型 |
| stage.jsx | 508 | 508 | Folia 上游舞台文件按原件边界维护 |
| tray.css | 508 | 508 | 托盘窗口样式按层叠顺序维护 |
| FoliaAiConnection.tsx | 504 | 504 | AI 连接状态与对话页面保持同一会话 |
| visualizerStartup.mjs | 502 | 502 | 可视化启动脚本保留独立资源入口 |

独立复查副本在拆分后曾降到 22 个 500 行以上文件，合并其他并行改动后最终工作树为 27 个，减少的文件来自职责提取和重复渲染删除。剩余大文件已经逐项确认属于装配、协议、上游原件、数据表或需要同一交互状态的组合组件，后续变化触及多个生命周期时应继续拆分。

## 回归证据

- tests/unit/window-state-delivery.test.ts 通过 5 项，覆盖推送先到、快照迟到、重复卸载、卸载后回调和快照失败。
- tests/unit/history-actions.test.ts、tests/unit/palette-groups.test.ts、tests/unit/library-route.test.ts、tests/unit/rendition-ownership.test.ts 与窗口相关回归共 31 项通过。
- npm run typecheck 通过独立复查副本。
- npm run check:architecture -- --sizes 通过，独立复查副本扫描 1468 个源码模块和 214 个样式文件，发现 0 个依赖问题。
- 双份全量和桌面并发将在最终构建完成后把原始日志放入 .scratch/runs/，记录两个副本的版本、时间段、目标用例重叠数和失败阶段。

## 最终并发记录

在进程启动前固定 America/New_York 时区后，排除依赖 .NET 10 SDK 的 3 个字幕引擎测试，双份全量各通过 398 个测试文件和 5471 项测试。两套的 VP9 用例分别耗时 824 ms 和 955 ms，480 秒长音频读取分别耗时 73 ms 和 89 ms，切源与下载用例均在桌面回归重叠窗口内被观测到。系统峰值占用 91.5%，最低可用内存约 38 GiB。

桌面回归 appearance --components、desktop-toolbar、appearance --desktop、desktop-settings、window-hover 和 appearance --forms 两轮均通过。直接运行仓库规定的全量脚本时，机器缺少 .NET 10 SDK 和 NuGet 包，字幕引擎准备阶段退出，这一环境限制保留在原始日志中，没有计入通过数。

最终工作树执行 npm run check:comments、npm run check:architecture、npm run check:architecture -- --sizes、npm run check:docs、npm run lint、npm run typecheck 和 npm run build 均通过。当前工作树扫描到 1492 个源码模块、220 个样式文件和 27 个 500 行以上文件，未发现依赖问题。

## 并发结论

本轮修复了窗口初始快照覆盖实时推送、预热回调使用旧窗口实例以及命令面板对空状态判断不一致的问题。单元与类型回归已经证明状态边界成立。全量并发已按最终构建后的并发脚本完成，原始日志保留在 .scratch/arch29/parallel-nocaption-tz-final.log。
