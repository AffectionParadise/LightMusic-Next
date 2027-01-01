# 开发、验证与发布

[文档中心](README.md) · [源码地图](project-layout.md)

第一次运行先[安装依赖](#首次启动)，再选择[热更新或快照调试](#热更新与快照调试)。

要改动某个功能，先读[调用路径](architecture/architecture.md)，确认状态由哪个进程维护。涉及系统能力时核对[平台差异](architecture/platforms.md)，准备发行时另看[更新与回滚](updating.md)。

## 本地提交与发布

使用 AI 修改代码时，每完成一个可以独立复查的功能、修复或验证阶段，自动核对差异、运行相关检查，按 [Git 提交说明格式](commit-messages.md)编写标题和正文，再提交到本地 Git。耗时较长的重构在稳定的中间节点拆分提交。只暂存本次任务涉及的文件或代码块，保留已有的暂存区及其他人的改动。说明写清变化、原因与验证范围，未通过的检查如实记录。

本地提交不触发发布。AI 按[仓库协作指南](../AGENTS.md#git-提交与自动推送)核对待推送数量和推送条件。仅在用户明确要求发布时才更新发布请求文件、创建版本标签或触发 Release 工作流。

## 选择工作方式

使用 AI 协助修改代码时，先看[仓库协作指南](../AGENTS.md)。其中列出了进程权限、用户资料保护、界面验收和不同改动的测试入口。

| 要做的事 | 所需环境 | 入口 |
| --- | --- | --- |
| 运行客户端 | 对应平台与架构的发行件 | [安装指南](architecture/platforms.md) |
| 修改界面或主进程 | Git、Node.js 26、npm | 热更新或快照 |
| 运行全量单测、修改字幕引擎、生成发行件 | 另备 .NET 10 SDK 和可用的 NuGet 包源 | [字幕构建](../scripts/build-captions.mjs) |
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

在 VS Code 中打开项目根目录，选择下列任一配置，按 F5 调试或按 Ctrl+F5 运行。[工作区设置](../.vscode/settings.json)将调试工具栏放在 VS Code 窗口顶部。直接在终端运行 npm 脚本不会自动建立这条调试会话。

如果轻音仍在运行，顶部却没有工具栏，按 Ctrl+Shift+D 打开「运行和调试」。在「调用堆栈」中点选标为「正在运行」的主进程名称，让 VS Code 重新聚焦该会话。调试时如果进程已暂停，按 F5 继续。工具栏偏离中心时，双击左侧拖动柄即可复位。

渲染调试器连接后，可从工具栏切换进程。要结束整次运行，请选主进程并点击「停止」。在渲染进程上点击「断开连接」后，轻音可能仍在运行。

- **保持当前试听版本**　运行 `npm run dev:snapshot`，或在 VS Code 选择「LightMusic（快照）」。渲染端口为 `9323`，资料目录是 `.scratch/vscode-snapshot-profile`。修改工作区后重新启动快照才加载新代码。
- **边改边看**　运行 `npm run dev`，或选择「LightMusic（热更新）」。F5 使用独立资料目录 `.scratch/vscode-profile`。终端命令先编译 Folia，F5 在主界面首帧或首次请求动效时启动编译。主窗口挂载并回报首帧后，调试控制台会显示 `LightMusic hot renderer ready 9322`，VS Code 随后附加渲染调试器。要检查附加前已执行的代码，可在渲染进程调试控制台运行 `location.reload()`。代码变化可能刷新页面或重启主进程。

F5 启动前会检查本机渲染调试端口。快速重启时，遇到端口被占用会分三次短暂重试，合计等待约 0.7 秒。如果控制台提示端口已被占用或不可用，本次只调试主进程，避免误连其他窗口。先确认是否已有同模式的调试实例，保存进度并退出该实例后重新按 F5。热更新首次加载时，界面模块载入前断点可能暂时为空心。等主界面出现后再检查断点是否绑定。

热更新界面组件时，主窗口复用当前播放进度和预加载。修改音频引擎本身时，旧引擎会继续播放到新模块接管。重建设备和解码器可能短暂停顿。需要连续试听时建议使用快照。构建后可运行 `node tests/e2e/dev.mjs`，用本地测试音检查切歌、页面切换、延迟加载和音频图释放。

连续切歌时，VS Code 的网络视图可能保留媒体响应。排查内存增长时，可以在临时工作区关闭 `debug.javascript.enableNetworkView`，重启调试后用同一组曲目复测。这个选项会影响网络请求检查，用完请恢复原值。

控制台中的 `Debugger attached.` 和 `Waiting for the debugger to disconnect...` 分别说明调试器已连接和子进程正在等待断开。两条消息可能随构建进程的启停重复出现。如果随后能看到主界面，且停止调试后相关进程正常退出，无需处理。

Windows 下，两个 F5 入口都由 Node.js 直接启动。[热更新启动器](../scripts/debug-hot.mjs)先开启开发服务器并启动 Electron，主界面挂载后再独立编译 Folia。首次打开动效舞台或文字 PV 时会等编译完成，其他页面可以先使用。编译出错时请查看调试控制台中的 Folia 错误，修正后重新启动调试。启动器直接使用 Node.js，避免长 PATH 在 npm 的命令解释器中被截断。终端仍可使用 `npm run dev`。如果 F5 提示找不到 `node`，先在新终端用 `where.exe node` 和 `node -v` 确认 Node.js 26 已启用。快照与热更新都优先使用 VS Code 继承的 PATH，再查当前用户的 `~/.nvmd/bin` 和 `%ProgramFiles%\nodejs`。使用其他安装目录时，将包含 `node.exe` 的目录加入用户 PATH，完全退出 VS Code 后重新打开项目。这两项调试配置不会修改系统 PATH。

macOS 和 Linux 的两个 F5 入口都通过 `/bin/sh` 运行[本机 Node.js 检测脚本](../scripts/vscode-node.sh)。脚本先检查 VS Code 继承的 PATH，再查 nvm、fnm、Volta 等版本管理器、Homebrew 和系统安装目录。补查时优先选用 Node.js 26。脚本只调整本次调试的环境。若使用自定义安装位置，在终端用 `node -v` 和 `npm -v` 确认版本，完全退出 VS Code 后从该终端运行 `code .` 重新打开项目。可用 `node --test tests/integration/vscode-launch.mjs` 复查路径选择和启动参数。

按 F5 前检查选中的 [VS Code 配置](../.vscode/launch.json)。上述独立资料目录用于 VS Code 调试，端口仅供本机使用。[快照启动器](../scripts/debug-snapshot.mjs)把构建结果放在独立目录，部分依赖仍从项目解析。运行时保留 `node_modules` 和当前快照目录。

若在快照构建或运行中按 Shift+F5 强制停止，下一次启动快照时会回收可确认所属进程已退出的临时目录。没有标记、进程仍在运行或无法确认归属的目录会保留。

快照模式并行构建界面与主进程，同时复制图标、字典等运行资源。使用 VS Code 调试时，首次编译由单独的进程完成，避免调试器跟踪构建工具的工作线程。界面按需解析引用的图标模块。再次启动时，若源码、资源、依赖锁文件和构建配置未变，会从 `.scratch/cache/debug-player` 复制一份独立产物，保留断点映射。调试控制台会显示准备耗时。首次编译 Folia 时可以先操作主窗口，首次打开展示动效的页面会等待后台编译完成。快照与热更新各自检查本次启动的编译状态。

使用 F5 启动快照时，启动器会等主界面挂载、可见窗口完成首帧绘制，再在本机调试端口核对本次快照的主窗口地址。没有工作线程时，页面需稳定至少 500 毫秒，给延后绘制的弹层背景留出启动时间。有工作线程时，等待它们退出或同一组目标持续稳定超过 3 秒。调试控制台出现 `LightMusic snapshot renderer ready` 后，VS Code 自动连接渲染进程。

连接后，启动器给调试器留出 4 秒安装断点，再检查一次主页面能否处理下一个事件。若 2 秒内没有响应，只尝试解除 Chromium 的调试附加等待。手动暂停和断点仍需自行按 F5 继续。此检查不会重载页面，也不在正常播放期间轮询。

如果主进程提前命中断点，按 F5 继续创建窗口。调试连接前已执行的界面代码，可以在渲染进程的调试控制台执行 `location.reload()` 后复查。若始终没有就绪提示，请检查是否有旧调试会话占用 `9323` 端口。

Windows 上，如果另一个进程正占用默认快照资料，启动器会在调试控制台提示并改用 `.scratch/vscode-snapshot-fallback`。备用目录单独保存曲库、设置和登录状态，与原目录互不合并。原实例退出后，停止调试并重新按 F5 即可用回原资料。如果两个目录都被占用，先结束已有调试或等待后台测试退出。从托盘退出时，轻音先保存曲库，再关闭播放器窗口。如需保存现场，先继续执行断点，再从托盘退出。在断点暂停时按 Shift+F5 会直接停止调试，尚未保存的改动可能丢失。不要手动删除锁文件。快照与热更新调试进程会检查启动它的脚本是否仍在运行。确认脚本已退出后，仍能响应的播放器会主动保存并退出。只断开渲染调试连接不会触发退出。自动化测试应为每个实例分配独立的 `LIGHTMUSIC_PROFILE`，也要避免把 Electron 的 `userData` 指向调试资料。

命令行也可以隔离资料。以下 PowerShell 示例适合在新的终端里试验导入、下载与清理逻辑。退出调试后关闭这个终端即可结束环境变量的作用范围。

```powershell
$env:LIGHTMUSIC_PROFILE = Join-Path $PWD '.scratch/manual-profile'
npm run dev
```

### 后台运行自动化

自动化启动时给测试子进程传入独立的 `LIGHTMUSIC_PROFILE` 和 `LIGHTMUSIC_TEST_WINDOWS=hidden`。主窗口和子窗口保持后台绘制，不抢焦点、不置顶、不拦截鼠标。音频输出由启动参数独立控制。只传资料目录的普通启动和 F5 调试仍可见。独立资料搭配 `--mute-audio` 或 `--disable-audio-output` 时也会自动启用后台模式。

人工登录、桌面像素采样和系统焦点等必须显示窗口的场景可临时选用 `LIGHTMUSIC_TEST_WINDOWS=visible`。只给对应实例传入该值。自动化点击和键盘导航优先聚焦页面中的目标控件。Windows 辅助进程使用 `windowsHide: true`。后台测试默认不创建系统托盘图标。确实需要验证托盘、最小化到托盘或托盘菜单的用例，在对应实例显式设置 `LIGHTMUSIC_TEST_TRAY=native`。后台网站子窗口只运行页面，开发者工具停靠在透明主窗口内。

运行 `npm run test:background` 复查主窗口、迷你播放器、桌面歌词、网站子窗口和开发者工具。构建完成后运行 `node tests/e2e/background-ui.mjs --parallel` 同时检查两份独立资料。Windows 还会从窗口创建起记录本进程的前台事件，检查原生窗口样式、最大化、最小化和还原。调试热更新的回归入口为 `node tests/e2e/dev.mjs`，每份测试资料独享 Vite 依赖缓存。详见[测试窗口实现](../src/main/windows/testWindow.ts)。

### 复测热更新与启动耗时

使用 `node tests/e2e/dev.mjs --stress` 反复切歌、定位并更新主界面和播放引擎。每轮更新四次，共 20 轮。Windows 上默认使用 Chromium 空输出，保留真实解码、音频图和播放时钟。检查默认声卡路径时追加 `--device-output`，该模式继续静音并与独占测试互斥。连续采到相同的可播放媒体时间时，超时日志还会附上音频图时钟。

测试使用临时曲库和静音信号，保留 11 秒首屏和 5 秒播放时钟检查。空白本地曲库首次打开时，播放历史、听歌报告、账号、推荐详情和下载列表都在进入时加载。用例还会核对历史和下载页面的内容就绪。每轮跳转后在同一次读取中记录媒体位置和界面进度，另保留定时采样以判断超时时是否正在定位。首次打开的预热、建窗、按钮可见及驱动收到回执分别计时。回执延迟时，先核对渲染端的可见时刻，再看开发服务器已完成的请求数。测试驱动仅在建立本机浏览器调试连接时取消逐包压缩，保留网络、报错和控制台事件。手动 F5 和应用自身的请求沿用原设置。

[窗口接口](../src/renderer/src/audio/audio.ts)单独接收[播放引擎](../src/renderer/src/audio/playbackEngine.ts)的更新。播放中的音频图继续工作，下一次真正重建时使用新工厂。测试会在更新时延迟引擎响应，检查时钟、会话和音频图，出错时列出最近的媒体与界面时刻。堆采样会受垃圾回收时机影响，不能单凭一次峰值判断泄漏。

普通开发服务器通过 Vite 的映射地址按需提供源文件。使用 VS Code 附加调试或带时间戳的热更新时保留内联映射，避免同时请求数百个映射文件。用 `node --test tests/integration/debug-maps.mjs tests/integration/debug-hot-stage.mjs tests/integration/debug-transport.mjs` 复查两种映射和动效首次打开。

运行 `node tests/e2e/debug-launch.mjs` 复核快照。退出耗时从发出关闭请求计起，分别记录应用退出事件、启动进程结束和进程清单核验完成。Windows 上按本次实例的原生句柄另列退出时间区间。应用已经发出退出事件时，系统仍可能在回收 GPU 和其他子进程。

Windows 上构建后运行 `node tests/e2e/appearance.mjs --island --smtc` 可检查[音乐岛](guides/widgets.md#跟随-windows-播放器)。用例显式设置 `LIGHTMUSIC_TEST_WINDOWS=hidden`，此时媒体桥只允许选择 `powershell.exe` 发布的会话。测试脚本通过 Windows PowerShell 5.1 临时创建静音播放器，接收真实的系统按钮事件和定位请求。请勿同时启动多个该用例。

要验证真实任务栏的遮挡恢复，使用底部任务栏预留空间足够的 Windows 主屏，构建后单独运行 `node tests/e2e/island-taskbar.mjs`。它会短暂显示独立的静音窗口，检查点击中央、键盘展开、取消拖动、意外隐藏、偏移和置顶失效。测试只调整音乐岛的层级，用原生窗口命中结果确认资源管理器确实遮住了播放条，再检查恢复和前台焦点。请在测试期间保持前台窗口不变。

- 加 `--transitions` 会短暂切换真实的全屏和普通测试窗口，核对播放条与展开卡片的层级、移动、显隐及焦点。通过把测试播放条压到桌面层后方、单独最小化它来复现「显示桌面」的影响。锁屏、解锁、休眠及唤醒事件只发给测试实例。实际显示桌面、系统锁屏与整机睡眠另做手动验收。
- 加 `--transitions --autohide` 会**临时更改 Windows 系统任务栏设置**。仅在底部任务栏常显、可短暂中断操作时运行。脚本开启自动隐藏，核对播放条只移动一次，并在 `finally` 中恢复和检查原设置。若进程被强制终止，请在「设置 → 个性化 → 任务栏 → 任务栏行为」检查「自动隐藏任务栏」。

[实际桌面验收](reports/island-windows.md)用 `node tests/e2e/island-observe.mjs`。先构建，在 Windows 主屏底部任务栏上留出空位。默认位置若已有相同尺寸的播放条，测试条会向右错开，原窗口的采样记在 `existing` 字段中。看到「轻音 · 音乐岛实测」和终端的 `READY` 后，保持该窗口打开，操作期间不要点击播放条。

1. 手动按 `Win+D`，观察播放条 3 秒，再按一次还原。普通记录窗口应随桌面切换，音乐岛应保持可见。
2. 手动按 `Win+L`，稍后自行解锁，等 5 秒。检查音乐岛的位置、显隐和键盘焦点。整机睡眠需另外测试。
3. 关闭记录窗口结束，最长记录 10 分钟。按 `time` 排序查看 `.scratch/runs/island-observe-*/events.jsonl`。对照 `reference` 的最小化与还原、`power` 的锁屏与解锁、`island` 的显隐与焦点事件。缺少相应事件时，不能认定该场景已验证。

记录器请求每 16 毫秒检查一次原生窗口，状态变化时写入 `native` 行，实际间隔受系统调度影响。关注解锁后 `topmost`、`visible` 是否为真、`minimized` 是否为假、`cloaked` 是否为 0，以及 `hit` 是否为 `island`。锁屏时 `noActivate` 表示窗口暂时不能自动获得焦点，解锁稳定后应恢复为假。未点击播放条时，`foreground` 不应切到 `island`。脚本不发送系统快捷键，不记录输入、截图或其他应用的窗口标题。短于采样间隔的画面变化仍需目视核对。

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

### 注释和目录检查

运行 `npm run check:comments` 可单独检查项目维护的源码、脚本、工作流和文档示例页。检查器用 TypeScript 语法树定位 JS/TS 注释，其他语言按仓库使用的注释语法识别，报告相对路径和行号。它不会判断中文说明是否准确，也不会执行模板中的代码。修改生成脚本时，另行复查模板产生的注释和上游匹配串。

`npm run lint` 同时检查[基础层和服务层依赖](../AGENTS.md#文件归属与依赖方向)。单独执行 `npm run check:architecture` 可检查源码分层与同步循环。加上 `-- --sizes` 会列出超过或达到千行的文件，供[逐项复查](project-layout.md#分层与大文件检查)。移动入口后按[源码地图](project-layout.md#从运行环境判断归属)核对源码和运行文件名，再执行完整构建。跨模块调用、动态加载与运行时路径仍需对应测试验证。

### 全量单测的输入

首次运行 `npm test` 时，[测试准备脚本](../scripts/check-caption-formats.mjs)会先构建字幕引擎，再用 [libse 写入器](../scripts/caption-fixtures/Program.cs)生成合成字幕，随后启动测试。引擎与语料保存在当前检出的 `.scratch/` 中。只有选中字幕引擎相关测试时才检查引擎，只有选中语料测试时才重新生成样本。工具链缺失会直接报错，可按[字幕引擎设置](#修改资源与字幕引擎)指定 SDK 和离线包源。单独运行其他测试，例如 `npm test -- tests/unit/listening.test.ts`，不依赖 .NET。

Windows 下运行视频导出用例时，[插件准备脚本](../tests/helpers/movieDecoderSetup.ts)在测试工作进程启动前用真实 GStreamer 生成一次临时插件清单。各任务使用独立副本，退出后删除临时清单。原生 ARM64 安装使用系统管理的插件清单。若插件冷启动超时，先错开并发构建，单独运行 `npm test -- tests/unit/movie-audio.test.ts tests/unit/stage-media.test.ts`，检查解码和导出结果后再跑全部单测。

推荐标签和音效导出使用独立提取的基准，干净检出无需另装 Java、Android 或驱动。两份基准分别来自 [LightMusic Java](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700) 的标签、音源映射和加载顺序，以及 [ViPER4Android FX](https://github.com/vipersaudio/viper4android_fx/tree/4a48d8a4ce24aefd2444c3f1e65a2ad498012968/android_4.x-5.x/res) 的专家面板字段与选项值。

要对照原件，设置 `LIGHTMUSIC_JAVA_ROOT` 指向 Java 仓库，`LIGHTMUSIC_V4A_RES` 指向上述版本的 `android_4.x-5.x/res`，运行 `node tests/integration/with-references.mjs`。该入口要求两份原件都存在，逐项比较实际行为与原件，并核对仓库基准。仅在有意更新参考版本时运行 [`node tests/reference/unit-fixtures.ts`](../tests/reference/unit-fixtures.ts) 重新提取，复核 [Java 标签](../tests/fixtures/java-tags.json)和 [Android 选项](../tests/fixtures/v4a-panels.json)的差异。

### 文档改动

- **首页写清操作。** 让读者在当前页就能完成第一步。以下载为例，先写从曲目菜单发起任务、在哪里查看结果，再链接到失败重试与批量操作说明。
- **专题按问题组织。** 一个问题占一行，链接文字说清目标。比如「点击歌曲没有反应」对应界面命令与预加载接口。把完整用例、上游对照和数据表放进相关章节或折叠区，保留原测试时间、命令和限制。
- **检查入口。** 新增公开入口时核对双语首页、[文档中心](README.md)和[源码打包清单](../scripts/source.mjs)。新报告、对应资源与引用应随同一批改动提交。用 `git status --short` 检查是否漏交文件，再从待发布提交的干净副本运行 `npm run check:docs`。这样能发现工作区已有、归档却缺少的文件。
- **复查外链。** 离线检查只验证本地引用、锚点、表格、折叠结构和命令名。外部页面要用访客窗口核对最终标题、条目编号和正文。登录、维护和无结果页面应分别记录。失效的测试入口保留名称、编号和当时的结论。附件还需区分[请求被拒与解码失败](guides/lyrics-native.md#录屏打不开时)。
- **预览排版。** 在 GitHub 打开文件页，至少检查手机窄屏和桌面。展开折叠区，核对长路径、表格末列及图片右缘，并复测收起。若站点提示文件过大，可从文件页查看 Raw 原文或在本地预览同一版本，单独记录 GitHub 未展示正文的情况。

### 功能与界面回归

听歌报告可运行 `npm run test:annual`。已有最新构建时，直接运行 `node tests/e2e/annual.mjs`。脚本使用独立资料目录和合成音频，检查时间维度、上期比较、跨年自定义区间、播放与暂停、榜单、重启恢复和清除历史。回顾会实际等待一次自动换章，随后检查键盘、减少动效、海报隐私和文件写入。截图与五款示例海报写到 `.scratch/runs/annual/`。详见[实测范围](reports/annual.md)。

按钮和标签的文字边缘由 `npm run test:components` 检查。已有最新构建时可单独运行 [`node tests/e2e/text-edges.mjs`](../tests/e2e/text-edges.mjs)。用例在独立的静音窗口中逐档切换缩放比例，分别使用系统默认字体和内置字体。短文本会对比开启与关闭裁剪时的像素，长文本会检查省略规则和行宽。要复现特定控件，请把对应的标签层级和类名加入用例的 `samples`。

下表每个脚本名都可接在 `npm run` 后。完整定义见 [package.json](../package.json)。真实网络测试会向外部服务发请求，部分用例会在本地保存临时媒体。

| 变更 | 脚本与检查重点 |
| --- | --- |
| 主窗口、队列与公共控件 | `test:e2e`、`test:widgets`、`test:components`、`test:forms`<br>键盘路径、焦点、长列表和弹层关闭 |
| 导入、标签和下载 | `test:library`、`test:tags`、`test:download`<br>重复导入、文件写入、批次定时、暂停续传、托盘控制、音频修复、离线播放、记录迁移和安全移除 |
| 大曲库 | `test:library-scale`<br>使用 1 万、5 万和 10 万条合成记录测量启动到首屏、直接搜索和专辑视图切换。不会打开用户音乐文件，不包含磁盘扫描和解码耗时 |
| 设置与外观 | `test:settings`、`test:appearance`、`test:background`<br>切换、重启保留、浅色与深色对比度 |
| 歌词和小窗 | `test:lyrics`、`test:mini`、`test:desktop`、`test:spectrum`<br>同步、定位、长行、缩放及隐藏恢复 |
| 播放与设备 | `test:player-ui`、`test:transitions`、`test:output-devices`、`test:output-transitions`<br>无缝衔接、设备变更、协商失败与恢复 |
| 来源与网络 | `test:source-modules`、`test:source-retry`、`test:weak`，联网另选 `test:online`、`test:quality-live`<br>区分列表可见、可取链、可解码、完整保存和本机复播 |
| 快照与升级 | `test:snapshot`、`test:updater`<br>工作区变化、更新校验、回滚与资料保留 |

### 评论数量与快速切歌

先用 `npm run test:comments-ui` 离线检查计数上限、缺失、失败和加载中重开详情。构建后可运行 [`node tests/live/comment-menus.mjs`](../tests/live/comment-menus.mjs) 联网抽查。脚本使用独立资料和静音窗口，读取公开歌曲和评论，延后部分真实响应，核对切歌时的菜单数字、详情总数与各页请求次数。源站总数为零却返回评论时，菜单和详情都应隐藏总数。

结果写入 `.scratch/runs/reports/comment-menus.json`。同一首歌的不同页分开计数。QQ 音乐每页 25 条，界面每批显示 30 条时会自动请求第二页。歌曲和计数随音源变化，报告只代表本次抽样。

### Windows 音频输出验证

构建后运行 `node tests/e2e/effect-matrix.mjs exclusive wav --formats`，用 `shared` 替换 `exclusive` 可测 WASAPI 共享。加 `--restart` 会逐档重建音频上下文并核对实际处理采样率。默认测试系统默认设备，`--device=1` 可指定应用枚举的第一个 Windows 播放端点。独占测试会短时占用该设备，可能影响其他程序。

[格式测试](../tests/e2e/output-formats.mjs)在合成音频播放期间切换采样率、位深、推荐音效和 ViPER，检查会话、进度、输出重开次数及新收到的 PCM。结果位于 `.scratch/runs/effect-matrix/`，`exact` 表示请求的格式与协商结果相符。测试在写入设备前清零 PCM，物理输出仍需另行回录。设备断开与重连事件另用 `npm run test:output-devices` 模拟。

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

1. 在与目标系统和架构匹配的环境安装依赖及 SDK。备份 `dist` 中的发行件和便携资料，按当前平台选用 `npm run dist:win`、`npm run dist:mac` 或 `npm run dist:linux`。macOS 生成可选安装目标的 PKG，Linux 生成可选择个人或系统目录的 RUN 安装器。Windows 生成双范围安装包 `dist/LightMusic-Next-win-<架构>.exe`，保留同名校验文件。安装向导和自动更新共享[同一份程序文件](../scripts/nsis-stage.nsh)。打包结束后还会运行[历史版本保留脚本](../scripts/retain.mjs)。
2. 对生成的包执行 `npm run test:platform`。Windows x64 可进一步执行 `npm run smoke:packaged -- --layout --styles --wasapi` 检查从安装包提取的界面、歌词样式和实际设备环境。Linux 的图形验收需要可用的显示环境，持续集成使用 Xvfb。
3. 在干净的输出目录执行 `node scripts/source.mjs` 生成 `dist/LightMusic-Next-source.zip` 和摘要。Windows 使用 tar.exe，其他系统需要 zip。解压后检查 README、所引图片、脚本、上游源码与许可证是否齐全。
4. 正式发布前同步版本、标签和 [release.md](release.md) 的首行标题。按[中文发布说明](updating.md#中文发布说明)准备升级提示和摘要，运行 `npm run release:notes` 逐条核对本次提交。工作流核对六个平台与架构组合、源码包和摘要。按[签名及回退流程](updating.md)核验清单、取包、重启和失败恢复。已发布说明和清单不随普通文字润色改写。

| 核对时机 | 查看内容 |
| --- | --- |
| 提交前 | [持续集成检查](../scripts/ci-check.mjs)中的任务和运行条件 |
| 打包前 | [发布工作流](../.github/workflows/release.yml)中的系统、架构和产物 |
| 安装后 | [平台验收](architecture/platforms.md)要求的实机操作和结果 |
| 排查回归 | 从[历史验证记录](reports/verification.md)找到可比较的环境和样本 |
