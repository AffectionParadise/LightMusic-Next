# Java 3.1 配置和曲库字段迁移清单

[返回主报告](java-next-comparison.md) · [设置界面逐项记录](settings-parity.md)

跟踪一个字段时，从[数据读取](../../src/core/legacy.ts)开始，检查[选项转换](../../src/core/behavior.ts)，再确认[导入与回滚](../../src/main/library/library.ts)的处理结果。

本表按 Java 的 11 个 Keys 文件及类内顺序展开。共 232 个声明位置，其中 2 个为已注释的旧键，230 个在声明中启用，含 78 个资源字段。不同实体可有同名字段。声明、实际写入、可见设置、可导入值是四种不同统计口径。表中位置链接固定在 Java 3.1 提交。映射表示读到目标属性，仍需通过 [Next 偏好校验](../../src/main/preferences/preferences.ts)。转换表示更改单位、枚举或结构。本机表示建议保留目的设备的设置。

## 按迁移目标选择入口

更新于 2026-12-17。参见[迁移实测记录](java-next-implementation.md)与[导入预览截图](../screenshots/java-next-audit/import-preview.png)。在设置中搜索“导入与备份”。先保存 Java 原始配置和独立备份。“备份列表”导出的 JSON 仅供合并列表，音乐文件仍在原路径。

| 目标 | 操作 | 需要留意 |
| --- | --- | --- |
| 迁入播放状态和兼容设置 | “导入旧版目录”选择含 `config.lmd` 的文件夹，或用文件入口选择 LMD，点“完整导入” | 预览显示实际来源、新增、合并、缺失、跳过、队列与历史替换数量。核对后再确认。队列与历史会替换，播放暂停。若旧页面可恢复，会开启页面记忆。可取消添加自定义主题与 EQ 预设，当前音效参数仍随完整导入迁移 |
| 主配置不可读 | 存在主文件但读取失败时，自动尝试同目录下追加 .bak 的备份，预览标明实际文件 | 若缺少主文件，用文件入口直接选择 config.lmd.bak。先核对备份日期 |
| 只合并列表与收藏 | LMD 或 BAK 存在可合并内容时选择“仅合并列表与收藏”。兼容的列表 JSON 默认走这个分支 | 按列表 ID 和曲目出现次数合并，保留 Next 的队列、历史、播放进度与设置。修改扩展名无法转换格式 |
| 核查结果 | 重启后检查重复歌曲、当前项、进度、收藏、目录、下载关联、主题、音效、快捷键和视频设置 | 缺失文件手动重连，未完成下载保持中断，自选图片和代理需在本机设置。登记目录后由用户确认扫描 |
| 撤销导入 | 在“导入与备份”选择“回滚导入”，可恢复到最近一次或上上次导入前，确认后重启 | 回滚会丢弃所选时间点之后的曲库和设置改动，音乐文件保留。仅保留最近两份导入前快照，继续导入会轮换 |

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

