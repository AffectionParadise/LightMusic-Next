# Java 3.1 配置和曲库字段迁移清单

[返回主报告](java-next-comparison.md) · [设置界面逐项记录](settings-parity.md)

跟踪一个字段时，从[数据读取](../../src/core/legacy.ts)开始，检查[选项转换](../../src/core/behavior.ts)，再确认[导入与回滚](../../src/main/library/library.ts)的处理结果。

本表按 Java 的 11 个 Keys 文件及类内顺序展开。共 232 个声明位置，其中 2 个为已注释的旧键，230 个在声明中启用，含 78 个资源字段。不同实体可有同名字段。声明、实际写入、可见设置、可导入值是四种不同统计口径。表中位置链接固定在 Java 3.1 提交。映射表示读到目标属性，仍需通过 [Next 偏好校验](../../src/main/preferences/preferences.ts)。转换表示更改单位、枚举或结构。本机表示建议保留目的设备的设置。

## 按迁移目标选择入口

更新于 2026-12-17。参见[迁移实测记录](java-next-implementation.md)与[导入预览截图](../screenshots/java-next-audit/import-preview.png)。在设置中搜索“导入与备份”。先保存 Java 原始配置和独立备份。“备份列表”导出的 JSON 仅供合并列表，音乐文件仍在原路径。

| 目标 | 操作 |
| --- | --- |
| 迁入播放状态和兼容设置 | “导入旧版目录”选择含 `config.lmd` 的文件夹，或用文件入口选择 LMD，点“完整导入”<br>**需要留意**　预览显示实际来源、新增、合并、缺失、跳过、队列与历史替换数量。核对后再确认。队列与历史会替换，播放暂停。若旧页面可恢复，会开启页面记忆。可取消添加自定义主题与 EQ 预设，当前音效参数仍随完整导入迁移 |
| 主配置不可读 | 存在主文件但读取失败时，自动尝试同目录下追加 .bak 的备份，预览标明实际文件<br>**需要留意**　若缺少主文件，用文件入口直接选择 config.lmd.bak。先核对备份日期 |
| 只合并列表与收藏 | LMD 或 BAK 存在可合并内容时选择“仅合并列表与收藏”。兼容的列表 JSON 默认走这个分支<br>**需要留意**　按列表 ID 和曲目出现次数合并，保留 Next 的队列、历史、播放进度与设置。修改扩展名无法转换格式 |
| 核查结果 | 重启后检查重复歌曲、当前项、进度、收藏、目录、下载关联、主题、音效、快捷键和视频设置<br>**需要留意**　缺失文件手动重连，未完成下载保持中断，自选图片和代理需在本机设置。登记目录后由用户确认扫描 |
| 撤销导入 | 在“导入与备份”选择“回滚导入”，可恢复到最近一次或上上次导入前，确认后重启<br>**需要留意**　回滚会丢弃所选时间点之后的曲库和设置改动，音乐文件保留。仅保留最近两份导入前快照，继续导入会轮换 |

文件与解压结果分别限 32 MiB。解码要求至少一个认可的数组字段，如 localPlaylists 或 history。只含偏好的自制 JSON 不适用。仅导入可信文件。

## 字段处理概览

| 处理类型 | 位置数 | 核查重点 |
| --- | ---: | --- |
| 映射、转换、合并 | 45 + 89 + 7 | 核对范围、单位、默认值和生效时机。原先列作风险、另迁、缺口的 11 项已按实现改列转换 |
| 部分 | 4 | 桌面歌词、媒体网络、音效和设备输出仍需区分本机能力 |
| 本机、不复用、旧键 | 3 + 1 + 3 | 路径、动态地址、旧均衡器等按下表处理 |
| 资源记录 | 78 | 歌曲 13、实体 54、视频 11，点号前的类型名用于区分同名字段 |
| 已注释 | 2 | 仅供识别历史文件，不计入 230 个已启用声明 |

## 嵌套配置及专用存储

- **behavior**
  - 已有映射 启动、窗口记忆开关、双击行为、跳过、建议、热搜、源记忆、每页条数、评论条数、音量、视频控制栏、滚轮、圆角、阴影、玻璃色、排序记忆、递归、时长、重名、清理、下载模板
  - 仍需关注 screen、centerX、centerY、maximized 不按原坐标写入。导入模板要含 {title} 且不能包含路径分隔符。按分类的 source.* 使用稳定源顺序
- **themeSettings**
  - 已有映射 跟随系统、主题与明暗模式、取色、底栏、可读性、减弱动画、频谱、Folia、桌面文字与强调色
  - 仍需关注 恢复可识别的主题、收藏和最近记录，外部图片需手动选择
