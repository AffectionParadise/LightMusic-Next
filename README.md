<p align="center">
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases/latest"><img src="docs/assets/lightmusic.svg" width="100%" alt="LightMusic-Next · 轻音桌面播放器，支持 Windows、macOS 和 Linux" /></a>
</p>

<h1 align="center">LightMusic-Next</h1>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<p align="center">把本地唱片和在线歌曲放进同一个队列。跟着逐字歌词唱，回看这一年听过的歌。</p>

<p align="center">
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/AffectionParadise/LightMusic-Next?logo=github&amp;label=release&amp;color=167e78" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases"><img alt="Total downloads" src="https://img.shields.io/github/downloads/AffectionParadise/LightMusic-Next/total?label=downloads&amp;color=3975ba" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next/actions/workflows/verify-updates.yml"><img alt="Desktop update verification" src="https://img.shields.io/github/actions/workflow/status/AffectionParadise/LightMusic-Next/verify-updates.yml?branch=main&amp;logo=githubactions&amp;logoColor=white&amp;label=updates" /></a>
  <a href="LICENSE"><img alt="AGPL-3.0-only" src="https://img.shields.io/badge/license-AGPL--3.0--only-7052a5" /></a>
  <br />
  <a href="docs/architecture/platforms.md"><img alt="Windows, macOS and Linux" src="https://img.shields.io/badge/desktop-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-456079" /></a>
  <a href="package.json"><img alt="Electron and TypeScript" src="https://img.shields.io/badge/Electron-TypeScript-2876a3?logo=electron&amp;logoColor=white" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/AffectionParadise/LightMusic-Next?color=b37423" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next/issues"><img alt="Open issues" src="https://img.shields.io/github/issues/AffectionParadise/LightMusic-Next?label=issues&amp;color=865695" /></a>
</p>

<p align="center">
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases/latest"><strong>下载轻音</strong></a>　·　
  <a href="#软件截图">界面预览</a>　·　
  <a href="#使用指南">使用指南</a>　·　
  <a href="docs/guides/annual.md">听歌报告</a>　·　
  <a href="docs/README.md">文档中心</a>
</p>

