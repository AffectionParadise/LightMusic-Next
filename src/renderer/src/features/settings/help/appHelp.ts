import type { HelpSection } from './keys'

export const appHelp = {
  consoleCapture: [
    '保留最近 1,000 条运行记录。关闭时清空内存中的日志并停止写入，已保存的文件仍会保留。',
    'Keep the latest 1,000 entries. Turning capture off clears the buffer and stops writing. Existing files remain.'
  ],
  runtimeLogEnabled: [
    '只写入开启后的新日志，每天一个文本文件。会遮盖常见凭据和路径，分享前仍请核对内容。',
    'Write new entries to a daily text file. Common credentials and paths are masked. Review the contents before sharing.'
  ],
  runtimeLogMode: [
    '追加保留当天已有内容。覆盖仅在本次启动首次写入时清空当天文件，切换模式不会立即清空。',
    'Append keeps earlier lines. Overwrite clears today’s file only on the first write of this launch.'
  ],
  memoryMonitor: [
    '采集应用进程内存、CPU 和界面 JS 堆。保留最近 300 次采样，关闭监控后停止采样并清空曲线。',
    'Sample app memory, CPU and the renderer JS heap. Keep 300 samples. Turning monitoring off stops sampling and clears the graph.'
  ],
  memoryLogEnabled: [
    '将新采样与各进程占用写入 JSONL 文件。与运行日志分开保存，关闭查看面板不会停止采样。',
    'Write new samples and process details to a separate JSONL file. Monitoring continues when the panel closes.'
  ],
  memoryLogMode: [
    '追加可跨启动对比。覆盖仅在本次启动首次写入时清空当天采样文件。',
    'Append to compare sessions. Overwrite resets today’s sample file only on the first write of this launch.'
  ],
  memoryInterval: [
    '短间隔更容易看到瞬时波动。长时间观察建议选择 5 秒或 15 秒，减少采样开销。',
    'Short intervals reveal brief spikes. For longer runs, choose 5 or 15 seconds to reduce overhead.'
  ],
  legacyFolder: [
    '选择 Java 版中含 config.lmd 的目录。可仅合并列表与收藏。完整导入还会替换队列和播放历史，并迁移兼容设置。主文件缺失时，可用「导入 LMD / JSON」选择 config.lmd.bak。',
    'Choose the Java folder containing config.lmd. Choose lists and favorites only, or a full import to also replace playback history and the queue and transfer compatible settings. If the main file is missing, select config.lmd.bak via Import LMD / JSON.'
  ],
  legacy: [
    '选择可信的 .lmd、.bak 或 LightMusic 导出的 .json 文件。相同 ID 的歌单会合并。JSON 保留当前队列、历史和设置，LMD 和 BAK 可选择仅合并或完整导入。完整导入还会恢复旧版队列、历史和兼容设置。',
    'Choose a trusted .lmd, .bak or LightMusic .json file. Playlists with matching IDs merge. JSON keeps your current queue, history and settings. Use full import for LMD and BAK to also restore the old queue, history and compatible preferences.'
  ],
  backup: [
    '将歌单、收藏和曲目路径保存为 JSON。换电脑时请另行复制本地音乐，尽量保留原路径。之后可用「导入 LMD / JSON」合并这份备份。',
    'Save playlists, favorites and track paths as JSON. Copy your local music separately and keep the same paths when possible. Use Import LMD / JSON to merge this backup later.'
  ],
  restore: [
    'LightMusic 最多保留最近两次导入前的快照。回滚会替换当前曲库和设置并重启，导入后的改动会丢失。请先备份需要保留的列表。',
    'The last two pre-import snapshots are retained. Rolling back restarts LightMusic and restores the library and settings from that snapshot. Later changes are lost. Back up any new playlists first.'
  ],
  revertSettings: [
    '恢复本次打开设置时的偏好和场景背景。已导入的数据、已保存的预设、缓存目录和清理过的缓存不会随之还原。',
    'Restore preferences and scene backgrounds from when Settings opened. This leaves imports, saved presets, cache location and cache cleanup unchanged.'
  ],
  resetShortcuts: [
    '将所有按键绑定恢复为默认组合，替换自定义快捷键。',
    'Replace all custom key bindings with the default shortcuts.'
  ],
  transferPrefs: [
    '分享码适合传递轻音外观。设置文件还可携带常规、播放和快捷键分组。导入时展开差异，勾选要应用的分组。勾选快捷键时包含全局按键。',
    'Use a display code for visual preferences. Files can include general, playback and keyboard preferences. Review the differences and pick groups to apply. Shortcuts include global keys.'
  ],
  displayTransfer: [
    '导出内置主题选择、界面动效、歌词排版、Folia 效果参数和频谱样式。自定义主题文件、背景图片、字体、路径、账号、音频输出与曲库需另行管理。导入前可查看变更数量，关闭设置前可还原。',
    'Transfers built-in theme selection, motion, lyrics, Folia effects and spectrum style. Custom theme files, background images, fonts, paths, accounts, audio output and library data stay separate. Review changes before importing. Revert before closing Settings to undo.'
  ],
  cacheUsage: [
    '总量仅统计当前媒体目录中的文件。可释放空间排除了使用中的音频、受保护的封面和其他文件。清理前会重新核对，实际结果可能变化。',
    'Totals cover files in the active media folder. Reclaimable space excludes active audio, protected artwork and other files. Eligibility is checked again before cleanup.'
  ],
  decoderCheck: [
    '检查当前 Chromium 对常见音频和视频格式的支持。MSE 表示可用于分段媒体。检测不读取本地文件，具体文件能否播放还取决于编码参数。',
    'Check formats reported by Chromium. MSE indicates Media Source Extensions support. No local files are opened. Actual playback also depends on the encoding profile.'
  ],
  engineLog: [
    '本次运行仅在内存中保留最近 30 条播放事件和 5 条同一音频会话内的 WASAPI 重开记录。展开「诊断详情」可查看重开时间与原因、引擎版本、输出路径、音效及格式。可选中文字并复制。报告不含曲名、设备名称、文件路径或网址。',
    'This run keeps the latest 30 playback events and 5 in-session WASAPI reopen requests in memory. Open Diagnostic details to review or copy times, reasons, engine versions, routing, effects and formats. The report excludes song titles, device names, file paths and URLs.'
  ],
  diagnostics: [
    '处理延迟估计包含 Web Audio 基础延迟和音效预读，不代表从操作到出声的总延迟。协商流格式可能与硬件实际输出不同。卡顿时可对照缓冲时长、重试次数和预读峰值。最近一次衔接会显示切歌方式或回退原因。缓存命中按本次启动后复用缓存的请求次数统计。',
    'Estimated processing delay includes Web Audio base latency and DSP lookahead. End-to-end latency may differ. The negotiated stream format can differ from hardware output. For stalls, compare buffer time, retries and peak read-ahead. Last transition shows the mode or fallback reason. Cache hits count requests served from cache since startup.'
  ],
  updateChannel: [
    '默认只接收稳定版。测试版也会检查已签名的预发布版本，可能存在不稳定功能。切回稳定版不会降级，等更高版本发布后再更新。',
    'Stable is the default. Preview also checks signed prereleases, which may be unstable. Switching back never downgrades your installation.'
  ],
  updateReminder: [
    '跳过和延后只影响该通道的这个版本。可在「关于」恢复提醒或直接检查更新。',
    'Skipping or deferring only affects this version on its channel. Restore reminders or check manually in About.'
  ],
  autoCheckUpdates: [
    '发行版下次启动约 12 秒后从 GitHub 检查适用于当前系统的签名更新清单。等待期间关闭可取消本次自动检查。仍可从主菜单或「关于」手动检查。',
    'The packaged app checks the signed GitHub feed about 12 seconds after the next launch. Turn this off during the wait to cancel. You can still check manually from the main menu or About.'
  ],
  autoDownloadUpdates: [
    '启动检查发现新版后，自动下载并核对签名、长度和 SHA-256。只在确认后重启安装。需要安装目录的上级目录可写。',
    'During startup checks, download verified releases in the background. Installation requires confirmation and a writable parent folder.'
  ],
  fixedPage: ['选择每次启动时打开的页面。歌单已删除或页面已隐藏时回到本地音乐。', 'Open this page at startup. Hidden or removed pages fall back to Local music.'],
  fixedSource: ['固定推荐页的起始音源，其他音源保留各自的浏览状态。', 'Start Discover on this source. Other sources keep their own browsing state.'],
  fixedSection: ['优先打开指定栏目。栏目不可用时打开该音源支持的第一个栏目。', 'Open the selected section or the first section supported by the source.'],
  rememberTabs: ['分别记住本地音乐、收藏、历史、下载、队列和在线页面的分类。', 'Restore the last tab separately for each library page and source.'],
  rememberFilters: ['恢复乐器、风格、时间范围等选项。文字筛选单独设置。', 'Restore selections like instrument, genre and date range. Text filters are controlled separately.'],
  rememberScroll: ['保存列表中的浏览位置，内容变化时优先定位原来的项目。', 'Return to the same item in supported lists, even after items move.'],
  rememberDetails: ['恢复本地分组、上次订阅和仍在当前栏目中的详情。打开在线内容会重新请求数据。', 'Reopen local groups, the last subscription and details still listed in Discover. Online pages reload.'],
  rememberSettings: ['再次打开设置时回到上次浏览的分类和位置。直接跳转的设置优先。', 'Reopen the previous settings section and position. Direct links take precedence.'],
  rememberCommandGroup: ['再次打开命令面板时选择上次的分类。不会保存参数。', 'Restore the command category without saving arguments.'],
  rememberSearchText: ['仅在本机保存关键词，不会自动提交搜索。搜索记录上限为零时不保存。', 'Store search drafts locally without submitting. Disabled when search history is set to zero.'],
  rememberFilterText: ['恢复列表的文字筛选。若列表为空，可清除筛选查看全部。', 'Restore text filters. Clear the filter to see all items again.'],
  privateBrowsing: ['私密播放时暂停保存浏览位置、分类、搜索草稿和音源。', 'Pause saving positions, tabs, drafts and sources during private playback.'],
  rememberLibraryPage: [
    '恢复上次的歌单、收藏分类或在线栏目。在线栏目会重新请求内容。搜索框文字由隐私选项单独控制。',
    'Reopen the last playlist, favorites tab or online section. Online pages reload. Search drafts have a separate privacy control.'
  ],
  showMotto: [
    '在有文字的侧栏展示一言，打开和刷新时会连接 v1.hitokoto.cn。选中格言后可用快捷键复制。关闭后不再请求。',
    'Show a quote in the labeled sidebar. Opening and refreshing contacts v1.hitokoto.cn. Turn off to stop requests.'
  ],
  rememberSources: [
    '歌曲、节目、歌手、专辑等分类分别记住音源。搜索框旁的快捷切换会优先保留当前音源。',
    'Songs, shows, artists and albums remember their sources separately. Quick switches keep the current source when supported.'
  ],
  mediaTimeout: [
    '在线播放和下载等待响应的时间。音频首播缓冲期间，持续收到数据时可延长至设定值的 4 倍，最长 120 秒。',
    'Timeout for online playback and downloads. While audio data keeps arriving, initial buffering may take up to four times this value, capped at 120 seconds.'
  ],
  tipsMode:['按设置页面记录已读状态。关闭后仍保留普通提示。','Track viewed tips per settings page. Regular tooltips stay available.'],
  tipsTouch:['即使关闭自动提示，设置和音效页面也会保留帮助按钮。点按可查看当前分类的操作说明。','Keep the help button in Settings and Audio Effects even when automatic tips are off. Tap it for instructions for the current section.'],
  filteredQueue:['关闭后从原列表的同一位置继续播放。播放全部、批量加入和随机播放仍只处理筛选结果。','Turn off to continue from this occurrence in the original list. Bulk actions still use the results.'],
  startupPlayer:['恢复上次歌曲时进入播放页，是否出声由自动续播决定。','Open the restored track without changing autoplay.'],
  clickView:['只影响主动点歌，不会在自动切歌时打开播放页。','Only manual song choices change the view.'],
  compact: [
    '缩小歌曲列表的行高，在相同窗口内显示更多曲目。',
    'Reduce row height to fit more tracks in the same window.'
  ],
  language: [
    '跟随系统时按系统语言顺序选择中文或英文，无匹配时使用英文。歌曲信息和歌词保持原文。',
    'System uses the first supported system language, with English as a fallback. Song metadata and lyrics keep their own language.'
  ],
  languageSystem: ['按系统语言顺序选择中文或英文。手动选择语言会停止跟随系统。', 'Use the first supported system language. Choosing a language manually turns off system tracking.'],
  close: [
    '选择点击主窗口关闭按钮后的行为。托盘和迷你模式会保留播放，退出会关闭应用。',
    'Choose what the close button does. Tray and mini modes keep playback available. Quit closes the app.'
  ],
  proxy: [
    '填写 HTTP 或 HTTPS 代理主机和可选端口，点击「应用代理」。请勿附带账号密码、路径、查询参数或片段。播客刷新和单集下载也使用此设置，代理失败时不会自动直连。清空后再次应用可恢复直连。',
    'Enter an HTTP or HTTPS host and optional port, then click Apply. Omit credentials, paths, query parameters and fragments. Podcast refreshes and downloads also use the proxy without falling back to a direct connection. Clear and apply to connect directly.'
  ],
  cacheLocation: [
    '重启后在所选文件夹的 LightMusic Media Cache 子目录保存转码、在线音频和图片缓存。旧文件不会移动或删除。目录不可用时回到默认位置。',
    'After restart, store converted audio, streams and artwork in a LightMusic Media Cache subfolder. Old files stay in place. If unavailable, the default folder is used.'
  ],
  cacheLimit: [
    '可输入 0 到 4096 MiB，失焦或回车后应用。转码和在线音频默认分别使用此上限。0 表示按相应策略清空可清理的缓存。封面另计。',
    'Enter 0–4096 MiB and press Enter or leave the field. Converted and online audio each use this limit by default. Zero clears eligible files according to the selected policy. Artwork is excluded.'
  ],
  streamCacheLimit: [
    '关闭时沿用默认上限，在线音频和转码音频分别计量。开启后可输入 0 到 4096 MiB。降低上限会淘汰旧缓存。切回内存重播仍受此上限约束，设为 0 会同时停用两种在线缓存。',
    'Online and converted audio have separate budgets. Override the default with 0–4096 MiB. Lower limits evict older items. The limit still applies after switching to memory replay. Zero disables both types of online audio caching.'
  ],
  cachePolicy: [
    '按上限优先清理较旧的转码文件。超限清空只在退出时超过上限才全部清空。退出清空每次退出都清空。仅手动会停止自动清理转码文件。在线音频缓存始终受容量限制。',
    'Limit trims older converted files first. If over clears all converted files at exit only when above the limit. On exit always clears them. Manual disables automatic cleanup for converted files. Online audio remains bounded.'
  ],
  startup: [
    '选择打开应用时显示主窗口、迷你播放器、仅驻留托盘，或恢复上次界面。',
    'Start with the main window, mini player or tray, or restore the last view.'
  ],
  rememberWindow: [
    '下次打开时恢复主窗口上次的位置和尺寸。',
    'Restore the last size and position of the main window at launch.'
  ],
  rememberSort: [
    '设置列表的初始排序，之后从列表菜单更改的排序也会记住。关闭后恢复导入顺序，临时排序仅在本次使用时有效。',
    'Remember the field and direction selected here or in the list menu. Turn off to restore import order and keep later changes for this session only.'
  ],
  commandKeys: [
    '为命令面板和各项操作设置快捷键。全局按键在应用失去焦点后仍可使用，退格键解除绑定。',
    'Assign keys to the palette and its commands. Global bindings work while the app is in the background. Backspace clears a key.'
  ],
  shortcutsOn: [
    '同时控制应用内和已勾选的全局快捷键。关闭后保留绑定，仍可从主菜单打开命令面板。',
    'Enable in-app and selected global shortcuts. Turning this off keeps your bindings and the main menu entry.'
  ],
  keyToggle: [
    '暂停当前曲目，再按一次从原位置继续。',
    'Pause the current track or resume from the same position.'
  ],
  keyPrev: ['按当前播放顺序回到上一首。', 'Go to the previous song in the current playback order.'],
  keyNext: ['跳到当前播放顺序中的下一首。', 'Advance to the next song in the current playback order.'],
  keyRewind: [
    '按设置的步长向前回听一段，音乐和视频可分别调整步长。',
    'Seek backward using the step configured for music or video.'
  ],
  keyForward: [
    '按设置的步长跳过一段，音乐和视频可分别调整步长。',
    'Seek forward using the step configured for music or video.'
  ],
  keyFull: ['切换主窗口全屏。观看视频时优先切换视频全屏。', 'Toggle window fullscreen, or video fullscreen when watching a video.'],
  keyUp: ['逐步调高播放器音量。', 'Raise the player volume one step at a time.'],
  keyDown: ['逐步调低播放器音量。', 'Lower the player volume one step at a time.'],
  keyMute: [
    '在静音和恢复声音之间切换，保留原有音量。',
    'Toggle silence while preserving the playback volume.'
  ],
  keyDesktop: [
    '显示或隐藏桌面歌词浮窗，保留歌词样式。',
    'Show or hide the desktop lyrics window without changing its style.'
  ],
  keyMini: [
    '快速切换到迷你播放器，保留当前播放进度。',
    'Switch to the mini player without interrupting playback.'
  ],
  keyHome: [
    '调出主窗口，方便返回歌曲列表和其他功能。',
    'Bring up the main window to access the library and other controls.'
  ]
} satisfies HelpSection