- **backgroundProfiles**
  - 已有映射 GLOBAL、MAIN、PLAYBACK、FOLIA、DIALOG、MINI 分别映射到继承关系及五种场景。亮度加 100，色值转十六进制，纹理、运动、亮度、对比、温度、颗粒、晕影、缩放、速度、强度、渐变时长、帧率限制按范围处理
  - 仍需关注 自选图需重新选，预设名最长 40 字，最多 48 项，同名保留本机。详见 [背景导入](../../src/core/javaBackground.ts)
- **desktopLyricView**
  - 已有映射 排列、背景、对齐、底衬、模拟、视频隐藏、保留标题、倒计时、宽度
  - 仍需关注 [相对位置](../../src/core/desktop.ts) 按可移动距离的万分比换算。老坐标辅助选屏，只有嵌套 x/y 时按主窗口所在屏还原。未复用 Java 的显示器字符串 ID
- **lyricStyleFavorites 和 recentLyricStyles**
  - 已有映射 字符串按逗号拆分或接受数组，对照样式 ID 过滤、去重，最近 4 条
  - 仍需关注 保留 Java 57 项和 Next 的 Tune，合并上限随样式目录变化。单测覆盖重复导入和重新读取
- **playbackPreferences**
  - 已有映射 普通、无缝、交叉淡化，秒数、预载、平滑暂停、停止淡出、记忆进度、续播、保留音效
  - 仍需关注 淡化曲线、预载秒数等 Next 扩展保留目的端值
- **mediaNetwork**
  - 已有映射 重试、超时、容量、时间、磁盘缓存、无损偏好
  - 仍需关注 不直接导入旧代理。检查外部代理认证和目标网络是否匹配
- **audioOutput**
  - 已有映射 AUTO → browser、WASAPI → shared、EXCLUSIVE → exclusive。采样率支持自动及 44.1、48、88.2、96、192 kHz，位深自动或 16、24、32，另有低延迟、重采样质量与合规设备 ID
  - 仍需关注 bypass 为真会关闭音效。ID 格式有效不保证端点仍在。核对最终实际设备及协商格式
- **audioEffects**
  - 已有映射 [音效转换](../../src/shared/effects.ts)覆盖启用、音调、磁带、单声道、立体声、人声、回声、混响、ReplayGain、压缩、限幅、声道平衡、滤波开关、两种 EQ 曲线及 FIR 系数
  - 仍需关注 自建 EQ 预设保留曲线，重名改名。缺少当前曲线时用对应 user 预设。FIR 延迟按有效抽头范围校验，补偿显示时钟
- **导入范围以外**
  - 已有映射 Next 的播客、家庭库凭证、书签、练习、LX、模型、用户字体拥有独立的设置或存储
  - 仍需关注 先设计单独的导出范围和密钥重授权。避免把临时令牌及设备路径混入列表文件

## 逐字段索引

### 外观与主题 · 15 项

[AppearanceKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java)

- Java 字段 [`customThemes`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L5)
  - 处理 转换
  - 目标或限制 导入主题名与十种配色，生成稳定 ID，同名改名，图片需手选
- Java 字段 [`currentThemeIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L7)
  - 处理 转换
  - 目标或限制 按内置主题顺序转换，另有有效 currentThemeId 时按 ID 选择
- Java 字段 [`uiLanguage`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L9)
  - 处理 转换
  - 目标或限制 language，语言序号映射为 zh 或 en
- Java 字段 [`uiFont`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L11)
  - 处理 转换
  - 目标或限制 uiFont，按内置字体序号，另装字体需重新选择
- Java 字段 [`reduceListMotion`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L13)
  - 处理 映射
  - 目标或限制 reduceListMotion
- Java 字段 [`compactLists`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L14)
  - 处理 映射 · 目标或限制 compact
- Java 字段 [`gsFactorIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L16)
  - 处理 转换
  - 目标或限制 旧模糊强度映射为 home.blur
- Java 字段 [`darkerFactorIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L18)
  - 处理 转换
  - 目标或限制 旧遮罩强度映射为 home.shade
- Java 字段 [`fluidOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L20)
  - 处理 转换 · 目标或限制 旧背景流动与纹理
- Java 字段 [`gsOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L22)
  - 处理 转换 · 目标或限制 旧背景是否模糊
- Java 字段 [`darkerOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L24)
  - 处理 转换 · 目标或限制 旧背景是否叠加遮罩
