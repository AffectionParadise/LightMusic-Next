# 从功能找到源码

[文档中心](README.md) · [开发与构建](development.md) · [运行架构](architecture/architecture.md) · [交互规范](architecture/interaction.md)

在包含 [package.json](../package.json) 的项目根目录执行命令。修改功能时，先确认哪一层持有状态，再沿调用方向定位界面、命令和服务。

## 目录职责

| 需求 | 从这里开始 | 相邻边界 |
| --- | --- | --- |
| 启动、窗口、托盘和系统行为 | [主进程入口](../src/main/index.ts) · [窗口](../src/main/windows/) | [系统能力](../src/main/system.ts)和[集成](../src/main/integrations/) |
| 新增命令或设置 | [共享模型](../src/shared/model.ts) → [预加载桥](../src/preload/index.ts) → [命令检查](../src/main/commands.ts) | [设置校验](../src/main/preferences/)和[设置页](../src/renderer/src/features/settings/)要同步更新 |
| 扫描、导入或保存歌单 | [扫描器](../src/services/scan.ts) · [曲库写入](../src/main/library/) | [旧版读取](../src/core/legacy.ts) · [字段转换](../src/core/behavior.ts) |
| 听歌报告 | [进度累计与排行](../src/core/listening.ts) · [报告与海报](../src/renderer/src/features/annual/) | [统计边界用例](../tests/unit/listening.test.ts) · [时间范围用例](../tests/unit/listeningRange.test.ts) · [桌面回归](../tests/e2e/annual.mjs) |
| 搜索、推荐或新增来源 | [来源目录](../src/services/sources/) · [搜索](../src/services/search/) · [内容目录](../src/services/catalogue/) | [在线服务](../src/services/online.ts)与[接入约定](architecture/source-modules.md) |
| 播放、设备与下载 | [播放会话](../src/main/playback/) · [媒体服务](../src/services/media/) · [下载管理](../src/main/downloads/) | [音频图](../src/renderer/src/audio/)和[队列计算](../src/core/queue.ts) |
| 歌词与字幕 | [取词](../src/services/lyrics/) · [时轴](../src/core/lyrics.ts) · [歌词界面](../src/renderer/src/features/lyrics/) | [Folia 舞台](../src/folia/)与[上游源码](../third-party/folia/) |
| 改页面、列表或控件 | [应用外壳](../src/renderer/src/App.tsx) · [按功能分组的界面](../src/renderer/src/features/) | [通用控件](../src/renderer/src/ui/) · [纯计算逻辑](../src/core/) · [共享约定](../src/shared/) |
| 资源、许可与更新 | [资源目录](../resources/) · [归属说明](credits.md) | [更新器](../src/main/updater.ts) · [校验逻辑](../resources/update.cjs) |
| 构建、回归与发布 | [脚本](../scripts/) · [测试](../tests/) · [发布工作流](../.github/workflows/release.yml) | [主进程、预加载与渲染构建配置](../electron.vite.config.ts) |

## 主要依赖

- Electron 提供 Chromium 和主进程。TypeScript、electron-vite、Vite 与 electron-builder 分别承担类型检查、编译和分发。
- React 负责视图，Lucide 提供图标。列表虚拟化、动效、国际化和三维渲染分别使用对应的界面库。排查某一控件时先检查所在功能目录的实现。
- undici、Cheerio 和 JSON5 处理请求与服务响应。music-metadata、node-taglib-sharp 分别参与媒体信息读取和标签处理。hls.js 处理分段媒体，kuromoji 和 wanakana 用于日文读音处理。
- Vitest 检查规则和边界，Playwright 驱动桌面回归。版本范围见[依赖声明](../package.json)，精确解析结果见[锁文件](../package-lock.json)。

## 本地工作目录与版本库

| 路径 | 内容 | 操作前确认 |
| --- | --- | --- |
| `.scratch/build`、`.scratch/cache`、`.scratch/tools` | 字幕引擎中间件、Folia 与 NuGet 缓存、可选 SDK | 离线构建可能复用这些文件 |
| `.scratch/debug-snapshots`、`.scratch/*profile*` | 调试快照和独立资料 | 运行中的快照由启动器管理。保留需要的曲库与设置 |
| `.scratch/runs` | 回归结果、临时截图和样本 | 脱敏、复核后再选入[报告](reports/)和[截图](screenshots/) |
| `out`、`dist` | 编译输出、解包应用与发行件 | 清理前备份发行包和便携版资料，先执行 `npm run clean:preview` |

[文档中心](README.md)组织指南与设计说明，[报告目录](reports/)按验证对象组织证据。新增随源码发布的资料时同步检查[归档清单](../scripts/source.mjs)。发布说明和更新清单的路径受[签名流程](updating.md)约束。

## Java 对照仓库

日常运行无需 Java 仓库。需要对照时，按[查找逻辑](../scripts/java-root.mjs)依次使用 `LIGHTMUSIC_JAVA_ROOT`、项目内的 `LightMusic-Java` 或同级目录。编译与运行参数见[开发指南](development.md)。

若仍使用嵌套仓库并希望移至同级，先关闭参考工程的文件监视、确认目标不存在并保存工作，再于 Next 根目录执行 `node scripts/move-java-reference.mjs`。该操作会重命名同盘目录，拒绝覆盖已有目标。迁移后检查环境变量并运行 `npm run test:legacy`。

## Development layout

Run commands from the checkout root. Start with `src/shared` for contracts, `src/main` for ownership and validation, `src/preload` for the restricted bridge and `src/renderer/src/features` for views. Keep provider logic under `src/services/sources`. Use `.scratch` for local profiles, SDKs and test output. The optional Java reference is selected by `LIGHTMUSIC_JAVA_ROOT`, then the nested checkout, then its sibling. See the [build instructions](../README.en.md) and [provider guide](architecture/source-modules.md#english-summary).
