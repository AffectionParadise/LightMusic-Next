# 开发、验证与发布

[文档中心](README.md) · [目录导航](project-layout.md) · [架构](architecture/architecture.md) · [平台差异](architecture/platforms.md) · [更新与回滚](updating.md)

## 本地提交与发布

使用 AI 修改代码时，每完成一个可以独立复查的功能、修复或验证阶段，自动核对差异、运行相关检查，按范围编写提交说明并提交到本地 Git。耗时较长的重构在稳定的中间节点拆分提交。只暂存本次任务涉及的文件或代码块，保留已有的暂存区及其他人的改动。说明写清变化、原因与验证范围，未通过的检查如实记录。

本地提交不触发发布。推送需要单独授权。仅在用户明确要求发布时才更新发布请求文件、创建版本标签或触发 Release 工作流。

## 选择工作方式

使用 AI 协助修改代码时，先看[仓库协作指南](../AGENTS.md)。其中列出了进程权限、用户资料保护、界面验收和不同改动的测试入口。

| 要做的事 | 所需环境 | 入口 |
| --- | --- | --- |
| 运行客户端 | 对应平台与架构的发行件 | [安装指南](architecture/platforms.md) |
| 修改界面或主进程 | Git、Node.js 26、npm | 热更新或快照 |
| 修改字幕引擎、生成发行件 | 另备 .NET 10 SDK 和可用的 NuGet 包源 | [字幕构建](../scripts/build-captions.mjs) |
| 对照 Java 数据或在线结果 | 另备 Java 参考仓库、JDK 25 与 Maven | [Java 对照](#准备-java-对照环境) |
| 维护正式更新 | 发布工作流、对应签名环境及其权限 | [发布者操作](updating.md#发布者操作) |

### 首次启动

已有工作副本时从 `npm ci` 开始。在同一版本的锁文件上安装，避免把依赖升级和功能修改混在一次验证中。

```sh
git clone https://github.com/AffectionParadise/LightMusic-Next.git
cd LightMusic-Next
npm ci
npm run dev
```

`npm ci` 会重建当前目录的依赖，请先退出依赖该目录的调试实例。无法取得 Electron 二进制时检查代理和证书，使用可信镜像的环境可在安装前指定 `ELECTRON_MIRROR`。启动前置任务会准备运行时并构建本地 Folia；日常开发不依赖 Java 或单独的 Chromium 安装。

### 热更新与快照调试

| 方式 | 命令 | VS Code「运行和调试」 | 用途 |
| --- | --- | --- | --- |
| 快照 | `npm run dev:snapshot` | LightMusic（快照），渲染端口 9323 | 保持正在试听的版本，修改工作区后重新启动快照才加载新代码 |
| 热更新 | `npm run dev` | LightMusic（热更新），渲染端口 9322 | 调样式或联调，代码变化可能刷新页面或重启主进程 |

两个 [VS Code 配置](../.vscode/launch.json)分别使用 `.scratch/vscode-snapshot-profile` 和 `.scratch/vscode-profile`。按 F5 前检查选中的复合配置。端口用于本机调试，避免对外开放。[快照启动器](../scripts/debug-snapshot.mjs)把构建结果放在独立目录，部分依赖仍从项目解析。运行时保留 `node_modules` 和当前快照目录。

命令行也可以隔离资料。以下 PowerShell 示例适合在新的终端里试验导入、下载与清理逻辑。退出调试后关闭这个终端即可结束环境变量的作用范围。

```powershell
$env:LIGHTMUSIC_PROFILE = Join-Path $PWD '.scratch/manual-profile'
npm run dev
```

### 后台运行自动化

带独立资料目录和 `--mute-audio` 的测试实例默认透明、跳过任务栏、无法获取焦点。也可用 `LIGHTMUSIC_TEST_WINDOWS=hidden` 明确要求后台绘制。该开关只控制窗口，音频静音由启动参数控制。需要人工检查焦点、鼠标和多显示器时，在单独终端将值改为 `visible`。详见[测试窗口实现](../src/main/windows/testWindow.ts)。

## 修改资源与字幕引擎

- **主题和图标**。从[主题预设](../resources/theme/presets.json)查图像与名称，核对[界面目录](../src/shared/catalog.json)里的中英文案和标识。应用图标以[品牌矢量图](../resources/icon/brand/cover.svg)为源，`npm run icons` 更新各平台图标。新增按钮优先复用已有控件和 Lucide 图形，补齐可访问名称。
- **歌词动效**。`npm run build:folia` 使用[随仓库保存的上游代码和模组](../third-party/folia/README.md)构建舞台。同步模组时核对入口、字体、素材引用、来源和许可。执行 `npm run test:styles` 并检查切歌和关闭页面后是否停止绘制。
- **从 Java 同步资源**。只有明确需要整体同步时才在独立工作副本运行 [resources.mjs](../scripts/resources.mjs)。它会从 Java 工程复制文件，覆盖部分资源、许可、目录数据与分站文档，并核对 19 个主题和 58 个样式项（含普通样式）。逐项审阅差异再合并。
- **字幕引擎**。`npm run build:captions` 准备 `.scratch/build/media-engine`。可使用系统 SDK 或 `.scratch/tools/dotnet`。自管依赖时用 `NUGET_PACKAGES` 指定包缓存，`CAPTIONS_NUGET_SOURCE` 指定包源。格式变更后用 `npm run test:caption-corpus` 检查[语料往返](parity/caption-compatibility.md)。

## 按改动选择验证

从根目录按顺序运行基础检查。需要同一份 `out` 的构建或端到端测试依次执行，避免其他构建清空正在使用的产物。

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

修改文档后运行 `npm run check:docs`，检查相对链接、标题锚点和脚本名称。新入口同时检查两种语言的首页、[文档中心](README.md)和[源码打包清单](../scripts/source.mjs)。离线检查不请求外站。历史报告中的命令按原测试环境保留。

听歌报告可运行 `npm run test:annual`。已有最新构建时，直接运行 `node tests/e2e/annual.mjs`。脚本使用独立资料目录和合成音频，检查时间维度、上期比较、跨年自定义区间、播放与暂停、榜单、重启恢复和清除历史。回顾会实际等待一次自动换章，随后检查键盘、减少动效、海报隐私和文件写入。截图与五款示例海报写到 `.scratch/runs/annual/`。详见[实测范围](reports/annual.md)。

下表每个脚本名都可接在 `npm run` 后。完整定义见 [package.json](../package.json)。真实网络测试会向外部服务发请求，部分用例会在本地保存临时媒体。

| 变更 | 选择的脚本 | 观察结果 |
| --- | --- | --- |
| 主窗口、队列与公共控件 | `test:e2e`、`test:widgets`、`test:components`、`test:forms` | 键盘路径、焦点、长列表和弹层关闭 |
| 导入、标签和下载 | `test:library`、`test:tags`、`test:download` | 重复导入、文件写入、重试、取消和重连 |
| 设置与外观 | `test:settings`、`test:appearance`、`test:background` | 切换、重启保留、浅色与深色对比度 |
| 歌词和小窗 | `test:lyrics`、`test:mini`、`test:desktop`、`test:spectrum` | 同步、定位、长行、缩放及隐藏恢复 |
| 播放与设备 | `test:player-ui`、`test:transitions`、`test:output-devices`、`test:output-transitions` | 无缝衔接、设备变更、协商失败与恢复 |
| 来源与网络 | `test:source-modules`、`test:source-retry`、`test:weak`，联网另选 `test:online`、`test:quality-live` | 区分列表可见、可取链、可解码、完整保存和本机复播 |
| 快照与升级 | `test:snapshot`、`test:updater` | 工作区变化、更新校验、回滚与资料保留 |

## 准备 Java 对照环境

1. 找到与验证目标匹配的 Java 提交。以 Java 3.1 为例，在 **Java 仓库根目录**使用 JDK 25 和 Maven 编译，生成 `target/classes` 和 `target/runtime-lib`。
2. 返回 **Next 根目录**。默认查找嵌套或同级的 `LightMusic-Java`。若放在其他位置，指定 `LIGHTMUSIC_JAVA_ROOT`。旧版回读测试可用 `LM_JAVA` 指定 Java 可执行文件，媒体参考程序优先读取 `JAVA_HOME`。
3. 先验证配置回读。需要在线复核时再运行媒体脚本，保留两端相同的来源、曲目 ID、请求音质和测试时间。参考[解析对照记录](reports/resolver-parity.md)。

```powershell
# 在 Java 仓库运行
mvn clean package dependency:copy-dependencies "-DincludeScope=runtime" "-DoutputDirectory=target/runtime-lib"
```

```powershell
# 在 Next 仓库运行，示例采用同级目录
$env:LIGHTMUSIC_JAVA_ROOT = (Resolve-Path '../LightMusic-Java').Path
npm run test:legacy
npm run build
# Windows 离线对照，使用项目内的 GStreamer 生成临时音频
node tests/e2e/metadata.mjs --java
# 联网对照猫耳弹幕生成的 LRC，两个版本分别请求公开节目并比较文件哈希
node tests/live/me-lyrics.mjs --java
node tests/e2e/media-end-to-end.mjs --java
node tests/live/resolver-parity.mjs
```

比较时保留失败样本。把第三方换源成功与原站结果分栏，报告超时、空响应、短试听、媒体错误和文件不完整各自的阶段。不要提交登录凭据、带签名的地址或用户曲库。

## 打包和交付

1. 在与目标系统和架构匹配的环境安装依赖及 SDK。备份 `dist` 中的发行件和便携资料，按当前平台选用 `npm run dist:win`、`npm run dist:mac` 或 `npm run dist:linux`。Windows 打包结束后还会运行[历史版本保留脚本](../scripts/retain.mjs)。
2. 对生成的包执行 `npm run test:platform`。Windows x64 可进一步执行 `npm run smoke:packaged -- --layout --styles --wasapi` 检查解压后的界面、歌词样式和实际设备环境。Linux 的图形验收需要可用的显示环境，持续集成使用 Xvfb。
3. 在干净的输出目录执行 `node scripts/source.mjs` 生成 `dist/LightMusic-Next-source.zip` 和摘要。Windows 使用 tar.exe，其他系统需要 zip。解压后检查 README、所引图片、脚本、上游源码与许可证是否齐全。
4. 正式发布前同步版本、标签和 [release.md](release.md) 的首行标题。工作流核对六个平台与架构组合、源码包和摘要。按[签名及回退流程](updating.md)核验清单、取包、重启和失败恢复。已发布说明和清单不随普通文字润色改写。

[发布工作流](../.github/workflows/release.yml) · [持续集成检查](../scripts/ci-check.mjs) · [平台验收](architecture/platforms.md) · [历史验证记录](reports/verification.md)
