# 轻音 LightMusic Next

简体中文 · [English](README.en.md) · [歌词与 LX 音源指南](docs/lyrics-and-sources.md)

![逐字歌词与翻译](docs/screenshots/timed-lyrics.png)

这是基于 LightMusic 3.1（`5f2ce0fe`）的 Electron 迁移版本。Windows x64 本地便携包可以单独运行。当前功能、平台限制和未完成部分见 [迁移状态](docs/progress.md) 与 [测试记录](docs/verification.md)。

## 0.10.0 播放与歌词

- 在「设置 → 播放 → LX 自定义音源」导入可信的 UTF-8 `.js` 文件，支持启用、停用、替换与移除。脚本会在导入时运行，可访问公网 HTTPS 服务并处理匹配的在线歌曲信息。使用前请阅读[兼容范围与隐私说明](docs/lyrics-and-sources.md)。
- 歌曲列表、队列和音频信息沿用 Java 版的五档深浅色音质图标。播放偏好和实际返回的音频质量分开显示。
- 点击封面进入播放页。滚动歌词在前奏和有明确时间边界的间奏显示[等待呼吸点](docs/screenshots/interlude.png)，暂停和拖动进度时跟随播放时钟。
- 「设置 → [关于](docs/screenshots/about.png)」展示应用版本、使用指南、项目源码、Java 原版、更新状态、许可和反馈入口。

## 在线音乐

- 「推荐」支持按来源切换分类。喜马拉雅加载分区和榜单，5sing 可选原唱、翻唱与伴奏，堆糖图册支持翻页、左右键切换和缩放。手动刷新会重新请求当前页。
- 哔哩哔哩的「榜单节选」表示只拿到了对应歌单在榜单里展示的曲目。咪咕新碟可能只列出歌手作品中能核对专辑编号的部分。
- 播放和下载分别选择普通、高、超高、无损、Hi-Res、至臻全景声或至臻母带。播放还可单独勾选优先无损。实际可用的档位取决于来源和曲目。

