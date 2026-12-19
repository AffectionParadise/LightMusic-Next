![LightMusic-Next 桌面播放器](assets/lightmusic.svg)

# LightMusic-Next 文档中心

[中文首页](../README.md) · [English](../README.en.md) · [下载](https://github.com/AffectionParadise/LightMusic-Next/releases/latest) · [发行说明](release.md) · [反馈](https://github.com/AffectionParadise/LightMusic-Next/issues)

| 第一次听歌 | 换电脑或升级 | 参与开发 |
| --- | --- | --- |
| [选择安装包](architecture/platforms.md) → [导入音乐](guides/library.md) → [播放和歌词](guides/playback.md) | [找到资料目录](guides/backup.md) → [检查更新与回滚](updating.md) | [搭建环境](development.md) → [定位源码](project-layout.md) → [AI 协作指南](../AGENTS.md) |

**听歌报告**　用[日期选择器](screenshots/listening-dates.png)切换时间范围，对比上期时长和[曲目足迹](screenshots/listening-patterns.png)，重播常听单曲。查看[沉浸回顾](screenshots/annual-story.png)、[海报预览](screenshots/annual-studio.png)和[统计与隐私说明](guides/annual.md)。

[使用手册](#使用手册)　·　[开发与维护](#开发与维护)　·　[兼容性与证据](#兼容性与证据)　·　[English](#english)

## 使用手册

| 你想做什么 | 起点 | 进一步阅读 |
| --- | --- | --- |
| 整理音乐、找歌、收藏公开歌单 | [曲库、搜索与推荐](guides/library.md) | [按来源查入口](architecture/source-matrix.md) · [队列和菜单](guides/widgets.md) |
| 播放、练习、看 MV、保存文件 | [播放与下载](guides/playback.md) · [沉浸式封面](guides/playback.md#沉浸式封面) | [章节、家庭媒体库、字幕与离线工具](architecture/media-implementation.md) |
| 调整软件行为 | [设置速查](guides/settings.md) | [动画与性能](guides/settings.md#动画与性能) · [运行日志与内存监控](guides/settings.md#运行日志与内存监控) · [开发者与资源检查](guides/settings.md#开发者与资源检查) · [默认按键](../README.md#默认快捷键) · [推荐音效与声学适配](guides/widgets.md#推荐音效与声学适配) · [快捷键与控件](guides/widgets.md#均衡器和输入控件) |
| 给歌曲加注音、译文或逐字效果 | [歌词读取与格式优先级](guides/lyrics-and-sources.md) | [桌面歌词](guides/widgets.md#桌面歌词) · [Folia 参数](../third-party/folia/README.md#按效果调节) · [样式清单](../third-party/folia/README.md#歌词样式一览) · [定时停止与精确输入](guides/playback.md#定时停止与精确输入) |
| 找字幕格式或转换方案 | [按场景选择格式](guides/lyrics-subtitle-formats.md) | [按后缀和软件名查找](guides/subtitle-format-index.md) · [样本回读](parity/caption-compatibility.md) |
| 换主题、字体、背景和频谱 | [外观与动效](guides/appearance.md) | [迷你窗口](guides/widgets.md#迷你播放器) · [交互规范](architecture/interaction.md) |
| 比较版本或管理 LX 脚本 | [音质与手动换源](guides/lyrics-and-sources.md#无损偏好与手动换源) | [LX 导入与备份](guides/lyrics-and-sources.md#lx-自定义音源) · [musicdl 备用接口](guides/musicdl.md) |
| 处理播放失败、丢失文件或异常退出 | [按现象排障](guides/troubleshooting.md) | [找回下载](guides/playback.md#找回已有下载) · [恢复资料](guides/backup.md) |

## 开发与维护

- **环境和交付** · [开发、构建与复验](development.md) · [代码目录与依赖](project-layout.md) · [发布和更新](updating.md) · [资源出处与鸣谢](credits.md)
- **程序结构** · [架构与调用路径](architecture/architecture.md) · [来源拆装](architecture/source-modules.md) · [播放管线与 Java 的差异](architecture/java-runtime.md)
- **界面和渲染** · [控件、窗口和资源页](architecture/interaction.md) · [歌词实现说明](guides/apple-music-lyrics.md) · [可交互示例](guides/apple-music-lyrics.html) · [原生录屏对照](guides/lyrics-native.md)
- **维护计划** · [媒体能力建议](architecture/media-capabilities.md) · [产品规划](planning/product-roadmap.md) · [迁移进度](planning/progress.md) · [旧版记录](planning/release-history.md)。计划和历史文档中的版本、用语、未完成项均保留各自的时间背景。

## 兼容性与证据

**先看测试对象，再看结论。** 来源清单描述入口，网络报告记录一次抽样，合成媒体用于重复检查流程。某首歌一次成功不代表该站所有作品都能播放或下载。

| 范围 | 对照与实测 |
| --- | --- |
| 与 Java 版的关系 | [文档主题逐篇对照](parity/java-docs.md) · [迁移进度与逐项实测](parity/java-next-implementation.md) · [喜马拉雅与猫耳播放实测](parity/java-next-spoken.md) · [功能与界面迁移报告](parity/java-next-comparison.md) · [功能复核](parity/java-audit.md) · [设置明细](parity/settings-parity.md) · [早期迁移记录](parity/parity.md) |
| 搜索、推荐和评论 | [全部音源相关度排序方案](planning/search-relevance.md) · [搜索界面与宽窄屏布局](planning/search-ui.md) · [九个入口复测](reports/search-recovery.md) · [搜索重构与逐源验证](reports/search-refactor.md) · [早期搜索实测](reports/search-check.md) · [搜索评估与整改建议](planning/search-redesign.md) · [动态标签](reports/recommendation-check.md) · [评论](parity/comments-parity.md) · [分站历史](architecture/sources.md) |
| ViPER 风格 | [功能及算法对照、叠加与复测](reports/viper-parity.md) · [九条音频路径的逐项数据](reports/data/viper-parity.json) · [原版驱动输出与校准结果](reports/viper-driver.md) · [虚拟耳机、混响、电子管与延迟实测](reports/viper-focus.md) · [双耳相位、真峰值与中断恢复](reports/viper-space.md) · [PCM 启动、快速切换与叠加波形](reports/viper-stack.md) |
| 音效与输出 | [直放、转码、HLS 与三种输出模式实测](reports/effect-matrix.md) · [逐项测量数据](reports/data/effect-matrix.json) |
| 歌曲和 MV | [原音源下载与本机回放](reports/direct-audio.md) · [歌曲下载与换源复测](reports/download-recovery.md) · [无损偏好下逐源比较播放与下载](reports/download-parity.md) · [Java 取链、在线实播、完整下载与本机回放](reports/resolver-parity.md) · [关联 MV 实测](reports/mv-association-check.md) · [音质核验](reports/quality-verification.md) · [历史取流对照](reports/java-search-media-check.md) · [早期播放抽样](reports/media-playback-check.md) |
| 外部解析 | [LX 脚本](reports/lx-source-audit.md) · [musicdl 下载及故障恢复](reports/musicdl-download-check.md) |
| 歌词与回放 | [歌词对照](parity/lyrics-parity.md) · [字幕语料](parity/caption-compatibility.md) |
| 听歌报告 | [统计边界与桌面验证](reports/annual.md) · [使用与隐私](guides/annual.md) |
| 原始材料 | [各版验收记录](reports/verification.md) · [抽样数据](reports/data/) · [历史数据](reports/history/) · [界面截图](screenshots/) |

## English

[Listening report](guides/annual.md#listening-report) covers date selection, the listening calendar, track history, story controls, playback and poster privacy.

Start with the [English manual](../README.en.md). It covers installation, library management, playback, all settings pages, keyboard shortcuts, migration, diagnostics and builds. English technical notes are available for [lyrics, quality and LX](guides/lyrics-and-sources.md#english), [the source tree](project-layout.md#development-layout) and [provider modules](architecture/source-modules.md#english-summary). The full design references and test reports above are in Chinese.
