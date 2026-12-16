# 轻音 LightMusic Next

简体中文 · [English](README.en.md) · [下载最新版](https://github.com/AffectionParadise/LightMusic-Next/releases/latest) · [功能对照表](docs/parity.md) · [反馈问题](https://github.com/AffectionParadise/LightMusic-Next/issues)

轻音是一款桌面音乐播放器。把本地曲库和在线歌单放在一起，边听边看原文、罗马音和翻译。这个版本使用 Electron、React 和 TypeScript 重制 [Java 版轻音](https://github.com/AffectionParadise/LightMusic)，运行时无需安装 Java。

## 下载与启动

| 下载 | 用途 |
| --- | --- |
| [Windows x64 便携版](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-win-x64.zip) · [SHA-256](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-win-x64.zip.sha256) | 解压整个文件夹，启动 `LightMusic.exe` |
| [Windows ARM64](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-win-arm64.zip) | 完整解压后运行 LightMusic.exe |
| [macOS Intel](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-mac-x64.tar.gz) · [Apple Silicon](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-mac-arm64.tar.gz) | 解压得到 LightMusic.app，使用本地签名，未公证 |
| [Linux x64](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-linux-x64.tar.gz) · [ARM64](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-linux-arm64.tar.gz) | 解压后运行 `./LightMusic/lightmusic` |
| [配套源码与资源](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-source.zip) · [SHA-256](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-source.zip.sha256) | 复现构建或修改程序 |

**0.20.0 提供六个原生桌面包**。查看[各平台安装、音频与签名说明](docs/platforms.md)。旧版用户请先[备份曲库](#数据与恢复)，再把安装包解压到新的可写目录。

## 软件截图

![轻音播放《Bad Apple!!》，左侧为专辑封面、频谱和播放控制，右侧同步高亮日文歌词、罗马音和中文翻译](docs/screenshots/bad-apple.png)

[本地曲库](docs/screenshots/library.png) · [音乐馆](docs/screenshots/discover.png) · [桌面歌词](docs/screenshots/desktop.png) · [迷你播放器](docs/screenshots/mini.png) · [下载管理](docs/screenshots/downloads.png)

## 使用指南

| 想做什么 | 从这里开始 |
| --- | --- |
| 导入自己的音乐 | 将文件拖进窗口，或在「本地音乐」添加文件夹。双击歌曲开始播放，点击底栏封面进入播放页。 |
| 找歌与发现歌单 | 在「音乐馆」输入歌名或歌手，切换音源和分类。打开歌单、专辑或歌手主页继续浏览。查看[各音源实测](docs/sources.md)。 |
| 跟着歌词听 | 将同名 LRC 或 TTML 放在音频旁。双击歌词跳转，按 Home 恢复跟随。到「设置 → 歌词」分别打开罗马音和翻译。[歌词格式与设置](docs/lyrics-and-sources.md) |
| 保存歌曲和 MV | 对允许下载的内容选择下载和音质，在「下载管理」查看进度。平台权限、地区与曲目状态会影响结果。 |
| 快速选歌 | 点击底栏四格图标，按 Ctrl+F 在当前集合搜索，方向键选封面，回车播放。 |
| 个性化 | 在「设置」调整主题、背景、字体和频谱。查看[外观说明](docs/appearance.md)与[桌面歌词和迷你窗](docs/widgets.md)。 |
| 升级 | 打开「设置 → 关于 → 检查更新」。在常规设置中可以关闭启动检查或开启自动下载。安装前会询问是否重启。 |

在线播放可能使用第三方解析服务。在「换源与重试」中可以关闭。外部 LX 脚本能访问网络，请只导入可信脚本。详见[网络与数据说明](docs/lyrics-and-sources.md)。

## 常见问题

**为什么搜索到了却播不了？** 搜索、播放和下载使用不同接口。检查来源是否仍提供该曲目、所选音质及所在地区是否允许访问。可改用来源允许的其他音质。测试记录见[播放与下载验证](docs/media-playback-check.md)。

**如何迁移旧版？** Java 用户可在「设置 → 本地音乐」导入可信的旧配置或歌单，先核对导入预览。早期 Electron 便携版用户请退出旧程序，复制整个 `LightMusic Data` 到新程序旁。音乐文件和下载目录需要另外备份。

**更新失败怎么办？** 保留原安装目录，并检查上级目录的写权限和可用空间。参阅[更新、校验与回滚](docs/updating.md)。程序不会安装未经验证的在线更新包。

## 版本记录

[0.20.0 发布说明](docs/release.md) · [迁移进度](docs/progress.md) · [验收记录](docs/verification.md)

<details>
<summary>展开 0.10.0 至 0.18.0 功能记录</summary>

## 0.18.0 从歌曲播放和下载 MV

网易云、酷狗、QQ 音乐与酷我提供关联编号的歌曲，在搜索结果和推荐列表中会显示 **MV**。单击标记即可播放。右键歌曲，或打开曲目更多菜单，选择「播放歌曲 MV」或「下载歌曲 MV」。在视频信息中可查看原站返回的发行日期和播放次数。视频与歌曲分别保留收藏、下载记录和资源编号。没有绑定编号时仍可使用「查找 MV」。

音乐馆聚合查询共用 15 秒，保留已返回的站点。原站可能单独限制视频的播放或下载。运行 `npm run test:linked-video` 验证合成视频的桌面播放与保存，`node tests/linked-video-live.mjs` 和 `node tests/hall-live.mjs` 分别核对四站关联和推荐目录。

[分站数据](docs/sources.md#electron-0180-分站验收) · [Java 功能对照](docs/parity.md#0180-歌曲绑定-mv-与音乐馆聚合) · [实测记录](docs/verification.md)

## 0.17.0 节目分类和跨页重试

在「搜索 → 节目」选择「全部音源」，默认查询网易云、喜马拉雅和猫耳。选猫耳专属分类会从该站第 1 页开始，选「全部分类」恢复聚合。翻页后仍可补查早先失败的站点。多页失败时，每次重试最早缺失的一页。

猫耳按音质偏好读取公开音轨。非加密分段流可以播放和定位，具有下载许可且能拼成单文件的音频可保存。受保护的音轨请在原站收听。`npm run test:me-audio` 使用合成节目验证定位、写盘和离线回放。`node tests/program-live.mjs` 匿名抽查原站，不保存媒体。

[19 站实测](docs/sources.md#electron-0170-分站验收) · [功能对照](docs/parity.md#0170-节目分类和跨页重试) · [版本验收](docs/verification.md)

## 0.16.0 歌曲相关视频和推荐

在网易云或 QQ 音乐的歌曲上打开「更多操作 → 相关视频」。视频卡片可以继续查看相关推荐、收藏、播放和下载。原站的相关列表为空时，应用会查找这首歌明确关联的官方 MV。网易云歌单新增「收藏者」和「相似歌单」。

猫耳的声优和社团分别展示。进入社团可浏览广播剧、声优、职员。喜马拉雅专辑可切换正序与倒序。哔哩哔哩作者的视频可按发布时间、播放量或收藏量查看。部分站点需要验证或限制下载。

[19 站结果](docs/sources.md#electron-0160-分站验收) · [功能对照](docs/parity.md#0160-歌曲相关视频与推荐) · [播放和下载记录](docs/verification.md)。`npm run test:related-ui` 使用固定响应核对桌面流程。`node tests/related-pages-live.mjs` 抽查公开目录。

## 0.15.0 用户资料和作品

在「搜索 → 用户 ID」粘贴用户主页链接，或先选音源再输入编号。支持网易云、QQ 音乐、猫耳、喜马拉雅、哔哩哔哩、5sing、堆糖、豆瓣、好看视频、HiFiTi 和咕咕。链接在本地解析，历史只保存音源和编号。

从网易云用户页打开公开歌单或听歌排行，从哔哩哔哩和猫耳切换到最多播放。5sing 可分别查看原创、翻唱和伴奏。点击返回可继续搜索。各站提供的资料与作品权限不同，QQ 音乐使用搜索卡片，公开列表目前受限。

[用户页截图](docs/screenshots/user-info.png) · [19 站实测](docs/sources.md#electron-0150-分站验收) · [便携包验收](docs/verification.md)。运行 `npm run test:user-ui` 检查固定响应下的窗口交互，运行 `npm run check:users` 检查公开来源。

## 0.14.0 电台、节目和视频

进入「搜索 → 电台 ID」，粘贴网易云电台、喜马拉雅专辑或猫耳广播剧链接，或选好音源后输入编号。QQ 音乐和咪咕电台支持数字编号。豆瓣电影、图书和游戏链接继续进入对应的图集。历史记录只保存来源和编号。

资料和节目列表可分别重试。网易云可从节目进入所属电台和主播，猫耳按正剧、访谈、音乐排序，还能浏览相似广播剧。QQ 音乐电台每次提供一批随机曲目，咪咕按返回的下一页标记续载。电台资料里的总期数可能包含目前没有公开的节目。

[电台窗口](docs/screenshots/radio-info.png) · [19 站逐项实测](docs/sources.md#electron-0140-分站验收) · [便携版下载与回放](docs/verification.md)。运行 `npm run test:radio-ui` 验证电台窗口，`npm run check:radios` 检查五站公开目录。酷狗更新了歌手 MV 媒体主机识别，支持新的双段 MP4 文件名。

## 0.13.0 歌手与作品

打开「推荐」里的歌手，或在「搜索 → 歌手 ID」粘贴网易云、酷狗、QQ 音乐、酷我、千千音乐、猫耳的歌手链接。咪咕和汽水可输入数字编号，豆瓣影人链接进入影人页。历史只保留来源和编号。

可以收藏歌手、展开简介、切换当前来源支持的作品分类，或从相似歌手继续浏览。猫耳先列出参演的广播剧，再打开分集。资料和作品独立加载，某一项失败时可以单独重试。各站提供的数量、简介和可播放曲目会有差异。

[歌手页截图](docs/screenshots/artist-info.png) · [19 个来源实测](docs/sources.md#electron-0130-分站验收) · [验收与限制](docs/verification.md)。运行 `npm run test:artist-ui` 检查本地窗口，运行 `npm run check:artists` 刷新八站公开歌手样本。

## 0.12.0 专辑与在线搜索

在「搜索」选择「专辑 ID」，输入编号或粘贴完整专辑链接。网易云、酷狗、QQ 音乐、酷我、咪咕、千千音乐和李志站可从常用链接识别来源，汽水使用数字 ID。堆糖链接进入图集。应用只记录来源和编号，会去掉分享参数。打开专辑后可以收藏、查看发行资料、跳到支持的歌手页，滚动到底部可继续加载歌曲。

[专辑窗口](docs/screenshots/album-info.png) · [分站实测和限制](docs/sources.md#electron-0120-分站验收) · [验证步骤](docs/verification.md)。下载需要来源为对应媒体提供权限。程序不会将试听片段、登录页面或不完整的响应保存为完整歌曲。

## 0.11.0 歌单与在线播放

在「搜索」选择「歌单 ID」，输入所选平台的 ID，也可以粘贴网易云、QQ 音乐、酷狗、酷我、哔哩哔哩、咪咕、5sing 等站点的完整歌单链接。程序只保留音源与 ID，不访问粘贴的任意网址。汽水请使用数字 ID。通过推荐、收藏或搜索进入歌单后，可展开简介、收藏、查看支持的创建者和滚动加载后续曲目。资料与曲目可以分别重试。

![歌单资料与收藏，使用窗口测试数据](docs/screenshots/playlist-info.png)

千千音乐已支持搜索、歌词、公开歌曲与点播 MV。酷我和 QQ 音乐按权限筛选待播列表。查看[逐站实测](docs/sources.md#electron-0110-分站验收)了解受限入口和下载条件。

## 0.10.0 播放与歌词

- 「换源与重试」中的第三方解析默认开启，可在设置中关闭。网易云、酷狗、QQ 音乐和酷我可能向第三方发送曲目 ID 或哈希值及音质。查看 [musicdl 备用接口与换源验证](docs/musicdl.md)和[各来源实播与下载验证](docs/media-playback-check.md)。
- 在「设置 → 播放 → LX 音源」选择本地文件或粘贴 HTTPS 直链，导入可信的 UTF-8 `.js` 脚本，支持批量添加、切换、停用与单独移除。切换后当前在线播放将按原进度重新取流。脚本会在导入时运行，播放时可通过 HTTP 或 HTTPS 将匹配的在线歌曲信息发送至公网域名或 IPv4 地址。使用前请阅读[兼容范围与隐私说明](docs/lyrics-and-sources.md)。
- 歌曲列表、队列和音频信息沿用 Java 版的五档音质图标。悬停可查看音源标注、实际播放或本地文件信息。未知音质显示为「音质 –」。
- 预置 HarmonyOS Sans、MiSans、思源黑体和缝合像素，界面与歌词字体可以分别选择。详见[字体来源与许可](resources/fonts/README.md)。
- 点击底栏播放队列旁的四格图标打开「[选歌](docs/screenshots/cover-browser.png)」。可切换播放队列、本地音乐、收藏和自建歌单。按 Ctrl+F 搜索歌名、歌手或专辑，回车播放第一项，方向键可在封面间移动。搜索保留原有播放顺序。点击搜索框旁的「定位当前歌曲」，可以让封面墙回到正在播放的那一项。当前歌单里没有这首歌时会切回播放队列。右键点击大封面或缩略图，可在[歌曲菜单](docs/screenshots/cover-menu.png)里收藏、加入歌单或安排下一首。按 Esc 先清空搜索，再返回播放页。
- 播放在线歌曲时，点击底栏的[音质图标](docs/screenshots/quick-quality.png)可直接切换当前录音的音质。菜单只显示本次实测可用的档位，单曲选择不修改设置里的默认音质。
- 滚动歌词在前奏和有明确时间边界的间奏显示[等待呼吸点](docs/screenshots/interlude.png)，暂停和拖动进度时跟随播放时钟。
- 「设置 → [关于](docs/screenshots/about.png)」展示应用版本、使用指南、项目源码、Java 原版、更新状态、许可和反馈入口。

</details>

## 在线音乐

- 在搜索结果上右键或打开推荐条目的「更多操作」，可查看支持该功能的来源提供的相关推荐。哔哩哔哩歌曲可从作者署名进入音频和视频，视频菜单还可打开「视频分集」。分集按来源许可播放和下载。
- 汽水与咕咕的检索结果支持翻页。QQ、哔哩哔哩与汽水若有同一品质的多个媒体地址，主地址遇到临时网络故障时会尝试备用地址。

- 「推荐」支持按来源切换分类。喜马拉雅加载分区和榜单，5sing 可选原唱、翻唱与伴奏，堆糖图册支持翻页、左右键切换和缩放。手动刷新会重新请求当前页。
- 哔哩哔哩的「榜单节选」表示只拿到了对应歌单在榜单里展示的曲目。咪咕新碟可能只列出歌手作品中能核对专辑编号的部分。
- 播放和下载分别选择普通、高、超高、无损、Hi-Res、至臻全景声或至臻母带。播放还可单独勾选优先无损。实际可用的档位取决于来源和曲目。

- 在「搜索」或「推荐」中选择「全部音源」。部分站点失败时，用「单独重试」补回对应结果。现有结果、聚合选择和历史保留。
- 打开「推荐」里的热门歌手、新歌、新碟或新 MV。支持分类的站点可按地区等条件筛选。筛选时只向支持当前分类的来源查询。歌单和榜单可按原始顺序翻页。
- 「联想结果」来自站点搜索建议。「目录匹配」表示在公开目录中找到了部分曲目或资源。咪咕可直接从热门歌手进入作品。论坛曲目按页面注明的播放器解析，实际来源会显示在播放信息和下载任务中。
- 打开曲目的「更多操作」可查看评论或下载。试听、付费、明确限制及无许可的资源可能无法完整播放或下载。19 个来源的[实测情况](docs/sources.md#electron-0140-分站验收)和[测试记录](docs/verification.md)按入口分别列出。

## 播放控制与歌词

解压整个 `dist/LightMusic-Electron-win-x64.zip` 到可写目录，打开 `LightMusic.exe`。保留同级资源、运行库和 `portable.flag`。本地构建的程序没有数字签名。不要将压缩包覆盖解压到 Java 版安装目录。

首次启动可从空曲库打开「首次使用指南」。从「本地音乐」添加歌曲、文件夹，或将文件拖入窗口。单击行选择，双击播放。点击左下角的封面进入播放页。[迷你窗](docs/widgets.md#迷你播放器)可选队列项，点击音量图标显示滑块。拖到工作区边缘可停靠，右键或点击「更多操作」可调整停靠方向、贴边收起、播放模式、速度、置顶和歌词。迷你窗记住宽度及沿边位置。

右键歌曲可按曲名、歌手查找 MV，再按视频来源筛选。网易云歌曲可打开「查看曲谱」，按调式、难度或版本筛选。来源提供预览图时可缩放和翻页。预览只有来源公开的页面。设置中可单独启用快进快退和曲谱按钮。

在设置、音效、频谱等面板点击 ⓘ 可展开当前选项的说明，也可以聚焦后按 Enter 或空格。

播放页优先读取音频旁同名的 LML、LRC，再尝试 TTML、YRC、QRC、KRC、LRCX、MRC、LYS、ELRC、KSC、TRC、SRT、VTT、WEBVTT、SBV、SMI、SAMI、ASS、SSA、DFXP、XML、JSON、TXT，最后回退到内嵌歌词。也可以在歌词右键菜单或暂无歌词时选择「打开歌词文件」，为本次播放临时加载。各格式的支持范围见[歌词文件说明](docs/lyrics-and-sources.md)。在「歌词选项」或「设置 → 歌词」中，翻译、罗马音、繁体歌词可独立开关。繁体直接替换主歌词，译文保持原样。桌面歌词选「双语」可同时显示罗马音和译文。有逐字时间轴时按原始时间高亮，只有行时间时按字宽模拟。关闭「普通歌词模拟逐字」仍会保留真实逐字高亮。在「设置」的下载选项中可选择保留逐字时间轴（LML）或只保存行时间（LRC）。

长按或拖动歌词不会选中文字。滚轮、上下拖动或 Page Up / Page Down 可浏览歌词，Home 恢复跟随。双击歌词、按 Enter 或点击时间戳可定位。右键打开歌词菜单，支持复制、查看歌词文件、微调时间偏移，以及从支持的在线音源下载歌词。也可单击一行后按 Ctrl+C 复制。没有时间轴的歌词仅供手动阅读。

在底栏或播放页展开「歌词选项」，选择「歌词样式」或切换桌面歌词。迷你模式的「歌词」标签提供相同入口。选用 Folia 动效时，画面铺满播放窗口。[底栏](docs/screenshots/folia-controls.png)缩为一行，播放模式、倍速、音效和收藏收进歌名旁的「更多操作」，悬停音量图标可调节音量。样式窗口可搜索双语名称和 ID，用星标收藏，最近使用保留四项。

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
- 汽水音乐按站点给出的播放和下载权限分别选择音质。标明需授权的条目可打开原站。李志站本次歌曲和视频实播通过，下载入口禁用。各站最新样本见[音源对照](docs/sources.md)。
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

联网检查使用 `npm run test:providers` 验证搜索，`npm run test:categories`、`npm run test:catalog`、`npm run test:tags` 和 `npm run test:threads` 验证目录、标签和评论，`npm run test:related` 验证评论和相关推荐，`npm run test:profiles` 验证歌手和用户子页面，`npm run test:online` 与 `npm run test:stations` 验证桌面端播放。网络测试会访问公开来源并更新 docs 内的结果文件。仅在同时具备原版编译产物和 JDK 25 的工作区中运行 `npm run test:legacy`，可用 LM_JAVA 指定 java.exe。运行 `node scripts/source.mjs` 生成配套源码压缩包。`npm run dist:win` 成功后会核对并清理旧版本。可运行 `npm run clean:preview` 查看候选范围，详情见[打包与清理](docs/platforms.md)。打包需要 Windows 自带的 tar.exe。自动测试使用独立临时配置和静音输出。

主题、Folia 源码及模组和 GStreamer 运行库都随工程提供。安装依赖后，开发、调试快照和正式构建会自动编译并缓存 56 种 Folia 动效。可单独运行 `npm run build:folia` 重建，运行 `npm run test:styles` 逐项检查。渲染入口见 [src/folia](src/folia)，上游快照、模组和许可证见 [third-party/folia](third-party/folia)。只有重新同步上游资源时才需要只读的 `LightMusic-Java` Git 仓库和 `node scripts/resources.mjs`。

## 数据与恢复

便携版默认写入程序旁的 `LightMusic Data/`，不可写时使用 `%APPDATA%/LightMusic-Electron/`。开发版默认使用后者。音乐下载默认位于系统下载目录的 LightMusic 子目录。配置及曲库在 `library.json`，最近一次正常写入前的副本在 `library.json.bak`。退出后备份整个数据目录及自行保存的音视频。不要在存放用户数据的目录直接执行构建。

在「设置 → 本地音乐」中选择「导入旧版目录」或「导入 LMD / JSON」，手动选择可信的旧配置或列表备份，查看数量、冲突和缺失文件后再确认。重复操作按列表和曲目出现次数合并。原配置主文件损坏时尝试同名 `.bak`。旧配置中的音频仍引用原路径。导入前的 Electron 数据存入 `library.json.before-import`，「回滚导入」恢复该副本并重启。仅保留最近一次导入前副本。

导入列表 JSON 不会暂停当前播放。导入完整配置会恢复兼容的行为、快捷键、搜索历史、歌词样式、桌面歌词和输出选项。首次安装默认恢复位置并保持暂停，在「设置」里可启用自动续播和固定启动音量。未完成下载保持中断。旧版下载记录只保留文件名、格式和进度。在下载页点「关联下载目录」可按文件名、文件类型和已知大小批量查找缺失文件，仅检查所选目录本层。文件改名后可逐条点「关联下载文件」。重新关联后可离线播放或打开所在位置。移除记录会保留文件。

JSON 导出面向旧版列表，不包含音频、下载文件、主题图片和所有设置。导出的 JSON 包含已收藏的兼容在线实体及 MV。完整备份仍需复制数据目录。若个别文件无法解码，检查文件是否存在、便携包的 `resources/assets/gstreamer/` 是否齐全，及数据目录是否有写入空间。转码 WAV 缓存可能较大，可在完全退出后清理 `media-cache/` 下的生成 WAV 文件。

## 便携版升级

参阅[升级和回滚](docs/updating.md)。0.19.1 起内置 Ed25519 更新公钥。早期版本需手动升级。退出程序后，将完整的 `LightMusic Data` 复制到新版本的解压目录后再启动。保留原目录作备份。

## 许可与归属

保留 [AGPL-3.0-only](LICENSE) 和 [上游说明](resources/legal/NOTICE.md)。新工程未包含 Java 运行时。原版 GStreamer 说明中的 Java 绑定由独立的 Windows 解码进程替代，Folia 由 Electron 内置 Chromium 加载。依赖许可见 [JS-NOTICES](resources/legal/JS-NOTICES.txt)，由 scripts/notices.mjs 汇集。Folia、GStreamer、字典、图标、主题和社区模组保留随附许可与归属。二次发布前需逐项核对社区资源、字体、主题图片及编解码组件的再分发条件。源码托管在 [GitHub](https://github.com/AffectionParadise/LightMusic-Next)。提交[问题反馈](https://github.com/AffectionParadise/LightMusic-Next/issues)时，请附应用和系统版本与复现步骤，移除个人路径、签名链接、密钥和音源脚本。
