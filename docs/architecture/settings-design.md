# 轻音设置项设计与实施顺序

**建议从 40 项候选中先做 7 项，放在现有页面。** 优先处理两种用户难以察觉的行为（私密播放时的搜索记录和联网建议），再解决音量步长、长节目续播门槛、失败跳过等待、文件夹导入范围和通知阅读时间。歌词导出、练习和定时器的默认值留在各自面板。账号和文件清理单独评审。

本文保留 2027-01-01 盘点时的设计依据与分期建议。9 个原有入口和 40 个候选已分阶段实施。实际入口见[设置速查](../guides/settings.md#调整搜索播放和任务默认值)，实现与验收边界见[逐项记录](../reports/settings-options.md)。[逐字段清单](../reports/settings-inventory.md)记录实施前的基线。

[现状与判断标准](#现状与判断标准) · [先复用已有入口](#先复用已有入口) · [首批规格](#首批规格) · [后续候选](#后续候选) · [实现约束](#实现约束) · [验收与发布](#验收与发布)

## 现状与判断标准

盘点时有 20 个设置页面。523 个顶层偏好中，393 个归入普通页面的默认值分组。另 130 个含播放状态、独立面板和逐曲数据。连接选项另有 35 个键。现有默认偏好都有中英文说明，但有说明不代表能从设置搜索直接到达，也不代表设置会随偏好文件迁移。

| 判断问题 | 决策 | 示例 |
| --- | --- | --- |
| 不同用户是否会长期选择不同结果，而且能说清改变了什么？ | 有稳定差异才考虑全局偏好 | 快捷键每次加多少音量 |
| 差异只针对一次任务、某个目录、设备或作品吗？ | 设为局部默认值，保留当前对象的明确选择 | 新目录只导入音频、导出画幅 |
| 用户只是找不到已有功能吗？ | 提供搜索别名或跳转，保留唯一写入入口 | 记住长节目进度、字幕对比度 |
| 结果由硬件、账号资格或第三方决定吗？ | 展示请求值、实际值与失败原因 | 鼠标选择的位深和设备实际接受的位深 |
| 改动会删除内容、授予权限、改变联网范围吗？ | 预览影响，必要时逐次确认。可调整策略与实际执行分开 | 播客清理、临时登录、额外补全音源 |
| 参数用于保证时序、资源上限或正确性吗？ | 保留内部约束，用诊断和回归覆盖 | 旧请求失效、下载摘要、驱动打开时限 |

**优先级**按影响频率、用户能否预期结果、能否恢复以及跨模块成本确定。首批适合直接拆任务。P1 有明确场景，需要跨入口或异步回归。P2 先验证需求，特别是会新增后台请求或改变文件保留范围的选项。没有使用用户遥测，优先级是工程建议。

## 先复用已有入口

以下事项可先改善搜索和说明，不增加新的偏好键。建议让搜索结果标明目标面板，跳转后返回原搜索词、滚动位置与焦点。无曲目或平台不支持时，结果说明前提，避免点开空弹层。

| 场景 | 已有事实 | 应做的调整 |
| --- | --- | --- |
| 长节目进度 | [播放工具](../../src/renderer/src/features/player/PlaybackPreferences.tsx)已有 `rememberLongMedia`，初始开启 | 在“播放控制”提供同一值的入口，和下文 A4 放在一起。区分关应用时的 `savePosition`、视频续播和单曲进度 |
| 系统媒体隐私 | 同一工具有 `privateControls`，[桌面设置](../../src/renderer/src/features/settings/DesktopSettings.tsx)显示相关提示，[系统媒体控制](../../src/main/integrations/systemMediaControls.ts)执行隐藏 | 在“桌面”支持搜到“隐藏系统媒体信息”。列明对系统曲目信息、封面与进度的影响，避免暗示 OBS、Discord、搜索记录也随之关闭 |
| 高对比字幕 | [字幕设置](../../src/renderer/src/features/player/CaptionSettings.tsx)和[命令面板](../../src/renderer/src/features/commands/toggleCommands.ts)使用 `highContrastCaptions` | 从“播放控制 → 视频与字幕”定位。开启时显示对 ASS 排版的影响，勿新增第二套配色 |
| 频谱与画面负载 | [频谱面板](../../src/renderer/src/features/spectrum/SpectrumSettings.tsx)已有刷新率等选项，[实际绘制](../../src/renderer/src/features/spectrum/Spectrum.tsx)在节能或减少动效时限制为 12 帧/秒 | 在“动画与性能”提供跳转和实际限制原因。保留原偏好，退出节能后按原值工作 |
| 迷你条和音乐岛音量 | [现有说明](../../src/renderer/src/features/settings/help/appearanceHelp.ts)主要描述迷你条，[音乐岛](../../src/main/windows/islandPlayback.ts)也读取 `miniVolumeStep` | 补充共享范围，注明 0 会关闭两处对应滚轮调音。若要只关闭音乐岛，见 D4 |
| 外部播放器在线匹配 | [选择器](../../src/renderer/src/features/island/IslandSourcePicker.tsx)和[外部媒体连接](../../src/main/windows/islandMedia.ts)已有本次许可 | 显示当前连接是否获准及关闭入口。切换播放器可能复用连接，不能声称每次切换都重置。不得复用本地 `onlineLyrics` 授权 |
| 搜索展示和单次筛选 | [搜索设置](../../src/renderer/src/features/settings/SettingsDialog.tsx)已有热搜列数、建议、条数，盘点工作区还含关键词强调 | 补充“高亮、每页、分页”等别名。区分结果批次、联网频率与显示样式 |
| 曲库补全和下载 | [本地曲库](../../src/renderer/src/features/settings/LocalLibrarySettings.tsx)已有字段和优先级，[补全任务](../../src/main/library/metadataFill.ts)已有额外来源确认 | 明示按字段补空缺、专辑与封面匹配、跨分隔线仅本次。保留人工复核，不增加“允许覆盖原标签”总开关 |
| 设备输出 | [音频输出](../../src/renderer/src/features/settings/OutputSettings.tsx)已有设备、恢复、断开暂停、位深、重采样、低延迟和采样率 | 沿用[实际格式摘要](../../src/shared/streamFormat.ts)。区分设备失联、兼容格式和系统共享回退。处理采样率重启生效，播放中的原生输出可立即重新协商 |

### 需要先解决的归属问题

[播放工具命令](../../src/main/playback/playbackTools.ts)对部分全局布尔值执行取反，而设置页通常发送目标值。给 `rememberLongMedia`、`privateControls`、`highContrastCaptions` 增设可编辑入口时，先统一领域写入和副作用。开关发明确目标值，快捷键在主进程读取最新值后求反。重新发送“开启”两次应仍为开启。仅做跳转则无需变更存储。

这三个键目前不在普通页面重置表。若只提供跳转，保持原归属。若正式移入页面重置范围，应更新摘要并明确本页将改变的值，不能让一次新增搜索入口悄悄扩大重置范围。

## 首批规格

下表的字段名为建议名。首批都可以使用标量，避免新建偏好文件或 IPC 通道。默认值保持现有行为。A1 与 A2 采用兼容默认值，意味着**升级后仍可能记下主动搜索或发送建议请求**。应在私密播放入口清楚展示两项实际状态。若产品决定默认加强保护，须单独决定新装与升级行为。

| 编号与入口 | 当前行为与证据 | 控件、建议键、默认值 | 生效点与验收 |
| --- | --- | --- | --- |
| A1 搜索与推荐 · 私密播放时不新增搜索记录 | [rememberSearch](../../src/core/browseMemory.ts)对音源记忆检查浏览暂停，音乐和其他分类的已提交词仍按 `searchLimit` 写入 | 开关 `pauseSearchHistoryInPrivate`，默认关。上限为 0 时说明已不保存 | 决定是否写入时复核。旧记录不删，既有词也不提到首位。分别测试歌曲、MV、歌单和慢请求 |
| A2 搜索与推荐 · 私密播放时暂停联网建议 | [SearchPanel](../../src/renderer/src/features/catalogue/SearchPanel.tsx)按输入、组字、焦点和 `suggest` 判断，[建议请求](../../src/renderer/src/features/catalogue/useSearchSuggestions.ts)等待 300 ms | 开关 `pauseSuggestionsInPrivate`，默认关。总开关 `suggest` 关闭时从属项不可用 | 切入私密立即收起、作废旧请求，退出后等下一次编辑再发。回车主动搜索仍可用，不连带关闭热搜或其他网络功能 |
| A3 播放控制 · 每次调节音量 | [主进程](../../src/main/preferences/applySettings.ts)普通 `volumeStep` 固定 5 个百分点，[命令描述](../../src/renderer/src/features/commands/extendedCommands.ts)写死 ±5% | 整数 `volumeStepPercent`，1–10，默认 5。显示“从 40% 调到 45%”这样的例子 | 下一次增减生效。主播放栏滚轮、PageUp/Down、命令、快捷键和画中画共用。滑块直接拖动、原生精调和迷你滚轮保留各自逻辑 |
| A4 播放控制 · 记住多长的节目 | [保存和读取](../../src/main/playback/playbackTools.ts)与[历史页进度](../../src/core/playHistory.ts)均以 600 秒为界 | 下拉 `longMediaMinutes`，5、10、20、30、60 分钟，默认 10。受 `rememberLongMedia` 控制 | 下一次进度读写与历史刷新生效。不中断当前播放，不清旧位置，不覆盖显式起点。边界以秒比较，599.9 秒与 600 秒分别测试 |
| A5 音源 · 播放失败后等待 | [playbackFailure](../../src/main/playback/playbackOutcomes.ts)符合自动跳过条件后等 2000 ms | 下拉 `failedSkipSeconds`，1、2、3、5 秒，默认 2。跟随 `skipFailed`，与次数上限 `skipLimit` 相邻 | 下一次失败读取。等待期间手动切歌、恢复播放、关闭跳过均不得再切一次。保留定时结束、播放模式和视频处理判断 |
| A6 本地曲库 · 新文件夹默认只导入音频 | [导入面板](../../src/renderer/src/features/library/MusicTools.tsx)初始 `audioOnly=false`，[登记目录](../../src/main/library/musicImport.ts)已有独立规则 | 开关 `newFolderAudioOnly`，默认关。导入弹层保留本次复选框 | 新建导入草稿时预填。编辑已有目录用目录值，已打开草稿不变，不自动重扫、开启监听或移除视频 |
| A7 外观 · 通知停留时间 | [useCommandFeedback](../../src/renderer/src/features/commands/useCommandFeedback.tsx)普通提示 3.5 秒，带音源入口或更新错误 8 秒，更新加载不自动消失 | 二选一 `noticeDuration`，`standard`（默认）与 `extended`。延长时分别 7 秒和 16 秒 | 仅对新提示生效。悬停或焦点在可操作提示内时暂停计时，离开后按剩余时间继续。加载、撤销截止和系统通知不变 |

### 三个容易遗漏的实现细节

1. **私密模式跨越请求。** [搜索 IPC](../../src/main/ipc/search.ts)有新旧入口，[目录 IPC](../../src/main/ipc/catalogue.ts)也会写入搜索历史。三处统一在请求创建时记录是否允许保存，完成时复核。若请求中途进入受保护状态，给在途请求打上“不得记录”的标记，即使回包前退出私密也不补记。只保留布尔值或递增版本，不为此另存关键词。建议面板沿用现有组字、清空、同词重输及切源的请求身份检查。
2. **控制步长和滑轨精度分离。** [播放器音量条](../../src/renderer/src/features/player/playbackControls.tsx)原生步进是 0.01，保留键盘精调。普通增减经 [stepVolume](../../src/core/volume.ts)处理边界和小数。主进程一次只更新当前选中的音频或独立视频音量，按原逻辑解除静音。命令描述、说明与测试均按偏好生成，不能只改滚轮。
3. **续播资格统一。** 把时长判断收敛到[播放工具共享规则](../../src/shared/playbackTools.ts)，供启动、定时保存、离开保存和历史投影共用。[历史订阅](../../src/renderer/src/features/history/useHistory.ts)要响应阈值变化。现有位置范围从第 3 秒起，到结束前 5 秒之前，保护隐私、延迟加载和显式跳转。调整门槛不移动播放头。

## 后续候选

表格按行为编号。标有“局部”的项只在对应任务或设备内操作，可从设置搜索跳转。“扩展”沿用已有策略。“新增”才需要评估新偏好键。每行最后一列也是最低验收条件。除明确标注外，默认值沿用当前行为。

### B 搜索、记忆和账号

| 编号与优先级 | 目前为何值得调整 | 建议与生效边界 |
| --- | --- | --- |
| B1 · P1 新增 · 综合搜索参与音源 | [lookupSources](../../src/services/search/lookup.ts)在“全部”下选用歌曲或对应类型的来源集，默认音源只决定从哪里开始搜 | “搜索与推荐”多选，默认不排除。只取已安装且支持该类型的来源，尊重限定分类。下一次新搜索生效，手动单源不变。全部排除时展示空态和恢复入口 |
| B2 · P2 新增 · 综合歌曲匹配辅助 | [聚合检索](../../src/services/search/lookup.ts)和[排序](../../src/core/searchOrder.ts)支持拼写容错和拼音辅助，后者有拉丁字符与长度条件 | 关闭辅助／仅拼写／拼写与拼音（默认）。仅改变新综合歌曲查询的相关性计算。保持单源、原序和无词典时的回退，不承诺关闭后只返回精确结果 |
| B3 · P2 新增 · 输入停顿多久再请求建议 | [建议请求](../../src/renderer/src/features/catalogue/useSearchSuggestions.ts)等待 300 ms，去重后至多 7 条 | 快速 200、标准 300、节流 600 ms。下一次编辑生效。组字、清空、切源与 A2 均高于定时器。结果条数本轮不开放 |
| B4 · P1 新增 · 网络列表自动加载下一页 | [列表尾部](../../src/renderer/src/ui/LazyTail.tsx)使用 96 px 提前量，[账号分页](../../src/renderer/src/features/accounts/useAccountPaging.ts)另有自动触发 | 自动（默认）／点击加载。手动模式复用[账号按钮](../../src/renderer/src/features/accounts/AccountPage.tsx)，保留失败重试。自动模式仍需各页面允许。开关只影响下一次自动触发，不截断播放全部、显式定位或本地虚拟列表 |
| B5 · P2 扩展 · 浏览位置保留期 | [浏览记忆读取](../../src/core/browseMemory.ts)按 90 天和最多 360 条过滤，读取过滤不保证立即清盘 | 7／30／90 天。缩短前预览影响的条数，确认后由[记忆存储](../../src/renderer/src/ui/browseMemory.ts)清理并立即刷新持久层。保留容量上限，明确不影响搜索记录和播放历史 |
| B6 · P1 新增 · 命令面板使用记录 | [使用记录](../../src/renderer/src/features/commands/useCommandUsage.ts)单独保存置顶、最近 5 条和频次。[命令面板](../../src/renderer/src/features/commands/CommandPalette.tsx)使用其排序 | “快捷键”提供记住使用记录（默认）／仅本次／仅使用置顶。退出时丢弃仅本次数据。另给清除最近和频次的动作，保留置顶，不保存参数。区别 `rememberCommandGroup` |
| B7 · P2 新增 · 本地相似推荐减少重复 | [discovery](../../src/core/discovery.ts)对最近 30 条中的曲目减 2 分，最多返回 40 条 | 不使用近期记录／标准（默认）／减少重复。下一次生成推荐生效，私密时推荐采用不读历史的路径。版本比对和候选资格不变，不暴露评分系数 |
| B8 · P1 局部 · 此次登录是否保留 | [账号会话](../../src/main/integrations/sourceAccounts.ts)在具备保存能力时尝试写入凭据库，失败时标记临时。启动会尝试恢复 | 在[账号入口](../../src/renderer/src/features/settings/SourceAccounts.tsx)登录前选“在本机保留”（沿用当前能力）／“仅本次”。后者须覆盖登录、刷新、重验、退出和分区清理。另行确认才清除旧保存会话。无安全存储时只能临时使用 |
| B9 · P2 局部 · 评论初始排序 | [评论列表](../../src/renderer/src/features/comments/Comments.tsx)默认“最新”，仅在 `canSortComments` 允许时显示“最新／热门” | 在评论菜单记住初始偏好。下一次打开支持排序的新讨论时生效，不支持的实体按原顺序。保留当前回复、分页及登录刷新上下文，不把排序计入评论数量 |
| B10 · P2 局部 · 听歌报告默认周期 | [报告](../../src/renderer/src/features/annual/AnnualReport.tsx)优先读取返回书签，否则取当前年 | 本周／本月／本季度／本年（默认）。只记周期种类，打开时按[本地日期](../../src/core/listeningRange.ts)重算。显式选区和[返回书签](../../src/renderer/src/features/annual/reportBookmark.ts)优先，不持久化上次具体日期、歌手或统计内容 |

### C 播放、队列和输出

| 编号与优先级 | 目前为何值得调整 | 建议与生效边界 |
| --- | --- | --- |
| C1 · P1 扩展 · 长节目续播时回听 | [续播位置](../../src/shared/playbackTools.ts)按原进度恢复，没有自动回听 | 0（默认）／3／5／10／15 秒。仅自动恢复时从有效位置减一次，最低为 0。不修改保存值、书签和显式跳转，防止多次重开持续后退 |
| C2 · P2 新增 · 上一首按键行为 | [播放会话](../../src/main/playback/session.ts)的 `previous` 直接调用 `move(-1)` | 始终上一首（默认）／超过 3 秒先回到开头。仅可定位的轻音音频，下一次命令生效。暂停状态保持，直播、外部会话、章节和练习循环另按原规则 |
| C3 · P2 扩展 · 队列初始标签 | [队列导航](../../src/renderer/src/features/player/useQueueNavigation.ts)中，抽屉默认“接下来”，整页默认“全部”，两处记忆分开 | 自动（默认）／全部／接下来／已播。只决定缺少记忆时的首次打开。显式定位和抽屉交接优先于记忆，记忆优先于默认。按队列键定位同曲重复项 |
| C4 · P2 扩展 · 连续重播折叠间隔 | [历史视图](../../src/core/historyView.ts)在开启聚合后，把连续同曲且间隔不超过 30 分钟的记录放在一起 | 5／15／30 分钟。在历史页改变后只重算显示分组并保留锚点，不改[实际收听记录](../../src/shared/playHistory.ts)、统计口径或收听片段筛选 |
| C5 · P1 新增 · 封面选歌密度 | [封面墙](../../src/renderer/src/features/player/CoverWall.tsx)按视口、字号和布局推算列数，网格参考 102 至 160 px。`wallMinSize` 控制另一种缩放效果 | 封面选歌内选紧凑／标准（默认）／宽松。调整目标尺寸而非固定列数。切换时按行键和可见偏移重新定位，验证网格、布拉维、海报、电台以及低高度侧标题 |
| C6 · P2 扩展 · 播放控件空闲等待 | [音频播放栏](../../src/renderer/src/features/player/PlaybackBar.tsx)已有消隐条件，等待 2600 ms。视频使用独立 `videoHideMs` | 1.5／2.6／5 秒，只有会自动隐藏的模式展示。下一轮空闲生效。拖动、键盘焦点、菜单、数值编辑时不收起，不联动视频 |
| C7 · P2 新增 · WASAPI 不兼容时保留什么 | [候选格式](../../src/services/media/wasapi.ts)先在指定采样率内试位深和等价容器，再放宽采样率 | 高级选项“优先采样率”（默认）／“优先位深”。仅 Windows 原生输出且手动指定两者时可用，只调整候选顺序，下一次协商生效。不能保证设备接受，不增加候选、重试或总时限 |

### D 歌词、音乐岛和无障碍

| 编号与优先级 | 目前为何值得调整 | 建议与生效边界 |
| --- | --- | --- |
| D1 · P1 新增 · 复制歌词时包含哪些行 | [copyLine](../../src/renderer/src/features/lyrics/LyricRows.tsx)按原文、已有罗马音、启用时的译文拼接，实际显示顺序可能不同 | 沿用现有规则（默认）／仅原文／按屏幕顺序。下一次复制生效，复用[歌词轨道选择](../../src/core/lyricReading.ts)。复查键盘和菜单、和声、无时间轴行与空译文 |
| D2 · P1 新增 · 点击歌词定位 | [歌词行](../../src/renderer/src/features/lyrics/LyricRows.tsx)鼠标双击定位，单击可先聚焦复制，触屏和键盘另有路径 | 鼠标双击（默认）／单击／只点定位按钮。排除文字拖选、右键、重复 click 和预览。保留键盘、辅助操作、触屏和时间戳入口，未标时行不跳转 |
| D3 · P1 新增 · 样式预览何时开始 | [EffectPreview](../../src/renderer/src/features/lyrics/EffectPreview.tsx)默认启用，打开时主播放已暂停仍可独立预览 | 自动（默认）／跟随播放／手动开始。下次挂载初始化，临时暂停只影响当前预览。隐藏面板应停掉预览工作，恢复不得唤醒主播放器 |
| D4 · P1 扩展 · 音乐岛滚轮调音 | [音乐岛滚轮](../../src/renderer/src/features/island/MusicIsland.tsx)使用迷你模式步长，无法只关闭岛上的滚轮 | 沿用迷你步长（默认）／关闭。下一次滚动生效，迷你步长 0 时两处均禁用。外部播放器、移动中、专注模式和输入区域不得接管滚轮 |
| D5 · P2 扩展 · 音乐岛专注控件停留 | [专注视图](../../src/renderer/src/features/island/useIslandSurface.ts)空闲 2400 ms 后设置隐藏标志 | 常显／2.4 秒（默认）／5 秒。下一次活动重新计时。同步[岛窗口快照](../../src/shared/island.ts)，焦点、编辑和菜单不得被隐藏，不改变窗口置顶行为 |
| D6 · P2 扩展 · 桌面歌词首句倒计时 | [introCountdown](../../src/core/lyrics.ts)固定 3 秒和三个点，`deskCountdown` 已有总开关 | 2／3／5 秒，默认 3。下一次前奏生效。同步[桌面预览](../../src/renderer/src/features/lyrics/DesktopLyricView.tsx)、圆点数、读屏描述和前奏结束边界 |
| D7 · P2 新增 · 桌面歌词工具栏响应 | [进入和离开](../../src/renderer/src/features/lyrics/DesktopLyrics.tsx)分别等待 100、340 ms，和原生窗口回缩时序分开 | 标准 100/340（默认）、防误触 300/340、易操作 100/1000 ms。下一次移入生效，保留锁定、拖动和键盘焦点，不开放原生回缩延迟 |
| D8 · P2 新增 · 鼠标首次显示提示的时间 | [Tooltip](../../src/renderer/src/ui/Tooltip.tsx)普通首次悬停 420 ms、连续提示 85 ms、键盘 110 ms，表单提示另有定时 | 快速 200／标准 420／慢速 800 ms。只改鼠标首次悬停，下一次移入生效。保留键盘说明、表单校验与无障碍描述，区别分区教程 `tipsMode` |
| D9 · P2 局部 · 沉浸回顾自动翻页 | [AnnualStory](../../src/renderer/src/features/annual/AnnualStory.tsx)常规回顾可自动推进，海报编辑、隐藏、减少动效、正在翻页和末章有独立限制 | 在回顾面板提供自动（默认）／手动。下次打开时初始化。保持单次暂停与继续，后台不追赶页数，手动模式保留键盘切换和末章返回 |

### E 曲库、下载、家庭和任务默认值

| 编号与优先级 | 目前为何值得调整 | 建议与生效边界 |
| --- | --- | --- |
| E1 · P2 新增 · 批量补全请求节奏 | [批量补全](../../src/main/library/metadataFill.ts)常规曲间隔 500 ms，单来源有超时，连续失败会退避 | 标准 500 ms（默认）／低频 1500 ms。下一批读取。保留来源顺序、单来源时限、连续失败退避、取消与复核，不增加并行量 |
| E2 · P1 新增 · 下载时写入封面 | [下载发布](../../src/main/downloads/publishDownload.ts)在适用音频和 MP4 视频标签分支调用 `tagDownload` 的 `all` 模式 | 默认开。关闭后新音频与 MP4 视频任务不为嵌图请求封面，保留原文件中的图片、文字标签和独立歌词策略。重试继承原选择，手动补图继续可用 |
| E3 · P2 扩展 · 播客听完后保留多久 | [播客配置](../../src/services/catalogue/podcast.ts)已有 `off` 与 `7d-trash`，[清理器](../../src/services/library/episodeRetention.ts)检查听完时间，[启动任务](../../src/main/lifecycle/startupMedia.ts)移入回收站 | 关闭（默认）／7／14／30 天。扩展原文件，保留旧值。缩短期限预览影响并确认，下一次清理生效。不得删除仅因导入而存在的文件 |
| E4 · P2 局部 · 家庭遥控设备刷新 | [家庭页](../../src/renderer/src/features/catalogue/HomePanel.tsx)进入设备页请求一次，[设备面板](../../src/renderer/src/features/catalogue/HomeDevices.tsx)有手动刷新 | 保持现状（默认）／前台每 15、30、60 秒。当前连接支持遥控、面板可见且空闲才请求。切页、断开或换服取消，超时不叠加，不自动重发遥控命令 |
| E5 · P1 局部 · 歌词视频导出预设 | [导出面板](../../src/renderer/src/features/lyrics/MovieSettings.tsx)初始 QTRLE、横向 720p、24 帧/秒、下方、整首、无声 | 显式“设为默认”只保存[允许的格式](../../src/shared/lyricMovie.ts)、方向、分辨率、帧率与字幕位置。下次打开重新探测编码器。文件路径、选段、音频来源与授权均不继承 |
| E6 · P1 局部 · 新建定时关闭时长 | [SleepEditor](../../src/renderer/src/features/player/SleepEditor.tsx)无计划时填 30 分钟，允许 1–1440 分钟 | 在定时器内保存默认分钟数，初始 30。只预填新计划，同步最迟时间建议值。已有计划按剩余时长显示，不自动启动、退出或修改正在运行的倒计时 |
| E7 · P2 局部 · 练习预备拍 | [PracticeCountIn](../../src/renderer/src/features/player/PracticeCountIn.tsx)初始 4 拍，速度取歌曲 BPM，缺失时为 100 | 记住 2／3／4／6／8 拍，缺少曲目速度时使用 20–300 BPM 范围内的预设。下一次打开生效，不回写曲目 BPM，不改变已开始的练习 |

### 三个需专项设计的例子

- **综合搜索。** B1 由主进程根据来源能力计算集合，不能接受渲染端任意目标地址。[主查询](../../src/main/ipc/search.ts)与[旧入口](../../src/services/online.ts)都要检查。新查询冻结来源和 B2 策略，预览、终态、补页和单源重试共用同一身份。设置变化提示“重新搜索后生效”。若用户移除来源并要求立即停用，则取消旧会话，不能把旧分页拼到新集合。已卸载来源和权限失效始终优先。排序辅助不改变授权或实际媒体来源。
- **格式协商。** C7 例如请求 96 kHz、S24LE 时，沿用现有 24 位容器互换。优先采样率可先试 96 kHz 自动格式，优先位深则先在自动采样率下试原位深和等价容器。只在原候选集合内重排，精确格式第一，完全自动最后。当前 [输出设置处理](../../src/main/preferences/applySettings.ts)会按路由差异停止管道。若选择下次生效，不能把策略键直接加入当前重开条件。独占忙、设备失效和不支持格式分开验收。
- **图片和文件。** E2 的[标签写入器](../../src/main/downloads/downloadTags.ts)在 `tags` 模式下会提前返回。直接切到该模式会跳过内嵌歌词分支，应把取图资格单独传给写入器。E3 继续校验目录、收据、文件身份、摘要、硬链接和队列、歌单、任务保护。异步核验后复查策略版本与资格，回收站不可用则保留文件。家庭[进度文件预览与合并](../../src/renderer/src/features/catalogue/HomeProgress.tsx)和 E4 设备查询分别处理，不能把刷新周期描述成服务器进度同步。

## 实现约束

### 从操作到实际效果

沿用[运行架构](architecture.md)的单一状态来源。下面是建议的开发检查顺序。图中的判断由现有模块和将来新增的领域规则共同承担，不要求新增一个统一管理器。

```mermaid
flowchart TD
  U["设置页、快捷键或局部面板"] --> K{"用户改变的是什么"}
  K -->|持久偏好| V["校验窗口、命令与字段"]
  K -->|一次任务| T["创建任务时复制有效参数"]
  K -->|连接、账号或设备| C["由对应服务验证与保存"]
  V --> P["计算有效值与实际差异"]
  P --> Q{"涉及授权或清理吗"}
  Q -->|是| R["预览、确认、复核版本"]
  R -->|取消或已过期| N["保持当前状态"]
  R -->|通过| W["更新偏好并执行一次副作用"]
  Q -->|否| W
  W --> S["向窗口发布当前值和实际状态"]
  T --> S
  C --> S
```

| 责任 | 当前入口 | 开发要求 |
| --- | --- | --- |
| 类型和默认值 | [preferences](../../src/shared/preferences.ts)、[playerChoices](../../src/shared/playerChoices.ts) | 复用 `Prefs` 的推导和既有领域默认值。单位写进名称，选择值用稳定标识。跨进程复用的范围和枚举归共享层 |
| 入口与搜索 | [SettingsDialog](../../src/renderer/src/features/settings/SettingsDialog.tsx)、[SettingControls](../../src/renderer/src/features/settings/SettingControls.tsx)、[分区与搜索类型](../../src/renderer/src/features/settings/settingsSections.ts) | 同一键只设一个主编辑位置。其他页面用跳转或绑定同一值的快捷操作。条件项登记 `entries`、别名和目标，不能只搜当前已挂载节点 |
| 命令与校验 | [Command](../../src/shared/command.ts)、[预加载](../../src/preload/index.ts)、[IPC](../../src/main/ipc/application.ts)、[命令校验](../../src/main/commands.ts) | 首批复用 `settings`。当前通用补丁可接收标量等类型，不能据此判定某字段合规。新增受限值用显式校验，保留发送窗口、顶层文档与角色限制 |
| 恢复与运行时校验 | [曲库加载](../../src/main/library/library.ts)、[restorePreferences 与 update](../../src/main/preferences/preferences.ts) | 缺字段沿用兼容默认。完整恢复时迁移旧值，实时补丁只作用于给出的字段。旧配置中非法值忽略或按已有迁移规则修正，运行时拒绝非法输入，不连带修改其他字段 |
| 分发与生效 | [动作路由](../../src/main/actions/router.ts)、[applySettings](../../src/main/preferences/applySettings.ts)、[窗口副作用](../../src/main/windows/preferenceEffects.ts) | 比较归一化前后的有效值。同值回写不重开输出、不触发重扫、不重发请求。一个补丁影响同一资源多次时合并执行。用原有状态发布与曲库存储路径 |
| 说明和默认值 | [说明表](../../src/renderer/src/features/settings/settingHelp.ts)、[重置分组](../../src/shared/settingsDefaults.ts)、[本页重置](../../src/renderer/src/features/settings/PageDefaults.tsx) | 新顶层键提供中英文说明。普通偏好只归一个重置页。依赖项收起时仍纳入预览。专用配置保留自己的重置和确认逻辑 |
| 会话还原 | [SettingsSession](../../src/main/preferences/settingsSession.ts)、[快照差异](../../src/main/preferences/settingsSnapshot.ts)、[连接还原](../../src/renderer/src/features/settings/RevertSettings.tsx) | 页重置取默认值，还原取打开窗口时的值。等待确认后复核会话对象。连接与偏好分步恢复，失败要指出哪一步完成。还原偏好不能撤回已发出的请求或恢复已清除的数据 |
| 迁移与分享 | [偏好文件](../../src/main/preferences/portable.ts)、[导入预览](../../src/main/preferences/transferPreferences.ts)、[显示分享](../../src/main/preferences/displayTransfer.ts)、[旧版备份](../../src/core/legacy.ts) | 逐条决定能否导出。选择器预览和最终应用使用同一批次。不能把新键直接加入所有传输格式。导入不应启动任务、授予联网权限、重登账号或删除文件 |

### 首批字段落点

“导出”列为**建议**加入的偏好文件分组。首批均不建议加入显示分享码和旧版备份。表中可迁移项也需在导入预览中明确展示差异，跨机器不得自动启用额外权限。

| 项 | 主编辑页与归属组 | 建议导出 | 关键联动和验证位置 |
| --- | --- | --- | --- |
| A1 | `search` · 热搜、建议与搜索记录 | 不导出 | `searchLimit`、`privateMode`、两类历史写入。私密开关不清空旧词，不影响源记忆 |
| A2 | `search` · 同组 | 不导出 | `suggest`、组字与建议身份。旧建议消失时保留输入内容与焦点 |
| A3 | `playback` · 队列与播放行为 | `playback` | `volumeStep` 命令名不改，值来自最新偏好。独立视频音量、静音、连续增减与上下限 |
| A4 | `playback` · 队列与播放行为 | 不导出 | `rememberLongMedia` 关闭时禁用但保留门槛。历史与播放器资格一致。修改[原说明](../../src/renderer/src/features/settings/help/playbackSettingsHelp.ts)里固定的 10 分钟 |
| A5 | `sources` · 解析、换源与重试 | 不导出 | 只控制失败到跳过的间隔。同步更新[原说明](../../src/renderer/src/features/settings/help/playbackSettingsHelp.ts)里的 2 秒，不能改网络超时 |
| A6 | `local` · 扫描与排序 | 不导出 | 新草稿、已有目录、用户临时覆盖三种情况分别验证。不得加入触发 `localLibrary.sync()` 的条件 |
| A7 | `appearance` · 新建“通知与提示”组 | `appearance` | 只进入偏好文件的外观附加列表。不要放入同时服务显示分享的公共字段。收藏撤销由[主进程](../../src/main/library/favorites.ts)管理 |

**导出有一个例外值得先处理。** 当前快捷键导出组直接展开 `pageGroups.shortcuts`。如果把 B6 放到快捷键重置组，需先拆出明确的可迁移键，否则新加的记录策略会隐式进入导出。命令编号历史、频次和置顶数据均不能跟随设置文件迁移。

### 局部数据与权限

| 数据 | 当前归属 | 建议边界与恢复方法 |
| --- | --- | --- |
| 浏览草稿、筛选和位置 | [浏览记忆](../../src/renderer/src/ui/browseMemory.ts)中的 `lightmusic.browse.v1` | 浏览开关只管对应类别。清除前区分浏览、搜索和播放历史。旧项一旦清除，调回保留天数不能找回 |
| 命令最近、频次和置顶 | [命令记录](../../src/renderer/src/features/commands/useCommandUsage.ts)中的 `lightmusic.commands.v1` | 关闭写入时也要防止置顶动作顺带写回会话内记录。清除频次后置顶仍在，旧窗口不得重新覆盖 |
| 曲库列布局、智能规则 | [布局](../../src/renderer/src/features/library/musicLayout.ts)、[智能歌单](../../src/renderer/src/features/library/SmartPanel.tsx)分别管理 | 提供各自重置。清理界面记忆不能删除用户编写的规则。避免在 `Prefs` 再存相同副本 |
| 逐曲歌词、书签和续播 | [歌词选择](../../src/shared/playerChoices.ts)、[播放工具](../../src/main/playback/playbackTools.ts) | 全局策略只决定新行为。用户已经保存的逐曲改动要有独立查看或还原操作。跨曲目以录音及队列身份复核 |
| 账号、外部播放器、家庭连接 | [账号](../../src/main/integrations/sourceAccounts.ts)、[音乐岛连接](../../src/main/windows/islandPlayback.ts)、[外部连接契约](../../src/shared/connections.ts) | 只展示是否已连接、有效范围和断开入口。临时授权留在连接对象，令牌、二维码、账号内容和窗口句柄不得进入设置快照、诊断或分享 |
| 清理、导出与播放任务 | 各任务执行器 | 批次冻结用户选择，执行前复核权限、输入身份和取消状态。用户撤销授权或停止后应中断，旧任务不能因设置还原而复活 |

### 交互和说明

- 复用现有页面分区、帮助及恢复默认预览。二选一的持续行为用开关，短且互斥的模式用分段控件，精确枚举用下拉框。少量离散值不提供自由输入。中英文窄窗下长文本换行，数值和单位保留一起。
- 搜索“续播、长音频、播客”可定位 A4。依赖关闭时先展示原因和跳转入口，不能仅因搜索而开启目标。返回时恢复搜索词、结果位置和焦点。多窗口更新不打断正在编辑的输入法候选。
- 说明同时写清范围和时机。例如 A1 可写“私密播放时不把新搜索加入最近搜索。已有记录保留，主动搜索仍会联网。”A6 可写“仅预选新文件夹的导入范围。已登记文件夹不变。”A7 预览应使用无副作用的样例。
- 可用性与偏好值分开展示。驱动拒绝格式、编码器缺失、账号临时登录要告诉用户实际结果和恢复方法，不用暂时回退值覆盖原选择。无法复原的清理或账号操作与“还原设置”分开。

### 保持内部约束的内容

| 不建议提供给用户的参数 | 原因和替代方案 |
| --- | --- |
| 独占启动时限、设备忙重试次数、缓冲区块和线程节拍 | [原生管道](../../src/services/media/wasapi.ts)必须保证停止、过期和交接一致。展示驱动实际格式和回退原因，勿把处理延迟估计写成真实出声延迟 |
| 搜索请求版本、虚拟列表预渲染行、滚动触发像素、输入法事件等待 | 都服务于交互正确性或性能。可开放是否自动翻页、建议节奏，不开放脱离设备和布局的阈值 |
| 下载摘要、路径检查、剩余空间保护底线、原文件替换策略 | [传输策略](../../src/main/downloads/transferPolicy.ts)与[发布流程](../../src/main/downloads/publishDownload.ts)保证数据完整性。用户可以调已有预留容量，不提供跳过验证 |
| 播放和下载资格、登录挑战、匹配最低证据、外部媒体联网许可 | 可调整优先级与显式授权入口。保留服务端资格、相同录音核验与会话边界，不把一次选择永久放大 |
| 窗口层级修正频率、圆角补偿、DPI 取整、动画帧间隔 | 属于跨平台实现。优先使用已有兼容开关、减少动效和节能策略，通过真机检查错位、闪烁和焦点 |
| 定时退出授权、发布文件路径、当前队列位置、未提交表单 | 只在本次操作的生命周期内有效。允许保存安全模板，执行仍需用户再次操作 |

## 验收与发布

### 建议实施顺序

| 批次 | 内容 | 放行条件 |
| --- | --- | --- |
| 0 · 入口整理 | 上述 9 个已有场景，先补搜索别名、链接、范围说明与回退提示 | 跳转可返回，原有存储键与导出集合不变。加入可编辑副入口前验证幂等写入 |
| 1 · 首批 7 项 | 先 A1、A2，再 A3–A7。按搜索、播放、曲库与外观分别提交 | 旧资料升级默认行为一致，每个字段都完成命令、界面、重置、重启实测。无多发请求、误清理或错误继承 |
| 2 · P1 的 13 项 | B1、B4、B6、B8，C1、C5，D1–D4，E2、E5、E6 | 独立验证登录持久化、联网次数、文件写入与渲染资源释放。条件不满足时对应选项留在提案，不用模拟成功代替 |
| 3 · P2 的 20 项 | 其余候选，按实际反馈逐项取舍 | 优先验证跨端点兼容、设备查询开销和保留策略的恢复路径。无法说明用户收益时维持原行为 |

### 验收矩阵

| 场景 | 最小操作与预期 | 可复用测试入口 |
| --- | --- | --- |
| 旧资料与非法值 | 对照缺字段、非法枚举、超界值、非整数、同值重复、部分补丁。重开与保存后值一致，无额外副作用 | [逐键校验](../../tests/unit/settings-parity.test.ts)、[真实消费规则](../../tests/unit/settings-consumers.test.ts)、[主进程会话](../../tests/unit/main-sessions.test.ts) |
| 重置、还原和导入 | 从非默认值打开，改动后重置本页，再还原、重启。确认框等待时关闭重开。检查其他页、设备、场景及存储不受污染 | [页重置](../../tests/unit/settings-defaults.test.ts)、[会话](../../tests/unit/settings-session.test.ts)、[导入导出](../../tests/unit/portable-settings.test.ts)、[桌面还原](../../tests/e2e/settings-revert.mjs) |
| 搜索隐私 | 私密开关与 A1、A2 交叉，含组字、Esc、清空、同词重输、请求中私密开再关。分别计数建议调用、主动搜索、历史写入和旧词次序 | [搜索 IPC](../../tests/unit/search-ipc.test.ts)、[高亮](../../tests/e2e/search-highlights.mjs)、[延迟翻页](../../tests/e2e/search-lazy.mjs) |
| 播放时序 | 音量 0%、40%、100% 连按反向，比较命令与画中画。失败等待中过歌或关闭跳过。续播门槛前后各一帧，明确起点优先 | [音量](../../tests/unit/volume-steps.test.ts)、[历史](../../tests/unit/playHistory.test.ts)、[播放控件](../../tests/e2e/playback-controls.mjs) |
| 设备和跨窗口 | 默认／指定设备切换，忙、失效、恢复、重启，核对实际格式。音乐岛外部会话不接管音量。迷你和主窗独立 | [WASAPI](../../tests/unit/wasapi.test.ts)、[音乐岛](../../tests/unit/island-playback.test.ts)、[窗口同步](../../tests/e2e/settings-sync.mjs)。真机另记系统、设备、实际协商与释放 |
| 文件和网络 | 混合音视频目录，首次和已登记导入对照。下载封面开关与内嵌歌词四种组合。任务中改值、取消或失败保留原文件。播客在校验后加入队列应免清理 | [补全](../../tests/unit/metadata-fill.test.ts)、[下载](../../tests/unit/download-center.test.ts)、[播客](../../tests/unit/podcast.test.ts)、[家庭](../../tests/unit/home-library.test.ts) |
| 界面与辅助操作 | 中英文、深浅色、窄窗及 80%、100%、125%、150% 缩放。搜索定位条件项，反向切换、嵌套返回、键盘和悬停暂停计时 | [入口](../../tests/e2e/settings-links.mjs)、[默认值](../../tests/e2e/settings-defaults.mjs)、[动效](../../tests/e2e/settings-motion.mjs)、[提示](../../tests/e2e/tooltips.mjs) |
| 登录与隐私 | 临时登录后刷新、重启，凭据库不新增该用户。旧账号回包不能重建会话，不影响其他平台保存的登录 | [重启](../../tests/unit/source-session-restart.test.ts)、[账号桌面回归](../../tests/e2e/source-session-restart.mjs)。真实账号仅在另行授权的隔离资料中验证 |

### 检查方法与结论边界

2027-01-01 在 Windows、Node.js 26.15.1 的工作区运行以下设置基线，7 个测试文件、634 项通过。另按[清单复查方法](../reports/settings-inventory.md#如何复查)读取注册表、检查重置归属和默认导出。未修改应用运行逻辑。上表是后续验收设计，现有测试未覆盖尚未开发的候选项。

```sh
npm test -- --maxWorkers=1 tests/unit/settings-parity.test.ts tests/unit/settings-defaults.test.ts tests/unit/settings-consumers.test.ts tests/unit/settings-revert.test.ts tests/unit/settings-session.test.ts tests/unit/portable-settings.test.ts tests/unit/settings-output-devices.test.ts
```

编写实现后，按变更层级增加领域单测、类型、注释、架构、Lint 和构建检查。运行 `npm run test:settings` 前等待共享构建目录空闲，桌面测试使用独立资料。联网、真机和账号记录与离线样本分列。首批每项保留一份迁移前资料、设置前后值、实际副作用计数和重启结果。

**回退原则。** 新偏好读取失败时回到兼容行为。旧版可能在重存时舍弃未知键，跨版本验收前保留可还原的资料副本。不得以清空整个资料目录处理个别设置异常。若需撤下某个选项，先停用对应消费路径并保留原数据。涉及文件清除、外部授权的功能必须先验证取消和失败路径，再开放入口。
