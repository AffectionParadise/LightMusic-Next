![LightMusic-Next 桌面播放器](assets/lightmusic.svg)

# LightMusic-Next 文档中心

[中文首页](../README.md) · [English](../README.en.md) · [下载](https://github.com/AffectionParadise/LightMusic-Next/releases/latest) · [中文发行说明](release.md) · [反馈](https://github.com/AffectionParadise/LightMusic-Next/issues)

| 第一次听歌 | 换电脑或升级 | 参与开发 |
| --- | --- | --- |
| [选择安装包](architecture/platforms.md) → [首次使用指南](guides/widgets.md#首次使用指南) → [导入音乐](guides/library.md) → [播放和歌词](guides/playback.md) | [找到资料目录](guides/backup.md) → [检查更新与回滚](updating.md) | [搭建环境](development.md) → [定位源码](project-layout.md) → [AI 协作指南](../AGENTS.md) |

**支持轻音**　[自愿捐赠与隔空碰杯](guides/donation.md) · [Optional donations](guides/donation.md#english)

**播放历史**　[查找和续听、按收听片段回顾、生成所选报告、保存歌单和管理隐私](guides/history.md) · [Playback history](guides/history.md#playback-history)

**听歌报告**　用[日期选择器](screenshots/listening-dates.png)切换时间范围，按[天数与星期时段](guides/annual.md#找回常听的歌)找歌，[比较收听变化](guides/annual.md#比较收听变化)，查看[曲库分布](guides/annual.md#查看曲库分布)、[片段与来源](guides/annual.md#查看播放明细统计)和[播放行为](guides/annual.md#读懂播放行为)。另见[沉浸回顾](screenshots/annual-story.png)、[海报预览](screenshots/annual-studio.png)和[统计与隐私说明](guides/annual.md)。

[使用手册](#使用手册)　·　[开发与维护](#开发与维护)　·　[兼容性与证据](#兼容性与证据)　·　[English](#english)

## 使用手册

| 你想做什么 | 起点 | 进一步阅读 |
| --- | --- | --- |
| 整理音乐、找歌、收藏公开歌单 | [曲库、搜索与推荐](guides/library.md) · [目录监听和在线补全](guides/local-library.md) | [按来源查入口](architecture/source-matrix.md) · [队列和菜单](guides/widgets.md) |
| 播放、练习、看 MV、保存文件 | [播放与下载](guides/playback.md) · [下载整个目录](guides/playback.md#下载整个目录) · [命令面板](guides/playback.md#命令面板) · [英文命令速查](guides/playback.md#英文命令速查) · [副歌与高潮标记](guides/playback.md#进度条上的歌曲片段) · [播放控制](guides/playback.md#播放控制) · [智能混音与本地模型](guides/automix.md) · [AutoMix 样本实测](reports/automix.md) · [ViPER 风格与脉冲响应](guides/playback.md#viper-风格) · [导入 V4A](guides/playback.md#导入-v4a-预设) · [按输出切换与导出 V4A](guides/playback.md#设备切换与-v4a-导出) · [V4A 参数对照](reports/viper-reference.md) · [DDC 耳机校正](guides/playback.md#ddc-耳机校正) · [沉浸式封面](guides/playback.md#沉浸式封面) | [章节、家庭媒体库、字幕与离线工具](architecture/media-implementation.md) |
| 调整窗口或设置动态壁纸 | [桌面](guides/desktop.md) | [Windows 任务栏播放控制](guides/desktop.md#windows-任务栏播放控制)、主窗口缩放、托盘、全屏、Folia 和多显示器 |
| 接入直播、外部播放器或音乐服务器 | [连接与集成](guides/connections.md) · [账号、歌词内嵌与媒体库技术说明](architecture/account-media.md) · [实测记录](reports/account-media-verification.md) | OBS、歌词接口、Stage API、PlayerCap、Now Playing、自建媒体库、Folia 同步和 Discord |
| 调整软件行为 | [设置速查](guides/settings.md) · [按任务找设置](guides/settings.md#按任务找设置) | [音源管理](guides/lyrics-and-sources.md#lx-自定义音源) · [动画与性能](guides/settings.md#动画与性能) · [运行日志与内存监控](guides/settings.md#运行日志与内存监控) · [开发者与资源检查](guides/settings.md#开发者与资源检查) · [默认按键](../README.md#默认快捷键) · [全局快捷键实测](reports/command-shortcuts.md) · [列表快捷键验收](reports/list-shortcuts.md) · [推荐音效与声学适配](guides/widgets.md#推荐音效与声学适配) · [快捷键与控件](guides/widgets.md#均衡器和输入控件) |
| 给歌曲加注音、译文或逐字效果 | [歌词读取与格式优先级](guides/lyrics-and-sources.md) · [AMLL 与 Lyricify](guides/lyrics-and-sources.md#amll-与-lyricify) | [桌面歌词](guides/widgets.md#桌面歌词) · [普通歌词参数](guides/lyrics-and-sources.md#在普通播放页跟唱和阅读) · [Folia 参数](../third-party/folia/README.md#按效果调节) · [样式清单](../third-party/folia/README.md#歌词样式一览) · [定时停止与精确输入](guides/playback.md#定时停止与精确输入) |
| 找字幕格式或转换方案 | [按场景选择格式](guides/lyrics-subtitle-formats.md) | [按后缀和软件名查找](guides/subtitle-format-index.md) · [样本回读](parity/caption-compatibility.md) |
| 播放时在其他窗口上方看歌词、切歌 | [音乐岛与专注模式](guides/widgets.md#音乐岛) | [迷你模式设置](guides/widgets.md#迷你播放器) · [桌面歌词](guides/widgets.md#桌面歌词) |
| 在音乐岛控制网易云音乐、QQ 音乐等播放器 | [跟随 Windows 播放器](guides/widgets.md#跟随-windows-播放器) | [任务栏贴靠与恢复](guides/widgets.md#音乐岛) |
| 换主题、字体、背景和频谱 | [外观与动效](guides/appearance.md) · [播放底栏背景](guides/appearance.md#播放底栏背景) · [Folia 随机样式与播放选项](guides/appearance.md#播放与歌词) | [交互规范](architecture/interaction.md) · [逐屏动效验收](reports/ui-motion-visual-review.md) |
| 登录音源、查看个人推荐或同步喜欢 | [扫码登录、刷新二维码、退出与同步](reports/source-account-verification.md#从哪里进入) | [音悦台 Android 访客、官网会话、1102 与艺人搜索实测](reports/yinyuetai.md) · [HiFiTi、发姐与音悦台后续实测](reports/community-accounts.md) · [酷我、好看视频与咕咕音乐等六站初测](reports/website-sessions.md) · [官网账号、个人推荐和收藏实测](reports/website-accounts.md) · [喜马拉雅登录、各源上游与新增推荐](reports/upstream-recommendations.md) · [各音源登录方式、个人栏目和上游实测](reports/account-api-audit.md) · [酷狗播放与汽水扫码](reports/source-account-verification.md#酷狗媒体与汽水扫码复测) · [网易云实测与限制](reports/source-account-verification.md#网易云实测) · [接入设计与上游清单](planning/source-account-integration.md) |
| 比较版本或管理 LX 脚本 | [音质与手动换源](guides/lyrics-and-sources.md#无损偏好与手动换源) | [LX 导入与备份](guides/lyrics-and-sources.md#lx-自定义音源) · [musicdl 备用接口](guides/musicdl.md) |
| 清理缓存或换电脑 | [存储与备份](guides/storage.md) | [备份资料与回滚导入](guides/backup.md) |
| 处理播放失败、丢失文件或异常退出 | [按现象排障](guides/troubleshooting.md) | [找回下载](guides/playback.md#找回已有下载) · [恢复资料](guides/backup.md) |

## 开发与维护

- **环境和交付** · [开发、构建与复验](development.md) · [代码目录与依赖](project-layout.md) · [更新通道、提醒和续传](updating.md#更新通道和下载管理) · [更新与传输验证](reports/update-transfer.md) · [发布和更新](updating.md) · [资源出处与鸣谢](credits.md)
- **协作与提交** · [AI 协作指南](../AGENTS.md) · [Git 提交说明格式](commit-messages.md) · [发布时核对逐条变更](updating.md#中文发布说明)
- **性能与内存** · [响应速度与内存优化技术方案](planning/performance.md) · [大曲库、播放历史与进程内存基线](reports/performance-audit.md) · [优化验收与前后对照](reports/performance-acceptance.md)
- **程序结构** · [架构与调用路径](architecture/architecture.md) · [冗余文件与代码审计](reports/redundancy-audit.md) · [来源拆装](architecture/source-modules.md) · [播放管线与 Java 的差异](architecture/java-runtime.md) · [AutoMix 技术实现与 Folia、HyPlayer 对照](architecture/automix.md)
- **界面和渲染** · [控件、窗口和资源页](architecture/interaction.md) · [歌词实现说明](guides/apple-music-lyrics.md) · [可交互示例](guides/apple-music-lyrics.html) · [原生录屏对照](guides/lyrics-native.md) · [Apple Music 歌词列表设计差异与实测](reports/apple-music-lyrics-review.md) · [Lyricify 高亮与滚动](reports/lyricify-lyrics-motion.md)
- **Folia AI** · [上游功能与轻音移植方案](planning/folia-ai.md) · [歌词分词](planning/folia-ai.md#歌词分词) · [歌曲主题](planning/folia-ai.md#歌曲主题) · [音乐分析](planning/folia-ai.md#本地推理) · [调音台、笔顺与 MNN](planning/folia-ai.md#分轨调音台笔顺与原生推理) · [移植与设备验证](reports/folia-ai-port.md)
- **音源账号** · [登录后各模块入口和界面设计](planning/source-account-ui.md) · [离线交互原型](planning/source-account-ui.html) · [逐项验收](planning/source-account-ui.md#逐项验收)
- **首次使用指南** · [操作说明](guides/widgets.md#首次使用指南) · [设计与实施清单](planning/quick-start.md) · [交互原型](planning/quick-start.html) · [逐项验收记录](reports/quick-start.md)
- **播放队列** · [现状评估与改进建议](planning/queue-review.md) · [队列交互原型](planning/queue-review.html)
- **听歌报告** · [统计维度评估与技术设计](planning/listening-insights.md) · [离线交互样例](planning/listening-insights.html) · [验收清单](planning/listening-insights.md#验收清单)
- **音乐岛** · [现有操作](guides/widgets.md#音乐岛) · [窗口位置与移动设计](planning/music-island.md) · [16 项验收](reports/music-island.md) · [可拖动原型](planning/music-island.html) · [Windows 桌面实测](reports/island-windows.md)
- **定时停止** · [现有操作](guides/playback.md#定时停止与精确输入) · [功能评估与改进建议](planning/sleep-timer-review.md)
- **维护计划** · [媒体能力建议](architecture/media-capabilities.md) · [产品规划](planning/product-roadmap.md) · [迁移进度](planning/progress.md) · [旧版记录](planning/release-history.md)。计划和历史文档中的版本、用语、未完成项均保留各自的时间背景。

## 兼容性与证据

**先看测试对象，再看结论。** 来源清单描述入口，网络报告记录一次抽样，合成媒体用于重复检查流程。某首歌一次成功不代表该站所有作品都能播放或下载。

| 范围 | 对照与实测 |
| --- | --- |
| 酷狗 | [接口排查](reports/kugou-api-audit.md) · [第一轮资料修复](reports/kugou-api-verification.md) · [往期榜单、听书、完整播放和下载](reports/kugou-full-verification.md) · [公开谱例、特殊榜与旧歌单缺项](reports/kugou-scores.md) · [读谱、简谱、尤克里里和榜单复测](reports/kugou-reader.md) |
| 网易云 | [接口排查与数据修复建议](reports/netease-api-audit.md) · [接入实测与限制](reports/netease-api-verification.md) · [歌单缺曲与分页](reports/netease-api-audit.md#歌单缺曲与分页) · [节目详情与时间文本](reports/netease-api-audit.md#节目详情与时间文本) |
| 喜马拉雅 | [FM 直播、节目目录与收听验证](reports/ximalaya-integration.md) · [官网接口排查与数据修复建议](reports/ximalaya-api-audit.md) · [分集目录](reports/ximalaya-api-audit.md#专辑与单期目录) · [直播电台](reports/ximalaya-api-audit.md#直播电台) · [联网复测](../tests/live/ximalaya-audit.mjs) |
| 千千音乐 | [接口排查与数据修复建议](reports/qi-api-audit.md) · [链接与旧编号](reports/qi-api-audit.md#链接与旧编号) · [歌词与批量补全](reports/qi-api-audit.md#歌词与批量补全) · [推荐与分页](reports/qi-api-audit.md#推荐与分页) |
| QQ 音乐 | [接入与逐项实测](reports/qq-api-audit.md#接入后逐项复测) · [接口排查](reports/qq-api-audit.md) · [批量补全与身份校验](reports/qq-api-audit.md#批量补全与身份校验) · [搜索与节目](reports/qq-api-audit.md#搜索与节目) |
| 咪咕音乐 | [接口修复及播放下载复测](reports/migu-api-verification.md) · [接口排查与数据修复建议](reports/migu-api-audit.md) · [曲目补全与封面](reports/migu-api-audit.md#曲目补全与封面) · [MV 搜索与详情](reports/migu-api-audit.md#mv-搜索与详情) |
| 酷我 | [接入与验收](reports/kuwo-api-audit.md#接入与验收) · [榜单逐页结果](reports/kuwo-api-audit.md#榜单逐页结果) · [歌手全量翻页](reports/kuwo-api-audit.md#歌手单曲全量翻页验收) · [前两页补验](reports/kuwo-api-audit.md#歌手单曲网页回退复验) · [复测方法](reports/kuwo-api-audit.md#回归与复测方法) · [原始排查记录](reports/kuwo-api-audit.md#接入前排查记录) |
| 我的收藏 | [分类、搜索与整理](guides/library.md#我的收藏) · [逐项验收与性能对照](reports/favorites.md) |
| 哔哩哔哩 | [使用入口](guides/library.md#哔哩哔哩音乐和视频) · [旧歌单、投稿与画质复测](reports/bilibili-api-audit.md#旧歌单投稿和画质复测) · [歌单缺曲与收藏夹](reports/bilibili-api-audit.md#歌单缺曲与收藏夹) · [音乐发现与分区](reports/bilibili-api-audit.md#音乐发现与分区) |
| 与 Java 版的关系 | [待迁移功能与 API 实测](reports/java-catalogue-gaps.md) · [文档主题逐篇对照](parity/java-docs.md) · [迁移进度与逐项实测](parity/java-next-implementation.md) · [喜马拉雅与猫耳播放实测](parity/java-next-spoken.md) · [功能与界面迁移报告](parity/java-next-comparison.md) · [功能复核](parity/java-audit.md) · [设置明细](parity/settings-parity.md) · [早期迁移记录](parity/parity.md) |
| 搜索、推荐和评论 | [全部音源相关度排序方案](planning/search-relevance.md) · [搜索界面与宽窄屏布局](planning/search-ui.md) · [九个入口复测](reports/search-recovery.md) · [搜索重构与逐源验证](reports/search-refactor.md) · [早期搜索实测](reports/search-check.md) · [搜索评估与整改建议](planning/search-redesign.md) · [推荐栏目在线复测](reports/recommendation-tabs.md) · [动态标签](reports/recommendation-check.md) · [评论](parity/comments-parity.md) · [分站历史](architecture/sources.md) |
| ViPER 风格 | [功能及算法对照、叠加与复测](reports/viper-parity.md) · [九条音频路径的逐项数据](reports/data/viper-parity.json) · [原版驱动输出与校准结果](reports/viper-driver.md) · [虚拟耳机、混响、电子管与延迟实测](reports/viper-focus.md) · [双耳相位、真峰值与中断恢复](reports/viper-space.md) · [PCM 启动、快速切换与叠加波形](reports/viper-stack.md) |
| 音效与输出 | [直放、转码、HLS 与三种输出模式实测](reports/effect-matrix.md) · [逐项测量数据](reports/data/effect-matrix.json) |
| 歌曲和 MV | [副歌识别与提前分析](reports/chorus.md) · [原音源下载与本机回放](reports/direct-audio.md) · [歌曲下载与换源复测](reports/download-recovery.md) · [换源资料与重播缓存](reports/download-retention.md) · [下载中心逐源与跨平台实测](reports/download-center-live.md) · [无损偏好下逐源比较播放与下载](reports/download-parity.md) · [Java 取链、在线实播、完整下载与本机回放](reports/resolver-parity.md) · [关联 MV 实测](reports/mv-association-check.md) · [音质核验](reports/quality-verification.md) · [历史取流对照](reports/java-search-media-check.md) · [早期播放抽样](reports/media-playback-check.md) |
| 目录播放 | [封面播放、逐源联网分页、不可用曲目和测试音实听](reports/directory-play-live.md) |
| 目录下载 | [两种保存位置、分页、暂停恢复和逐源回放](reports/directory-downloads.md) · [联网分页、不可下载曲目和隔离入队验收](reports/directory-download-live.md) |
| 公开播客 | [RSS 与 Atom 订阅、单集下载和重启续播实测](reports/podcast-downloads.md) |
| 外部解析 | [LX 脚本](reports/lx-source-audit.md) · [musicdl 下载及故障恢复](reports/musicdl-download-check.md) |
| 歌词与回放 | [歌词对照](parity/lyrics-parity.md) · [歌词格式缺口与复现样本](reports/lyric-format-audit.md) · [歌词格式调查](reports/lyric-format-landscape.md) · [歌词导入实测](reports/lyric-import-verification.md) · [PK2、RLF 与 LRCv2 样本验证](reports/lyric-projects.md) · [真实 RLF、JoyHack、ELYR 与 PK3](reports/rhythmica-projects.md) · [字幕语料](parity/caption-compatibility.md) |
| 听歌报告 | [统计边界与桌面验证](reports/annual.md) · [使用与隐私](guides/annual.md) |
| 设置与功能对照 | [全项目设置逐项验收](reports/settings-acceptance.md) · [Folia 设置对照原表](reports/folia-settings-gap.md) · [逐项实现与验证](reports/folia-settings-checks.md) · [当前设置速查](guides/settings.md) |
| Folia 源码复核 | [播放与歌词](reports/folia-player-review.md) · [窗口与舞台](reports/folia-window-review.md) · [macOS 动效与 WebGL2](reports/folia-macos-gpu.md) · [存储与迁移](reports/folia-storage-review.md) · [整曲透明视频](reports/folia-settings-checks.md#整曲透明歌词视频) |
| 主题、歌词与音乐岛复核 | [主题预置、歌词嵌入和全屏避让](reports/theme-lyrics-island-review.md) |
| 原始材料 | [各版验收记录](reports/verification.md) · [抽样数据](reports/data/) · [历史数据](reports/history/) · [界面截图](screenshots/) |

## English

[Listening report](guides/annual.md#listening-report) covers date selection, the listening calendar, track history, story controls, playback and poster privacy.

Start with the [English manual](../README.en.md). It covers installation, library management, playback, all settings pages, keyboard shortcuts, migration, diagnostics and builds. English technical notes are available for [lyrics, quality and LX](guides/lyrics-and-sources.md#english), [the source tree](project-layout.md#development-layout) and [provider modules](architecture/source-modules.md#english-summary). The full design references and test reports above are in Chinese.