- Java 字段 [`vibrantOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L26)
  - 处理 转换 · 目标或限制 旧背景饱和度
- Java 字段 [`grooveOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L28)
  - 处理 转换 · 目标或限制 旧背景旋转
- Java 字段 [`backgroundEffect`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L30)
  - 处理 转换
  - 目标或限制 缺少 backgroundProfiles 时作为旧场景回退
- Java 字段 [`systemGlass`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L32)
  - 处理 转换
  - 目标或限制 material 取 acrylic 或 none，效果受系统支持影响

### 下载任务 · 18 项

[DownloadKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java)

- Java 字段 [`maxConcurrentTaskCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L5)
  - 处理 映射 · 目标或限制 concurrency
- Java 字段 [`musicDownPath`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L7)
  - 处理 本机
  - 目标或限制 保留 Next 下载根目录，已有成品另行关联
- Java 字段 [`mvDownPath`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L9)
  - 处理 本机 · 目标或限制 保留 Next 视频目录
- Java 字段 [`autoDownloadLyric`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L11)
  - 处理 映射 · 目标或限制 downloadLyrics
- Java 字段 [`audioDownQuality`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L13)
  - 处理 转换
  - 目标或限制 downloadQuality，音频七档
- Java 字段 [`videoDownQuality`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L15)
  - 处理 转换
  - 目标或限制 mvDownloadQuality，视频五档
- Java 字段 [`tasks`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L17)
  - 处理 转换
  - 目标或限制 任务按媒体 ID 合并，重复 ID 仅取一条
- Java 字段 [`url`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L19)
  - 处理 不复用
  - 目标或限制 DownloadConfig 未见当前任务写入此字段，动态签名地址应重新请求
- Java 字段 [`dest`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L21)
  - 处理 转换
  - 目标或限制 legacyDownload 解析已下载文件名，不自动继承目录权限
- Java 字段 [`format`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L23)
  - 处理 转换
  - 目标或限制 legacyDownload 检查目标格式
- Java 字段 [`lyricFormat`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L24)
  - 处理 转换
  - 目标或限制 由 legacyDownload 解析
- Java 字段 [`type`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L26)
  - 处理 转换
  - 目标或限制 仅 0 音乐、1 视频进入转换
- Java 字段 [`musicInfo`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L28)
  - 处理 转换 · 目标或限制 convert 构造在线曲目
- Java 字段 [`mvInfo`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L30)
  - 处理 转换
  - 目标或限制 videoTrack 构造独立视频
- Java 字段 [`name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L32)
  - 处理 映射 · 目标或限制 任务标题并限制长度
- Java 字段 [`status`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L34)
  - 处理 转换
  - 目标或限制 保留完成、失败、跳过，其余回到中断
- Java 字段 [`finished`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L36)
  - 处理 转换
  - 目标或限制 bytes，进度展示不能保证从旧分片续传
- Java 字段 [`total`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L38)
  - 处理 转换 · 目标或限制 total，非负字节数

### 列表与收藏 · 24 项

[LibraryKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java)

- Java 字段 [`maxHistoryCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L5)
  - 处理 映射 · 目标或限制 historyLimit
- Java 字段 [`maxSearchHistoryCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L7)
  - 处理 映射 · 目标或限制 searchLimit
- Java 字段 [`sortOrder`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L9)
  - 处理 转换
  - 目标或限制 desc，字段另看 behavior.sortMethod
- Java 字段 [`catalogs`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L11)
  - 处理 转换
  - 目标或限制 登记通过校验的本机目录。需要手动确认扫描，目录离线时保留歌曲
- Java 字段 [`musicList`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L13)
  - 处理 注释
  - 目标或限制 Java 3.1 已注释的旧键，单独出现不能构成当前曲库
- Java 字段 [`history`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L15)
  - 处理 转换
  - 目标或限制 旧版导入时替换播放历史并按上限裁剪
- Java 字段 [`collection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L17)
  - 处理 注释
  - 目标或限制 Java 3.1 已注释的旧键，当前按 collectionPlaylists 处理
- Java 字段 [`playlistCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L19)
  - 处理 转换
  - 目标或限制 favorites.playlist
- Java 字段 [`albumCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L21)
  - 处理 转换
  - 目标或限制 favorites.album
- Java 字段 [`artistCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L23)
  - 处理 转换
  - 目标或限制 favorites.artist
- Java 字段 [`radioCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L25)
  - 处理 转换
  - 目标或限制 favorites.radio
- Java 字段 [`mvCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L27)
  - 处理 转换
  - 目标或限制 视频记录归入 liked，由收藏分类筛选