- 在「搜索」或「推荐」中选择「全部音源」。部分站点失败时，用「单独重试」补回对应结果。现有结果、聚合选择和历史保留。
- 打开「推荐」里的热门歌手、新歌、新碟或新 MV。支持分类的站点可按地区等条件筛选。筛选时只向支持当前分类的来源查询。歌单和榜单可按原始顺序翻页。
- 「联想结果」来自站点搜索建议。「目录匹配」表示在公开目录中找到了部分曲目或资源。咪咕可直接从热门歌手进入作品。论坛曲目按页面注明的播放器解析，实际来源会显示在播放信息和下载任务中。
- 打开曲目的「更多操作」可查看评论或下载。试听、付费、明确限制及无许可的资源可能无法完整播放或下载。19 个来源的[实测情况](docs/sources.md#electron-090-分站验收)和[测试记录](docs/verification.md)按入口分别列出。

## 启动

解压整个 `dist/LightMusic-Electron-win-x64.zip` 到可写目录，打开 `LightMusic.exe`。保留同级资源、运行库和 `portable.flag`。本地构建的程序没有数字签名。不要将压缩包覆盖解压到 Java 版安装目录。

首次启动可从空曲库打开「首次使用指南」。从「本地音乐」添加歌曲、文件夹，或将文件拖入窗口。单击行选择，双击播放。点击左下角的封面进入播放页。[迷你窗](docs/widgets.md#迷你播放器)可选队列项，点击音量图标显示滑块。拖到工作区边缘可停靠，右键或点击「更多操作」可调整停靠方向、贴边收起、播放模式、速度、置顶和歌词。迷你窗记住宽度及沿边位置。

右键歌曲可按曲名、歌手查找 MV，再按视频来源筛选。网易云歌曲可打开「查看曲谱」，按调式、难度或版本筛选。来源提供预览图时可缩放和翻页。预览只有来源公开的页面。设置中可单独启用快进快退和曲谱按钮。

播放页优先读取音频旁同名的 LML、LRC，再尝试 TTML、YRC、QRC、KRC、LRCX、MRC、LYS、ELRC、KSC、TRC、SRT、VTT、WEBVTT、SBV、SMI、SAMI、ASS、SSA、DFXP、XML、JSON、TXT，最后回退到内嵌歌词。也可以在歌词右键菜单或暂无歌词时选择「打开歌词文件」，为本次播放临时加载。各格式的支持范围见[歌词文件说明](docs/lyrics-and-sources.md)。打开「歌词选项」可切换逐字高亮、普通歌词模拟逐字和副歌词（翻译、罗马音、繁体中文）。有逐字时间轴时按原始时间高亮，只有行时间时按字宽模拟。关闭「普通歌词模拟逐字」仍会保留真实逐字高亮。在「设置」的下载选项中可选择保留逐字时间轴（LML）或只保存行时间（LRC）。

长按或拖动歌词不会选中文字。滚轮、上下拖动或 Page Up / Page Down 可浏览歌词，Home 恢复跟随。双击歌词、按 Enter 或点击时间戳可定位。右键打开歌词菜单，支持复制、查看歌词文件、微调时间偏移，以及从支持的在线音源下载歌词。也可单击一行后按 Ctrl+C 复制。没有时间轴的歌词仅供手动阅读。

在底栏或播放页展开「歌词选项」，选择「歌词样式」或切换桌面歌词。迷你模式的「歌词」标签提供相同入口。选用 Folia 动效时，画面铺满播放窗口，标题栏和毛玻璃播放栏浮在上方。样式窗口可搜索双语名称和 ID，用星标收藏，最近使用保留四项。

- 在 Windows 上右键轻音托盘图标可查看当前歌曲、切歌、收藏、切换迷你模式和桌面歌词。开启桌面歌词后可在同一面板锁定、解锁或移回歌词。方向键可移动焦点，Esc 收起面板。
- Ctrl+F5 播放或暂停，Ctrl+左右方向键切歌，Ctrl+Alt+左右方向键快退或快进 5 秒。
- 在曲库中用 Ctrl、Shift 或 Ctrl+A 多选，右键执行下一首播放、入队、收藏、加入歌单等操作。队列支持拖动、倒序、去重、清空和单步撤销。队列查找保留全部行，按 Enter 跳到下一处。曲库工具栏的「检查本地文件」只报告无法访问的文件，保留曲库记录。
- 打开「搜索」，在搜索框左侧选择歌曲、节目、歌手、专辑、歌词、视频等类型，也可以按资源 ID 查找。标题旁的快捷切换保留关键词和当前音源。全部音源分开查询 10 个歌曲渠道和 3 个节目渠道。网易云可在歌曲、节目和歌词间切换，喜马拉雅和猫耳直接进入节目搜索。每类可单独清空历史。
- 在歌曲搜索结果中点击歌手或专辑可打开详情，合唱名单的「+人数」可展开其余歌手。若音源缺少详情 ID，会按名称查找。点击返回按钮或按 Alt+左方向键回到原列表。节目可点击主播或所属电台。
- 设置项旁的 ⓘ 可展开或收起说明，支持键盘 Enter 和空格。
- 在「推荐」页右上角可按图标和名称切换音源，常用分类在顶部一行展示，其他分类收在「更多」。按 Ctrl+F 展开页内筛选，按 Esc 清空并收起。聚合查询可单独重试失败的来源，Alt+左方向键返回上一层。详情和收藏保留来源。歌手页可切换歌曲、专辑及 MV，用户页按来源提供公开歌单、作品、电台和订阅等栏目。展开条目旁的「更多操作」可查看最新评论或热评，「相关推荐」打开相似曲目、歌单、视频等。具体入口依站点和资源类型而定，见[逐站记录](docs/sources.md)。
- 在「推荐 → 更多 → 分类」按标签浏览网易云、酷狗、QQ 音乐、酷我和猫耳歌单。支持多个来源的同名标签一起查。曲目行中带链接的歌手或专辑可直接打开，按 Alt+左方向键返回。汽水音乐会标明从搜索建议取得的卡片。评论窗口显示来源提供的时间、地区和点赞数，点开「回复与引用」查看上下文。
- 在可下载的条目上右键，或在底栏、播放页和推荐页的「更多操作」中选择下载。设置中可选择保存目录、命名、同名策略、播放和下载各自的质量。MV 可单独选择目录，也可以跟随音频目录。下载管理支持状态筛选、全选当前结果、批量重试失败和中断项、取消待下载和下载中任务，以及移除非活动记录。清理记录会保留文件。双击已完成的本机下载或点击播放按钮打开磁盘文件。跟随来源模式将此歌曲插入当前曲目之后，歌曲已在队列时直接选中。旧任务没有本机文件记录时不会尝试访问旧路径。仅保存有权下载的内容。自动匹配其他下载来源默认关闭。开启后，网络失败可按曲名、演唱者、版本和时长匹配其他来源，结果可能存在误差，保留原收藏和队列身份，并在下载管理里标出实际来源。试听限制与明确拒绝不会触发下载换源。播放栏带 ≈ 的数值为文件大小和时长估算的平均码率。
- 单击播放页频谱或打开「设置 → 频谱设置」，调整 8 种样式、密度、频率上限、峰值和透明度。连续播放模式可跳过失败曲目，单曲循环和播完暂停模式会停止。
- 双击本地视频或选择公开 MV，等待预检后进入播放页。支持本地明文 HLS 分片和 UTF-8 SRT、WebVTT 外挂字幕。F11 切换全屏。字幕与音轨选择取决于解码器提供的信息。
- 「设置 → 音频输出」可选系统共享设备，或用 GStreamer 向选定的 Windows 输出设备请求 WASAPI 共享或独占。可调低延迟和 0 到 10 级的重采样质量。设备列表在本机通过 Windows PowerShell 只读查询，无法列举时仍可使用系统默认设备。默认使用浏览器共享输出。切换时先协商，协商失败会自动回退。DSP 处理采样率的变更在重启后生效。实际协商流和硬件输出格式在「播放引擎」中分开显示。
- 「从列表移除」只改列表。右键「将本地文件移到回收站」会逐批列出原文件路径，默认取消。确认后会再次核对文件是否变化，保护当前曲目并保留独立字幕和歌词。
- 新建歌单只需输入名称。所有歌单都能收录本地和在线歌曲，支持文件、文件夹、拖放导入及本地文件检查。旧版歌单会保留原有内容和顺序。「更多」可保存当前顺序、倒序、去重、重读标签、选中失效文件或清空。默认顺序下可多选拖动，筛选时整表操作停用。
- M4A 封面按图片内容识别，兼容类型标记不正确的内嵌图片。单张图片上限为 32 MiB。旧曲库会在后台分批补读缺失的 M4A 封面，保留原文件和已有歌曲信息。更换文件标签后，可在曲目菜单中重新读取标签。
- 右键本地音频打开[标签编辑器](docs/screenshots/metadata.png)，支持 18 个文本或数值字段及 JPEG、PNG 封面。批量编辑保留未改字段。确认后先写临时副本并回读校验，再在原文件旁保留带随机编号的 .bak 备份。格式不支持或校验失败的文件会跳过。已用合成 WAV、MP3、FLAC、AIFF、Ogg Vorbis、Opus 和 M4A 验证。
- 汽水音乐按站点给出的播放和下载权限分别选择音质。标明需授权的条目可打开原站。李志站的专辑和视频列表可浏览，本次媒体服务器返回 403。各站最新样本见[音源对照](docs/sources.md)。
- 标题栏调色板打开主题库。单击预览，双击应用，Esc 取消。可导入和导出 LMT 与 Java 的 custom-* 主题目录。「复制并编辑」另存背景色、正文、强调色、歌词高亮和频谱色，内置主题保留原样。收藏、最近使用和已归档在主题窗口切换。
- 在「设置 → 主题与配色 → 背景编辑器」试用 [Java 版背景和播放动效](docs/appearance.md)。可为 5 个场景分别设置背景，将 8 套原版预设与当前封面、本地图片等来源组合使用。旧版选项保留在「经典预设」中。
- [曲库、菜单和播放控件](docs/widgets.md)沿用 Java 版交互。点击底栏的队列图标打开浮窗，按 Ctrl+F 查找。指针移到进度条上可预览时间和歌词，拖动时按 Esc 取消。
- 在「设置 → 歌词」预览[桌面歌词](docs/widgets.md#桌面歌词)，将鼠标移到桌面歌词上可直接调整布局、字号和背景。底栏「音效」可切换[十段和参数均衡器](docs/widgets.md#均衡器和输入控件)，查看组合频响曲线。

## 开发和重新打包

在 Windows PowerShell 中使用 Node.js 26 和 npm。首次安装和下载 Electron 需要网络。若官方运行时下载超时，可在当前会话设置 `$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'`。运行时安装脚本使用锁定 Electron 包附带的校验值。

```powershell
npm ci
npm run dev:snapshot
```

### 调试时保持播放

VS Code「运行和调试」的首个配置是 **LightMusic（快照）**。按 F5 构建并运行当前代码。如果 VS Code 记住了其他配置，先在下拉框中选择一次「LightMusic（快照）」。已启动的热更新窗口保持原模式。

| 模式 | 命令行 | VS Code 渲染调试端口 | VS Code 曲库和设置 |
| --- | --- | --- | --- |
| LightMusic（快照） | `npm run dev:snapshot` | 9323 | `.scratch/vscode-snapshot-profile` |
| LightMusic（热更新） | `npm run dev` | 9322 | `.scratch/vscode-profile` |

快照每次启动都单独构建到 `.scratch/debug-snapshots/`，主窗口、迷你窗、桌面歌词和后台工作线程使用同一版本。修改源码、运行普通构建或测试时，当前窗口会继续播放。退出后再次启动即可加载新代码。源码映射指向工作区，启动后编辑文件可能使断点行号与运行版本产生偏差。两种模式共用项目依赖，调试期间请避免重装依赖或清理 `.scratch`。

### 本地验证

```powershell
npm run typecheck
npm run lint
npm test
npm run test:snapshot
npm run test:e2e
npm run test:appearance
npm run test:surfaces
npm run test:tray
npm run test:lyrics
node tests/lx-ui.mjs
npm run test:widgets
npm run test:components
npm run test:forms
npm run test:spectrum
npm run test:features
npm run test:behavior
npm run test:library
npm run test:tools
npm run test:download
node tests/public-streams.mjs QS
npm run test:native
npm run test:updater
npm run test:styles
npm run build
npm run dist:win
npm run smoke:packaged
```

如需逐项复验打包后的屏幕宽度切换、56 款动效和静音 WASAPI 共享输出，可运行 `npm run smoke:packaged -- --layout --styles --wasapi`。测试均使用临时数据，安装替换只发生在 .scratch 中的新目录。

构建后可选运行 `node tests/dev.mjs` 和 `node tests/performance.mjs`。选择静音输出进行原生设备核验可运行 `node tests/native.mjs --shared --device`。`npm run test:comments-ui` 使用模拟音源验证[收藏分类、MV 封面和富文本评论](docs/widgets.md#收藏mv-和评论)。

联网检查使用 `npm run test:providers` 验证搜索，`npm run test:categories`、`npm run test:catalog`、`npm run test:tags` 和 `npm run test:threads` 验证目录、标签和评论，`npm run test:related` 验证评论和相关推荐，`npm run test:profiles` 验证歌手和用户子页面，`npm run test:online` 与 `npm run test:stations` 验证桌面端播放。网络测试会访问公开来源并更新 docs 内的结果文件。仅在同时具备原版编译产物和 JDK 25 的工作区中运行 `npm run test:legacy`，可用 LM_JAVA 指定 java.exe。运行 `node scripts/source.mjs` 生成配套源码压缩包。打包需要 Windows 自带的 tar.exe。自动测试使用独立临时配置和静音输出。

主题、Folia 源码及模组和 GStreamer 运行库都随工程提供。安装依赖后，开发、调试快照和正式构建会自动编译并缓存 56 种 Folia 动效。可单独运行 `npm run build:folia` 重建，运行 `npm run test:styles` 逐项检查。渲染入口见 [src/folia](src/folia)，上游快照、模组和许可证见 [third-party/folia](third-party/folia)。只有重新同步上游资源时才需要只读的 `LightMusic-Java` Git 仓库和 `node scripts/resources.mjs`。

## 数据与恢复

便携版默认写入程序旁的 `LightMusic Data/`，不可写时使用 `%APPDATA%/LightMusic-Electron/`。开发版默认使用后者。音乐下载默认位于系统下载目录的 LightMusic 子目录。配置及曲库在 `library.json`，最近一次正常写入前的副本在 `library.json.bak`。退出后备份整个数据目录及自行保存的音视频。不要在存放用户数据的目录直接执行构建。

在「设置 → 本地音乐」中选择「导入旧版目录」或「导入 LMD / JSON」，手动选择可信的旧配置或列表备份，查看数量、冲突和缺失文件后再确认。重复操作按列表和曲目出现次数合并。原配置主文件损坏时尝试同名 `.bak`。旧配置中的音频仍引用原路径。导入前的 Electron 数据存入 `library.json.before-import`，「回滚导入」恢复该副本并重启。仅保留最近一次导入前副本。

导入列表 JSON 不会暂停当前播放。导入完整配置会恢复兼容的行为、快捷键、搜索历史、歌词样式、桌面歌词和输出选项。首次安装默认恢复位置并保持暂停，在「设置」里可启用自动续播和固定启动音量。未完成下载保持中断。旧版下载记录只保留文件名、格式和进度。在下载页点「关联下载目录」可按文件名、文件类型和已知大小批量查找缺失文件，仅检查所选目录本层。文件改名后可逐条点「关联下载文件」。重新关联后可离线播放或打开所在位置。移除记录会保留文件。

JSON 导出面向旧版列表，不包含音频、下载文件、主题图片和所有设置。导出的 JSON 包含已收藏的兼容在线实体及 MV。完整备份仍需复制数据目录。若个别文件无法解码，检查文件是否存在、便携包的 `resources/assets/gstreamer/` 是否齐全，及数据目录是否有写入空间。转码 WAV 缓存可能较大，可在完全退出后清理 `media-cache/` 下的生成 WAV 文件。

## 便携版升级

参阅[升级和回滚](docs/updating.md)。随包没有正式更新源或发布公钥。退出程序后，将完整的 `LightMusic Data` 复制到新版本的解压目录后再启动。保留原目录作备份。

## 许可与归属

保留 [AGPL-3.0-only](LICENSE) 和 [上游说明](resources/legal/NOTICE.md)。新工程未包含 Java 运行时。原版 GStreamer 说明中的 Java 绑定由独立的 Windows 解码进程替代，Folia 由 Electron 内置 Chromium 加载。依赖许可见 [JS-NOTICES](resources/legal/JS-NOTICES.txt)，由 scripts/notices.mjs 汇集。Folia、GStreamer、字典、图标、主题和社区模组保留随附许可与归属。二次发布前需逐项核对社区资源、字体、主题图片及编解码组件的再分发条件。源码托管在 [GitHub](https://github.com/AffectionParadise/LightMusic-Next)。提交[问题反馈](https://github.com/AffectionParadise/LightMusic-Next/issues)时，请附应用和系统版本与复现步骤，移除个人路径、签名链接、密钥和音源脚本。
