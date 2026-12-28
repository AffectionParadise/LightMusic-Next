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

### 窗口、界面与设置

| 修改目标 | 从哪里开始 |
| --- | --- |
| 启动、托盘与窗口 | 从[主进程入口](../src/main/index.ts)找到生命周期事件，再查[窗口模块](../src/main/windows/)中的尺寸、显隐和恢复逻辑 |
| 系统或外部应用 | 区分[操作系统能力](../src/main/system.ts)与[外部服务集成](../src/main/integrations/) |
| 页面与路由 | [应用外壳](../src/renderer/src/App.tsx)挂载[功能页面](../src/renderer/src/features/) |
| 通用交互 | 先复用[通用控件](../src/renderer/src/ui/)，将可独立测试的规则放在[核心模块](../src/core/) |
| 新增命令 | 从[共享契约](../src/shared/)确定输入和返回值，主进程执行前做[命令检查](../src/main/commands.ts) |
| 页面调用 | 对照[预加载桥](../src/preload/index.ts)与[设置页](../src/renderer/src/features/settings/)，检查允许的操作和回显 |
| 持久化偏好 | 在[共享模型](../src/shared/model.ts)定义字段，同步更新[设置校验](../src/main/preferences/)和旧配置的默认行为 |

### 曲库、媒体与歌词

| 修改目标 | 从哪里开始 |
| --- | --- |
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