- Java 字段 [`rankCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L29)
  - 处理 转换 · 目标或限制 favorites.rank
- Java 字段 [`userCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L31)
  - 处理 转换 · 目标或限制 favorites.user
- Java 字段 [`playQueue`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L33)
  - 处理 转换
  - 目标或限制 逐项解析后生成队列键，允许同曲重复
- Java 字段 [`currSong`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L35)
  - 处理 转换
  - 目标或限制 原队列下标 → 转换后对应出现位置的队列键。坏项、非法下标不选中
- Java 字段 [`localPlaylists`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L37)
  - 处理 转换
  - 目标或限制 保留内部 local，界面统一为普通歌单
- Java 字段 [`collectionPlaylists`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L38)
  - 处理 转换
  - 目标或限制 保留内部 collection，界面统一为普通歌单
- Java 字段 [`localPlaylistName`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L40)
  - 处理 映射 · 目标或限制 title
- Java 字段 [`collectionPlaylistName`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L41)
  - 处理 映射 · 目标或限制 title
- Java 字段 [`localPlaylistIsDefault`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L43)
  - 处理 转换
  - 目标或限制 默认列表使用 local 标识
- Java 字段 [`collectionPlaylistIsDefault`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L44)
  - 处理 转换
  - 目标或限制 默认收藏使用 liked 标识
- Java 字段 [`localPlaylistMusicList`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L46)
  - 处理 转换
  - 目标或限制 本地绝对路径或远程资源转换为 ids
- Java 字段 [`collectionPlaylistMusicList`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L47)
  - 处理 转换 · 目标或限制 同一转换器，允许混合来源

### 歌词与桌面歌词 · 15 项

[LyricKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java)

- Java 字段 [`lyricListStyle`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L4)
  - 处理 映射 · 目标或限制 style，依据字符串标识
- Java 字段 [`lyricStyleFavorites`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L5)
  - 处理 转换
  - 目标或限制 styleStars，按现有目录校验、去重，保留已有收藏顺序
- Java 字段 [`recentLyricStyles`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L6)
  - 处理 转换
  - 目标或限制 styleRecent，最多 4 项
- Java 字段 [`lyricAlignment`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L7)
  - 处理 转换 · 目标或限制 lyricAlign，左中右
- Java 字段 [`verbatimTimeline`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L9)
  - 处理 转换
  - 目标或限制 同名开关，关闭时同时启用 lyricLrcCopy
- Java 字段 [`lyricOffset`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L11)
  - 处理 映射 · 目标或限制 offset
- Java 字段 [`showDesktopLyric`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L13)
  - 处理 映射 · 目标或限制 desktop
- Java 字段 [`desktopLyricLocked`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L15)
  - 处理 映射 · 目标或限制 lock
- Java 字段 [`desktopLyricX`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L17)
  - 处理 转换
  - 目标或限制 bounds.desktop.x，需与 Y 同时有效
- Java 字段 [`desktopLyricY`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L18)
  - 处理 转换
  - 目标或限制 bounds.desktop.y，需与 X 同时有效
- Java 字段 [`desktopLyricOnTop`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L20)
  - 处理 映射 · 目标或限制 deskTop
- Java 字段 [`desktopLyricOpacity`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L22)
  - 处理 转换 · 目标或限制 opacity，比例转百分数
- Java 字段 [`desktopLyricFontSize`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L24)
  - 处理 映射 · 目标或限制 deskSize
- Java 字段 [`desktopLyricView`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L26)
  - 处理 部分
  - 目标或限制 布局、文字、宽度和相对位置见嵌套对象。负坐标副屏使用几何用例验证
- Java 字段 [`lyricType`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L27)
  - 处理 转换
  - 目标或限制 三选一初始化为 translation、romaji、traditionalLyric 三个布尔值

### 页面及导航 · 15 项

[NavigationKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java)

- Java 字段 [`tabIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L5)
  - 处理 转换
  - 目标或限制 转换成 Next 页面，在完整导入时开启页面记忆
- Java 字段 [`personalTabIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L7)
  - 处理 转换 · 目标或限制 本地列表、播放历史或收藏
- Java 字段 [`collectionTabIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L9)
  - 处理 转换 · 目标或限制 收藏类型。无效值回退到歌曲
- Java 字段 [`recommendTabIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L11)
  - 处理 转换
  - 目标或限制 推荐栏目 ID。未知栏目走默认入口
- Java 字段 [`localPlaylistIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L13)
  - 处理 转换
  - 目标或限制 将本地歌单下标转换为导入后列表 ID
- Java 字段 [`collectionPlaylistIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L14)
  - 处理 转换
  - 目标或限制 将收藏歌单下标转换为导入后列表 ID