轻音是一款桌面音乐播放器。LightMusic-Next 使用 Electron、React 和 TypeScript 重制了 [Java 版轻音](https://github.com/AffectionParadise/LightMusic)。发行包已包含运行环境，安装或解压后即可启动 **LightMusic**。

| 现在想做什么 | 从这里开始 |
| --- | --- |
| 听第一首歌 | [选择安装包](#下载与启动) · [导入本地音乐](#导入本地音乐) · [搜索歌单](#搜索与收藏在线歌单) |
| 调成习惯的样子 | [主题与配色](#主题与配色) · [设置速查](#设置速查) · [默认快捷键](#默认快捷键) |
| 升级或排查问题 | [资料迁移](#数据备份与更新) · [常见问题](#常见问题) · [反馈](#问题反馈与贡献) |
| 参与开发 | [源码运行与打包](#源码运行与打包) · [项目结构](#项目结构) · [Git 提交说明格式](docs/commit-messages.md) · [AI 协作指南](AGENTS.md) |

## 下载与启动

1. 打开 [GitHub Releases](https://github.com/AffectionParadise/LightMusic-Next/releases/latest)，展开 **Assets**，根据系统和处理器选择安装包。初次安装可按下表查看文件名末尾。
2. 将同名 `.sha256` 与发行包放在一起，[核对摘要](docs/architecture/platforms.md#复核发行版)。升级前先[备份资料](docs/guides/backup.md)。
3. 打开安装包，选择仅为自己安装或为所有用户安装。后者需要管理员授权。旧的 macOS 和 Linux 压缩包需手动迁移一次。启动播放器，第一次使用可先拖入一首本地歌曲，确认声音、封面和歌词，再配置在线来源。

| 系统 | x64 | ARM64 | 启动方法 |
| --- | --- | --- | --- |
| Windows | `win-x64.exe` | `win-arm64.exe` | 在向导中选择安装范围和目录。旧便携版首次迁移请先[备份资料](docs/guides/backup.md) |
| macOS | `mac-x64.pkg` | `mac-arm64.pkg` | 打开 PKG 选择安装目标。Intel 选 x64，Apple Silicon 选 ARM64 |
| Linux | `linux-x64.run` | `linux-arm64.run` | 在终端运行 `sh LightMusic-Next-linux-x64.run`，ARM64 请换用对应文件名 |

Windows 构建未做 Authenticode 签名，macOS 使用本地签名且未公证。Windows ARM64 的部分音频功能依赖 x64 兼容能力。Linux 桌面环境会影响托盘、置顶和鼠标穿透。[平台差异](docs/architecture/platforms.md) · [中文发行说明](docs/release.md) · [早期版本记录](docs/planning/release-history.md)

## 软件截图

![播放页左侧显示封面与播放控制，右侧同时显示日文歌词、罗马音和中文翻译](docs/screenshots/bad-apple.png)

<table>
  <tr>
    <td width="50%"><a href="docs/screenshots/library.png"><img alt="本地音乐与歌单" src="docs/screenshots/library.png" /></a></td>
    <td width="50%"><a href="docs/screenshots/annual.png"><img alt="听歌报告的演示统计与榜单" src="docs/screenshots/annual.png" /></a></td>
  </tr>
  <tr>
    <td><strong>整理曲库</strong><br/>导入文件、编辑标签，给喜欢的歌曲建一张歌单。</td>
    <td><strong>听歌报告</strong><br/>翻阅听歌日历，重播常听单曲，制作专属海报。</td>
  </tr>
</table>

[搜索](docs/screenshots/search-sources.png) · [推荐筛选](docs/screenshots/recommend-sources.png) · [桌面歌词](docs/screenshots/desktop-follow.png) · [迷你播放器](docs/screenshots/mini-tools.png) · [下载管理](docs/screenshots/download-center.png)

截图来自不同版本与主题，听歌报告使用模拟数据。在线内容和可用音质由提供方决定。

## 软件特性

| 场景 | 可以做什么 |
| --- | --- |
| 本地曲库 | 扫描目录、整理标签和封面、检查失效路径、重新关联外接盘文件、创建混合歌单 |
| 在线发现 | 在 19 个内置来源的可用分类中搜索，按来源浏览榜单、歌单、专辑、歌手、电台、节目、MV 和用户 |
| 播放与练习 | 查看队列、无缝衔接、交叉淡化或[智能混音](docs/guides/automix.md)（[本地模型与 GPU 加速](docs/guides/automix.md#gpu-加速和适配器) · [技术实现与对照](docs/architecture/automix.md)）、独立变速和变调、调节均衡器、按歌词或 A–B 区间循环 |
| 歌词与字幕 | 逐字扫色、发光与上浮，弹簧滚动，对唱与和声，翻译、罗马音、日语假名、双轨字幕及时间校准 · [与 Apple Music 歌词列表的设计对照](docs/reports/apple-music-lyrics-review.md) |
| 画面 | 普通歌词与 57 种 Folia 动效、19 套内置主题、分场景背景、八种频谱及系统和外部字体 |
| 下载与离线 | 分别设置播放和下载质量，保存歌曲、歌词及 MV，筛选任务、重试、关联已有文件和本地回放 |
| 其他播放方式 | 桌面歌词、迷你窗口、[Windows 任务栏播放控制](docs/guides/desktop.md#windows-任务栏播放控制)、系统托盘、公开播客、[家庭媒体库](docs/architecture/account-media.md)和系统媒体控制 |
| 听歌报告 | 按日、周、月、季度、年或自选范围在本机查看趋势与曲目足迹，按听歌时长查看曲目和歌手前十 |

## 使用指南

### 听歌报告

打开 **我的音乐 → 听歌报告**，按日、周、月、季度、年或自定义日期查看，也可汇总全部记录。点击[日期选择器](docs/screenshots/listening-dates.png)可跨月选择起止日期。点 **沉浸回顾**，从一张唱片出发，看看哪一天听得最久，哪个时段最常有音乐相伴。回到报告还能点选趋势图，重播对应时段最常听的歌，或用 **播放榜单** 建立新队列。

入口默认显示，可在 **设置 → 外观 → 侧栏与快捷入口** 中关闭「听歌报告」。隐藏入口会保留统计和历史记录。

在 [曲目足迹](docs/screenshots/listening-patterns.png) 查看首次记录和跨日听过的歌曲。**制作海报** 提供五款封面，默认的「落日星环」用光点标出收听高峰。预览时可隐藏曲名与歌手，再保存为 1200 × 1600 的 PNG。[回顾预览](docs/screenshots/annual-story.png) · [海报示例](docs/screenshots/annual-poster.png)

> [!NOTE]
> 在[播放历史](docs/guides/history.md)按日期或连续收听片段回看时间轴。为一首歌或一组播放生成报告，也可以从日历和榜单返回明细。暂停记录或把最近播放上限设为 0 会保留已有统计。[统计说明与海报示例](docs/guides/annual.md)

用[听歌天数和星期时段](docs/guides/annual.md#找回常听的歌)找回常听的歌，按[相同进度比较两期](docs/guides/annual.md#比较收听变化)，在[曲库分布](docs/guides/annual.md#查看曲库分布)查看曲风、年代和收藏占比。展开[播放明细统计](docs/guides/annual.md#查看播放明细统计)了解收听片段、短听和同曲再次开播。[统计口径与设计](docs/planning/listening-insights.md) · [离线交互样例](docs/planning/listening-insights.html)

### 导入本地音乐

在空的[本地音乐](docs/screenshots/guide-start.png)中选一首歌，点击高亮行的播放按钮，再点底栏封面看歌词或收藏歌曲。没有本地文件时可在线搜索。随时从 **主菜单 → [首次使用指南](docs/guides/widgets.md#首次使用指南)** 继续。

在 **本地音乐** 添加多个文件或文件夹，也可以拖入窗口。默认只扫描所选目录这一层。音乐按歌手分在多级目录时，先在 **设置 → 本地曲库 → 目录与扫描** 开启子目录扫描。最短时长设为 0 可保留短音频。

双击曲目播放，点击底栏封面进入播放页。按住 `Ctrl` 逐项选择，`Shift` 选择连续区间。右键可加入歌单、放入队列或编辑标签。**从列表移除**只改变列表，**移到回收站**涉及磁盘文件，请在确认窗口核对路径。[曲库管理与修复路径](docs/guides/library.md)

在 **[我的收藏](docs/guides/library.md#我的收藏)** 按 Ctrl+F 跨分类查找歌曲、MV 和歌单。选择多首可加入自建歌单，误取消时可从提示中撤销。

### 搜索与收藏在线歌单

在侧栏点 **登录音源**。网易云音乐、QQ 音乐、酷狗音乐、汽水音乐、哔哩哔哩和喜马拉雅可用对应手机 App 扫码。咪咕音乐、猫耳、5sing、李志、千千音乐、豆瓣、堆糖、酷我、好看视频和咕咕音乐可选 **在官网登录**。酷我可查看公开歌单和喜欢的歌曲。好看视频与咕咕音乐的个人栏目仍待真人验证。发姐和 HiFiTi 有试验性官网登录入口，HiFiTi 维护时无法核验。音悦台可查[官网频道悦单、艺人作品与关键词目录匹配、本地收藏推荐](docs/reports/yinyuetai.md)，账号仍用独立官网会话。[三站实测与限制](docs/reports/community-accounts.md) · [此前六站接入记录](docs/reports/website-sessions.md) · QQ 音乐和喜马拉雅扫码失败时可取消后改用官网，网易云提示额外验证时也可转到官网。[官网账号、个人栏目与验证范围](docs/reports/website-accounts.md) · [喜马拉雅账号与新增推荐](docs/reports/upstream-recommendations.md) · [个人栏目与实测范围](docs/reports/account-api-audit.md) · [登录、恢复与退出](docs/reports/source-account-verification.md#从哪里进入)

- 在「推荐」选择**酷狗**，可直接切换到「推荐榜单」「免费听书」或「曲谱目录」。点击歌名旁的曲谱按钮，可查看公开片段、切换本地数字简谱或查看尤克里里指法。在「榜单」中打开腾讯音乐榜可切换由你榜和浪潮榜。打开歌曲的关联版本可查看音乐指数和上榜记录。[曲谱阅读器与榜单实测](docs/reports/kugou-reader.md) · [完整播放和下载实测](docs/reports/kugou-full-verification.md)

- **哔哩哔哩**支持直接输入 `au13598`、`av170001`、BV 号或带分 P 的视频链接。从「榜单」选择哔哩哔哩，可按期浏览音乐热榜和原创榜。[恢复旧歌单、查看投稿和核对画质](docs/guides/library.md#哔哩哔哩音乐和视频) · [接入与复测](docs/reports/bilibili-api-audit.md#接入与复测)

- **搜索**用来找已知内容。先选分类再选音源。网易云的歌曲和节目分开检索。搜索歌词时可查看命中片段和高亮词。点击歌手、专辑或主播继续浏览。可在「设置 → 外观 → 窗口与列表」开关歌曲播放量。[搜索评估与整改建议](docs/planning/search-redesign.md)
- 选择**汽水音乐**，在空搜索框下查看热门搜索，输入文字后查看联想词。若未显示，检查「设置 → 搜索与推荐」中的搜索建议和热搜开关。
- **推荐**用来逛榜单和分类。打开榜单即可查看来源、ID、封面和简介等可用资料。资料可以单独刷新，曲目列表会保留。右上角切换音源，展开筛选后选择标签。列表接近底部时继续加载，部分栏目只有一批。
- 已有公开歌单链接时，直接粘贴到搜索框，核对音源后按回车。只有编号时，在 **更多 → 按 ID 打开 → 歌单 ID** 选择音源并输入编号。也可从用户主页进入公开歌单。打开详情后可收藏歌单，或把其中选中的歌加入自己的歌单。按 `Alt+←` 返回。

[按资源类型查入口](docs/guides/library.md#在线资源速查) · [全部音源相关度排序方案](docs/planning/search-relevance.md) · [搜索界面与宽窄屏布局](docs/planning/search-ui.md) · [九个入口复测](docs/reports/search-recovery.md) · [搜索重构实测](docs/reports/search-refactor.md) · [早期搜索实测](docs/reports/search-check.md) · [推荐标签实测](docs/reports/recommendation-check.md) · [网易云接口排查](docs/reports/netease-api-audit.md) · [网易云接入实测](docs/reports/netease-api-verification.md) · [千千音乐接口排查](docs/reports/qi-api-audit.md) · [QQ 音乐接口排查](docs/reports/qq-api-audit.md) · [咪咕音乐接口排查](docs/reports/migu-api-audit.md) · [咪咕搜索与播放下载复测](docs/reports/migu-api-verification.md) · [酷我接口排查](docs/reports/kuwo-api-audit.md)

在「推荐」选择「喜马拉雅」，可在顶部分栏浏览分类专辑、主播榜和最近更新，部分无公开 RSS 的免费声音可通过官方播放器收听。FM 电台提供三天节目单，支持回听已播节目、录制直播和断网重连。公开播客、播放器目录和直播的可用范围见[喜马拉雅使用说明](docs/reports/ximalaya-integration.md)。

### 播放、歌词与下载

从底栏打开 **音效 → ViPER 风格**，可分别调节十段均衡、卷积、房间反射、设备校正和动态压缩。也可以[按耳机或音箱自动切换配置，导出 V4A 预设](docs/guides/playback.md#设备切换与-v4a-导出)。[查看原版功能对照和九条音频路径的实测结果](docs/reports/viper-parity.md) · [原版驱动输出与校准结果](docs/reports/viper-driver.md) · [虚拟耳机、混响、电子管与延迟实测](docs/reports/viper-focus.md) · [双耳相位、真峰值与中断恢复](docs/reports/viper-space.md) · [PCM 启动、快速切换与叠加波形](docs/reports/viper-stack.md)

#### 控制播放

在普通播放页的 **更多操作 → 沉浸式封面** 开启大图布局。宽窗口并排展示封面和歌词，窄窗口可从左上角切换。[使用与还原](docs/guides/playback.md#沉浸式封面)

点击底栏队列查看下一首。点击四格按钮按封面选歌，`Ctrl+F` 查找当前集合。悬停进度条预览时间和歌词，拖动后松开定位，`Esc` 放弃本次拖动。聚焦进度条后按 `Shift + ← / →` 跳转[副歌、高潮和开唱标记](docs/guides/playback.md#进度条上的歌曲片段)。在「外观 → 进度条标记」可选择是否显示副歌，以及是否结合歌词与音频自动识别。本地歌曲和已有完整缓存的歌曲可在暂停时提前分析。在音效面板可选 24 组均衡器曲线或 18 组[推荐音效](docs/guides/widgets.md#推荐音效与声学适配)，也能单独调音、适配耳机和音箱或创建个人耳纹。还可以用 [ViPER 风格](docs/guides/playback.md#viper-风格)调节低频、清晰度、动态和耳机声场，或导入 WAV / IRS 脉冲响应和[早期 V4A 预设](docs/guides/playback.md#导入-v4a-预设)。[DDC 耳机校正](docs/guides/playback.md#ddc-耳机校正)可按需获取原版设备库，也可导入个人 VDC。从 **更多操作 → 定时停止** 可按时间或曲数暂停。[定时、精确定位和封面查看](docs/guides/playback.md#定时停止与精确输入)

练歌时从 **更多操作 → 播放工具** 设 A、B 点，先降速再跟唱。

#### 添加歌词和注音

把 `雨季.ttml`、`雨季.amll.json`、`雨季.lrcn`、`雨季.lrc2`、[`雨季.elyr`](docs/reports/rhythmica-projects.md)、`雨季.sxf` 或 `雨季.lrc` 放在 `雨季.flac` 旁。也可在播放页选择「打开歌词文件」，从[歌声工程、乐谱和歌本](docs/reports/lyric-import-verification.md)及 [PK2 和 RLF 工程](docs/reports/lyric-projects.md)读取唱词。支持 [AMLL 和 Lyricify 歌词](docs/guides/lyrics-and-sources.md#amll-与-lyricify)。读取时先比较时间轴精度，同等精度优先同名文件。可用 `雨季.trans.lrc`、`雨季.roma.lrc` 和 `雨季.kana.lrc` 分别补充翻译、罗马音和假名。日语优先使用 QRC 或 TTML 中的注音信息。[完整选词顺序](docs/guides/lyrics-and-sources.md#本地歌曲怎么选歌词) · [歌词与字幕格式](docs/guides/lyrics-subtitle-formats.md)

#### 定位与跟唱

普通歌词支持滚轮、拖动和 `Page Up` / `Page Down`。双击歌词或点时间戳跳转，按 `Home` 恢复跟随。默认停止浏览 5 秒后恢复。在 **歌词选项 → 歌词样式** 中点击「普通」旁的调节图标，可选经典或舒展，调整[排版、换行、逐字长音、对唱和恢复跟随时间](docs/guides/lyrics-and-sources.md#在普通播放页跟唱和阅读)。歌词与人声整体错开时，在歌词菜单调整偏移。逐字、翻译、罗马音和假名分别控制。

#### 切换样式和窗口

在 **歌词选项 → 歌词样式** 选择普通歌词或全幅 Folia。打开「切歌时随机切换 Folia 样式」可让每首歌换一种效果。播放时从右下角「播放选项」调整样式、背景或自动隐藏播放栏。点击样式旁的调节图标可[预览并单独保存参数](third-party/folia/README.md#按效果调节)。动效随应用提供，由内置 Chromium 渲染。可试试随节奏扩散的 52Hz、逐字锻打的 IronTime 和像素风「调谐」。桌面歌词可选单行、双语或跟唱。锁定后从托盘或歌词选项解锁。[样式清单与作者](third-party/folia/README.md#歌词样式一览) · [桌面歌词与迷你播放器](docs/guides/widgets.md#桌面歌词)

打开 **主菜单 → [音乐岛](docs/guides/widgets.md#音乐岛)**，在其他窗口上方看歌词、切歌。点歌词展开横卡或竖卡，点「专注模式」让当前句铺满屏幕。按 `Esc` 逐层返回。拖动封面或歌词摆放播放条，拖动卡片顶部可单独摆放。下次手动打开时恢复位置。找不到时，点 **主菜单 → 找回音乐岛**。

在 Windows 上，点卡片顶部的 **LightMusic → Windows · 自动跟随**，可显示网易云音乐、QQ 音乐等播放器通过系统媒体会话公开的歌曲、封面和进度，也可以固定一个播放器。同步歌词优先匹配本地曲库，按需开启[联网匹配歌词](docs/guides/widgets.md#跟随-windows-播放器)。

#### 查看评论、MV 和下载

右键歌单或专辑，选择 **下载全部**，可放在下载目录或同名子文件夹。预览中可核对曲目、保存位置与跳过数量。[批量下载说明](docs/guides/playback.md#下载整个目录)

点当前歌曲或曲目行的 **更多操作**，按来源选择评论、下载或关联 MV。也可单击歌名旁的 **MV** 按钮播放，右键打开播放和下载菜单。播放与下载各有音质和画质偏好。下载管理可按状态、歌手、专辑或文件名筛选，按批次暂停、继续、定时排队或升级音质。可选[把歌词嵌入音频](docs/architecture/account-media.md)，还可独立修复标签、封面和歌词，校验文件并导出记录。双击已关联的音视频记录从磁盘播放。移除下载记录时默认保留文件，核对路径后也可选择**同时将文件移到回收站**。[下载管理与换源](docs/guides/playback.md#下载管理) · [三平台下载与断点实测](docs/reports/download-center-live.md) · [分来源播放和下载实测](docs/reports/resolver-parity.md) · [双无损偏好下的下载音质](docs/reports/download-parity.md)

### 主题与配色

点击标题栏调色板，单击主题立即切换并保存，双击还会关闭窗口。选择「复制并编辑」可预览副本并用 HEX、RGB 或 HSV 调色，点击「保存并应用」后启用副本。设置里可选明暗模式、封面取色、底栏遮罩和可读性保护。可导入或导出 `.lmt`，迁移 Java 自定义主题时保留原始主题目录与图片。界面和歌词字体可分别选择，系统字体库支持刷新和搜索。[字体与配色](docs/guides/appearance.md)

### 背景效果

打开 **设置 → 主题与配色 → 背景**，也可以直接点 **歌词选项 → 背景**。先选主界面、普通播放页、Folia、对话框或迷你窗口，再选素材与预设。例如以当前封面为素材，选「流光」，保持颗粒为零，调整流动速度。对话框与迷你窗口使用静态画面。系统材质生效时主窗口会隐藏应用背景，关闭材质即可恢复。[预设与频谱](docs/guides/appearance.md#换一种背景)

### 设置速查

按 `Ctrl+F` 搜索设置，用方向键选中结果，按 `Enter` 定位。点选项旁的 ⓘ 查看说明。下表按界面、音乐、应用和高级四组排列。[默认值、范围和生效时机](docs/guides/settings.md)

| 设置页 | 常用选项 |
| --- | --- |
| 外观 | 字体、侧栏、封面选歌、歌曲信息卡、[底栏工具排序与显隐](docs/guides/settings.md#自定义播放底栏) |
| 歌词 | [歌词匹配、过滤与毫秒校准](docs/guides/settings.md#选择并校准歌词)、字级高亮、注音、桌面歌词和[整曲透明字幕视频与本地音轨合并](docs/guides/lyrics-and-sources.md#导出透明歌词视频) |
| 主题与配色 | 主题库、系统材质、[播放底栏背景](docs/guides/appearance.md#播放底栏背景)、分场景设置背景模糊和遮罩 |
| 迷你模式 | [预览窗口与歌词](docs/screenshots/mini-settings.png)，调节置顶、停靠、收起延迟、滚轮音量和队列行数 |
| [桌面](docs/guides/desktop.md) | 界面缩放、关闭主窗口、托盘、标题栏、动态壁纸和多屏选择 |
| [动画与性能](docs/guides/settings.md#动画与性能) | 节能与画质预设、Folia 舞台对比、分区减少动画、后台节流与显卡偏好 |
| [播放控制](docs/guides/playback.md#播放控制) | 下一曲预读、按节奏衔接、响度平衡、队列、音质、视频和曲目工具 |
| 音频输出 | 设备、音效与均衡器、输出模式、采样率、位深和重采样 |
| [本地曲库](docs/guides/local-library.md) | 目录监听、扫描与忽略规则、在线补全、歌词优先级、排序与历史 |
| 音源 | [侧栏与设置登录、个人栏目和收藏同步](docs/reports/source-account-verification.md)、[LX 脚本导入与切换](docs/guides/lyrics-and-sources.md#lx-自定义音源)、默认搜索来源、分类记忆、自动换源与重试 |
| 搜索与推荐 | 联想、热搜、历史和分页 |
| 下载 | 目录、命名、并发、同名处理、音质与歌词 |
| 常规 | 启动界面、初始音量、语言和更新 |
| 快捷键 | [自定义命令面板和各命令的按键](docs/guides/playback.md#自定义命令快捷键)，可按需开启全局快捷键 |
| 网络连接 | 超时、预读与代理 |
| [连接与集成](docs/guides/connections.md) | OBS 浏览器源、本机歌词接口、舞台输入、[Jellyfin、Emby、Plex、Subsonic、OpenSubsonic 与 WebDAV](docs/architecture/account-media.md)、Navidrome、[Folia AI 分词、双主题、本地分析、分轨调音台和雾笺笔顺](docs/planning/folia-ai.md)、Folia 同步与 Discord |
| [存储与备份](docs/guides/storage.md) | 按类清理缓存、调整容量和目录、预览外观分享码、分组迁移设置、备份列表与回滚导入 |
| 关于 | 项目与支持、[自愿捐赠](docs/guides/donation.md)、更新通道、检查更新、历史版本与更新日志 |
| 播放引擎 | 缓冲趋势、实际输出、解码与事件日志 |
| 开发者 | [筛选运行日志，监控内存与 CPU](docs/guides/settings.md#运行日志与内存监控)，检查运行环境和关键资源，复制诊断摘要或打开调试工具 |

### 默认快捷键

在主窗口按 `Ctrl+K`（macOS 用 `⌘K`）或选择 **主菜单 → [命令面板](docs/guides/playback.md#命令面板)**。输入 `音量 35`、`队列 #2` 或 `搜索 晴天`，按回车执行。也可以直接输入 [英文命令](docs/guides/playback.md#英文命令速查)，例如 `jot` 加入稍后再听、`note 副歌` 记录当前时间点、`visualizer sonnet` 切换歌词样式。后台按键支持情况见[跨平台实测](docs/reports/command-shortcuts.md)。搜索结果左侧的返回箭头和 `Alt+←` 都可以返回上一层。

以下是应用内按键。输入文字、浏览菜单或打开对话框时，当前控件优先处理按键。隐藏主窗后可从托盘恢复。

| 操作 | 默认按键 |
| --- | --- |
| 播放或暂停 | `Ctrl+F5` |
| 上一首 / 下一首 | `Ctrl+←` / `Ctrl+→` |
| 快退 / 快进 | `Ctrl+Alt+←` / `Ctrl+Alt+→` |
| 提高 / 降低音量 | `Ctrl+↑` / `Ctrl+↓` |
| 静音 | `Ctrl+M` |
| 桌面歌词 | `Ctrl+L` |
| 迷你播放器 | `Ctrl+Shift+M` |
| 显示主窗口 | `Ctrl+Shift+H` |
| 运行日志 / 内存监控（主窗口） | `Alt+Shift+D` / `Alt+Shift+M` |
| 窗口或视频全屏 | `F11` |

## 数据、备份与更新

- 彻底退出应用后，**备份资料目录**。Windows 安装版使用 `%APPDATA%\LightMusic-Next`。macOS 和 Linux 使用用户配置目录。另行保留音乐、下载和外部图片。列表 JSON 只适合迁移列表。
- **从 Java 版迁移**时，在 **设置 → 存储与备份 → 导入与备份** 选择旧版目录、LMD 或 BAK。可只合并列表及收藏，也可完整导入并替换队列和历史。JSON 只合并列表及收藏。核对缺失文件和冲突后再确认。支持回滚到最近两次导入前。[操作与恢复](docs/guides/backup.md) · [迁移实测](docs/parity/java-next-implementation.md) · [待迁移功能与接口](docs/reports/java-catalogue-gaps.md)
- 从 **设置 → 关于** 检查更新、查看历史日志或切换稳定版与测试版。默认启动检查稳定版，自动下载需单独开启。可以跳过版本、延后提醒、取消后续传，条件允许时只下载变化部分。安装前仍须确认。旧文件名的客户端需手动升级一次。[更新校验与恢复](docs/updating.md)
- 检查**联网选项**时请留意，播放失败自动换源、第三方解析和本地缺词联网匹配默认开启，下载失败自动换源默认关闭。第三方解析可能发送曲目编号或哈希与音质。LX 脚本导入时即执行初始化，只导入可信来源。[数据与联网选项](docs/guides/backup.md#联网与隐私)

## 常见问题

| 现象 | 先做什么 |
| --- | --- |
| 程序打不开、图标或动效缺失 | 确认已安装或完整解压对应架构的发行包，使用可写目录。源码运行时先检查依赖和 `npm run build:folia` |
| 能搜到，播放失败或版本不对 | 核对歌手、专辑、时长和现场版标记。打开 **歌曲信息 → 手动换源**，比较实际可用的版本 |
| 能播放却无法下载 | 查看任务原因。原站只允许播放时，用[换源下载](docs/guides/playback.md#能播放但无法保存时)查找其他来源可保存的同版录音 |
| 歌词不跟随或没有逐字效果 | 按 `Home` 返回当前句，核对同名歌词、时间轴精度与偏移。切回普通样式对照 |
| 播放卡在 0 秒或没有声音 | 先用已知正常的本地文件和默认输出排查，再查看 **播放引擎 → 解码与日志** |

[逐步排障](docs/guides/troubleshooting.md)还包括设备切换、缓存、代理、文件选择器、字幕、调速及更新回滚。

## 源码运行与打包

使用 Node.js 26 与 npm。扩展字幕引擎和发行打包还需要 .NET 10 SDK。Java 对照测试可另配 JDK 25 和已编译的原版工程。

```shell
git clone https://github.com/AffectionParadise/LightMusic-Next.git
cd LightMusic-Next
npm ci
npm run dev:snapshot
```

**持续听歌时用快照。** 运行中的快照使用启动时的构建。修改代码和普通构建不会刷新该窗口，重启快照后加载新代码。需要界面热更新时运行 `npm run dev`。

提交前运行 `npm run typecheck`、`npm run lint`、`npm test` 和 `npm run build`。分别在对应平台运行 `npm run dist:win`、`npm run dist:mac` 或 `npm run dist:linux`。产物位于 `dist/`，请勿在那里保存个人曲库。[调试、主题和图标维护、测试与发布](docs/development.md)

## 项目结构

| 入口 | 职责 |
| --- | --- |
| [主进程](src/main/index.ts) · [预加载](src/preload/index.ts) | 窗口、托盘、播放会话、曲库和下载，向页面提供受限接口 |
| [界面](src/renderer/src/features/) · [音频图](src/renderer/src/audio/) | React 页面、控件、播放器、音效和频谱 |
| [服务](src/services/) · [内置来源](src/services/sources/) | 扫描、搜索、资源详情、取流和歌词读取 |
| [核心](src/core/) · [共享契约](src/shared/) | 队列、匹配、时间轴、偏好和消息类型 |
| [Folia 入口](src/folia/) · [上游源码](third-party/folia/) | 本地构建歌词舞台与模组 · [AI 功能调研与移植方案](docs/planning/folia-ai.md) |
| [资源](resources/) · [脚本](scripts/) · [测试](tests/) | 图标、主题、运行组件、构建和验证 |

[完整目录与主要依赖](docs/project-layout.md) · [冗余文件与代码审计](docs/reports/redundancy-audit.md) · [调用路径](docs/architecture/architecture.md) · [交互设计与验收](docs/architecture/interaction.md) · [登录后各模块入口与交互设计](docs/planning/source-account-ui.md) · [首次使用指南改版提案](docs/planning/quick-start.md) · [播放队列评估与交互提案](docs/planning/queue-review.md) · [音乐岛窗口交互](docs/planning/music-island.md) · [音乐岛验收](docs/reports/music-island.md) · [Java 文档逐篇对照](docs/parity/java-docs.md)

[响应速度与内存优化技术方案](docs/planning/performance.md) · [大曲库、播放历史与进程内存实测](docs/reports/performance-audit.md) · [优化验收与前后对照](docs/reports/performance-acceptance.md)

## 问题反馈与贡献

提交 [Issue](https://github.com/AffectionParadise/LightMusic-Next/issues) 时附版本、系统和架构、操作步骤、预期及实际结果。在线问题请写明音源、分类、歌名和歌手。歌词问题请附可分享的最小时间轴和出错时刻。删除账号、Cookie、签名链接、本地路径和私密脚本。提交 [Pull Request](https://github.com/AffectionParadise/LightMusic-Next/pulls) 时说明影响范围及验证结果，界面改动附前后截图。

## 鸣谢

感谢 Java 版贡献者、歌词渲染器和社区模组作者，以及提供音源接口实现参考的开源项目。[完整致谢与资源出处](docs/credits.md)

[Folia](https://github.com/chthollyphile/folia-major) · [Folium Compound](https://github.com/chthollyphile/folium-compound) · [IronTime](https://github.com/voidkio/iron-time) · [LIZI Mods](https://github.com/furry-maimai-fork/lizi-mods) · [liziair](https://github.com/woshi32s/liziair) · [社区模组与作者](third-party/folia/mods/community/sources.json)

## 许可证与对应源码

LightMusic-Next 采用 [GNU AGPL v3 only](LICENSE)。[项目源码](https://github.com/AffectionParadise/LightMusic-Next)与发行页的 `LightMusic-Next-source.zip` 可用于核对实现。请选取与应用同一版本的源码。随附 [上游声明](resources/legal/NOTICE.md)、[旧版许可](resources/legal/APACHE-2.0.txt)和 [JavaScript 依赖声明](resources/legal/JS-NOTICES.txt)。字体、模组、主题和编解码组件的出处及许可分别见[资源说明](docs/credits.md)。