| 对象 | 已有映射 | 仍需关注 |
| --- | --- | --- |
| behavior | 启动、窗口记忆开关、双击行为、跳过、建议、热搜、源记忆、每页条数、评论条数、音量、视频控制栏、滚轮、圆角、阴影、玻璃色、排序记忆、递归、时长、重名、清理、下载模板 | screen、centerX、centerY、maximized 不按原坐标写入。导入模板要含 {title} 且不能包含路径分隔符。按分类的 source.* 使用稳定源顺序 |
| themeSettings | 跟随系统、主题与明暗模式、取色、底栏、可读性、减弱动画、频谱、Folia、桌面文字与强调色 | 恢复可识别的主题、收藏和最近记录，外部图片需手动选择 |
| backgroundProfiles | GLOBAL、MAIN、PLAYBACK、FOLIA、DIALOG、MINI 分别映射到继承关系及五种场景。亮度加 100，色值转十六进制，纹理、运动、亮度、对比、温度、颗粒、晕影、缩放、速度、强度、渐变时长、帧率限制按范围处理 | 自选图需重新选，预设名最长 40 字，最多 48 项，同名保留本机。详见 [背景导入](../../src/core/javaBackground.ts) |
| desktopLyricView | 排列、背景、对齐、底衬、模拟、视频隐藏、保留标题、倒计时、宽度 | [相对位置](../../src/core/desktop.ts) 按可移动距离的万分比换算。老坐标辅助选屏，只有嵌套 x/y 时按主窗口所在屏还原。未复用 Java 的显示器字符串 ID |
| lyricStyleFavorites 和 recentLyricStyles | 字符串按逗号拆分或接受数组，对照样式 ID 过滤、去重，最近 4 条 | 保留 Java 57 项和 Next 的 Tune，合并上限随样式目录变化。单测覆盖重复导入和重新读取 |
| playbackPreferences | 普通、无缝、交叉淡化，秒数、预载、平滑暂停、停止淡出、记忆进度、续播、保留音效 | 淡化曲线、预载秒数等 Next 扩展保留目的端值 |
| mediaNetwork | 重试、超时、容量、时间、磁盘缓存、无损偏好 | 不直接导入旧代理。检查外部代理认证和目标网络是否匹配 |
| audioOutput | AUTO → browser、WASAPI → shared、EXCLUSIVE → exclusive。采样率支持自动及 44.1、48、88.2、96、192 kHz，位深自动或 16、24、32，另有低延迟、重采样质量与合规设备 ID | bypass 为真会关闭音效。ID 格式有效不保证端点仍在。核对最终实际设备及协商格式 |
| audioEffects | [音效转换](../../src/shared/effects.ts)覆盖启用、音调、磁带、单声道、立体声、人声、回声、混响、ReplayGain、压缩、限幅、声道平衡、滤波开关、两种 EQ 曲线及 FIR 系数 | 自建 EQ 预设保留曲线，重名改名。缺少当前曲线时用对应 user 预设。FIR 延迟按有效抽头范围校验，补偿显示时钟 |
| 导入范围以外 | Next 的播客、家庭库凭证、书签、练习、LX、模型、用户字体拥有独立的设置或存储 | 先设计单独的导出范围和密钥重授权。避免把临时令牌及设备路径混入列表文件 |

## 逐字段索引

### 外观与主题 · 15 项

[AppearanceKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`customThemes`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L5) | 转换 | 导入主题名与十种配色，生成稳定 ID，同名改名，图片需手选 |
| [`currentThemeIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L7) | 转换 | 按内置主题顺序转换，另有有效 currentThemeId 时按 ID 选择 |
| [`uiLanguage`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L9) | 转换 | language，语言序号映射为 zh 或 en |
| [`uiFont`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L11) | 转换 | uiFont，按内置字体序号，另装字体需重新选择 |
| [`reduceListMotion`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L13) | 映射 | reduceListMotion |
| [`compactLists`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L14) | 映射 | compact |
| [`gsFactorIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L16) | 转换 | 旧模糊强度映射为 home.blur |
| [`darkerFactorIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L18) | 转换 | 旧遮罩强度映射为 home.shade |
| [`fluidOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L20) | 转换 | 旧背景流动与纹理 |
| [`gsOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L22) | 转换 | 旧背景是否模糊 |
| [`darkerOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L24) | 转换 | 旧背景是否叠加遮罩 |
| [`vibrantOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L26) | 转换 | 旧背景饱和度 |
| [`grooveOn`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L28) | 转换 | 旧背景旋转 |
| [`backgroundEffect`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L30) | 转换 | 缺少 backgroundProfiles 时作为旧场景回退 |
| [`systemGlass`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/AppearanceKeys.java#L32) | 转换 | material 取 acrylic 或 none，效果受系统支持影响 |

### 下载任务 · 18 项

[DownloadKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`maxConcurrentTaskCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L5) | 映射 | concurrency |
| [`musicDownPath`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L7) | 本机 | 保留 Next 下载根目录，已有成品另行关联 |
| [`mvDownPath`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L9) | 本机 | 保留 Next 视频目录 |
| [`autoDownloadLyric`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L11) | 映射 | downloadLyrics |
| [`audioDownQuality`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L13) | 转换 | downloadQuality，音频七档 |
| [`videoDownQuality`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L15) | 转换 | mvDownloadQuality，视频五档 |
| [`tasks`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L17) | 转换 | 任务按媒体 ID 合并，重复 ID 仅取一条 |
| [`url`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L19) | 不复用 | DownloadConfig 未见当前任务写入此字段，动态签名地址应重新请求 |
| [`dest`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L21) | 转换 | legacyDownload 解析已下载文件名，不自动继承目录权限 |
| [`format`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L23) | 转换 | legacyDownload 检查目标格式 |
| [`lyricFormat`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L24) | 转换 | 由 legacyDownload 解析 |
| [`type`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L26) | 转换 | 仅 0 音乐、1 视频进入转换 |
| [`musicInfo`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L28) | 转换 | convert 构造在线曲目 |
| [`mvInfo`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L30) | 转换 | videoTrack 构造独立视频 |
| [`name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L32) | 映射 | 任务标题并限制长度 |
| [`status`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L34) | 转换 | 保留完成、失败、跳过，其余回到中断 |
| [`finished`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L36) | 转换 | bytes，进度展示不能保证从旧分片续传 |
| [`total`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/DownloadKeys.java#L38) | 转换 | total，非负字节数 |

### 列表与收藏 · 24 项

[LibraryKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`maxHistoryCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L5) | 映射 | historyLimit |
| [`maxSearchHistoryCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L7) | 映射 | searchLimit |
| [`sortOrder`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L9) | 转换 | desc，字段另看 behavior.sortMethod |
| [`catalogs`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L11) | 转换 | 登记通过校验的本机目录。需要手动确认扫描，目录离线时保留歌曲 |
| [`musicList`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L13) | 注释 | Java 3.1 已注释的旧键，单独出现不能构成当前曲库 |
| [`history`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L15) | 转换 | 旧版导入时替换播放历史并按上限裁剪 |
| [`collection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L17) | 注释 | Java 3.1 已注释的旧键，当前按 collectionPlaylists 处理 |
| [`playlistCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L19) | 转换 | favorites.playlist |
| [`albumCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L21) | 转换 | favorites.album |
| [`artistCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L23) | 转换 | favorites.artist |
| [`radioCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L25) | 转换 | favorites.radio |
| [`mvCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L27) | 转换 | 视频记录归入 liked，由收藏分类筛选 |
| [`rankCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L29) | 转换 | favorites.rank |
| [`userCollection`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L31) | 转换 | favorites.user |
| [`playQueue`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L33) | 转换 | 逐项解析后生成队列键，允许同曲重复 |
| [`currSong`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L35) | 转换 | 原队列下标 → 转换后对应出现位置的队列键。坏项、非法下标不选中 |
| [`localPlaylists`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L37) | 转换 | 保留内部 local，界面统一为普通歌单 |
| [`collectionPlaylists`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L38) | 转换 | 保留内部 collection，界面统一为普通歌单 |
| [`localPlaylistName`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L40) | 映射 | title |
| [`collectionPlaylistName`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L41) | 映射 | title |
| [`localPlaylistIsDefault`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L43) | 转换 | 默认列表使用 local 标识 |
| [`collectionPlaylistIsDefault`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L44) | 转换 | 默认收藏使用 liked 标识 |
| [`localPlaylistMusicList`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L46) | 转换 | 本地绝对路径或远程资源转换为 ids |
| [`collectionPlaylistMusicList`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LibraryKeys.java#L47) | 转换 | 同一转换器，允许混合来源 |

### 歌词与桌面歌词 · 15 项

[LyricKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`lyricListStyle`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L4) | 映射 | style，依据字符串标识 |
| [`lyricStyleFavorites`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L5) | 转换 | styleStars，按现有目录校验、去重，保留已有收藏顺序 |
| [`recentLyricStyles`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L6) | 转换 | styleRecent，最多 4 项 |
| [`lyricAlignment`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L7) | 转换 | lyricAlign，左中右 |
| [`verbatimTimeline`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L9) | 转换 | 同名开关，关闭时同时启用 lyricLrcCopy |
| [`lyricOffset`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L11) | 映射 | offset |
| [`showDesktopLyric`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L13) | 映射 | desktop |
| [`desktopLyricLocked`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L15) | 映射 | lock |
| [`desktopLyricX`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L17) | 转换 | bounds.desktop.x，需与 Y 同时有效 |
| [`desktopLyricY`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L18) | 转换 | bounds.desktop.y，需与 X 同时有效 |
| [`desktopLyricOnTop`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L20) | 映射 | deskTop |
| [`desktopLyricOpacity`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L22) | 转换 | opacity，比例转百分数 |
| [`desktopLyricFontSize`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L24) | 映射 | deskSize |
| [`desktopLyricView`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L26) | 部分 | 布局、文字、宽度和相对位置见嵌套对象。负坐标副屏使用几何用例验证 |
| [`lyricType`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/LyricKeys.java#L27) | 转换 | 三选一初始化为 translation、romaji、traditionalLyric 三个布尔值 |

### 页面及导航 · 15 项

[NavigationKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`tabIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L5) | 转换 | 转换成 Next 页面，在完整导入时开启页面记忆 |
| [`personalTabIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L7) | 转换 | 本地列表、播放历史或收藏 |
| [`collectionTabIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L9) | 转换 | 收藏类型。无效值回退到歌曲 |
| [`recommendTabIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L11) | 转换 | 推荐栏目 ID。未知栏目走默认入口 |
| [`localPlaylistIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L13) | 转换 | 将本地歌单下标转换为导入后列表 ID |
| [`collectionPlaylistIndex`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L14) | 转换 | 将收藏歌单下标转换为导入后列表 ID |
| [`recommendTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L16) | 映射 | recommendTabEnabled，控制导航可见性 |
| [`rankTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L17) | 映射 | rankTabEnabled，控制导航可见性 |
| [`playlistTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L18) | 映射 | playlistTabEnabled，控制导航可见性 |
| [`albumTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L19) | 映射 | albumTabEnabled，控制导航可见性 |
| [`artistTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L20) | 映射 | artistTabEnabled，控制导航可见性 |
| [`radioTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L21) | 映射 | radioTabEnabled，控制导航可见性 |
| [`mvTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L22) | 映射 | mvTabEnabled，控制导航可见性 |
| [`userTabEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L23) | 映射 | userTabEnabled，控制导航可见性 |
| [`showTabText`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NavigationKeys.java#L25) | 映射 | showTabText，控制导航可见性 |

### 网络与缓存 · 3 项

[NetworkKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NetworkKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`cachePath`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NetworkKeys.java#L5) | 本机 | 目标机重新选缓存父目录 |
| [`maxCacheSize`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NetworkKeys.java#L7) | 映射 | cacheLimit |
| [`mediaNetwork`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/NetworkKeys.java#L8) | 部分 | 缓冲与重试等见下方嵌套对象 |

### 播放、输出和频谱 · 29 项

[PlaybackKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`timeElapsedMode`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L5) | 转换 | remaining 取反 |
| [`videoTimeElapsedMode`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L6) | 转换 | videoRemaining 取反 |
| [`resumeAfterVideo`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L8) | 映射 | resumeVideo |
| [`videoOnly`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L9) | 转换 | 迁至 videoFocus，在视频模式隐藏主界面干扰。Next 同名键仅控制顶部资料，保持本机值 |
| [`playMode`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L11) | 映射 | mode，保留模式编码 |
| [`showSpectrum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L13) | 映射 | spectrum |
| [`spectrumResponse`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L15) | 转换 | smooth、balanced、fast |
| [`spectrumRange`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L16) | 转换 | spectrumMax 使用 6000、10000、16000 |
| [`spectrumDensity`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L17) | 转换 | spectrumStep 使用 9、6、4.5 |
| [`spectrumPeakHold`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L18) | 映射 | spectrumPeak |
| [`spectrumPowerSaving`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L19) | 映射 | powerSave |
| [`spectrumGradient`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L20) | 映射 | spectrumGradient |
| [`spectrumOpacity`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L22) | 转换 | spectrumAlpha，比例转百分数 |
| [`audioPlayQuality`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L24) | 转换 | playQuality，音频七档 |
| [`videoPlayQuality`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L26) | 转换 | mvQuality，视频五档 |
| [`fobTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L28) | 映射 | seekStep |
| [`videoFobTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L30) | 映射 | videoSeek |
| [`speed`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L32) | 映射 | speed |
| [`videoSpeed`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L33) | 映射 | videoSpeed |
| [`spectrumStyle`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L35) | 转换 | spectrumType，经 spectrumId |
| [`balance`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L37) | 旧键 | 当前曲库导入读取 audioEffects.parameters.BALANCE |
| [`isMute`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L39) | 映射 | mute |
| [`volume`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L41) | 转换 | 0–100 转为 0–1 |
| [`equalizer`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L43) | 旧键 | 核对仅存顶层开关的旧文件，当前读取 audioEffects |
| [`equalizerData`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L44) | 旧键 | 当前从 audioEffects.equalizer 取曲线 |
| [`audioEffects`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L46) | 部分 | 曲线、EQ 预设及 FIR 延迟见嵌套对象。不同音频后端的听感需在本机复核 |
| [`playbackPreferences`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L47) | 转换 | 过渡、预载、淡化、恢复及效果保留 |
| [`audioOutput`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L48) | 部分 | 系统模式和请求格式需要在目标设备重验 |
| [`playbackPosition`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/PlaybackKeys.java#L49) | 转换 | 与 currSong 一起恢复。未定位或时间无效时为 0 |

### 资源记录 · 78 项

[ResourceKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`music.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L5) | 歌曲 | 按稳定源序号转代码 |
| [`music.hash`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L7) | 歌曲 | 无 ID 时作为身份后备 |
| [`music.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L9) | 歌曲 | 优先用于构造曲目身份 |
| [`music.programId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L11) | 歌曲 | 保留在 remote，按源读取 |
| [`music.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L13) | 歌曲 | title，须为字符串 |
| [`music.artist`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L15) | 歌曲 | artist |
| [`music.artistId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L17) | 歌曲 | 保留在 remote，按源读取 |
| [`music.duration`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L19) | 歌曲 | duration |
| [`music.albumName`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L21) | 歌曲 | album |
| [`music.albumId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L23) | 歌曲 | 保留在 remote，按源读取 |
| [`music.albumThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L24) | 歌曲 | 保留在 remote，按源读取 |
| [`music.mvId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L26) | 歌曲 | 保留在 remote，关联播放再次验证 |
| [`music.qualityType`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L28) | 歌曲 | 保留在 remote，按源读取 |
| [`playlist.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L30) | 实体 | 按稳定源序号恢复 |
| [`playlist.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L32) | 实体 | 校验后用作实体身份 |
| [`playlist.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L34) | 实体 | 名称，缺失时可回退 ID |
| [`playlist.creator`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L36) | 实体 | by |
| [`playlist.creatorId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L38) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`playlist.coverImgThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L40) | 实体 | 封面候选，受图片策略校验 |
| [`playlist.trackCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L42) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`playlist.playCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L44) | 实体 | 经 providerPlays 转成 plays |
| [`album.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L46) | 实体 | 按稳定源序号恢复 |
| [`album.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L48) | 实体 | 校验后用作实体身份 |
| [`album.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L50) | 实体 | 名称，缺失时可回退 ID |
| [`album.artist`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L52) | 实体 | by |
| [`album.artistId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L54) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`album.coverImgThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L56) | 实体 | 封面候选，受图片策略校验 |
| [`album.songNum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L58) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`album.publishTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L60) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`artist.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L62) | 实体 | 按稳定源序号恢复 |
| [`artist.isOrganization`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L64) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`artist.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L66) | 实体 | 校验后用作实体身份 |
| [`artist.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L68) | 实体 | 名称，缺失时可回退 ID |
| [`artist.coverImgUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L70) | 实体 | 封面候选，受图片策略校验 |
| [`artist.coverImgThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L72) | 实体 | 封面候选，受图片策略校验 |
| [`artist.songNum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L74) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`artist.albumNum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L76) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`artist.mvNum`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L78) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`radio.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L80) | 实体 | 按稳定源序号恢复 |
| [`radio.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L82) | 实体 | 校验后用作实体身份 |
| [`radio.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L84) | 实体 | 名称，缺失时可回退 ID |
| [`radio.coverImgUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L86) | 实体 | 封面候选，受图片策略校验 |
| [`radio.coverImgThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L88) | 实体 | 封面候选，受图片策略校验 |
| [`radio.dj`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L90) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`radio.djId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L92) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`radio.category`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L94) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`radio.trackCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L96) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`radio.playCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L98) | 实体 | 经 providerPlays 转成 plays |
| [`mv.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L100) | 视频 | 按源生成视频身份 |
| [`mv.type`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L102) | 视频 | 保留在视频 remote，需匹配目标字段 |
| [`mv.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L104) | 视频 | 视频 ID，BV 编号优先 |
| [`mv.bvid`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L106) | 视频 | 优先参与生成独立 MV 哈希 |
| [`mv.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L108) | 视频 | title |
| [`mv.artist`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L110) | 视频 | artist |
| [`mv.creatorId`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L112) | 视频 | 保留在视频 remote，需匹配目标字段 |
| [`mv.duration`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L114) | 视频 | duration |
| [`mv.pubTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L116) | 视频 | 保留在视频 remote，需匹配目标字段 |
| [`mv.coverImgUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L118) | 视频 | 保留在视频 remote，需匹配目标字段 |
| [`mv.playCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L120) | 视频 | 保留在视频 remote，需匹配目标字段 |
| [`rank.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L122) | 实体 | 按稳定源序号恢复 |
| [`rank.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L124) | 实体 | 校验后用作实体身份 |
| [`rank.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L126) | 实体 | 名称，缺失时可回退 ID |
| [`rank.description`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L128) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`rank.playCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L130) | 实体 | 经 providerPlays 转成 plays |
| [`rank.updateFre`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L132) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`rank.updateTime`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L134) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`rank.coverImgUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L136) | 实体 | 封面候选，受图片策略校验 |
| [`user.source`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L138) | 实体 | 按稳定源序号恢复 |
| [`user.id`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L140) | 实体 | 校验后用作实体身份 |
| [`user.name`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L142) | 实体 | 名称，缺失时可回退 ID |
| [`user.gender`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L144) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`user.avatarUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L146) | 实体 | 头像候选，受图片策略校验 |
| [`user.avatarThumbUrl`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L148) | 实体 | 头像候选，受图片策略校验 |
| [`user.follow`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L150) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`user.fan`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L152) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`user.playlistCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L154) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`user.radioCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L156) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |
| [`user.programCount`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ResourceKeys.java#L158) | 实体 | 保留原集合记录，收藏摘要不直接使用，详情按需补查 |

### 分类搜索历史 · 7 项

[SearchKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`historySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L5) | 合并 | searches，普通歌曲搜索历史 |
| [`playlistHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L7) | 合并 | catalogSearches.playlist，按分类去重并裁剪 |
| [`albumHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L9) | 合并 | catalogSearches.album，按分类去重并裁剪 |
| [`artistHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L11) | 合并 | catalogSearches.artist，按分类去重并裁剪 |
| [`radioHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L13) | 合并 | catalogSearches.radio，按分类去重并裁剪 |
| [`mvHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L15) | 合并 | catalogSearches.mv，按分类去重并裁剪 |
| [`userHistorySearch`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/SearchKeys.java#L17) | 合并 | catalogSearches.user，按分类去重并裁剪 |

### 快捷键 · 13 项

[ShortcutKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`keyEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L5) | 映射 | shortcutsOn |
| [`playOrPauseKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L6) | 转换 | keyToggle，Java 键码经 javaChord 验证 |
| [`playLastKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L7) | 转换 | keyPrev，Java 键码经 javaChord 验证 |
| [`playNextKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L8) | 转换 | keyNext，Java 键码经 javaChord 验证 |
| [`backwardKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L9) | 转换 | keyRewind，Java 键码经 javaChord 验证 |
| [`forwardKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L10) | 转换 | keyForward，Java 键码经 javaChord 验证 |
| [`videoFullScreenKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L11) | 转换 | keyFull，Java 键码经 javaChord 验证 |
| [`volumeDownKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L12) | 转换 | keyDown，Java 键码经 javaChord 验证 |
| [`volumeUpKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L13) | 转换 | keyUp，Java 键码经 javaChord 验证 |
| [`muteKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L14) | 转换 | keyMute，Java 键码经 javaChord 验证 |
| [`desktopLyricsKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L15) | 转换 | keyDesktop，Java 键码经 javaChord 验证 |
| [`miniPlayerKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L16) | 转换 | keyMini，Java 键码经 javaChord 验证 |
| [`mainWindowKeys`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/ShortcutKeys.java#L17) | 转换 | keyHome，Java 键码经 javaChord 验证 |

### 窗口 · 15 项

[WindowKeys](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java)

| Java 字段 | 处理 | 目标或限制 |
| --- | --- | --- |
| [`autoUpdate`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L5) | 转换 | autoCheckUpdates，仅映射检查意愿 |
| [`closeWindowOption`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L7) | 转换 | close，询问、隐藏、退出，迷你为新增选择 |
| [`windowSize`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L9) | 转换 | windowPresets 映射，不照搬屏幕绝对尺寸 |
| [`showSheetButton`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L11) | 映射 | showSheetButton |
| [`showFobButton`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L13) | 映射 | showSeekButtons |
| [`albumCoverJellyEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L15) | 映射 | coverBounce |
| [`albumCoverTiltEnabled`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L17) | 映射 | coverTilt |
| [`miniWidth`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L19) | 转换 | miniWidth，坐标恢复时宽度限 340–640 |
| [`miniPin`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L20) | 映射 | miniTop |
| [`miniHide`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L21) | 映射 | miniHide |
| [`miniLyric`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L22) | 映射 | miniLyric |
| [`miniEdge`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L23) | 转换 | 贴边枚举 |
| [`miniPosition`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L24) | 映射 | miniPosition，贴边相对位置 |
| [`miniX`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L25) | 转换 | bounds.mini.x |
| [`miniY`](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/keys/WindowKeys.java#L27) | 转换 | bounds.mini.y |