- Java 字段 [`recommendTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L16)
  - 处理 映射
  - 目标或限制 recommendTabEnabled，控制导航可见性
- Java 字段 [`rankTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L17)
  - 处理 映射
  - 目标或限制 rankTabEnabled，控制导航可见性
- Java 字段 [`playlistTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L18)
  - 处理 映射
  - 目标或限制 playlistTabEnabled，控制导航可见性
- Java 字段 [`albumTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L19)
  - 处理 映射
  - 目标或限制 albumTabEnabled，控制导航可见性
- Java 字段 [`artistTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L20)
  - 处理 映射
  - 目标或限制 artistTabEnabled，控制导航可见性
- Java 字段 [`radioTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L21)
  - 处理 映射
  - 目标或限制 radioTabEnabled，控制导航可见性
- Java 字段 [`mvTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L22)
  - 处理 映射
  - 目标或限制 mvTabEnabled，控制导航可见性
- Java 字段 [`userTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L23)
  - 处理 映射
  - 目标或限制 userTabEnabled，控制导航可见性
- Java 字段 [`showTabText`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L25)
  - 处理 映射
  - 目标或限制 showTabText，控制导航可见性

### 网络与缓存 · 3 项

[NetworkKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NetworkKeys.java)

| Java 字段 | 处理 |
| --- | --- |
| [`cachePath`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NetworkKeys.java#L5) | 本机<br>**目标或限制**　目标机重新选缓存父目录 |
| [`maxCacheSize`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NetworkKeys.java#L7) | 映射<br>**目标或限制**　cacheLimit |
| [`mediaNetwork`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NetworkKeys.java#L8) | 部分<br>**目标或限制**　缓冲与重试等见下方嵌套对象 |

### 播放、输出和频谱 · 29 项

[PlaybackKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java)

- Java 字段 [`timeElapsedMode`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L5)
  - 处理 转换 · 目标或限制 remaining 取反
- Java 字段 [`videoTimeElapsedMode`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L6)
  - 处理 转换
  - 目标或限制 videoRemaining 取反
- Java 字段 [`resumeAfterVideo`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L8)
  - 处理 映射 · 目标或限制 resumeVideo
- Java 字段 [`videoOnly`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L9)
  - 处理 转换
  - 目标或限制 迁至 videoFocus，在视频模式隐藏主界面干扰。Next 同名键仅控制顶部资料，保持本机值
- Java 字段 [`playMode`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L11)
  - 处理 映射 · 目标或限制 mode，保留模式编码
- Java 字段 [`showSpectrum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L13)
  - 处理 映射 · 目标或限制 spectrum
- Java 字段 [`spectrumResponse`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L15)
  - 处理 转换
  - 目标或限制 smooth、balanced、fast
- Java 字段 [`spectrumRange`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L16)
  - 处理 转换
  - 目标或限制 spectrumMax 使用 6000、10000、16000
- Java 字段 [`spectrumDensity`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L17)
  - 处理 转换
  - 目标或限制 spectrumStep 使用 9、6、4.5
- Java 字段 [`spectrumPeakHold`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L18)
  - 处理 映射 · 目标或限制 spectrumPeak
- Java 字段 [`spectrumPowerSaving`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L19)
  - 处理 映射 · 目标或限制 powerSave
- Java 字段 [`spectrumGradient`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L20)
  - 处理 映射
  - 目标或限制 spectrumGradient
- Java 字段 [`spectrumOpacity`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L22)
  - 处理 转换
  - 目标或限制 spectrumAlpha，比例转百分数
- Java 字段 [`audioPlayQuality`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L24)
  - 处理 转换
  - 目标或限制 playQuality，音频七档
- Java 字段 [`videoPlayQuality`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L26)
  - 处理 转换 · 目标或限制 mvQuality，视频五档
- Java 字段 [`fobTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L28)
  - 处理 映射 · 目标或限制 seekStep
- Java 字段 [`videoFobTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L30)
  - 处理 映射 · 目标或限制 videoSeek
- Java 字段 [`speed`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L32)
  - 处理 映射 · 目标或限制 speed
- Java 字段 [`videoSpeed`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L33)
  - 处理 映射 · 目标或限制 videoSpeed
- Java 字段 [`spectrumStyle`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L35)
  - 处理 转换
  - 目标或限制 spectrumType，经 spectrumId
- Java 字段 [`balance`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L37)
  - 处理 旧键
  - 目标或限制 当前曲库导入读取 audioEffects.parameters.BALANCE
- Java 字段 [`isMute`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L39)
  - 处理 映射 · 目标或限制 mute
- Java 字段 [`volume`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L41)
  - 处理 转换 · 目标或限制 0–100 转为 0–1
- Java 字段 [`equalizer`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L43)
  - 处理 旧键
  - 目标或限制 核对仅存顶层开关的旧文件，当前读取 audioEffects
- Java 字段 [`equalizerData`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L44)
  - 处理 旧键
  - 目标或限制 当前从 audioEffects.equalizer 取曲线
- Java 字段 [`audioEffects`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L46)
  - 处理 部分
  - 目标或限制 曲线、EQ 预设及 FIR 延迟见嵌套对象。不同音频后端的听感需在本机复核
- Java 字段 [`playbackPreferences`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L47)
  - 处理 转换
  - 目标或限制 过渡、预载、淡化、恢复及效果保留
- Java 字段 [`audioOutput`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L48)
  - 处理 部分
  - 目标或限制 系统模式和请求格式需要在目标设备重验
- Java 字段 [`playbackPosition`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L49)
  - 处理 转换
  - 目标或限制 与 currSong 一起恢复。未定位或时间无效时为 0

### 资源记录 · 78 项

[ResourceKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java)

- Java 字段 [`music.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L5)
  - 处理 歌曲 · 目标或限制 按稳定源序号转代码
- Java 字段 [`music.hash`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L7)
  - 处理 歌曲 · 目标或限制 无 ID 时作为身份后备
- Java 字段 [`music.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L9)
  - 处理 歌曲 · 目标或限制 优先用于构造曲目身份
- Java 字段 [`music.programId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L11)
  - 处理 歌曲
  - 目标或限制 保留在 remote，按源读取
- Java 字段 [`music.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L13)
  - 处理 歌曲 · 目标或限制 title，须为字符串
- Java 字段 [`music.artist`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L15)
  - 处理 歌曲 · 目标或限制 artist
- Java 字段 [`music.artistId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L17)
  - 处理 歌曲
  - 目标或限制 保留在 remote，按源读取
- Java 字段 [`music.duration`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L19)
  - 处理 歌曲 · 目标或限制 duration
- Java 字段 [`music.albumName`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L21)
  - 处理 歌曲 · 目标或限制 album
- Java 字段 [`music.albumId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L23)
  - 处理 歌曲
  - 目标或限制 保留在 remote，按源读取
- Java 字段 [`music.albumThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L24)
  - 处理 歌曲
  - 目标或限制 保留在 remote，按源读取
- Java 字段 [`music.mvId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L26)
  - 处理 歌曲
  - 目标或限制 保留在 remote，关联播放再次验证
- Java 字段 [`music.qualityType`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L28)
  - 处理 歌曲
  - 目标或限制 保留在 remote，按源读取
- Java 字段 [`playlist.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L30)
  - 处理 实体 · 目标或限制 按稳定源序号恢复
- Java 字段 [`playlist.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L32)
  - 处理 实体 · 目标或限制 校验后用作实体身份
- Java 字段 [`playlist.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L34)
  - 处理 实体 · 目标或限制 名称，缺失时可回退 ID
- Java 字段 [`playlist.creator`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L36)
  - 处理 实体 · 目标或限制 by
- Java 字段 [`playlist.creatorId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L38)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`playlist.coverImgThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L40)
  - 处理 实体 · 目标或限制 封面候选，受图片策略校验
- Java 字段 [`playlist.trackCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L42)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`playlist.playCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L44)
  - 处理 实体
  - 目标或限制 经 providerPlays 转成 plays
- Java 字段 [`album.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L46)
  - 处理 实体 · 目标或限制 按稳定源序号恢复
- Java 字段 [`album.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L48)
  - 处理 实体 · 目标或限制 校验后用作实体身份
- Java 字段 [`album.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L50)
  - 处理 实体 · 目标或限制 名称，缺失时可回退 ID
- Java 字段 [`album.artist`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L52)
  - 处理 实体 · 目标或限制 by
- Java 字段 [`album.artistId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L54)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`album.coverImgThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L56)
  - 处理 实体 · 目标或限制 封面候选，受图片策略校验
- Java 字段 [`album.songNum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L58)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`album.publishTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L60)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`artist.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L62)
  - 处理 实体 · 目标或限制 按稳定源序号恢复
- Java 字段 [`artist.isOrganization`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L64)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`artist.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L66)
  - 处理 实体 · 目标或限制 校验后用作实体身份
- Java 字段 [`artist.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L68)
  - 处理 实体 · 目标或限制 名称，缺失时可回退 ID
