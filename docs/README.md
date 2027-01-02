![LightMusic-Next 桌面播放器](assets/lightmusic.svg)

# LightMusic-Next 文档中心

[中文首页](../README.md) · [English](#english)

[界面图集](screenshots/README.md) · [卡片材质预览](guides/appearance.md#卡片背景材质) · [听歌报告与海报](guides/annual.md#制作和保存海报)

**第一次使用**　从[发行页](https://github.com/AffectionParadise/LightMusic-Next/releases/latest)下载对应系统的安装包，启动后把一首歌拖入窗口。双击曲目播放，点击底栏封面看歌词。随时可从 **主菜单 → 首次使用指南** 继续。

| 你要做什么 | 选这里 |
| --- | --- |
| 找功能、改设置、迁移曲库 | [使用手册](#使用手册) |
| 定位源码、理解调用关系、查看原型 | [开发与维护](#开发与维护) |
| 核对某个音源、设备或版本的测试结果 | [兼容性与证据](#兼容性与证据) |

## 使用手册

### 安装、迁移与排障

| 任务 | 说明 |
| --- | --- |
| [选择安装包](architecture/platforms.md) | 区分系统、处理器架构和桌面环境的限制 |
| [第一次用轻音](guides/widgets.md#首次使用指南) | 试播、导入文件，找回关闭的引导 |
| [备份和迁移](guides/backup.md) | 先备份资料目录，另存音乐与封面，再核对旧版列表和导入快照 |
| [更新和回滚](updating.md) | 比较更新通道，处理下载中断与安装失败 |
| [按现象排障](guides/troubleshooting.md) | 从无声、缺词、路径失效或启动失败开始排查 |

仍未解决时，先看[提交 Issue 的示例和隐私检查](guides/issues.md)，再[选择反馈表单](https://github.com/AffectionParadise/LightMusic-Next/issues/new/choose)。

### 曲库、在线内容与播放

| 任务 | 说明 |
| --- | --- |
| [导入本地音乐](guides/library.md) | 添加文件或目录、编辑标签、修复失效路径 |
| [持续维护曲库](guides/local-library.md) | 设置目录监听、扫描范围与在线补全 |
| [搜索与推荐](guides/library.md#搜索与推荐怎么选) | 用歌词、链接或 ID 找内容，也可以按栏目浏览 |
| [查音源支持范围](architecture/source-matrix.md) | 按歌曲、专辑、歌手、节目和视频查看可用入口 |
| [登录音源](reports/source-account-verification.md#从哪里进入) | 网易云直接官网登录、其他来源扫码或官网登录，收起侧栏音源、切换账号、同步收藏或退出 |
| [我的收藏](guides/library.md#我的收藏) | 跨类别检索，把喜欢的曲目整理进歌单 |
| [播放和下载](guides/playback.md) | 选音质、练习片段、播放视频、管理下载任务 |
| [队列与菜单](guides/widgets.md) | 查看下一首、批量选择和使用右键操作 |
| [智能混音](guides/automix.md) | 准备本地模型，设置过渡并检查 GPU 加速 |
| [播放历史](guides/history.md) | 按日期和收听片段续播，给选中的歌曲生成报告 |
| [听歌报告](guides/annual.md) | 看趋势、重播常听曲目，保存海报前检查隐私选项 |

<details>
<summary>播放工具、音效与下载的具体操作</summary>

| 操作 | 说明 |
| --- | --- |
| [定位副歌](guides/playback.md#进度条上的歌曲片段) | 查看开唱、高潮和副歌标记 |
| [定时停止与定位](guides/playback.md#定时停止与精确输入) | 按时间或曲数停止，输入精确播放位置 |
| [沉浸式封面](guides/playback.md#沉浸式封面) | 切换宽屏与窄屏布局，恢复普通播放页 |
| [推荐音效](guides/widgets.md#推荐音效与声学适配) | 选择听感、适配耳机或音箱 |
| [均衡器](guides/widgets.md#均衡器和输入控件) | 微调频段和输入数值 |
| [ViPER 风格](guides/playback.md#viper-风格) | 调节卷积、动态和空间效果 |
| [导入 V4A 预设](guides/playback.md#导入-v4a-预设) | 读取已有的 XML 和 PRF 配置 |
| [按设备切换](guides/playback.md#设备切换与-v4a-导出) | 关联输出设备或导出 V4A 配置 |
| [DDC 校正](guides/playback.md#ddc-耳机校正) | 获取耳机校正库或导入个人文件 |
| [下载整个目录](guides/playback.md#下载整个目录) | 核对保存位置、曲目和跳过原因 |
| [找回已有下载](guides/playback.md#找回已有下载) | 重新关联磁盘上已有的文件 |
| [比较音质与版本](guides/lyrics-and-sources.md#无损偏好与手动换源) | 手动选择其他来源的同一录音 |
| [音源配置](guides/lyrics-and-sources.md#lx-自定义音源) | 导入脚本、订阅和离线包，筛选、启用或[批量校验、导出与移除](architecture/lx-batch.md) |
| [musicdl 备用接口](guides/musicdl.md) | 核对备用请求的适用范围、维基共享旧曲目兼容性和公开录音验证方式 |

</details>

<details>
<summary>听歌报告的指标、日期与预览</summary>

| 想知道什么 | 阅读入口 |
| --- | --- |
| 一段时间内反复听哪些歌 | [听歌天数和星期时段](guides/annual.md#找回常听的歌) |
| 这周和上周有什么变化 | [按相同进度比较](guides/annual.md#比较收听变化) |
| 常听的曲风和年代 | [曲库分布](guides/annual.md#查看曲库分布) |
| 如何划分片段、计算短听与重复开播 | [明细统计](guides/annual.md#查看播放明细统计)与[行为口径](guides/annual.md#读懂播放行为) |
| 选取跨月区间 | [日期选择器截图](screenshots/listening-dates.png) |
| 保存前先看效果 | [沉浸回顾](screenshots/annual-story.png)与[海报预览](screenshots/annual-studio.png) |

</details>

### 歌词、外观与桌面

| 场景 | 操作 |
| --- | --- |
| [歌词读取](guides/lyrics-and-sources.md) | 核对同名文件、内嵌歌词和联网匹配的先后顺序 |
| [逐字与跟唱](guides/lyrics-and-sources.md#在普通播放页跟唱和阅读) | 调整排版、注音、对唱和跟随时间 |
| [AMLL 与 Lyricify](guides/lyrics-and-sources.md#amll-与-lyricify) | 查看多轨、译文和和声的读取方式 |
| [字幕格式](guides/lyrics-subtitle-formats.md) | 按用途选格式，已知后缀时可查[格式索引](guides/subtitle-format-index.md) |
| [主题、字体与背景](guides/appearance.md) | 为不同窗口选素材、模糊和遮罩，调整[播放底栏](guides/appearance.md#播放底栏背景) |
| [Folia 样式](../third-party/folia/README.md#歌词样式一览) | 查看内置场景和作者，按效果[调整参数](../third-party/folia/README.md#按效果调节) |
| [播放页选项与 Folia 动效](guides/appearance.md#播放与歌词) | 查找动效和独立参数、按节拍切换样式、设置影厅与字幕、检查舞台画质或隐藏播放栏 |
| [桌面歌词](guides/widgets.md#桌面歌词) | 跟唱、锁定与解锁 |
| [迷你播放器](guides/widgets.md#迷你播放器) | 调整停靠、收起和队列高度 |
| [音乐岛](guides/widgets.md#音乐岛) | 展开悬浮卡片，查看专注模式或[跟随 Windows 播放器](guides/widgets.md#跟随-windows-播放器) |
| [桌面与多显示器](guides/desktop.md) | 处理缩放、[主窗口点击穿透与解锁](guides/desktop.md#主窗口点击穿透)、托盘、动态壁纸和[任务栏控制](guides/desktop.md#windows-任务栏播放控制) |

### 设置与外部连接

在 **设置** 中按 `Ctrl+F` 搜索，按 `Enter` 定位。不确定选项在哪一页时，先[按任务找设置](guides/settings.md#按任务找设置)，再查[默认值与生效时机](guides/settings.md)。

| 任务 | 说明 |
| --- | --- |
| [播放控制](guides/playback.md#播放控制) | 队列、预读、音质与切歌衔接 |
| [默认按键](../README.md#默认快捷键) | 快速查看播放、音量和窗口快捷键 |
| [命令面板](guides/playback.md#命令面板) | 输入命令执行操作，也可查[英文命令](guides/playback.md#英文命令速查) |
| [动画与性能](guides/settings.md#动画与性能) | 选择画质、减少动画或调整后台节流 |
| [连接与集成](guides/connections.md) | 配置 OBS、本机歌词接口、家庭媒体库、Folia 同步与 Discord |
| [存储与备份](guides/storage.md) | 管理缓存、目录与导入范围 |
| [日志和内存](guides/settings.md#运行日志与内存监控) | 按时间或事件筛查异常，核对 CPU 和内存占用 |
| [运行环境检查](guides/settings.md#开发者与资源检查) | 核对资源与运行组件，复制诊断摘要 |

愿意支持项目时，可查看[自愿捐赠说明](guides/donation.md)。

## 开发与维护

**第一次改代码**　按[开发指南](development.md)启动调试快照。排查功能时，从界面操作找到命令，再沿主进程追到服务和状态写入点。提交前按改动范围选择回归用例。

| 维护任务 | 先看这里 | 再核对 |
| --- | --- | --- |
| 找到功能所属模块 | [目录与依赖](project-layout.md) · [分层检查](project-layout.md#分层与大文件检查) | [调用路径](architecture/architecture.md) |
| 修改搜索、播放和任务默认值 | [入口与操作](guides/settings.md#调整搜索播放和任务默认值) | [设置验证与限制](reports/settings-options.md) |
| 判断是否新增设置、放在哪里及何时生效 | [设置项设计与实施顺序](architecture/settings-design.md) | [偏好字段、重置与导出范围](reports/settings-inventory.md) |
| 编写注释和整理目录 | [中文注释](../AGENTS.md#中文注释) | [文件归属与依赖方向](../AGENTS.md#文件归属与依赖方向) |
| 查阅大文件拆分和冷启动数据 | [职责复查与实测](reports/architecture-large-files.md) | [并发回归](../tests/integration/gstreamer-startup.mjs) |
| 查阅第八轮入口拆分与并发验收 | [第八轮报告](reports/architecture-round8.md) | [双份全量脚本](../tests/integration/parallel-suites.mjs) |
| 查阅第九轮命令、装配、账号和目录拆分验收 | [第九轮报告](reports/architecture-round9.md) | [双份全量脚本](../tests/integration/parallel-suites.mjs) |
| 查阅第十轮应用外壳、窗口、音频和账号请求验收 | [第十轮报告](reports/architecture-round10.md) | [双份全量脚本](../tests/integration/parallel-suites.mjs) |
| 查阅第十一轮主进程装配、窗口所有权、播放工具和曲库入口验收 | [第十一轮报告](reports/architecture-round11.md) | [双份全量脚本](../tests/integration/parallel-suites.mjs) |
| 查阅第十二轮歌词、目录发现、下载列表和音源切换验收 | [第十二轮报告](reports/architecture-round12.md) | [并发记录](reports/data/architecture-round12-parallel.json) |
| 查阅第十三轮主进程、音源账号、命令路由和音乐岛验收 | [第十三轮报告](reports/architecture-round13.md) | [并发记录](reports/data/architecture-round13-parallel.json) |
| 查阅第十四轮应用、账号、音频、媒体、换源与下载验收 | [第十四轮报告](reports/architecture-round14.md) | [并发记录](reports/data/architecture-round14-parallel.json) |
| 查阅第十五轮网易云账号、账号访问、播放工具、音乐岛与播放会话验收 | [第十五轮报告](reports/architecture-round15.md) | [并发记录](reports/data/architecture-round15-parallel.json) |
| 查阅第十六轮 Folia 舞台、哔哩哔哩账号、曲库整理与窗口管理验收 | [第十六轮报告](reports/architecture-round16.md) | [并发记录](reports/data/architecture-round16-parallel.json) |
| 查阅第十七轮命令校验、可视化启动、日期选择、设置帮助、托盘与通知验收 | [第十七轮报告](reports/architecture-round17.md) | [并发记录](reports/data/architecture-round17-parallel.json) |
| 查阅第十八轮 Folia 双语帮助拆分与 ESLint 冷加载验收 | [第十八轮报告](reports/architecture-round18.md) | [冷启动与并发记录](reports/data/architecture-round18-parallel.json) |
| 查阅第十九轮架构、持续高负载和完整 TypeScript 冷启动验收 | [第十九轮报告](reports/architecture-round19.md) | [压力与冷启动记录](reports/data/architecture-round19-parallel.json) |
| 排查重复文件和代码 | [冗余审计](reports/redundancy-audit.md) | [构建脚本](../scripts/) |
| 调整窗口与通用控件 | [交互与验收](architecture/interaction.md) | [逐屏动效复核](reports/ui-motion-visual-review.md) |
| 新增音源或修复接口 | [音源接入](architecture/source-modules.md) | [历次实现](architecture/sources.md) |
| 修改账号、歌词内嵌或家庭媒体库 | [数据流与边界](architecture/account-media.md) | [接入实测](reports/account-media-verification.md) |
| 修改播放管线 | [与 Java 版的差异](architecture/java-runtime.md) | [媒体实现](architecture/media-implementation.md) |
| 校准分轨与自动衔接 | [AutoMix 实现](architecture/automix.md) | [样本实测](reports/automix.md) |
| 参与协作 | [协作约定](../AGENTS.md) | [提交说明格式](commit-messages.md) |
| 准备发行 | [发布流程](updating.md) | [中文发行说明](updating.md#中文发布说明) |
| 排查更新失败 | [通道与下载](updating.md#更新通道和下载管理) | [传输验证](reports/update-transfer.md) |
| 核对依赖与授权 | [资源出处](credits.md) | [发布记录](release.md) |

### 性能与内存

对比性能前，先核对曲库规模、操作步骤和统计口径。启动耗时、窗口首次打开时间和进程内存分别记录。

1. [基线测量](reports/performance-audit.md)列出大曲库、播放历史和进程内存的测试条件。
2. [优化方案](planning/performance.md)说明瓶颈假设、修改范围与验收目标。
3. [前后对照](reports/performance-acceptance.md)记录改动后的实测结果和仍需复核的场景。

### 产品设计与交互原型

原型用于说明交互。查看当前操作请以使用手册为准。HTML 原型可下载后在本地打开。

| 功能 | 设计重点 | 交互示例 |
| --- | --- | --- |
| 首次使用 | [引导步骤与实施清单](planning/quick-start.md) | [引导原型](planning/quick-start.html) |
| 音源账号 | [登录后各页面入口](planning/source-account-ui.md) | [账号原型](planning/source-account-ui.html) |
| 播放队列 | [顺序与批量操作](planning/queue-review.md) | [队列原型](planning/queue-review.html) |
| 音乐岛 | [窗口位置与移动](planning/music-island.md) | [拖动原型](planning/music-island.html) |
| 听歌报告 | [统计维度与计算](planning/listening-insights.md) | [报告原型](planning/listening-insights.html) |
| 歌词 | [逐字与滚动实现](guides/apple-music-lyrics.md) | [歌词示例](guides/apple-music-lyrics.html) |
| 普通歌词视觉 | [背景与预读层级](planning/amll-lyrics.md) | [亮度对照](planning/amll-lyrics.html) |
| 搜索 | [界面评估](planning/search-redesign.md) | [宽窄屏布局](planning/search-ui.md) |
| 定时停止 | [行为评估](planning/sleep-timer-review.md) | [当前操作](guides/playback.md#定时停止与精确输入) |

<details>
<summary>验收清单、Folia 功能与后续规划</summary>

| 范围 | 设计或实现 | 对照材料 |
| --- | --- | --- |
| 引导 | [首次使用](guides/widgets.md#首次使用指南) | [逐项复测](reports/quick-start.md) |
| 账号 | [接入设计](planning/source-account-integration.md) | [验收清单](planning/source-account-ui.md#逐项验收) |
| 音乐岛 | [交互验收](reports/music-island.md) | [Windows 实测](reports/island-windows.md) |
| 听歌报告 | [验收清单](planning/listening-insights.md#验收清单) | [统计与桌面验证](reports/annual.md) |
| 歌词动画 | [在线逐帧查看](https://affectionparadise.github.io/LightMusic-Next/) | [录屏来源](guides/lyrics-native.md#参考来源) · [逐项对照](reports/apple-music-lyrics-review.md) |
| Folium 歌词样式 | [舞台与参数](../third-party/folia/README.md) | [移植与逐项核对](reports/folium-market.md) |
| Folia AI | [移植方案](planning/folia-ai.md) | [设备验证](reports/folia-ai-port.md) |
| 歌词与配色 | [歌词分词](planning/folia-ai.md#歌词分词) | [歌曲主题](planning/folia-ai.md#歌曲主题) |
| 本地模型 | [音乐分析](planning/folia-ai.md#本地推理) | [分轨、笔顺与 MNN](planning/folia-ai.md#分轨调音台笔顺与原生推理) |
| 版本演进 | [产品规划](planning/product-roadmap.md) | [媒体能力建议](architecture/media-capabilities.md) |
| 历史资料 | [迁移进度](planning/progress.md) | [早期发布记录](planning/release-history.md) |

</details>

## 兼容性与证据

**先核对版本、样本和运行环境。** 音源清单说明有哪些入口，联网报告只记录当次抽样。搜索命中、能播放、能完整下载和本地能回放要分别判断。

### 按音源核查

| 音源 | 接口与数据 | 可用性与复测 |
| --- | --- | --- |
| 酷狗 | [接口排查](reports/kugou-api-audit.md) | [榜单、听书与下载](reports/kugou-full-verification.md) |
| 网易云 | [缺项与修复](reports/netease-api-audit.md) | [接入实测](reports/netease-api-verification.md) |
| QQ 音乐 | [接口排查](reports/qq-api-audit.md) | [逐项复测](reports/qq-api-audit.md#接入后逐项复测) |
| 酷我 | [接入前记录](reports/kuwo-api-audit.md#接入前排查记录) | [接入验收](reports/kuwo-api-audit.md#接入与验收) |
| 咪咕 | [接口排查](reports/migu-api-audit.md) | [播放与下载](reports/migu-api-verification.md) |
| 千千音乐 | [接口排查](reports/qi-api-audit.md) | [推荐与分页](reports/qi-api-audit.md#推荐与分页) |
| 喜马拉雅 | [官网接口](reports/ximalaya-api-audit.md) | [节目与 FM 收听](reports/ximalaya-integration.md) |
| 哔哩哔哩 | [音乐与视频入口](guides/library.md#哔哩哔哩音乐和视频) | [旧歌单、投稿与画质](reports/bilibili-api-audit.md#旧歌单投稿和画质复测) |

<details>
<summary>歌单缺曲、分页、封面与曲谱</summary>

| 对象 | 核查内容 | 相关记录 |
| --- | --- | --- |
| 酷狗曲库 | [资料修复](reports/kugou-api-verification.md) | [登录与同步](reports/source-account-verification.md#酷狗媒体与汽水扫码复测) |
| 酷狗评论 | [评论实体排查与接入](reports/kugou-comment-api-audit.md) | [登录后发表评论](guides/library.md#登录后发表评论) |
| 酷狗曲谱 | [曲谱与特殊榜](reports/kugou-scores.md) | [简谱与尤克里里](reports/kugou-reader.md) |
| 网易云 | [歌单缺曲与分页](reports/netease-api-audit.md#歌单缺曲与分页) | [节目与时间文本](reports/netease-api-audit.md#节目详情与时间文本) |
| QQ 音乐 | [批量补全与身份](reports/qq-api-audit.md#批量补全与身份校验) | [搜索与节目](reports/qq-api-audit.md#搜索与节目) |
| 酷我榜单 | [逐页结果](reports/kuwo-api-audit.md#榜单逐页结果) | [复测方法](reports/kuwo-api-audit.md#回归与复测方法) |
| 酷我歌手 | [全量翻页](reports/kuwo-api-audit.md#歌手单曲全量翻页验收) | [网页回退](reports/kuwo-api-audit.md#歌手单曲网页回退复验) |
| 咪咕 | [曲目与封面](reports/migu-api-audit.md#曲目补全与封面) | [MV 搜索与详情](reports/migu-api-audit.md#mv-搜索与详情) |
| 千千音乐 | [链接与旧编号](reports/qi-api-audit.md#链接与旧编号) | [歌词与批量补全](reports/qi-api-audit.md#歌词与批量补全) |
| 喜马拉雅 | [专辑与单期目录](reports/ximalaya-api-audit.md#专辑与单期目录) | [直播电台](reports/ximalaya-api-audit.md#直播电台) |
| 哔哩哔哩 | [歌单与收藏夹](reports/bilibili-api-audit.md#歌单缺曲与收藏夹) | [音乐发现与分区](reports/bilibili-api-audit.md#音乐发现与分区) |

喜马拉雅接口可用[联网测试脚本](../tests/live/ximalaya-audit.mjs)复查。

</details>

<details>
<summary>账号登录、个人推荐与收藏</summary>

| 核查内容 | 入口 |
| --- | --- |
| 各平台登录方式和个人栏目 | [接口与权限范围](reports/account-api-audit.md) |
| 网易云账号限制 | [登录实测](reports/source-account-verification.md#网易云实测) |
| 酷狗媒体与汽水音乐扫码 | [专项复测](reports/source-account-verification.md#酷狗媒体与汽水扫码复测) |
| 喜马拉雅与新增推荐 | [上游接口核查](reports/upstream-recommendations.md) |
| 音悦台访客身份、1102 与艺人搜索 | [访客与官网会话](reports/yinyuetai.md) |
| 酷我、好看视频和咕咕音乐等站点 | [六站初测](reports/website-sessions.md) |
| 官网账号的个人推荐与收藏 | [登录后实测](reports/website-accounts.md) |
| HiFiTi、发姐与音悦台 | [后续复测](reports/community-accounts.md) |
| 我的收藏 | [分类、搜索与性能](reports/favorites.md) |

</details>

### 按功能核查

<details>
<summary>搜索、推荐与评论</summary>

| 范围 | 方法与历史 | 测试结果 |
| --- | --- | --- |
| 多音源搜索 | [相关度排序](planning/search-relevance.md) | [逐源验证](reports/search-refactor.md) |
| 搜索入口 | [早期抽样](reports/search-check.md) | [九个入口复测](reports/search-recovery.md) |
| 按 ID 打开 | [桌面联网脚本](../tests/live/search-id.mjs) | [55 种组合和追加样本](reports/search-id-live.md) |
| 推荐筛选 | [动态标签](reports/recommendation-check.md) | [栏目联网复测](reports/recommendation-tabs.md) |
| 评论 | [Java 功能对照](parity/comments-parity.md) | [登录与评论](guides/library.md#登录后发表评论) |

</details>

<details>
<summary>歌曲、MV、批量下载与播客</summary>

| 排查方向 | 阅读入口 |
| --- | --- |
| 播放地址与实际音质 | [Java 取流对照](reports/resolver-parity.md)、[音质核验](reports/quality-verification.md)和[逐音源及 LX 回退实测](reports/quality-fallback-live.md) |
| 副歌与关联视频 | [副歌识别](reports/chorus.md)和[关联 MV](reports/mv-association-check.md) |
| 原音源与本地回放 | [直连下载](reports/direct-audio.md)和[双无损偏好](reports/download-parity.md) |
| 换源与失败恢复 | [下载重试](reports/download-recovery.md)和[元数据保留](reports/download-retention.md) |
| 下载管理 | [跨平台任务实测](reports/download-center-live.md) |
| 整个目录播放 | [封面播放与逐源分页](reports/directory-play-live.md) |
| 整个目录下载 | [分页与入队](reports/directory-download-live.md)和[保存位置、暂停与回放](reports/directory-downloads.md) |
| 公开播客 | [RSS、Atom 与续播](reports/podcast-downloads.md) |
| 外部解析 | [多格式导入](reports/source-packages.md)、[LX 脚本](reports/lx-source-audit.md)和[musicdl 故障恢复](reports/musicdl-download-check.md) |
| 历史样本 | [早期播放抽样](reports/media-playback-check.md)和[历史取流对照](reports/java-search-media-check.md) |

</details>

<details>
<summary>音效、输出设备与 ViPER 参数</summary>

| 对象 | 核查内容 |
| --- | --- |
| 播放引擎与设备 | [直放、转码和 HLS](reports/effect-matrix.md)及[测量数据](reports/data/effect-matrix.json) |
| ViPER 预设 | [参数对照](reports/viper-reference.md)与[九条音频路径](reports/data/viper-parity.json) |
| 算法校准 | [功能和叠加](reports/viper-parity.md)与[驱动输出](reports/viper-driver.md) |
| 耳机、混响、电子管 | [延迟与响应](reports/viper-focus.md) |
| 双耳相位、真峰值 | [声场与中断恢复](reports/viper-space.md) |
| PCM 启动与快速切换 | [叠加波形](reports/viper-stack.md) |

</details>

<details>
<summary>歌词格式、字幕、Folia 与窗口</summary>

| 对象 | 核查内容 |
| --- | --- |
| 歌词显示 | [Java 对照](parity/lyrics-parity.md)与[Lyricify 高亮和滚动](reports/lyricify-lyrics-motion.md) |
| 格式范围 | [格式调查](reports/lyric-format-landscape.md)与[缺口样本](reports/lyric-format-audit.md) |
| 导入与回读 | [歌词导入](reports/lyric-import-verification.md)与[字幕语料](parity/caption-compatibility.md) |
| 歌词工程 | [PK2、RLF、LRCv2](reports/lyric-projects.md)与[JoyHack、ELYR、PK3](reports/rhythmica-projects.md) |
| Folia 0.8.6 | [第四轮入口与实测](reports/folia-086-round4.md)、[移植结果与逐项验证](reports/folia-086-port.md)、[总评与复现结果](reports/folia-086-audit.md)、[功能与设计明细](reports/folia-086-details.md)和[设置与分享码](reports/folia-086-settings.md) |
| Folia 设置 | [差异清单](reports/folia-settings-gap.md)与[逐项验证](reports/folia-settings-checks.md) |
| Folia 渲染 | [播放与歌词](reports/folia-player-review.md)和[窗口与舞台](reports/folia-window-review.md) |
| 平台与数据 | [macOS 与 WebGL2](reports/folia-macos-gpu.md)和[存储迁移](reports/folia-storage-review.md) |
| 视频与悬浮界面 | [透明歌词视频与 MOV、WebM 编码选择](guides/lyrics-and-sources.md#导出透明歌词视频) · [整曲导出实测](reports/folia-settings-checks.md#整曲透明歌词视频) · [主题、歌词与全屏避让](reports/theme-lyrics-island-review.md) |

</details>

<details>
<summary>设置、快捷键与 Java 迁移</summary>

| 对象 | 阅读入口 |
| --- | --- |
| 设置 | [当前版本验收](reports/settings-acceptance.md)与[Java 设置对照](parity/settings-parity.md) |
| 12 月 29 日改动复核 | [频谱可见性、回顶布局、歌词与检索实测](reports/review-2026-12-29.md) |
| 键盘 | [全局快捷键](reports/command-shortcuts.md)与[列表快捷键](reports/list-shortcuts.md) |
| 迁移范围 | [文档逐篇对照](parity/java-docs.md)和[早期记录](parity/parity.md) |
| 功能差异 | [界面对照](parity/java-next-comparison.md)和[功能复核](parity/java-audit.md) |
| 接口与实现 | [待迁移功能](reports/java-catalogue-gaps.md)和[实现验证](parity/java-next-implementation.md) |
| 有声内容 | [喜马拉雅与猫耳播放](parity/java-next-spoken.md) |

</details>

### 原始材料

| 入口 | 用途 |
| --- | --- |
| [各版验收记录](reports/verification.md) | 按版本定位当时的结论和环境 |
| [抽样数据](reports/data/) | 查看报告引用的原始结果 |
| [历史数据](reports/history/) | 复核旧版样本，避免将早期结果当作当前能力 |
| [界面截图](screenshots/README.md) | 按使用场景查看播放、曲库、报告和外观，另附完整截图目录 |

## English

Start with the [English manual](../README.en.md) for installation, playback, shortcuts and backups. Most design notes and test reports are in Chinese.

| Topic | What the English section covers |
| --- | --- |
| [Report an issue](guides/issues.md#report-an-issue) | Choose a form, describe a problem and protect private data |
| [Interface gallery](screenshots/README.md) | See playback, discovery, reporting and [card materials](screenshots/card-materials.png) |
| [Playback history](guides/history.md#playback-history) | Search the timeline and resume a session |
| [Listening report](guides/annual.md#listening-report) | Explore listening patterns and protect poster privacy |
| [Lyrics and sources](guides/lyrics-and-sources.md#english) | Choose lyric formats, quality and custom sources |
| [Source tree](project-layout.md#development-layout) | Find modules, tests and build tools |
| [Provider modules](architecture/source-modules.md#english-summary) | Add a source and verify its integration |
| [Optional donations](guides/donation.md#english) | Find ways to support the project |
