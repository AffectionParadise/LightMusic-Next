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
  <a href="https://github.com/AffectionParadise/LightMusic-Next"><img alt="Stars" src="https://img.shields.io/github/stars/AffectionParadise/LightMusic-Next?color=b37423" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next/issues"><img alt="Open issues" src="https://img.shields.io/github/issues/AffectionParadise/LightMusic-Next?label=issues&amp;color=865695" /></a>
</p>

<p align="center">
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases/latest"><strong>下载安装包</strong></a>　·　
  <a href="#软件截图">界面预览</a>　·　
  <a href="docs/README.md">文档中心</a>
</p>

轻音是一款桌面音乐播放器。LightMusic-Next 使用 Electron、React 和 TypeScript 重制了 [Java 版轻音](https://github.com/AffectionParadise/LightMusic)。安装包自带运行环境，安装后打开 **LightMusic** 即可播放。

| 从这里开始 | 你可以做什么 |
| --- | --- |
| [第一次使用](#下载与启动) | 选择适合系统的安装包，拖入一首歌试播 |
| [使用指南](#使用指南) | 导入曲库、搜索歌单、设置歌词或查看听歌报告 |
| [设置速查](#设置速查) | 找到音效、外观和快捷键设置 |
| [换电脑或升级](#数据备份与更新) | 备份资料，导入旧版歌单，恢复设置 |
| [常见问题](#常见问题) | 排查无声、歌词偏移和下载失败 |
| [本地开发](#源码运行与打包) | 启动调试快照，按[项目结构](#项目结构)定位源码，构建安装包 |

## 下载与启动

1. 打开 [GitHub Releases](https://github.com/AffectionParadise/LightMusic-Next/releases/latest)，展开 **Assets**，根据系统和处理器选择安装包。下方列出了各安装包的文件名后缀。
2. 将同名 `.sha256` 与发行包放在一起，[核对摘要](docs/architecture/platforms.md#复核发行版)。升级前先[备份资料](docs/guides/backup.md)。
3. 按系统说明安装并启动播放器。旧版 macOS 和 Linux 压缩包用户需手动迁移一次。先拖入一首本地歌曲，确认声音、封面和歌词，再配置在线来源。

- **Windows**　`win-x64.exe` 或 `win-arm64.exe`。在向导中选择目录和安装范围。为所有用户安装需要管理员权限。
- **macOS**　Intel 选 `mac-x64.pkg`，Apple Silicon 选 `mac-arm64.pkg`。打开 PKG，选择安装目标。
- **Linux**　下载 `linux-x64.run` 或 `linux-arm64.run`。在文件所在目录运行 `sh LightMusic-Next-linux-x64.run`，ARM64 请换用对应文件名。

Windows 构建未做 Authenticode 签名，macOS 使用本地签名且未公证。Windows ARM64 的部分音频功能依赖 x64 兼容能力。Linux 的托盘、置顶和鼠标穿透支持取决于桌面环境。详见[平台差异](docs/architecture/platforms.md)。

升级前可阅读[中文发行说明](docs/release.md)。

## 软件截图

![《Bad Apple!!》播放页，左侧显示专辑封面、频谱与播放控制，右侧同步显示日文歌词、罗马音和中文翻译](docs/screenshots/bad-apple.png)

| 整理曲库 | 发现音乐 |
| --- | --- |
| ![浅色主题下按歌曲查看本地曲库，列出封面、歌手和专辑](docs/screenshots/library.png) | ![推荐页的榜单、歌单和分类入口](docs/screenshots/discover.png) |
| **听歌报告** | **主题与配色** |
| ![海岸黑胶封套旁显示总时长与听歌天数，下方比较季度数据](docs/screenshots/annual.png) | ![主题库里的当前主题、分类筛选和配色预览](docs/screenshots/theme-library.png) |

[查看更多界面](docs/screenshots/README.md)　·　[沉浸封面](docs/screenshots/immersive-warm-wide.png)　·　[卡片材质](docs/guides/appearance.md#卡片背景材质)　·　[海报预览](docs/screenshots/annual-studio.png)

首图展示《Bad Apple!!》的多语歌词。曲库、推荐和听歌报告使用演示数据。

## 软件特性

| 场景 | 可以做什么 |
| --- | --- |
| 本地曲库 | 扫描目录、整理标签和封面、检查失效路径、重新关联外接盘文件、创建混合歌单 |
| 在线发现 | 在 19 个可选来源中搜索，按来源浏览榜单、歌单、专辑、歌手、电台、节目、MV 和用户。已有[维基共享录音](docs/guides/musicdl.md#无需登录的公开无损录音)仍保留在曲库中 |
| 播放与练习 | 从队列选择下一首，用无缝衔接、交叉淡化或[智能混音](docs/guides/automix.md)过渡。分开调节速度和音高，按歌词或 A–B 区间循环 |
| 歌词与字幕 | 逐字高亮、发光、上浮和弹簧滚动。支持对唱、和声、译文、罗马音、日语假名、双轨字幕及时间校准 |
| 画面 | 普通歌词与 [Folia 0.8.6 动效与模组](third-party/folia/README.md)、19 套内置主题、分场景背景、八种频谱及系统和外部字体 |
| 下载与离线 | 分别设置播放和下载质量，保存歌曲、歌词及 MV，筛选任务、重试、关联已有文件和本地回放 |
| 其他播放方式 | 桌面歌词、迷你窗口、[Windows 任务栏播放控制](docs/guides/desktop.md#windows-任务栏播放控制)、系统托盘、公开播客、[家庭媒体库](docs/architecture/account-media.md)和系统媒体控制 |
| [听歌报告](#听歌报告) | 按日、周、月、季度、年或自选范围在本机查看趋势与曲目足迹，按听歌时长查看曲目和歌手前十 |

## 使用指南

[查看 Folia 移植记录](docs/reports/folia-086-round4.md)，了解 AMLL 查词、歌单增量刷新、QQ 音乐偏好、酷狗推荐、云端歌单编辑、切歌配色、分轨滚奏和直播素材的入口与限制。

把本地歌曲拖入窗口即可导入。已有在线歌单链接时，粘贴到[搜索框](#搜索与收藏在线歌单)，按回车打开。播放后，点击底栏封面[查看歌词](#定位与跟唱)。

### 导入本地音乐

在空的[本地音乐](docs/screenshots/guide-start.png)中选一首歌，点击高亮行的播放按钮，再点底栏封面看歌词或收藏歌曲。没有本地文件时可在线搜索。随时从 **主菜单 → [首次使用指南](docs/guides/widgets.md#首次使用指南)** 继续。

在 **本地音乐** 添加多个文件或文件夹，也可以拖入窗口。默认只扫描所选目录这一层。音乐按歌手分在多级目录时，先在 **设置 → 本地曲库 → 目录与扫描** 开启子目录扫描。最短时长设为 0 可保留短音频。

双击曲目播放，点击底栏封面进入播放页。按住 `Ctrl` 逐项选择，`Shift` 选择连续区间。右键可加入歌单、放入队列或编辑标签。**从列表移除**只改变列表，**移到回收站**涉及磁盘文件，请在确认窗口核对路径。[曲库管理与修复路径](docs/guides/library.md)

在 **[我的收藏](docs/guides/library.md#我的收藏)** 按 Ctrl+F 跨分类查找歌曲、MV 和歌单。选择多首可加入自建歌单，误取消时可从提示中撤销。

### 搜索与收藏在线歌单

| 手头有什么 | 操作 |
| --- | --- |
| 歌名或一句歌词 | 打开 **搜索**，先选分类再选音源。歌词结果会高亮命中片段。网易云的歌曲和节目分开检索 |
| 公开歌单链接 | 粘贴到搜索框，核对音源后按回车 |
| 歌单编号 | 在 **更多 → 按 ID 打开 → 歌单 ID** 中选择音源并输入编号 |
| 想发现新歌 | 打开 **推荐**，在右上角选音源，再展开筛选。接近底部会自动加载下一批，部分栏目只有一批 |

点击歌手、专辑或主播可继续浏览。进入歌单后，可以收藏整张歌单，也可以把选中的歌曲加入自己的歌单。按 `Alt+←` 返回。榜单资料可单独刷新，已有曲目会保留。

#### 登录音源

从侧栏打开 **登录音源**，选择账号对应的平台。登录后可用的个人栏目和收藏同步范围因平台而异，详见[登录与退出](docs/reports/source-account-verification.md#从哪里进入)。

登录两个及以上音源后，点击侧栏 **已登录音源** 可收起列表，给搜索、推荐和歌单腾出空间。正在浏览的音源会保留一行，再点标题可展开全部音源。

- **扫码**　QQ 音乐、酷狗音乐、汽水音乐、哔哩哔哩和喜马拉雅使用对应的手机应用。QQ 音乐和喜马拉雅可取消扫码后改用官网。
- **官网登录**　网易云音乐直接选「在官网登录」，在独立窗口完成验证后等待窗口自动关闭。咪咕音乐、猫耳、5sing、李志、千千音乐、豆瓣、堆糖、酷我、好看视频和咕咕音乐可选「在官网登录」。酷我可查看公开歌单和喜欢的歌曲。
- **使用限制**　好看视频与咕咕音乐的个人栏目仍待真人验证。发姐和 HiFiTi 的入口处于试验阶段，维护期间可能无法核验。音悦台使用独立官网会话。

<details>
<summary>各音源的搜索与推荐示例</summary>

| 音源 | 可以试试 |
| --- | --- |
| 酷狗 | 在推荐页找榜单、免费听书和曲谱。歌名旁的曲谱按钮可打开公开片段、数字简谱或尤克里里指法。腾讯音乐榜可切换由你榜和浪潮榜，关联版本里可查音乐指数和上榜记录 |
| 哔哩哔哩 | 输入 `au13598`、`av170001`、BV 号或带分 P 的视频链接。在榜单中按期查看音乐热榜和原创榜 |
| 汽水音乐 | 留空查看热搜，输入关键词查看联想。没有提示时，检查 **设置 → 搜索与推荐** 中的开关 |
| 喜马拉雅 | 在推荐页找分类专辑、主播榜和最近更新。部分无公开 RSS 的免费声音可用官方播放器收听。FM 电台提供三天节目单、回听、直播录制和断网重连 |
| 音悦台 | 浏览公开频道悦单，在目录内按艺人或关键词查找作品，查看基于本地收藏的推荐 |

歌曲播放量可在 **设置 → 外观 → 窗口与列表** 中开关。完整入口见[在线资源速查](docs/guides/library.md#在线资源速查)。

</details>

### 播放、歌词与下载

#### 控制播放

在普通播放页的 **更多操作 → 沉浸式封面** 开启大图布局。宽窗口并排展示封面和歌词，窄窗口可从左上角切换。[使用与还原](docs/guides/playback.md#沉浸式封面)

| 操作 | 方法 |
| --- | --- |
| 在队列中找歌 | 打开底栏队列，按 `Ctrl+F` 查找。点击四格按钮可按封面选歌 |
| 精确定位 | 悬停进度条预览时间与歌词，松开鼠标跳转，`Esc` 取消。也可以点击已播放时间输入位置 |
| 跳到副歌 | 聚焦进度条，按 `Shift + ← / →` 切换[片段标记](docs/guides/playback.md#进度条上的歌曲片段)。在 **外观 → 进度条标记** 选择标记类型和识别方式 |
| 循环练习 | 从 **更多操作 → 播放工具** 设置 A、B 点，再按需要调慢速度或改变音高 |
| 定时停止 | 从 **更多操作 → 定时停止** 按时间或曲数设置暂停，按需选择播完当前歌曲 |

本地文件和已完整缓存的歌曲可以在暂停时提前分析。播放页的大图支持放大、旋转和保存。

#### 调整音效

在底栏打开 **音效**。可以从 24 组均衡器曲线或 18 组[推荐音效](docs/guides/widgets.md#推荐音效与声学适配)起步，再适配耳机、音箱或创建个人耳纹。

**ViPER 风格** 可调节十段均衡、低频、清晰度、声场、房间反射与动态压缩，支持 WAV / IRS 卷积。[设备配置](docs/guides/playback.md#设备切换与-v4a-导出)可以随输出切换，也能导入或导出 V4A 预设。[DDC 耳机校正](docs/guides/playback.md#ddc-耳机校正)支持按需获取设备库和导入个人 VDC。

#### 添加歌词和注音

以 `雨季.flac` 为例，把同名歌词放在歌曲旁边。播放器先比较时间轴精度，精度相同时优先选同名文件。日语优先读取 QRC 或 TTML 中的注音。

| 内容 | 文件示例 |
| --- | --- |
| 主歌词 | `雨季.ttml`、`雨季.amll.json`、`雨季.lrcn`、`雨季.lrc2`、`雨季.elyr`、`雨季.sxf`、`雨季.lrc` |
| 翻译 | `雨季.trans.lrc` |
| 罗马音 | `雨季.roma.lrc` |
| 日语假名 | `雨季.kana.lrc` |

也可以在播放页选择 **打开歌词文件**，读取支持的歌声工程、乐谱、歌本、PK2 或 RLF 工程。文件很多时，先看[选词顺序](docs/guides/lyrics-and-sources.md#本地歌曲怎么选歌词)，导入前可查[歌词和字幕格式](docs/guides/lyrics-subtitle-formats.md)。

#### 定位与跟唱

普通歌词支持滚轮、拖动和 `Page Up` / `Page Down`。双击歌词或点时间戳跳转，按 `Home` 恢复跟随。默认停止浏览 5 秒后恢复。在 **歌词选项 → 歌词样式** 中点击「普通」旁的调节图标，可选经典或舒展，调整[排版、换行、逐字长音、对唱和恢复跟随时间](docs/guides/lyrics-and-sources.md#在普通播放页跟唱和阅读)。歌词与人声整体错开时，在歌词菜单调整偏移。逐字、翻译、罗马音和假名分别控制。

[在线逐帧观看三段录屏](https://affectionparadise.github.io/LightMusic-Next/)，对照长音上浮、逐行跟随和中文对唱。网页可切换画质、下载无声 MP4 或保存离线版。详见[录屏来源与校准方法](docs/guides/lyrics-native.md#参考来源)。

[普通歌词设计评审](docs/planning/amll-lyrics.md)用播放页实测和交互示意，比较不同背景下的下一句预读和双语排版。

#### 切换样式和窗口

在 **歌词选项 → 歌词样式** 选择普通歌词或全幅 Folia。播放页的 **播放选项 → 调整** 可直达当前动效，按 `Ctrl+F` 查找参数。在样式列表选「已调整」可找回改过的效果。点样式旁的调节图标可[预览并保存参数](third-party/folia/README.md#按效果调节)。打开「切歌时自动切换 Folia 样式」，可按随机范围、单曲记忆或 BPM 切换效果。

从右下角的 **播放选项 → Folia 动效** 或 **设置 → 歌词 → Folia 动效**，可调整切换策略、舞台背景、影厅、和声、字体与字幕，或开启播放栏自动隐藏。内置 Chromium 在本地渲染动效，可试试 52Hz 的扩散圆环、IronTime 的逐字锻打或像素风「调谐」。

[桌面歌词](docs/guides/widgets.md#桌面歌词)可选单行、双语或跟唱。锁定后从托盘或歌词选项解锁。

打开 **主菜单 → [音乐岛](docs/guides/widgets.md#音乐岛)**，在其他窗口上方看歌词、切歌。点歌词展开横卡或竖卡，点「专注模式」让当前句铺满屏幕。按 `Esc` 逐层返回。拖动封面或歌词摆放播放条，拖动卡片顶部可单独摆放。下次手动打开时恢复位置。找不到时，点 **主菜单 → 找回音乐岛**。

在 Windows 上，点卡片顶部的 **LightMusic → Windows · 自动跟随**，可显示网易云音乐、QQ 音乐等播放器通过系统媒体会话公开的歌曲、封面和进度，也可以固定一个播放器。同步歌词优先匹配本地曲库，按需开启[联网匹配歌词](docs/guides/widgets.md#跟随-windows-播放器)。

#### 查看评论、MV 和下载

右键歌单或专辑，选择 **下载全部**，可放在下载目录或同名子文件夹。预览中可核对曲目、保存位置与跳过数量。[批量下载说明](docs/guides/playback.md#下载整个目录)

- **单曲与 MV**　在当前歌曲或曲目行的 **更多操作** 中选择评论、下载或关联 MV。点击歌名旁的 **MV** 播放，右键可打开播放和下载菜单。
- **保存内容**　播放和下载可分别设置音质与画质。需要把歌词一起带走时，可选择[将歌词嵌入音频](docs/architecture/account-media.md)。
- **管理任务**　在[下载管理](docs/guides/playback.md#下载管理)中按状态、歌手、专辑或文件名筛选，批量暂停、继续、定时排队或升级音质。可单独修复标签、封面和歌词，校验文件并导出记录。
- **本地回放**　双击已关联的音视频记录即可从磁盘播放。移除记录默认保留文件，选择「同时将文件移到回收站」前请核对路径。

### 听歌报告

打开 **我的音乐 → 听歌报告**，选择日、周、月、季度、年、自定义日期或全部记录。用[日期选择器](docs/screenshots/listening-dates.png)可跨月选择起止日期。

| 想了解什么 | 在报告中查看 |
| --- | --- |
| 哪首歌陪伴最久 | 按听歌天数和星期时段找歌，在曲目足迹查看首次记录和跨日收听 |
| 习惯有什么变化 | 比较两期的相同进度，查看曲风、年代和收藏占比 |
| 某天听了什么 | 点选趋势图重播常听曲目，或用「播放榜单」建立新队列。明细可查看收听片段、短听和重复开播 |
| 如何保存回顾 | 在「沉浸回顾」回看[高峰时段](docs/screenshots/listening-patterns.png)，用「制作海报」从五款封面中选一款。默认「海岸黑胶」沿用报告封套，保存 [1200 × 1600 的 PNG](docs/screenshots/annual-poster.png) 前可隐藏曲名与歌手 |

在[播放历史](docs/guides/history.md)里按日期或连续收听片段查看时间轴，也能为选中的记录生成报告。**设置 → 外观 → 侧栏与快捷入口** 可隐藏报告入口。隐藏入口、暂停记录或把最近播放上限设为 0 都会保留已有统计。详见[统计说明与海报示例](docs/guides/annual.md)。

### 主题与配色

在 **设置 → 主题与配色 → 主题与材质 → [卡片背景材质](docs/guides/appearance.md#卡片背景材质)** 中可选经典、磨砂玻璃、液态玻璃、极光渐变或纯色。卡片默认使用经典，播放底栏默认使用磨砂玻璃。两处的材质和遮罩分别保存。

点击标题栏调色板，单击主题立即切换并保存，双击还会关闭窗口。选择「复制并编辑」可预览副本并用 HEX、RGB 或 HSV 调色，点击「保存并应用」后启用副本。设置里可选明暗模式、封面取色、底栏遮罩和可读性保护。可导入或导出 `.lmt`，迁移 Java 自定义主题时保留原始主题目录与图片。界面和歌词字体可分别选择，系统字体库支持刷新和搜索。[字体与配色](docs/guides/appearance.md)

### 背景效果

打开 **设置 → 主题与配色 → 背景**，也可以直接点 **歌词选项 → 背景**。先选主界面、普通播放页、Folia、对话框或迷你窗口，再选素材与预设。例如以当前封面为素材，选「流光」，保持颗粒为零，调整流动速度。对话框与迷你窗口使用静态画面。系统材质生效时主窗口会隐藏应用背景，关闭材质即可恢复。[预设与频谱](docs/guides/appearance.md#换一种背景)

### 设置速查

按 `Ctrl+F` 搜索设置，用方向键选中结果，按 `Enter` 定位。点选项旁的 ⓘ 查看说明。下表按界面、音乐、应用和高级四组排列。[默认值、范围和生效时机](docs/guides/settings.md)

| 设置页 | 常用选项 |
| --- | --- |
| 外观 | 字体、侧栏、封面选歌、歌曲信息卡、[底栏工具排序与显隐](docs/guides/settings.md#自定义播放底栏) |
| 歌词 | [歌词匹配、过滤与毫秒校准](docs/guides/settings.md#选择并校准歌词)、字级高亮、注音、桌面歌词和[QTRLE、ProRes 4444 与 VP9 透明字幕视频及本地音轨合并](docs/guides/lyrics-and-sources.md#导出透明歌词视频) |
| 主题与配色 | 主题库、系统材质、[播放底栏背景](docs/guides/appearance.md#播放底栏背景)、分场景设置背景模糊和遮罩 |
| 迷你模式 | [预览窗口与歌词](docs/screenshots/mini-settings.png)，调节置顶、停靠、收起延迟、滚轮音量和队列行数 |
| [桌面](docs/guides/desktop.md) | 界面缩放、主窗口点击穿透与解锁、关闭动作、托盘、标题栏、动态壁纸和多屏选择 |
| [动画与性能](docs/guides/settings.md#动画与性能) | 节能与画质预设、Folia 舞台对比、分区减少动画、后台节流与显卡偏好 |
| [播放控制](docs/guides/playback.md#播放控制) | 下一曲预读、按节奏衔接、响度平衡、队列、音质、视频和曲目工具 |
| 音频输出 | 设备、音效与均衡器、输出模式、采样率、位深和重采样 |
| [本地曲库](docs/guides/local-library.md) | 目录监听、扫描与忽略规则、在线补全、歌词优先级、排序与历史 |
| 音源 | [侧栏与设置登录、个人栏目和收藏同步](docs/reports/source-account-verification.md)、[音源配置与多格式导入](docs/guides/lyrics-and-sources.md#lx-自定义音源)、默认搜索来源、分类记忆、自动换源与重试 |
| 搜索与推荐 | 联想、热搜、历史和分页 |
| 下载 | 目录、命名、并发、同名处理、音质与歌词 |
| 常规 | 启动界面、初始音量、语言和更新 |
| 快捷键 | [自定义命令面板和各命令的按键](docs/guides/playback.md#自定义命令快捷键)，可按需开启全局快捷键 |
| 网络连接 | 超时、预读与代理 |
| [连接与集成](docs/guides/connections.md) | OBS、本机歌词接口、舞台输入、家庭媒体库、Navidrome、Folia AI、视觉同步与 Discord |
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
- **从 Java 版迁移**时，在 **设置 → 存储与备份 → 导入与备份** 选择旧版目录、LMD 或 BAK。可只合并列表和收藏，也可完整导入并替换队列和历史。JSON 只合并列表和收藏。核对缺失文件和冲突后再确认。可[回滚到最近两次导入前](docs/guides/backup.md)。
- 从 **设置 → 关于** 检查更新、查看历史日志或切换稳定版与测试版。默认启动检查稳定版，自动下载需单独开启。可以跳过版本、延后提醒、取消后续传，条件允许时只下载变化部分。安装前仍须确认。旧文件名的客户端需手动升级一次。[更新校验与恢复](docs/updating.md)
- 检查**联网选项**时请留意，播放失败自动换源、第三方解析和本地缺词联网匹配默认开启，下载失败自动换源默认关闭。第三方解析可能发送曲目编号或哈希与音质。音源脚本导入时即执行初始化，只导入可信来源。[数据与联网选项](docs/guides/backup.md#联网与隐私)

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

点击一首在线歌曲后，界面通过预加载桥把播放命令交给主进程。播放会话向媒体服务请求可用资源，所选引擎负责解码和输出。排查时，先确定最后一个成功的步骤。

| 遇到的问题 | 从哪里查 |
| --- | --- |
| 点击后没有反应 | 从 [React 页面](src/renderer/src/features/) 找到触发动作，核对[预加载接口](src/preload/index.ts)暴露的命令 |
| 已发出命令，播放状态没变 | 从[主进程](src/main/index.ts)跟踪窗口、托盘与播放会话，核对[共享契约](src/shared/)中的参数 |
| 只在某个音源失败 | [服务层](src/services/)负责扫描、搜索、取流和歌词读取，再检查对应的[音源实现](src/services/sources/) |
| 顺序错误或没有声音 | 队列和匹配规则在[核心逻辑](src/core/)，音效与频谱在[音频图](src/renderer/src/audio/) |
| 歌词正常，动效异常 | 比较 [Folia 舞台](src/folia/) 与[上游源码](third-party/folia/)，确认模组已随应用构建 |

查目录、主要依赖和测试位置，见[源码地图](docs/project-layout.md)。需要跟踪进程间的调用时，见[运行架构](docs/architecture/architecture.md)。

[调整搜索、播放和任务默认值](docs/guides/settings.md#调整搜索播放和任务默认值) · [设置项逐项验证](docs/reports/settings-options.md)

新增设置前先查[偏好字段与重置范围](docs/reports/settings-inventory.md)，再对照[设置项设计提案](docs/architecture/settings-design.md)确定入口、生效时机和回归范围。

项目代码注释统一用简体中文。提交前可单独运行 `npm run check:comments`，`npm run lint` 同时运行注释和[架构检查](docs/project-layout.md#分层与大文件检查)。详见[注释与目录规范](AGENTS.md#中文注释)和[大文件复查与冷启动实测](docs/reports/architecture-large-files.md)。

设计提案和交互原型按功能收在[开发与维护](docs/README.md#开发与维护)。调优前先看[性能基线与复测](docs/README.md#性能与内存)，确认样本规模和测量方法一致。

## 问题反馈与贡献

先[搜索已有反馈](https://github.com/AffectionParadise/LightMusic-Next/issues?q=is%3Aissue)，再[选择 Issue 表单](https://github.com/AffectionParadise/LightMusic-Next/issues/new/choose)。每条只写一件事。故障请写清复现步骤、实际和预期结果。音源问题请注明失败环节，歌词问题请给出时间点。提交前请清除凭据和个人信息。参见[填写示例与隐私检查](docs/guides/issues.md)。

提交 [Pull Request](https://github.com/AffectionParadise/LightMusic-Next/pulls) 时说明影响范围和验证结果，界面改动附前后截图。提交标题和正文按[提交说明格式](docs/commit-messages.md)填写。

## 鸣谢

感谢 Java 版贡献者、音源接口参考项目、Folia、Folium Compound、IronTime、LIZI Mods、liziair 和社区模组作者。详见[资源出处与致谢](docs/credits.md)和[社区模组清单](third-party/folia/mods/community/sources.json)。

## 许可证与对应源码

LightMusic-Next 采用 [GNU AGPL v3 only](LICENSE)。核对某次发行的实现时，请使用同一版本的 `LightMusic-Next-source.zip`。[项目仓库](https://github.com/AffectionParadise/LightMusic-Next)保留提交历史。

| 随附文件 | 内容 |
| --- | --- |
| [上游声明](resources/legal/NOTICE.md) | 上游项目及保留的许可信息 |
| [旧版许可](resources/legal/APACHE-2.0.txt) | Apache 2.0 许可原文 |
| [JavaScript 依赖声明](resources/legal/JS-NOTICES.txt) | JavaScript 依赖的许可与声明 |
| [资源说明](docs/credits.md) | 字体、模组、主题和编解码组件的出处与许可 |