- Java 字段 [`artist.coverImgUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L70)
  - 处理 实体 · 目标或限制 封面候选，受图片策略校验
- Java 字段 [`artist.coverImgThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L72)
  - 处理 实体 · 目标或限制 封面候选，受图片策略校验
- Java 字段 [`artist.songNum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L74)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`artist.albumNum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L76)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`artist.mvNum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L78)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`radio.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L80)
  - 处理 实体 · 目标或限制 按稳定源序号恢复
- Java 字段 [`radio.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L82)
  - 处理 实体 · 目标或限制 校验后用作实体身份
- Java 字段 [`radio.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L84)
  - 处理 实体 · 目标或限制 名称，缺失时可回退 ID
- Java 字段 [`radio.coverImgUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L86)
  - 处理 实体 · 目标或限制 封面候选，受图片策略校验
- Java 字段 [`radio.coverImgThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L88)
  - 处理 实体 · 目标或限制 封面候选，受图片策略校验
- Java 字段 [`radio.dj`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L90)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`radio.djId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L92)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`radio.category`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L94)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`radio.trackCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L96)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`radio.playCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L98)
  - 处理 实体
  - 目标或限制 经 providerPlays 转成 plays
- Java 字段 [`mv.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L100)
  - 处理 视频 · 目标或限制 按源生成视频身份
