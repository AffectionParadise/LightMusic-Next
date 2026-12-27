# Java 3.1 文档与 Next 阅读对照

[文档中心](../README.md)

核对配置差异时看[设置逐项核对](settings-parity.md)。判断功能是否生效时，结合[运行时验证](../architecture/java-runtime.md)与[功能复核](java-audit.md)。

对照基线为 Java 仓库提交 `5f2ce0fe`，范围是两份首页、14 篇专题和两份发行说明。下表按原文的阅读任务指向 Next 的说明。设计提案、历史验收和当前可用功能各有时间范围。要判断某一功能是否可用，先查当前指南，再看相应平台和样本的实测记录。

## 用户手册

| Java 原文 | 关注点 | Next 对应章节 |
| --- | --- | --- |
| [中文首页](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/README.md) | 下载、使用与常见问题 | [安装](../architecture/platforms.md)、[设置](../guides/settings.md)、[排障](../guides/troubleshooting.md) |
| 其余首页章节 | 界面、能力、数据、开发、结构、反馈、鸣谢与许可 | [中文首页](../../README.md) |
| [English manual](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/README.en.md) | 同一套任务的英文操作名、平台与构建指引 | [English manual](../../README.en.md) · [English index](../README.md#english) |

## 桌面交互

| Java 原文 | 对照细节 | Next 对应章节 |
| --- | --- | --- |
| [工具栏](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/toolbar-review.md) | 当前页面、资源、选中项与全局命令的作用范围，播放栏与浮窗的主次操作 | [工具栏层级](../architecture/interaction.md#按作用范围安排控件) · [下载管理](../guides/playback.md#下载管理) |
| [组合框与菜单](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/combo-menu-design.md) | 单值选择、即时命令、层级菜单、展开方向与键盘路径 | [选择与弹层](../architecture/interaction.md#选择菜单与弹层) · [控件示例](../guides/widgets.md) |
| [基础控件](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/control-design.md) | 连续值调整、按钮状态、确认对象、取消路径与文件影响 | [进度与音量](../guides/widgets.md) · [确认对话框](../../src/renderer/src/ui/DecisionDialog.tsx) |
| [资源页](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/resource-page-design.md) | 实体层级、页面切换、加载与失败、当前列表和批量操作 | [浏览流程](../guides/library.md#搜索与推荐怎么选) · [详情与列表](../architecture/interaction.md#资源详情与列表) |
| [歌曲标识](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/track-badges-design.md) | 来源、格式、质量的语义，深浅图形、标签回退和证据 | [标识规则](../architecture/interaction.md#标识和音质) · [音质实测](../reports/quality-verification.md) |
| [播放页](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/playback-design.md) | 封面与曲目信息、缩放、进度、歌词浏览、切换场景和可访问性 | [播放与练习](../guides/playback.md) · [外观](../guides/appearance.md) · [普通歌词设计](../guides/apple-music-lyrics.md) |
| [桌面歌词](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/desktop-lyrics-design.md) | 三种布局、长句、副行、工具条、同步、性能和窗口找回 | [桌面歌词操作](../guides/widgets.md#桌面歌词) · [独立窗口验收](../architecture/interaction.md#独立窗口) |
| [迷你播放器](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/mini-player-design.md) | 收起和扩展操作、手势、焦点、贴边、宽度和过渡 | [迷你窗操作](../guides/widgets.md#迷你播放器) · [窗口逻辑](../../src/core/mini.ts) |
| [频谱](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/spectrum-design.md) | 布局、信号处理、刷新、峰值、可见性和静态预览 | [频谱参数](../guides/appearance.md#播放频谱) · [采样与绘制](../architecture/interaction.md#播放歌词与频谱) |
| [视频](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/video-review.md) | 打开与退出、声音、字幕、全屏、缓存、异常恢复和验收范围 | [视频与字幕](../guides/playback.md#视频和字幕) · [媒体实现](../architecture/media-implementation.md) · [歌曲关联 MV 实测](../reports/mv-association-check.md) |

## 架构与发布

| Java 原文 | 对照细节 | Next 对应章节 |
| --- | --- | --- |
| [架构审查](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/architecture-review.md) | 依赖方向、模块所有权、调用路径和验收优先级 | [状态边界](../architecture/architecture.md#状态由谁持有) · [验证矩阵](../development.md#按改动选择验证) |
| [包与职责](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/package-architecture.md) | 线程、持久化、队列、配置、推荐和分页 | [目录职责](../project-layout.md#目录职责) · [请求与媒体流](../architecture/architecture.md#从来源到可播放媒体) |
| [结构调整路线](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/structure-roadmap.md) | 功能拆分、来源扩展、动态标签、移除验证和阶段验收 | [模块拆装](../architecture/source-modules.md) · [入口表](../architecture/source-matrix.md) · [推荐标签复核](../reports/recommendation-check.md) |
| [运行时迁移](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/jdk-migration.md) | SDK、复验、打包、性能基线、更新与回滚 | [开发与交付](../development.md) · [平台限制](../architecture/platforms.md) · [签名与恢复](../updating.md) |
| [3.0 发行说明](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/releases/3.0.md) | 歌词、连续播放、找歌、队列、桌面适配和升级准备 | [播放与队列](../guides/playback.md#播放栏与队列) · [旧版记录](../planning/release-history.md) |
| [3.1 发行说明](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/docs/releases/3.1.md) | 运行时更换、手动升级、歌词和曲库变化 | [从 Java 版迁移](../guides/backup.md#从-java-版迁移) · [Next 发行说明](../release.md) |

## 迁移时最容易混淆的地方

- **安装与更新**。Java 3.1 的 JDK 25 Windows 便携包和旧版手动升级步骤只适用于 Java 产品线。Next 按 Windows、macOS、Linux 和两种架构分包。Java 的运行时性能测试只代表当时的环境。
- **资料**。保留 `config.lmd`、主题素材、下载和原始媒体，先在 Next 创建备份，再按导入选项选择范围。检查路径、快捷键、播放位置和恢复结果。两个应用各自管理资料目录。
- **歌词**。Java 文档按 LML、LRC、内嵌歌词介绍本地读取。Next 优先处理本次手选，再比较同名文件和内嵌歌词的时间精度，包含旧 LML 的回退规则。具体例子见[本地读取顺序](../guides/lyrics-and-sources.md#本地歌曲怎么选歌词)。
- **动效**。Java 文档列 56 种 Folia 动效并说明首次准备 Chromium。Next 的[样式目录](../../src/shared/catalog.json)包括普通样式与 57 种动效。Chromium 来自 Electron，舞台和模组随包提供。
- **声音**。Java 的 JVM 参数、插件目录和 GStreamer 绑定不能直接用于 Next。Next 采用浏览器媒体元素和 Web Audio，按需使用兼容解码与 Windows 输出进程。声卡协商、流质量和文件编码要分别检查。
- **界面**。Java 的导航名称、快捷菜单和设置分组有版本差异。当前操作请使用「搜索」「推荐」「歌词选项」「更多操作」及 [14 页设置速查](../guides/settings.md)。[按键表](../../README.md#默认快捷键)列出初始绑定，导入后以播放器内显示为准。