- Java 字段 [`mv.type`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L102)
  - 处理 视频
  - 目标或限制 保留在视频 remote，需匹配目标字段
- Java 字段 [`mv.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L104)
  - 处理 视频 · 目标或限制 视频 ID，BV 编号优先
- Java 字段 [`mv.bvid`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L106)
  - 处理 视频 · 目标或限制 优先参与生成独立 MV 哈希
- Java 字段 [`mv.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L108)
  - 处理 视频 · 目标或限制 title
- Java 字段 [`mv.artist`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L110)
  - 处理 视频 · 目标或限制 artist
- Java 字段 [`mv.creatorId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L112)
  - 处理 视频
  - 目标或限制 保留在视频 remote，需匹配目标字段
- Java 字段 [`mv.duration`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L114)
  - 处理 视频 · 目标或限制 duration
- Java 字段 [`mv.pubTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L116)
  - 处理 视频
  - 目标或限制 保留在视频 remote，需匹配目标字段
- Java 字段 [`mv.coverImgUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L118)
  - 处理 视频
  - 目标或限制 保留在视频 remote，需匹配目标字段
- Java 字段 [`mv.playCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L120)
  - 处理 视频
  - 目标或限制 保留在视频 remote，需匹配目标字段
- Java 字段 [`rank.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L122)
  - 处理 实体 · 目标或限制 按稳定源序号恢复
- Java 字段 [`rank.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L124)
  - 处理 实体 · 目标或限制 校验后用作实体身份
- Java 字段 [`rank.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L126)
  - 处理 实体 · 目标或限制 名称，缺失时可回退 ID
- Java 字段 [`rank.description`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L128)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`rank.playCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L130)
  - 处理 实体
  - 目标或限制 经 providerPlays 转成 plays
- Java 字段 [`rank.updateFre`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L132)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`rank.updateTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L134)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`rank.coverImgUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L136)
  - 处理 实体 · 目标或限制 封面候选，受图片策略校验
- Java 字段 [`user.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L138)
  - 处理 实体 · 目标或限制 按稳定源序号恢复
- Java 字段 [`user.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L140)
  - 处理 实体 · 目标或限制 校验后用作实体身份
- Java 字段 [`user.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L142)
  - 处理 实体 · 目标或限制 名称，缺失时可回退 ID
- Java 字段 [`user.gender`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L144)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`user.avatarUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L146)
  - 处理 实体 · 目标或限制 头像候选，受图片策略校验
- Java 字段 [`user.avatarThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L148)
  - 处理 实体 · 目标或限制 头像候选，受图片策略校验
- Java 字段 [`user.follow`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L150)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`user.fan`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L152)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`user.playlistCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L154)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`user.radioCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L156)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查
- Java 字段 [`user.programCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L158)
  - 处理 实体
  - 目标或限制 保留原集合记录，收藏摘要不直接使用，详情按需补查

### 分类搜索历史 · 7 项

[SearchKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java)

- Java 字段 [`historySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L5)
  - 处理 合并
  - 目标或限制 searches，普通歌曲搜索历史
- Java 字段 [`playlistHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L7)
  - 处理 合并
  - 目标或限制 catalogSearches.playlist，按分类去重并裁剪
- Java 字段 [`albumHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L9)
  - 处理 合并
  - 目标或限制 catalogSearches.album，按分类去重并裁剪
- Java 字段 [`artistHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L11)
  - 处理 合并
  - 目标或限制 catalogSearches.artist，按分类去重并裁剪
- Java 字段 [`radioHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L13)
  - 处理 合并
  - 目标或限制 catalogSearches.radio，按分类去重并裁剪
- Java 字段 [`mvHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L15)
  - 处理 合并
  - 目标或限制 catalogSearches.mv，按分类去重并裁剪
- Java 字段 [`userHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L17)
  - 处理 合并
  - 目标或限制 catalogSearches.user，按分类去重并裁剪

### 快捷键 · 13 项

[ShortcutKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java)

- Java 字段 [`keyEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L5)
  - 处理 映射 · 目标或限制 shortcutsOn
- Java 字段 [`playOrPauseKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L6)
  - 处理 转换
  - 目标或限制 keyToggle，Java 键码经 javaChord 验证
- Java 字段 [`playLastKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L7)
  - 处理 转换
  - 目标或限制 keyPrev，Java 键码经 javaChord 验证
- Java 字段 [`playNextKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L8)
  - 处理 转换
  - 目标或限制 keyNext，Java 键码经 javaChord 验证
- Java 字段 [`backwardKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L9)
  - 处理 转换
  - 目标或限制 keyRewind，Java 键码经 javaChord 验证
- Java 字段 [`forwardKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L10)
  - 处理 转换
  - 目标或限制 keyForward，Java 键码经 javaChord 验证
- Java 字段 [`videoFullScreenKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L11)
  - 处理 转换
  - 目标或限制 keyFull，Java 键码经 javaChord 验证
- Java 字段 [`volumeDownKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L12)
  - 处理 转换
  - 目标或限制 keyDown，Java 键码经 javaChord 验证
- Java 字段 [`volumeUpKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L13)
  - 处理 转换
  - 目标或限制 keyUp，Java 键码经 javaChord 验证
- Java 字段 [`muteKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L14)
  - 处理 转换
  - 目标或限制 keyMute，Java 键码经 javaChord 验证
- Java 字段 [`desktopLyricsKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L15)
  - 处理 转换
  - 目标或限制 keyDesktop，Java 键码经 javaChord 验证
- Java 字段 [`miniPlayerKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L16)
  - 处理 转换
  - 目标或限制 keyMini，Java 键码经 javaChord 验证
- Java 字段 [`mainWindowKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L17)
  - 处理 转换
  - 目标或限制 keyHome，Java 键码经 javaChord 验证

### 窗口 · 15 项

[WindowKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java)

- Java 字段 [`autoUpdate`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L5)
  - 处理 转换
  - 目标或限制 autoCheckUpdates，仅映射检查意愿
- Java 字段 [`closeWindowOption`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L7)
  - 处理 转换
  - 目标或限制 close，询问、隐藏、退出，迷你为新增选择
- Java 字段 [`windowSize`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L9)
  - 处理 转换
  - 目标或限制 windowPresets 映射，不照搬屏幕绝对尺寸
- Java 字段 [`showSheetButton`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L11)
  - 处理 映射
  - 目标或限制 showSheetButton
- Java 字段 [`showFobButton`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L13)
  - 处理 映射
  - 目标或限制 showSeekButtons
- Java 字段 [`albumCoverJellyEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L15)
  - 处理 映射 · 目标或限制 coverBounce
- Java 字段 [`albumCoverTiltEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L17)
  - 处理 映射 · 目标或限制 coverTilt
- Java 字段 [`miniWidth`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L19)
  - 处理 转换
  - 目标或限制 miniWidth，坐标恢复时宽度限 340–640
- Java 字段 [`miniPin`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L20)
  - 处理 映射 · 目标或限制 miniTop
- Java 字段 [`miniHide`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L21)
  - 处理 映射 · 目标或限制 miniHide
- Java 字段 [`miniLyric`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L22)
  - 处理 映射 · 目标或限制 miniLyric
- Java 字段 [`miniEdge`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L23)
  - 处理 转换 · 目标或限制 贴边枚举
- Java 字段 [`miniPosition`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L24)
  - 处理 映射
  - 目标或限制 miniPosition，贴边相对位置
- Java 字段 [`miniX`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L25)
  - 处理 转换 · 目标或限制 bounds.mini.x
- Java 字段 [`miniY`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L27)
  - 处理 转换 · 目标或限制 bounds.mini.y
