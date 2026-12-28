import type { Prefs } from '../../../../shared/model'
import { playbackHelp } from '../player/playbackHelp'

export type SettingKey =
  | keyof Prefs
  | keyof typeof playbackHelp
  | 'islandRemember'
  | 'islandLock'
  | 'islandLyricOnly'
  | 'cacheLocation'
  | 'readingMode'
  | 'foliaSSAA'
  | 'foliaMSAA'
  | 'foliaSmooth'
  | 'foliaPauseExport'
  | 'foliaAutoReload'
  | 'effectPreset'
  | 'eqPreset'
  | 'wallpaperMode'
  | 'desktop'
  | 'scene'
  | 'recipes'
  | 'source'
  | 'color'
  | 'texture'
  | 'motion'
  | 'adaptive'
  | 'saturation'
  | 'hue'
  | 'brightness'
  | 'contrast'
  | 'temperature'
  | 'vignette'
  | 'grain'
  | 'zoom'
  | 'motionSpeed'
  | 'strength'
  | 'motionFade'
  | 'fps'
  | 'destination'
  | 'videoDestination'
  | 'lxSource'
  | 'themeMode'
  | 'themeImage'
  | 'background'
  | 'textPrimary'
  | 'accent'
  | 'lyricHighlight'
  | 'themeSpectrum'
  | 'themeContrast'
  | 'legacyFolder'
  | 'legacy'
  | 'backup'
  | 'restore'
  | 'revertSettings'
  | 'resetShortcuts'
  | 'resetSpectrum'
  | 'resetEffects'
  | 'cacheUsage'
  | 'catalogWatch'
  | 'catalogIgnore'
  | 'catalogRules'
  | 'fillLocal'
  | 'restoreLocal'
  | 'transferPrefs'
  | 'displayTransfer'
  | 'decoderCheck'
  | 'engineLog'
  | 'diagnostics'
  | 'trackTools'
  | 'wallpaper'
  | 'designs'
  | 'resetScene'
  | 'inheritScene'
  | 'importTheme'
  | 'themeFolder'
  | 'exportFolder'
  | 'exportTheme'
  | 'archiveTheme'
  | 'restoreTheme'
  | 'deleteTheme'
  | 'relinkFolder'
  | 'relinkDownload'
  | 'clearJobs'
  | 'removeJob'
  | 'retryJobs'
  | 'cancelJobs'
  | 'playlistActions'

export function settingHelp(key: SettingKey, en: boolean) {
  return explanations[key][en ? 1 : 0]
}

export function helpTip(key: SettingKey, en: boolean) {
  const text = settingHelp(key, en)
  return { 'data-tip': text, 'aria-description': text }
}

// 新增偏好须补齐帮助，每项依次为中文和英文。
export const explanations: Record<SettingKey, [string, string]> = {
  ...playbackHelp,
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
  resetSpectrum: [
    '恢复频谱显示、样式和动画参数的默认值，保留音效设置。',
    'Restore default spectrum visibility, style and motion. Audio effects are unchanged.'
  ],
  resetEffects: [
    '恢复原速，重置均衡器、场景、DDC 和设备调音，停用个人耳纹。保留设备库、脉冲样本、耳纹和音效预设。',
    'Reset speed, EQ, scenes, DDC and device tuning. Personal tuning is disabled. Device libraries, impulses, curves and presets are kept.'
  ],
  transferPrefs: [
    '分享码适合传递轻音外观。设置文件还可携带常规、播放和快捷键分组。导入时展开差异，勾选要应用的分组。勾选快捷键时包含全局按键。',
    'Use a display code for visual preferences. Files can include general, playback and keyboard preferences. Review the differences and pick groups to apply. Shortcuts include global keys.'
  ],
  displayTransfer: [
    '导出内置主题选择、界面动效、歌词排版、Folia 效果参数和频谱样式。自定义主题文件、背景图片、字体、路径、账号、音频输出与曲库需另行管理。导入前可查看变更数量，关闭设置前可还原。',
    'Transfers built-in theme selection, motion, lyrics, Folia effects and spectrum style. Custom theme files, background images, fonts, paths, accounts, audio output and library data stay separate. Review changes before importing. Revert before closing Settings to undo.'
  ],
  lyricMemory: [
    '暂存未登录来源的公开歌词，最多 24 首，每首 2 分钟。只在内存中保留，私密播放时暂停。关闭后立即清除，下载和本地歌词不受影响。',
    'Keep public lyrics from signed-out sources in memory for two minutes, up to 24 tracks. Paused during private playback. Turning this off clears cached copies without changing downloads or local lyrics.'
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
    'Web Audio 显示处理采样率和基础延迟，协商流格式可能与硬件实际输出不同。卡顿时可对照缓冲时长、重试次数和预读峰值。最近一次衔接会显示切歌方式或回退原因。缓存命中按本次启动后复用缓存的请求次数统计。',
    'Web Audio shows processing rate and base latency. The negotiated stream format can differ from hardware output. For stalls, compare buffer time, retries and peak read-ahead. Last transition shows the mode or fallback reason. Cache hits count requests served from cache since startup.'
  ],
  trackTools: [
    '工具跟随当前播放的曲目。查找 MV 会列出相关视频，曲谱入口只在支持的音源和曲目上显示。',
    'These tools follow the current track. Find music videos lists related videos. Sheet music appears for supported tracks and sources.'
  ],
  wallpaper: [
    '选择 PNG、JPEG 或 WebP 图片作为当前场景背景。LightMusic 会保存一份副本，单张图片最多 32 MiB、3500 万像素。',
    'Use a PNG, JPEG or WebP image for this scene. LightMusic saves a copy. Images are limited to 32 MiB and 35 megapixels.'
  ],
  designs: [
    '将当前场景的背景参数保存为预设，同名保存会覆盖原预设。点击名称可应用到正在编辑的场景，删除预设会保留已应用的效果。',
    'Save the current scene as a preset. Reusing a name replaces the old preset. Select a name to apply it to the current scene. Deleting a preset leaves applied backgrounds in place.'
  ],
  resetScene: [
    '恢复主界面的默认背景。沿用主界面背景的场景也会随之更新。',
    'Restore the default home background. Scenes that follow Home will update too.'
  ],
  inheritScene: [
    '移除此场景的独立背景设置。之后主界面背景改变时，这里也会更新。',
    'Remove the custom background for this scene so it follows future changes to Home.'
  ],
  importTheme: [
    '选择一个 .lmt 主题文件。导入成功后会立即应用该主题。',
    'Choose a .lmt theme file. LightMusic applies it as soon as the import succeeds.'
  ],
  themeFolder: [
    '选择包含 theme.json 的目录，或包含多个 custom- 子目录的主题目录。导入后会应用第一个成功读取的主题。',
    'Choose a folder containing theme.json or a folder of custom theme directories. LightMusic applies the first theme it imports.'
  ],
  exportFolder: [
    '在所选目录中新建主题子目录，保存当前使用的主题配置和附带图片。',
    'Create a subfolder for the active theme and any bundled image.'
  ],
  exportTheme: [
    '将当前使用的主题保存为 .lmt 文件。归档预览不会改变导出内容。',
    'Save the active theme as a .lmt file. Previewing an archived theme does not affect the export.'
  ],
  archiveTheme: [
    '将自定义主题移到「已归档」，可随时恢复。归档正在使用的主题时，会切换到默认主题。',
    'Move a custom theme to Archive. You can restore it later. Archiving the active theme switches to the default.'
  ],
  deleteTheme: [
    '选择已归档的主题，确认后将永久删除。仍在使用的背景图片会保留。',
    'Select an archived theme and confirm to permanently delete it. Background images still in use are kept.'
  ],
  restoreTheme: [
    '将主题移回可用列表。回到「全部」单击它即可启用。',
    'Return the theme to the available list. Click it under All to use it.'
  ],
  relinkFolder: [
    '在所选目录按文件名查找已完成但失去关联的文件。不会移动文件或更改下载位置。',
    'Look for missing completed downloads by filename in the selected folder. Files stay in place and the download destination stays the same.'
  ],
  relinkDownload: [
    '为这条记录选择已有文件。请核对文件格式和大小，关联后文件仍保留在原位置。',
    'Choose an existing file for this record. Check its type and size. Linking keeps the file in place.'
  ],
  clearJobs: [
    '清理非活动记录。默认保留文件，也可选择将已关联的下载文件移到回收站。',
    'Remove inactive records. Keep files by default or move verified downloads to the trash.'
  ],
  removeJob: [
    '移除记录时可选择保留文件或移到回收站。',
    'Remove this record and choose whether to keep or trash its file.'
  ],
  retryJobs: [
    '重试所有失败或中断的任务。核对来源、文件标识和断点后续传，无法续传时从头下载。',
    'Retry failed and interrupted tasks. Resume verified transfers when possible, otherwise start a new transfer.'
  ],
  cancelJobs: [
    '停止所有正在下载和排队的任务。重试时会检查是否可以安全续传。',
    'Stop active and queued downloads. Retrying checks whether the transfer can resume safely.'
  ],
  playlistActions: [
    '保存当前排序会改写歌单顺序。去重和清空只修改歌单，保留磁盘上的音乐文件。',
    'Saving the current order updates the playlist. Removing duplicates and clearing the list leave music files on disk.'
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
  windowSize: [
    '选择后会按当前屏幕的可用空间调整主窗口。启用「记住主窗口位置和大小」后，下次启动优先恢复上次的尺寸。',
    'Fits the window to the current display. If you remember window bounds, the last size takes priority at startup.'
  ],
  javaResolvers: [
    '默认开启。网易云、QQ 音乐和酷我可将曲目 ID 和音质发送给第三方，供播放、换源或已获准的下载使用。超时后暂停请求该服务 1 分钟，域名找不到时暂停 10 分钟。关闭后仍可用平台接口。酷狗直接使用平台接口。',
    'On by default. NetEase, QQ Music and Kuwo may share track IDs and quality with third parties for playback, source switching and permitted downloads. A timeout pauses that service for a minute, an unknown host for ten. Provider APIs remain available when disabled. KuGou uses its own endpoints.'
  ],
  autoSwitch: [
    '歌曲或点播节目拿不到完整音频时，包括仅限试听、要求登录或音轨受保护，会按标题、歌手或主播、版本、专辑和时长匹配其他来源。同等匹配下优先选择符合音质偏好的版本。下一首在线歌曲预读失败时，也会提前匹配同一录音，保留队列中的原曲。未匹配到时，支持原站播放的节目仍会尝试原站播放器。',
    'If a song or episode has no full stream, including previews, sign-in requirements and protected audio, look for a playable copy by title, artist or host, version, album and duration. Ties favour your preferred quality. If the next song fails to preload, try the same recording from another source and keep the original queue entry. If no match works, supported episodes fall back to the provider’s player.'
  ],
  autoUpgrade: [
    '默认开启。实际音质低于偏好时，核对歌名、歌手、专辑和时长。确认是同一录音且新音源达到偏好后，从当前进度切换。手动选择的音源和电台节目保持不变。',
    'On by default. When quality falls short, check the title, artists, album and duration. Switch at the current position once the same recording meets your preference. Manual selections and radio episodes stay on their current source.'
  ],
  downloadSwitch: [
    '单曲和批量下载无需先播放。原音源只有试听、要求登录、音轨受保护或无法下载时，查找其他来源允许下载的同版录音。原文件可用时，仅在音质低于偏好且找到更高音质时替换。取消或磁盘错误时停止。',
    'Works for single and batch downloads without prior playback. For previews, sign-in requirements, protected audio or failed downloads, look for an independently downloadable copy of the same recording. Replace a usable file below your target only for better quality. Stop on cancellation or disk errors.'
  ],
  downloadSwitchAudioOnly: [
    '自动换源或手动匹配下载时，优先保存原音源的歌词、翻译和罗马音。缺少副行时按原文和时间补齐，取不到正文时改用新音源。歌名、歌手、专辑和封面始终优先保留原曲信息。关闭后歌词跟随下载音源。',
    'For automatic and manual matches, prefer the original lyrics, translation and romanization. Fill missing lines by text and time. If lyrics are unavailable, use the matched source. Title, artist, album and cover always prefer the original track. Turn off to follow the audio source for lyrics.'
  ],
  followSystemMotion: ["系统要求减少动态效果时，暂停各区域的装饰动画。原有开关保留，系统恢复后继续使用。","Respect the system’s reduced motion preference without overwriting individual choices."],
  staticLyrics: ["歌词仍随歌曲逐行切换。简化逐字上浮、弹簧滚动及 Folia 场景，播放速度不变。","Keep lyrics in sync while simplifying word motion, scrolling and Folia scenes."],
  stillHome: ["曲库、搜索和推荐保留背景图，停止流动、视差和音乐律动。播放页仍可使用动态背景。","Freeze library, search and discovery backgrounds independently of Now Playing."],
  reduceBackground: ["停止各场景的背景运动和换图淡入。保留已选图片、颜色和纹理。","Freeze motion and artwork fades across scenes. Images, colors and textures are kept."],
  reduceOverlays: ["侧栏切页时立即显示内容，跳过播放页、菜单和对话框的缩放与进出场过渡。","Switch sidebar pages instantly and skip entrance, resizing and exit animations for Now Playing, menus and dialogs."],
  reduceCollections: ["关闭详情封面的移动过渡及封面浏览器跟随动画，跳转目标不变。减少列表动画也会关闭这些过渡。","Skip artwork transitions and cover browser movement. Reduce list motion also disables them."],
  reduceFeedback: ["按钮、选项卡和底栏直接切换状态。仍会显示悬停、选中和键盘焦点。","Switch buttons, tabs and the player bar immediately. Hover, selection and focus remain visible."],
  reduceSettingsScroll: ["切换设置分区或搜索定位时直接跳到目标，不平滑滚动或闪烁提示。","Jump to a setting immediately without smooth scrolling or a highlight pulse."],
  visualizerFps: ["限制 Folia 舞台每秒请求的画面数。实际帧率还取决于屏幕和样式。节能模式最多 30 FPS，背景与频谱另行设置。","Limit Folia frames. Display refresh and style also matter. Power saving caps at 30 FPS. Backgrounds and spectrum have separate limits."],
  lyricRenderScale: ["调整支持该选项的 Folia 画布像素密度，不改变字号。2× 的目标像素数约为 1× 的四倍。样式的单独设置优先。","Set pixel density, not font size, on compatible Folia canvases. 2× targets four times as many pixels. Per-style overrides take priority."],
  lyricAntialias: ["自动沿用各样式默认值。开启可平滑部分 WebGL 图形边缘，可能增加显存占用。单个样式的覆盖优先。","Auto uses each style’s default. Smoothing WebGL edges can use more graphics memory. Style overrides take priority."],
  glowQuantize: ["限制发光半径的变化，减轻部分系统长时间播放时的字形缓存压力。自动仅在 Linux 开启，边缘可能略有变化。","Limit changes to glow radii to reduce glyph cache pressure during long sessions. Auto enables this on Linux. Glow edges can change slightly."],
  backgroundThrottling: ['主窗口隐藏或最小化时允许系统降低计时和绘制频率。迷你模式播放时保留音频时钟，暂停隐藏主窗口的进度和歌词动画。', 'Allow system throttling when hidden or minimized. Mini playback keeps audio timing active and suspends progress and lyric animation in the hidden main window.'],
  gpuPreference: ["选择下次启动时向 Windows 请求的图形处理器。请从托盘退出后重开。系统指定的显卡和启动参数可能优先。","Request a GPU on the next Windows launch. Quit from the tray and reopen. System graphics settings or launch flags can take priority."],
  reduceListMotion: [
    '跳过曲库换页、队列与下载分类、列表行和详情封面的过渡。歌词和背景仍按各自设置显示。',
    'Skip library, queue and download view transitions, row motion and detail cover animations. Lyrics and backgrounds keep their own settings.'
  ],
  reduce: [
    '减少界面过渡和动态背景的运动。需要更安静的画面时可以开启。',
    'Limit transitions and background motion for a steadier interface.'
  ],
  regularLook: [
    '在普通歌词参数面板选用经典或舒展，分别调整排版、淡出、换行、逐字和对唱。恢复默认后保存即可还原经典效果。',
    'Choose Classic or Spacious in Normal lyrics and adjust layout, fades, scrolling, words and duets. Reset and save to restore Classic.'
  ],
  lyricReadingFirst: [
    '在普通歌词列表中用大字显示罗马音，原文排在下方。请先打开「显示罗马音」。缺少读音的句子仍以原文为主。',
    'Turn on Show romanization to use large readings above the original in the regular lyrics view. Lines without readings keep their original text.'
  ],
  lyricHideOriginal: [
    '普通歌词列表只显示已开启的罗马音和译文。两者都没有的句子保留原文。不会修改歌词文件或桌面歌词。',
    'In the regular lyrics view, show only enabled readings and translations. Keep the original wherever both are missing. Files and desktop lyrics are unchanged.'
  ],
  simulateLyrics: [
    '开启逐字高亮后，缺少逐字时间轴的歌词会按每行时长估算进度。已有逐字时间轴的歌词仍使用原始时间。',
    'With word highlighting on, line timing is used to estimate progress only when word timing is missing.'
  ],
  offset: [
    '歌词慢了就调大，快了就调小。正值提前，负值延后。设置页按毫秒预览，点「应用偏移」后保存。点「取消」保留原值。',
    'Positive values show lyrics earlier and negative values show them later. Preview in milliseconds in Settings. Choose Apply offset to save, or Cancel to keep the previous value.'
  ],
  follow: [
    '手动滚动歌词后，等待这段时间再回到当前行。设为 0 时，需手动恢复跟随。',
    'After scrolling, wait this long before returning to the current line. Set to 0 to resume manually.'
  ],
  miniHideDelay: [
    '鼠标离开已停靠的窗口后，等待这段时间再收起。打开面板或使用键盘时，窗口会保持展开。',
    'Wait this long after the pointer leaves a docked player. Open panels and keyboard use keep it visible.'
  ],
  miniPeekSize: [
    '收起后在屏幕边缘保留一条可见区域。把指针移到这里即可展开。屏幕交界处不会自动收起。',
    'Leave a strip at the edge to hover over and reopen the player. The player stays open along adjoining displays.'
  ],
  miniLyricSize: [
    '只调整迷你窗口当前歌词的字号。没有可显示的歌词时，第二行仍以原字号显示歌曲信息。',
    'Adjust only the current lyric in the mini player. Track details keep their usual size when lyrics are unavailable.'
  ],
  miniVolumeStep: [
    '在迷你播放条上滚动一次调整的音量百分点。设为 0 可关闭滚轮调音，仍可点击音量按钮。',
    'Percentage points per wheel step over the mini bar. Set to 0 to disable the wheel and keep using the volume button.'
  ],
  miniQueueRows: [
    '展开播放队列时最多显示的歌曲行数。可用空间不足时会缩短面板，滚动可查看其余歌曲。',
    'Maximum visible queue rows. The panel adapts to available screen space. Scroll to see more tracks.'
  ],
  miniHide: [
    '将迷你窗口拖到屏幕边缘，移开指针后窗口会收起。把指针移回边缘即可展开。',
    'Dock the mini player at the screen edge. It collapses when you move away and opens when you return.'
  ],
  doubleClick: [
    '跟随来源列表时，从当前列表开始播放，下载管理中只播放双击的曲目。插入下一首或追加到队尾会保留队列中的其他歌曲。',
    'Follow source plays the current list, or just the selected download. Insert and append keep other tracks in the queue.'
  ],
  queuePlacement: [
    '决定列表工具栏和在线歌曲的入队按钮将新条目放在哪里。保留多选顺序。右键明确选择下一首或队尾时以菜单为准。',
    'Choose where toolbar and online queue buttons place tracks, preserving selection order. Explicit Play next and Append actions take priority.'
  ],
  shuffleRoundNoRepeat: [
    '随机播放时，每个队列条目一轮播放一次。关闭后每次随机抽取，尽量不连续重复同一条目。手动选歌或编辑队列会重新排程。',
    'Visit each queue entry once per shuffle round. When off, draw each next item separately, avoiding immediate repeats. Edits or manual choices restart the plan.'
  ],
  transcodeFallback: [
    '本地音频无法直接解码时，尝试在本机生成可播放的缓存副本，原文件保持不变。关闭后不再自动尝试新的转换。',
    'If local audio cannot be decoded, try converting a cached copy on this device. Originals stay intact. Turning this off prevents new automatic conversions.'
  ],
  preventDisplaySleep: [
    '在播放期间请求系统保持显示器唤醒。暂停、停止、播放错误或退出时释放请求，不修改系统电源方案。',
    'Request an awake display during playback. Pausing, stopping, errors and quitting release the request without changing power plans.'
  ],
  voiceInputPause: [
    '仅 Windows。每隔约两秒检查系统的麦克风占用标记，不打开麦克风。仅自动恢复本功能暂停的同一首歌。系统未记录的应用可能无法识别。',
    'Windows only. Check microphone usage flags about every two seconds without opening the mic. Resume only the session this feature paused. Some applications may not report usage.'
  ],
  pauseFadeMs: [
    '暂停前在这段时间内将音量降到零。时长越短，定位越精确。',
    'Fade to silence before pausing. Shorter durations give more precise pauses.'
  ],
  resumeFadeMs: [
    '从暂停恢复到原音量的时间。仅在原曲继续播放时生效。',
    'Ramp back to the previous level when resuming the same track.'
  ],
  stopFadeMs: [
    '停止时先淡出，再卸载歌曲。淡出期间切换到新歌会取消原来的停止操作。',
    'Fade before unloading the track. Switching tracks cancels a pending stop.'
  ],
  mixMirror:[
    '选择 Hugging Face、HF-Mirror 或填写兼容的 HTTPS 镜像地址。仅在点击获取模型时连接，文件须通过大小和 SHA-256 校验。',
    'Select Hugging Face, HF-Mirror or a compatible HTTPS base URL. Downloads start on request and must pass size and SHA-256 checks.'
  ],
  mixGpu: [
    '在 Windows 上使用 DirectML 加速已启用的 Beat This! 节拍分析。驱动异常时自动改用 CPU，调性和人声模型始终使用 CPU。',
    'Accelerate Beat This! with DirectML on Windows when the model is enabled. If the driver fails, analysis falls back to CPU. Key and vocal analysis always use CPU.'
  ],
  mixAdapter: [
    '自动选择专用显存最大的兼容显卡，也可指定集成或独立显卡。设备断开时保留选择并使用 CPU。更换设备后重新进入智能混音可刷新列表。',
    'Auto selects the compatible GPU with the most dedicated memory. A missing selection is remembered while CPU takes over. Switch back to AutoMix to refresh the list.'
  ],
  mixSuspend: [
    '保留已选模型和安装文件，暂时只用内置算法分析。',
    'Keep model files and selections while using built-in analysis only.',
  ],
  mixThreads: [
    '每首歌最多使用指定数量的 CPU 线程。两首歌可能同时分析，较高设置会增加耗电。',
    'Limit CPU threads per track. Two tracks may run at once. Higher values can increase power use.',
  ],
  mixStyle: [
    '自然模式偏好短衔接，均衡模式兼顾节奏与完整度，DJ 模式更偏好对拍。',
    'Natural favors short transitions. Balanced preserves phrasing. DJ favors matched beats.',
  ],
  mixMax: [
    '在此上限内选择完整乐句，短曲最多重叠约一半。',
    'Choose whole phrases within this limit and keep at least half the recording outside the transition.',
  ],
  mixStretch: [
    '在不改变音高的情况下微调速度。关闭时只匹配节奏极接近的歌曲。',
    'Adjust speed while preserving pitch. With this off, only nearly identical tempos match.',
  ],
  mixDeviation: [
    '限制对拍时允许的速度偏差。较低的值可减少音色变化。',
    'Limit the speed difference. A smaller range reduces stretching artifacts.',
  ],
  mixGlide: [
    '过渡足够长时同步调整两首歌的速度。短过渡在交接后逐步恢复原速。',
    'Shift both decks together on long transitions. Short ones settle back to normal speed after handover.',
  ],
  mixVocals: [
    '根据歌词时间轴和声音分析减少两段演唱同时出现的时间。',
    'Use timed lyrics and audio activity to reduce competing vocals.',
  ],
  mixNeuralAuto: [
    '开启智能过渡与神经分轨后，每次启动最多自动尝试一次。内置站点使用 Folia 的 GitHub 发布文件，自定义站点使用所填镜像。校验通过后生效，可随时取消。',
    'When AutoMix and neural stems are on, try once per session. Built-in hosts use the Folia GitHub release. A custom mirror overrides it. Cancel anytime. Only verified files are used.'
  ],
  mixNeural: [
    '下载或导入经过校验的 HTDemucs 权重后，在 WebGPU 上分离鼓、贝斯、伴奏与人声。只分析交接附近，准备未完成时自动使用实时估算。',
    'Download or import the verified HTDemucs weights to separate drums, bass, backing and vocals on WebGPU. Only the transition is analyzed. Realtime estimation takes over if needed.'
  ],
  mixRoll: [
    '默认关闭。分轨对拍时，交接前重复渐快的打击声，75% 起加入反向尾音。实时提取可能带入伴奏，时间不足或缺少清晰鼓点时跳过。修改从下一次衔接生效。',
    'Off by default. Accelerates percussion before a beat-matched handoff and adds a reverse tail at 75%. Some backing may bleed through. Short overlaps or weak attacks skip the effect. Changes apply on the next transition.',
  ],
  mixStems: [
    '在交接时分别调节人声、鼓点、低频和其余伴奏。实时估算可能串音，启用 MDX-Net 可细化人声判断。分轨不可用时保留原曲混合。',
    'Blend estimated vocals, percussion, bass and backing separately. Some bleed is possible. MDX-Net refines the vocal estimate. The full mix remains available as a fallback.',
  ],
  mixProtect: [
    '优先保留已标记或识别出的副歌与高潮，避免过早淡出。',
    'Preserve known or detected chorus and climax sections before fading out.',
  ],
  mixAlbum: [
    '同张专辑的前后两曲首尾静音合计不足 0.4 秒时，采用无缝播放。',
    'Use gapless playback for the same album when combined boundary silence is below 0.4 s.',
  ],
  mixSkipIntro: [
    '可从下一曲的合适小节开始。想听完整前奏时请保持关闭。',
    'Allow a later downbeat for entry. Leave this off to keep the full intro.',
  ],
  mixBass: [
    '交接时分开两首歌的低频，避免鼓声叠加。',
    'Hand over bass separately to keep two kick drums from competing.',
  ],
  mixLevel: [
    '结合全曲和衔接处的响度临时调整下一曲，最大增减 6 dB，随后恢复。',
    'Use local and overall level to adjust the incoming track by up to 6 dB, then release.',
  ],
  mixTail: [
    '按所选衔接方式加入节拍回声或短混响。',
    'Allow rhythmic echoes or a reverb tail when the transition calls for it.',
  ],
  mixBeatModel: [
    '使用本机模型识别节拍和小节线。需模型和配套梅尔滤波器。',
    'Detect beats and downbeats locally. Requires the model and matching mel filter bank.',
  ],
  mixKeyModel: [
    '在本机推理调性，降低不和谐的长重叠概率。',
    'Estimate musical key locally to avoid long dissonant overlaps.',
  ],
  mixVocalModel: [
    '在本机分离首尾人声，运算和内存开销较大。超过 8 分钟回退到常规分析。',
    'Separate boundary vocals locally. Uses extra CPU and memory. Tracks longer than 8 minutes use standard analysis.',
  ],
  adaptiveMix: [
    '根据两曲 BPM，在时长上限内按前曲每四拍一小节安排重叠。速度相差大时缩短过渡，缺少 BPM 时沿用固定时长。不会改变播放速度。',
    'Use both tempos to fit four-beat bars of the outgoing track under the overlap limit. Dissimilar tempos shorten the overlap. Missing BPM uses the fixed duration. Speed stays unchanged.'
  ],
  mixRing: [
    '两曲实际重叠至少五秒时，屏幕中央的光束沿圆环流动，随节拍和混音进度加速、增亮并拉长拖尾。颜色随两曲封面渐变。按任意键可提前隐藏。',
    'For overlaps of at least five seconds, the ring changes color with the covers. Its speed, brightness and trail follow the beat and mix progress. Press any key to dismiss.'
  ],
  mixCard: [
    '光束沿歌曲卡片的圆角边框流动，随节拍和混音进度改变速度、亮度与拖尾。颜色取自两张封面，均无法取色时使用暖金色。减少控件动效时不显示。',
    'Trace the rounded card edge with light that responds to the beat and mix progress. Colors come from the covers, with warm gold as a fallback. Requires feedback motion.'
  ],
  smartGain: [
    '配合 ReplayGain 使用。优先使用已测响度，其次读取单曲标签，仅降低过响的歌曲。',
    'With ReplayGain, use measured loudness or the track tag to attenuate loud songs only.'
  ],
  smartTarget: [
    '智能模式的响度上限。数值越低，衰减越多。单独设置的曲目或专辑响度目标优先。',
    'A lower ceiling attenuates loud tracks more. Custom track and album targets take priority.'
  ],
  transition: [
    '智能混音分析相邻曲目，条件不足时尝试交叉淡化。无缝播放提前解码下一首，交叉淡化会在曲尾混合两首歌。支持系统共享、WASAPI 共享与独占、可预读的点播音频分段流。视频、直播或预备失败时采用普通切歌。',
    'AutoMix analyzes adjacent tracks and falls back to a fade if needed. Gapless prepares the next track. Crossfade mixes it with the ending track. Works with Shared, both WASAPI modes and on-demand HLS audio. Video, live streams and unavailable tracks use normal transitions.'
  ],
  crossfadeCurve: [
    '等功率适合不同歌曲，重叠时响度更稳定。等增益让两首歌的增益之和保持为 1，适合同一演出或担心叠加峰值过高的录音。',
    'Equal power keeps unrelated songs at a more even loudness. Equal gain keeps the two gains summing to one for related recordings or to reduce peaks during overlap.'
  ],
  crossfadeSeconds: [
    '两首歌重叠播放的时间。较短的曲目会缩短重叠，避免跳过开头或结尾。按实际播放秒数计算。',
    'Overlap in seconds of playback. Short tracks use a shorter overlap to preserve both songs.'
  ],
  pageSize: [
    '控制在线搜索和推荐列表每批展示的条数。原站分页较大时分批展示，滚动到底部继续加载，不改变歌单原有顺序。',
    'Limit each batch of search and discovery results. Larger provider pages appear in smaller batches as you scroll. Playlist order is preserved.'
  ],
  commentPageSize: [
    '每批显示的顶层评论数。折叠回复不计入。光标和原站页码会独立保存，避免加载下一批时漏掉评论。',
    'Top-level comments per batch, excluding replies. Provider cursors and page numbers are tracked independently.'
  ],
  bufferMiB: [
    '在线直连音频与视频的预读队列目标上限。容量越大可吸收的网络波动越多，也会占用更多内存。新连接生效。',
    'Read-ahead budget for each direct media stream. Larger queues use more memory. Applies to new connections.'
  ],
  preloadSeconds: [
    '为下一首网络歌曲提前建立连接。通常为衔接多留 5 秒。智能混音或单曲循环换源后需要补做分析时，至少提前 80 秒，并为衔接多留 8 秒。按实际播放进度触发。当前歌曲缓冲不足或音频输出被占用时可能推迟。',
    'Load the next online track early. Normally allow 5 seconds beyond the transition. AutoMix and repeat transitions that need new analysis after a source switch allow at least 80 seconds or the transition plus 8 seconds, whichever is longer. Timing follows playback progress. Low buffer levels or a busy audio device may delay loading.'
  ],
  rememberLongMedia: [
    '时长至少 10 分钟时，重新打开可从上次位置继续。开头 3 秒内、最后 5 秒和隐私播放不续播。关闭后不再更新进度，已有位置仍保留。',
    'Resume tracks of 10 minutes or more, except in private playback, before 3 seconds or in the final 5 seconds. Turning this off stops position updates and keeps existing bookmarks.'
  ],
  privateControls: [
    '隐藏系统媒体卡片中的曲名、专辑、歌手与封面。仍可播放、暂停和切歌。',
    'Hide title, album, artist and artwork. Play, pause and track controls remain available.'
  ],
  nativeSmtc: [
    '重启后由轻音登记 Windows 媒体会话。支持播放、暂停、切歌和定位，运行时使用 Windows PowerShell。关闭后重启恢复 Chromium。',
    'Register a Windows playback session after restart. Uses Windows PowerShell for play, pause, skip and seek. Turn off and restart to use Chromium.'
  ],
  systemMediaCover: [
    '设置系统媒体卡片封面的最长边，不放大小图。原图仍受安全大小限制。开启「隐藏系统媒体信息」后不提供封面。',
    'Set the longest edge for system artwork without upscaling. Original size still respects safety limits. Hidden system metadata also hides artwork.'
  ],
  highContrastCaptions: [
    '给播放器绘制的字幕加上不透明黑底，暂时停用原有配色和定位。关闭后恢复原样，不影响画面内嵌的文字。',
    'Draw captions on solid black and temporarily override their colors and placement. Turn off to restore the original styling. Text embedded in the video is unaffected.'
  ],
  pauseOnDisconnect: [
    '检测到指定输出设备断开或 WASAPI 协商失败时暂停，重新连接后保留暂停状态，需手动继续。仅跟随系统默认设备时，系统自行切换可能不会触发暂停。',
    'Pause when the selected device disconnects or WASAPI fails. Resume manually after reconnecting. When following the system default, automatic system changes may not trigger a pause.'
  ],
  restoreOutput: [
    '指定的耳机或音箱断开后临时转到系统默认输出，可能从扬声器播放。相同设备重新连接后自动切回。关闭时断开后改用默认设备。',
    'If a selected headset or speaker disconnects, audio may play through the system speakers. Switch back when the same device returns. Disable to keep the default after disconnection.'
  ],
  bufferSeconds: [
    '按码率估算预读时长，和容量限制取较小值。0 表示只按容量控制。分段媒体按整段加载。设置值超过首段时，起播最多额外等待 2.5 秒准备下一段。浏览器还会单独缓冲。',
    'Target read-ahead based on bitrate, limited by the byte budget. Zero uses the byte budget alone. HLS uses whole segments. A target longer than the first segment allows up to 2.5 s of extra startup buffering. Browser buffering is separate.'
  ],
  memoryReplay: [
    '默认开启。完整接收后，同一首歌按相同音质重播或定位时复用内存中的音频，最多 64 MiB，受在线容量上限约束。开启磁盘缓存时改用磁盘。退出或清理在线音频时释放。',
    'On by default. Replay or seek in fully received songs at the same quality using up to 64 MiB of memory within the online limit. Disk caching takes precedence. Clear online audio or quit to release it.'
  ],
  diskCache: [
    '在本次运行期间将完整的直连音频缓存到磁盘，用于重播和定位。每首最多 128 MiB，总量由缓存上限控制。关闭开关、清理缓存或退出会清除这些临时文件。视频和分段流不缓存。',
    'Cache complete direct audio streams during this session, up to 128 MiB each, within the configured cache limit. Disable, clear cache or quit to remove them. Excludes video and HLS.'
  ],
  preload: [
    '普通模式提前缓冲下一首，等当前歌曲结束再播放。在线歌曲仅在接近曲尾时预载，会消耗网络流量。无缝和交叉淡化模式会自动预备下一首。',
    'Buffer the next song in normal mode and play it after the current song ends. Online tracks use network data near the end. Gapless and crossfade always prepare the next song.'
  ],
  autoResume: [
    '开启后启动时自动播放上次的歌曲。关闭时仍会预缓冲在线歌曲，可能使用网络流量，但保持暂停。开启「记住播放进度」可从上次停下的位置继续。',
    'Play the last track on launch. When off, online tracks still buffer while paused and may use data. Enable Remember position to continue where you stopped.'
  ],
  skipFailed: [
    '加载失败后等待 2 秒再切歌，连续跳过达到上限时停止。单曲循环、播完暂停或队列只有一首歌时不会跳过。',
    'Wait two seconds after a failure and stop at the skip limit. Repeat one, pause after track and single-track queues never skip.'
  ],
  connectionRetries: [
    '播放或下载遇到临时网络错误时，在首次请求之外最多再试几次。设为 0 关闭重试，不会关闭自动换源。重试不能解除登录或下载限制。',
    'Extra attempts after a temporary playback or download network failure. Zero disables retries but leaves source switching unchanged. Retries cannot remove sign-in or download restrictions.'
  ],
  output: [
    '共享模式允许其他应用同时发声。WASAPI 独占会单独占用所选设备，遇到无声或设备冲突时可切回系统共享。',
    'Shared mode lets other apps play audio. WASAPI exclusive reserves the device. Switch to Shared if audio stops or another app needs the device.'
  ],
  resampleQuality: [
    '音源和输出采样率不同时才需要转换。提高转换质量会增加处理器负载。',
    'Resampling is needed when source and output rates differ. Higher quality uses more CPU.'
  ],
  lowLatency: [
    '缩短音频缓冲以加快操作响应。如果播放出现断音，尝试关闭此项。',
    'Reduce buffering for faster response. Turn this off if you hear dropouts.'
  ],
  depth: [
    '设备不支持所选位深时会尝试兼容格式。播放时可在音频输出栏查看实际格式，24 位音频也可能使用 32 位容器。',
    'Unsupported bit depths may fall back to a compatible format. Check the active format under Audio output during playback. A 32-bit container can hold 24-bit samples.'
  ],
  minimum: [
    '扫描时跳过短于此时长的音频。设为 0 可保留短音频和无法读取时长的文件。',
    'Skip shorter files during scanning. Set to 0 to include short files and files with unknown duration.'
  ],
  duplicate: [
    '下载目录中已有同名文件时，可自动追加编号、跳过本次下载，或每次询问。',
    'If the filename is taken, add a number, skip the download or ask each time.'
  ],
  customTemplate: [
    '适用于歌曲、视频和单独下载的歌词。切换到标题或歌手在前时会保留自定义模板，切回自定义即可复用。',
    'Name audio, video and separate lyric downloads. Switching to a preset keeps your last custom pattern for later.'
  ],
  verbatimTimeline: [
    '开启后保存音源原格式和已有的逐字时间轴。关闭后优先导出逐行 LRC。无法提取行时间时保留原文件。适用于单独下载和随歌曲保存的歌词。',
    'Keep the original format and any word timing, or turn off to export line-timed LRC when available. Applies to both separate lyrics and those saved with songs.'
  ],
  downloadPattern: [
    '用 {title} 表示标题、{artist} 表示歌手、{id} 表示资源编号。模板必须包含 {title}，扩展名会自动添加。',
    'Use {title} for the title, {artist} for the artist and {id} for the resource ID. Include {title}. The extension is added automatically.'
  ],
  downloadLyricTracks: [
    '音源单独提供翻译或罗马音时，分别保存同名的 .trans 和 .roma 文件。内嵌副轨保留在原文件内，转为逐行 LRC 时另存。',
    'Save separate translation and romanization tracks with .trans and .roma suffixes. Embedded tracks stay in their original file or are saved separately when converting to line-timed LRC.'
  ],
  lyricLrcCopy: [
    '主文件按音源原格式保存。另存一份只带行时间的 LRC，供其他播放器读取。已有同名文件时跳过。',
    'Keep the provider format and also write a line-timed LRC for other players. Existing files are left intact.'
  ],
  defaultSource: [
    '选择歌曲搜索的起始音源。喜马拉雅和猫耳会直接进入节目搜索。开启音源记忆后，优先使用上次的选择。',
    'Choose the starting source for songs. Ximalaya and MissEvan open Shows. Remembered sources take priority.'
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
  suggest: [
    '输入时会向搜索服务发送关键词以获取建议。关闭后仍可手动搜索，热搜和历史记录不受影响。',
    'Send keywords to the search service as you type. Turning this off keeps manual search, trending searches and history available.'
  ],
  searchLimit: [
    '各分类分别保留最近的关键词。调低上限会移除较早的记录。设为 0 会清空并停止记录搜索词。',
    'Each category keeps its own recent keywords. Lowering this limit removes older entries. Zero clears and disables search history.'
  ],
  mediaTimeout: [
    '在线播放和下载等待响应的时间。音频首播缓冲期间，持续收到数据时可延长至设定值的 4 倍，最长 120 秒。',
    'Timeout for online playback and downloads. While audio data keeps arriving, initial buffering may take up to four times this value, capped at 120 seconds.'
  ],
  soundScene: ['选择场景会载入四项增强参数，保留均衡器、变调和设备适配。','Scenes load four enhancement controls and preserve EQ, pitch and device tuning.'],
  fidelity: ['适当收敛低中频并提亮细节。过高时齿音可能变强，无法恢复已丢失的频率。','Reduces low-mid masking and adds presence and air. High levels can emphasize sibilance.'],
  subBass: ['加强 80 Hz 以下的低频，智能音效会根据低音能量减少过量提升。','Lifts bass below 80 Hz. Smart mode backs off when bass is already strong.'],
  surround: ['利用中侧声道和短反射扩展双声道声场。单声道时停用，极端左右平衡会减弱效果。','Expands stereo with mid/side and early reflections. Mono disables it and hard panning reduces it.'],
  punch: ['突出短促起音并收敛持续的强音。高强度可能使响度起伏更明显。','Emphasizes attacks and controls sustained peaks. High values can make level changes more audible.'],
  deviceVoice: ['按设备类型选择通用调音曲线。仅影响声音，不切换输出设备。','Select a general voicing by device type. The output device stays unchanged.'],
  seatMode: ['耳机模拟偏离中心的听感，音箱补偿两侧声程差。选择关闭可对照原声。单声道时暂停。', 'Headphones simulate a different seat. Speakers compensate for unequal distances. Select Off to bypass. Inactive in mono.'],
  seatPosition: ['以间距 2 米的双音箱为参考。横向每格 32 厘米，三排深度为 1.25、2.15 和 3.05 米。属于模拟听感。', 'Simulates speakers 2 m apart. Seats are 32 cm apart and the rows are 1.25, 2.15 and 3.05 m away.'],
  earEnabled: ['独立启用左右耳的个人偏好曲线。关闭后仍保留数据。','Apply the two personal curves independently of music presets. Switching off keeps the data.'],
  earCurve: ['左右耳各六段，每段可调 ±4 dB。曲线保存在本机，可在声学适配中清除。','Six bands per ear with ±4 dB adjustment. Stored locally and removable in Acoustic tuning.'],
  ddcEnabled: [
    '用所选耳机型号的滤波器校正频响。受音效总开关控制，独立于 ViPER 音色和歌曲预设。更换耳机后请重新核对型号。',
    'Corrects the selected headphones. Follows the effects master switch, independently of ViPER tone and song presets. Check the model after changing headphones.'
  ],
  ddcId: [
    '按品牌和型号选择。原库提供 44.1 和 48 kHz 两组系数，更高采样率使用换算曲线。缺少设备数据时保留原声。',
    'Choose the exact brand and model. The original library has 44.1 and 48 kHz coefficients. Higher rates use adapted curves. Missing data bypasses correction.'
  ],
  ddcHeadroom: [
    '根据整条校正曲线的最大提升自动降低输入电平，减少叠加增强时的削波。它不会改变各频段的相对增益。',
    'Attenuates the input by the estimated maximum boost to reduce clipping. Relative gains across the correction curve stay unchanged.'
  ],
  viperEq: [
    '独立十段均衡，可与主均衡器同时工作。重复提升同一频段可能使限幅频繁介入。',
    'An independent ten-band EQ. Boosting the same band in both equalizers can trigger limiting.'
  ],
  viperBands: [
    '31 Hz 至 16 kHz 的十段增益。相邻频段之间平滑过渡。所有频段设为同一数值时，只改变整体电平。',
    'Ten levels from 31 Hz to 16 kHz with smooth transitions. A uniform curve changes only the overall level.'
  ],
  viperBalance: [
    '衰减对侧声道。中间位置保持两侧电平，单声道时暂停。',
    'Attenuates the opposite channel. Center leaves both sides unchanged. Inactive in mono.'
  ],
  viperSpeaker: [
    '为小音箱衰减极低频并柔化高频。耳机虚拟空间与交叉馈送会暂时旁路。',
    'Roll off deep bass and soften treble for small speakers. Headphone room and crossfeed pause while enabled.'
  ],
  viperSpeakerLow: [
    '衰减低于此频率的信号，减少小音箱的低频负担。',
    'Reduce energy below this cutoff on small speakers.'
  ],
  viperSpeakerHigh: [
    '从此频率起轻微衰减高频，缓和尖锐感。',
    'Start a gentle treble cut at this frequency.'
  ],
  viperIrCross: [
    '将卷积湿声送到对侧。原版响应校准会保留本侧音量，叠加时请留出余量。关闭校准后，50% 会混为单声道。单声道输出时暂停此调节。',
    'Send wet audio to the opposite ear. Calibration keeps the direct return, so allow headroom. Without calibration 50% blends to mono. Inactive in mono.'
  ],
  viperVerb: [
    '校准模式按原版生成立体声混响。与主混响或回声同时开启时自动预留峰值余量。大房间建议先减小湿声。',
    'Calibrated stereo reverb reserves peak headroom when layered with main reverb or echo. Start with less wet signal in large rooms.'
  ],
  viperArea: [
    '在校准模式下，面积越大，反射声衰减越慢。原有调音还会改变反射时间。',
    'With calibration, larger rooms decay more slowly. Legacy tuning also changes reflection timing.'
  ],
  viperRoomWidth: [
    '校准模式下，宽度控制两侧反射声的分离程度。设为零时两侧湿声相同。',
    'With calibration, width sets the separation between reflected channels. At zero both wet channels match.'
  ],
  viperDamping: [
    '让高频在连续反射中衰减。值越大，尾音越柔和。',
    'Absorb more high frequencies on each reflection for a darker tail.'
  ],
  viperReverbWet: [
    '调整反射声电平，与卷积器湿声独立。',
    'Set the level of room reflections independently of the convolver.'
  ],
  viperDry: [
    '校准模式下 50% 为单位增益，100% 可增加约 6 dB。干湿声同时为零会静音。',
    'With reference tuning, 50% gives unity gain and 100% adds about 6 dB. Setting dry and wet to zero mutes this stage.'
  ],
  viperKnee: [
    '压缩门限附近的过渡宽度。零为硬拐点，宽拐点让压缩逐渐介入。',
    'Width around the threshold. Zero gives a hard knee, higher values ease into compression.'
  ],
  viperKneeGain: [
    '增加门限附近的增益迟滞，减轻电平反复越过门限时的波动。',
    'Add gain hysteresis near the knee to reduce chatter at the threshold.'
  ],
  viperMakeup: [
    '在 FET 压缩后补偿电平，默认不补偿。过高可能再次触发限幅。',
    'Output compensation following FET compression. Excessive gain can trigger the final limiter.'
  ],
  viperCrest: [
    '选择允许峰值高于平均电平的幅度。零保留峰值检测，较大值保留更多短促起音。',
    'Allow peaks above the average level. Zero uses peak detection. Higher settings let short attacks through.'
  ],
  viperAdapt: [
    '根据信号持续时间自动延长恢复，减轻连续重拍带来的抽吸感。零使用固定恢复时间。',
    'Extend release on sustained passages. Zero keeps the selected release time fixed.'
  ],
  viperAutoAttack: [
    '根据峰均比调整启动时间。短促起音会保留更多冲击力。',
    'Vary attack with crest factor to preserve transient impact.'
  ],
  viperAutoRelease: [
    '信号回落后加快恢复，持续强音时放缓，减少电平晃动。',
    'Release faster after short sounds and slower during sustained peaks.'
  ],
  viperAutoKnee: [
    '根据压缩比自动设置拐点宽度，关闭后恢复手动值。',
    'Derive knee width from compression ratio. Turn off to restore the manual width.'
  ],
  viperAutoGain: [
    '按门限和压缩比计算补偿，自动补偿最多 6 dB。开启自动增益时不额外自动补偿。',
    'Estimate make-up gain from threshold and ratio, up to 6 dB. Automatic gain control takes priority.'
  ],
  viperLatency: [
    '默认保持低延迟。开启后对齐原版实测主峰，并重建录音室的前置响应。虚拟耳机约增加 80 至 100 毫秒，播放时钟会相应补偿。',
    'Off by default. Align the measured main peak and restore Studio’s pre-peak response. Headphone modes add about 80–100 ms with clock compensation.'
  ],
  viperReference: [
    '根据 ViPER4Android 2.3.4.0 的输出调整频响、动态和空间处理。保留低延迟和峰值保护。关闭后使用原有调音，切换前建议先调低音量。',
    'Tune the response, dynamics and space against ViPER4Android 2.3.4.0. Low latency and peak protection remain active. Turn off for the previous tuning. Reduce volume before switching.'
  ],
  viperEnabled: [
    '只开关本页增强，保留参数，便于对比。快速方案会开启本页，音效总开关仍优先。轻音独立调音，无需安装 ViPER 驱动。',
    'Bypass this stage to compare without losing adjustments. Quick profiles enable this stage only. The effects master switch remains in control. An independent implementation with no driver.'
  ],
  viperBassMode: [
    '自然提升整体低频，醇低音+结合基频和泛音。低音炮突出深低音，持续强音时收回部分增强。鼓点强调中心频率，谐波适合小扬声器。',
    'Natural lifts the bass shelf. Pure Bass+ blends fundamentals and overtones. Sub eases its boost on sustained loud bass. Punch emphasizes the center. Harmonic suits small speakers.'
  ],
  viperBassHz: [
    '自然、醇低音+和谐波以此划分低频。鼓点以此为中心，低音炮的峰值位于它下方。越低越突出深低音。',
    'Sets the shelf cutoff for Natural, Pure+ and Harmonic. Punch peaks here and Sub peaks below it. Lower settings favor deeper bass.'
  ],
  viperBass: [
    '从小幅提升开始。谐波模式还会随强度增加泛音。出现轰鸣或失真时，请降低强度或增加输出衰减。',
    'Start with a small boost. Harmonic mode also increases overtones. Reduce the amount or trim the output if the bass sounds boomy or distorted.'
  ],
  viperClarityMode: [
    '自然提亮中高频，醇氧+增加高频泛音，XHiFi 在高频较弱时突出细节。人声强调咬字，空气感提升高频。',
    'Natural adds presence. OZone+ adds upper harmonics. XHiFi emphasizes quiet details. Vocal brings out articulation and Air lifts the top end.'
  ],
  viperClarity: [
    '调整选定频段的提升量。若齿音、底噪或镲片过于突出，可降低强度。',
    'Boosts the selected band. Reduce it if sibilance, hiss or cymbals become distracting.'
  ],
  viperTube: [
    '原版响应校准下，50% 对应实测近乎透明的标准档。超过 50% 可逐步增加本地软饱和。调到零关闭。',
    'With calibration on, 50% matches the nearly transparent driver setting. Increase above 50% to add local soft saturation. Zero disables it.'
  ],
  viperSurround: [
    '校准模式下 50% 对应原版右声道延时，更高时额外扩展声场。关闭校准仅延迟侧声道。单声道停用。',
    'At 50%, reference tuning delays the right channel. Higher settings add width. With calibration off only the side signal is delayed. Inactive in mono.'
  ],
  viperDelay: [
    '差分环绕开启时生效。时间越长，反射越容易分辨。若声像松散，尝试缩短延迟。',
    'Controls the short reflection when differential surround is active. Shorten it if the image feels unfocused.'
  ],
  viperCrossfeed: [
    '将一侧的低频轻微延迟后送到另一耳，减弱左右分离感。适合耳机和早期硬分轨录音。单声道停用。',
    'Blends a delayed, low-passed signal into the opposite ear. Useful with headphones and hard-panned recordings. Disabled in mono.'
  ],
  viperAnalog: [
    '模拟复古功放的圆润听感。柔化高频，给中低频加入轻微饱和。强度为零时关闭。',
    'Inspired by AnalogX. Softens treble and gently saturates the body of the sound. Zero disables it.'
  ],
  viperExciter: [
    '从中高频合成泛音，重点补充 7.6 kHz 以上的亮度。不能还原丢失的原始信号。若镲片刺耳，请降低强度。',
    'Synthesizes overtones from the upper mids, focusing on frequencies above 7.6 kHz. Lost content cannot be recovered. Reduce it if cymbals sound harsh.'
  ],
  viperField: [
    '联动声场宽度和纵深。校准模式下加入约 34 毫秒的侧向反射。单声道时停用。',
    'Adjust width and depth together. Reference tuning adds lateral reflections at about 34 ms. Inactive in mono.'
  ],
  viperCenter: [
    '单独调节左右声道的共同成分。可将中央人声向前推，或为左右乐器留出空间。单声道时停用。',
    'Moves the shared center signal forward or back relative to the sides. Inactive in mono.'
  ],
  viperMonoBass: [
    '逐步将约 135 Hz 以下的低频集中到中央，减少偏向一侧的鼓声。单声道时停用。',
    'Narrows bass below about 135 Hz toward the center. Inactive in mono.'
  ],
  viperRoom: [
    '校准模式分别模拟两耳的相位、频响和反射。近场额外保留约 2.7 毫秒的前置响应。单声道及扬声器优化会暂停耳机声场。',
    'Model phase, frequency response and reflections for each ear. Near keeps a 2.7 ms lead before the main peak. Inactive in mono or with speaker optimization.'
  ],
  viperMonitor: [
    '可选择三种通用调音或 19 组设备参数。选择设备模型后，动态强度若为零将调至 33%。',
    'Choose a general voicing or one of 19 device models. Selecting a model raises a zero dynamic level to 33%.'
  ],
  viperDynamic: [
    '低频较弱时增加厚度，低频较强时自动收回增益。可从 33% 开始。零为关闭。',
    'Adds weight when bass is quiet and backs off on strong notes. Try 33%. Zero disables dynamic bass.'
  ],
  viperAgc: [
    '实时跟随双声道平均电平，提起安静段并压低响段。强度越大，调整越快。与响度匹配叠加时请留意音量。零为关闭。',
    'Tracks stereo RMS and rides gain between quiet and loud passages. Stronger settings act faster. Check levels when combining with loudness matching. Zero disables AGC.'
  ],
  viperMaxGain: [
    '限制回放增益对安静段的最大放大倍数。太高可能放大底噪。',
    'Caps the gain applied to quiet passages. High settings can make background noise more audible.'
  ],
  viperTarget: [
    '回放增益跟随的平均电平，以数字满幅为参考。数值越低，目标响度越小。',
    'Average level for playback gain control in dBFS RMS. Lower values aim for a quieter output.'
  ],
  viperFet: [
    '用快速峰值检测和软拐点压缩突出瞬态。只作用于本页，和「动态与滤波」中的压缩器可叠加。',
    'A fast, stereo-linked soft-knee compressor for peaks. It can stack with the compressor in Dynamics & filters.'
  ],
  viperThreshold: [
    '峰值靠近门限时逐渐压缩。门限越低，越多声音会受影响。',
    'Compression starts gradually near the threshold. Lower it to affect more of the recording.'
  ],
  viperRatio: [
    '超过门限后的输入与输出变化之比。例如 4∶1 时输入增加 4 dB，输出约增加 1 dB。',
    'Sets the ratio above the knee. At 4 to 1, a 4 dB input rise adds about 1 dB to the output.'
  ],
  viperAttack: [
    '缩短启动时间会更快压住鼓点，延长则保留更多起音。',
    'Shorter attacks catch peaks earlier. Longer attacks preserve the onset of a note.'
  ],
  viperRelease: [
    '控制峰值过去后压缩器恢复的速度。声音忽大忽小时尝试延长。',
    'Controls recovery after peaks. Increase it to reduce pumping.'
  ],
  viperCeiling: [
    '两声道共用增益，限制采样点与采样间的估算峰值。音效处理保留约 0.5 dB 余量，ViPER 混响叠加主混响或回声时保留约 1.5 dB。更低的设置优先。',
    'Both channels share gain reduction for sample and estimated intersample peaks. Processing reserves about 0.5 dB, or 1.5 dB when ViPER reverb is layered with main reverb or echo. A lower setting takes priority.'
  ],
  viperImpulse: [
    '导入 WAV 或使用 WAV 容器的 IRS。仅在本机资料中保存副本，预设只引用样本。缺少样本时自动旁路卷积。',
    'Import WAV or RIFF/WAVE-based IRS. Copies stay in this local profile. Presets reference the sample. Missing files bypass convolution.'
  ],
  viperWet: [
    '控制卷积信号与原声的比例。100% 只听卷积，零旁路。切换时自动平滑过渡。',
    'Blends the impulse response with the original signal. 100% is fully wet. Zero bypasses convolution. Changes crossfade automatically.'
  ],
  viperTrim: [
    '调整本级输出电平。叠加均衡或其他增强时建议适当衰减，避免频繁触发最终限幅。',
    'Set the stage output level. Attenuate stacked boosts to keep the final limiter from working continuously.'
  ],
  effectsOn: [
    '关闭时保留参数，暂停均衡器、混响等处理。切换开关可对比处理前后的声音。',
    'Bypass the audio effects without losing your settings. Toggle to compare the processed and original sound.'
  ],
  speed: [
    '1× 为正常速度。默认尽量保持原调，开启磁带模式后音调随速度变化。',
    '1× is normal speed. Pitch stays steady unless tape mode is on.'
  ],
  tape: [
    '开启后，音调随播放速度升降，暂停独立变调。关闭后会恢复之前的半音设置。',
    'Pitch follows playback speed in tape mode. Turn it off to restore your previous semitone setting.'
  ],
  pitch: [
    '在当前速度下移调。正值升调，负值降调，12 个半音为一个八度。',
    'Transpose without changing speed. Positive values raise pitch and negative values lower it. Twelve semitones make an octave.'
  ],
  stereo: [
    '增强左右声道的差异，让声场更宽。人声变薄或定位模糊时可调低。',
    'Emphasize differences between channels for a wider image. Reduce it if vocals sound thin or unfocused.'
  ],
  pan: [
    '0 为居中，向左或向右拖动使声音偏向对应声道。',
    'Zero centers the sound. Drag toward the channel you want to emphasize.'
  ],
  mono: [
    '将左右声道合并，单耳听歌时也能听到两侧的内容。',
    'Mix both channels together so you can hear both sides with one earbud.'
  ],
  tapeDrive: ['增强软削波产生的谐波，零为旁路。','Increase soft clipping harmonics. Zero bypasses the effect.'],
  tapeCrush: ['逐步减少量化级数，零保留原始样本。','Reduce the number of amplitude steps. Zero keeps the original samples.'],
  tapeWow: ['用左右声道同步的周期延迟模拟磁带抖晃，不改变曲目时长。','Modulate stereo delay together without changing track length.'],
  tapeNoise: ['播放时混入低电平底噪，暂停或关闭后停止。','Add low-level hiss during playback. Stops on pause or bypass.'],
  karaoke: [
    '衰减左右声道共有的声音，常能减弱居中的人声，也可能削弱鼓和贝斯。',
    'Reduce sounds common to both channels. Centered vocals may fade along with some drums and bass.'
  ],
  high: [
    '衰减截止频率以下的低频。提高数值可减少低沉噪声，过高会削弱低音。',
    'Attenuate frequencies below the cutoff. Raise it to reduce rumble, or lower it to restore bass.'
  ],
  low: [
    '衰减截止频率以上的高频。降低数值可柔化尖锐声，过低会使声音发闷。',
    'Attenuate frequencies above the cutoff. Lower it to soften harsh treble. Very low settings dull the sound.'
  ],
  compress: [
    '左右声道一起衰减强音，保留声像。降低阈值或提高压缩比会让强音更轻，处理后不自动补响。',
    'Reduce loud passages on both channels together, without automatic make-up gain. Lower the threshold or raise the ratio for more compression.'
  ],
  threshold: [
    '在阈值上下各 3 dB 的范围内平滑进入压缩。阈值越低，受压缩的片段越多。',
    'Compression fades in over a 6 dB range centered on the threshold. Lower the threshold to compress more of the music.'
  ],
  ratio: [
    '控制超过阈值部分的压缩力度。设为 4 时，输入每增加 4 dB，输出约增加 1 dB。',
    'Set compression above the threshold. At 4, a 4 dB increase at the input adds about 1 dB to the output.'
  ],
  limiter: [
    '预读 128 帧，同步调节左右声道并保留约 0.5 dB 峰值余量。关闭后仍保护已处理的音频，未加音效的音频保持原始电平。',
    'Look ahead 128 frames and link both channels for about 0.5 dB of headroom. With the limiter off, processed audio retains protection while dry playback keeps its original level.'
  ],
  echo: [
    '调整重复声音的音量。设为 0 时听不到回声，间隔与次数由延迟和反馈控制。',
    'Set the volume of repeats. Zero silences the echo. Delay and feedback shape the repeats.'
  ],
  echoDelay: [
    '设置原声和每次回声之间的毫秒数。值越大，重复声间隔越长。',
    'Set the time in milliseconds between echoes. Higher values space the repeats farther apart.'
  ],
  echoFeedback: [
    '把部分回声送回延迟器。回声开启时，数值越高，重复声衰减越慢。',
    'Feed some echo back into the delay. Higher values make repeats last longer when echo is audible.'
  ],
  reverb: [
    '混入模拟空间反射声。少量可增加空间感，过多会掩盖人声细节。',
    'Blend in simulated reflections. A little adds space, while too much can obscure vocals.'
  ],
  room: [
    '改变混响中反射声到达的间隔。开启混响后，较大值听起来像更宽阔的房间。',
    'Space out reflections in the reverb. With reverb on, higher settings suggest a larger room.'
  ],
  reverbFeedback: [
    '控制混响尾音衰减的速度。调高能延长余韵，调低可让密集段落更清晰。',
    'Higher feedback sustains the reverb tail. Lower it for clearer, faster passages.'
  ],
  replay: [
    '智能模式按已有响度分析或标签衰减，单曲和专辑模式读取 ReplayGain 标签。专辑标签缺失时使用单曲标签。自定义响度目标优先。',
    'Smart uses analysis or tags to attenuate. Album falls back to the track ReplayGain tag. Custom loudness targets take priority.'
  ],
  albumGain: [
    '启用 ReplayGain 后优先使用专辑增益，保留同一专辑内的强弱对比。缺失时使用单曲增益。',
    'With ReplayGain on, prefer album gain to preserve dynamics between tracks. Fall back to track gain if needed.'
  ],
  parametric: [
    '十段模式调节固定频段。参数模式可分别指定五组中心频率、带宽和增益。切换会保留两套数值。',
    'Graphic EQ has ten fixed bands. Parametric EQ controls five adjustable bands. Switching modes retains both sets of values.'
  ],
  eq: [
    '从左到右依次为低音、中音和高音。每段以 0 dB 为原点，向上增强、向下衰减。',
    'Bands run from bass to treble, left to right. Raise a band above 0 dB to boost it or lower it to cut.'
  ],
  centers: [
    '选定每一段需要调整的中心频率。低值针对低音，高值针对高音。',
    'Choose the center of each EQ band in hertz. Lower frequencies target bass and higher ones target treble.'
  ],
  widths: [
    '决定中心频率两侧受影响的范围。窄带适合修正共振，宽带适合调整音色。',
    'Set the affected range around the center. Narrow bands target resonances and wider bands shape tone.'
  ],
  peaks: [
    '设置每段中心频率的增益。正值增强，负值衰减，0 dB 不改变该段。',
    'Boost or cut at each center frequency. Positive values boost, negative values cut, and 0 dB leaves the band unchanged.'
  ],
  fir: [
    '用一组系数对相邻采样加权，改变频率响应。尝试新滤波器前，建议先调低音量。',
    'Shape the frequency response with a weighted sum of audio samples. Turn the volume down before testing a new filter.'
  ],
  firLatency: [
    '按音频上下文采样率校正播放时钟和歌词，补偿 FIR 滤波器引入的延迟。范围为 0 到系数个数减一。',
    'Offset the playback clock and lyrics by the FIR delay in samples. Maximum is the tap count minus one.'
  ],
  taps: [
    '按顺序输入系数，用逗号或空格分隔，点击应用生效。单独输入 1 可恢复直通。',
    'Enter coefficients in order, separated by commas or spaces, then apply. A single 1 passes the signal through.'
  ],
  fade: [
    '普通切歌时在曲首渐入、曲尾渐出。单位为毫秒，0 表示关闭。连续衔接时自动停用。',
    'Fade in and out in normal mode. Set the duration in milliseconds or use 0 to turn it off. Gapless playback and crossfade disable this effect.'
  ],
  autoRate: [
    '让音频引擎自动选择处理采样率。关闭后可指定固定值，重启应用生效。',
    'Let the audio engine choose its processing rate. Turn off to use a fixed rate. Restart to apply.'
  ],
  rate: [
    '重启后按此采样率处理音频。WASAPI 会立即尝试所选输出采样率，设备不支持时可能改用其他采样率。',
    'The processing rate applies after restart. WASAPI tries the requested output rate immediately and may use a different rate if the device requires it.'
  ],
  eqPreset: [
    '24 组内置曲线可切换到十段均衡器。手动修改后显示为自定义。也可以只载入已保存音效中的均衡器，保留变调、速度和其他音效。',
    'Choose one of 24 graphic curves or load just the equalizer from a saved effect. Manual edits show as Custom. Pitch, speed and other effects stay unchanged.'
  ],
  effectPreset: [
    '保存当前音效组合，同名保存会覆盖旧预设。点击名称可替换当前音效参数。',
    'Save the current effects. Reusing a name replaces the old preset. Select a preset to apply its settings.'
  ],
  spectrum: [
    '播放音乐时用图形展示各频段的强弱。关闭后可减少持续绘制的开销。',
    'Visualize the strength of each frequency band during playback. Turn off to save rendering work.'
  ],
  spectrumResponse: [
    '平缓模式减小频带抖动，敏捷模式更快跟随鼓点。只影响绘制，不改变声音。',
    'Smooth reduces jitter. Fast follows transients more closely. The audio is unchanged.'
  ],
  spectrumGradient: [
    '让频谱的填充色逐渐变透明。单独选择渐变配色时保留横向色彩过渡。',
    'Fade the spectrum fill vertically. The separate gradient palette retains its horizontal color blend.'
  ],
  fadeStop: [
    '从「更多操作」停止播放时，声音按设定时长淡出。停止会卸载当前歌曲并保留队列，暂停仍保留当前位置。',
    'Fade for the selected duration when you choose Stop in More actions. Stopping unloads the song and keeps the queue. Pausing retains your position.'
  ],
  smoothPause: [
    '在系统共享输出下，音乐暂停和恢复时短暂淡出、淡入，减少突兀的音量变化。',
    'Briefly fade music out and in when pausing and resuming on the system shared output.'
  ],
  keepEffects: [
    '关闭后，切换歌曲会重置均衡器和音效参数。保留响度增益、输出设置、淡化时长与已保存的预设。',
    'Turn off to reset EQ and effect parameters when changing songs. Gain normalization, output, fades and saved presets are kept.'
  ],
  annualTabEnabled: [
    '控制侧栏是否显示听歌报告。隐藏后仍可从播放历史查看报告，历史与统计数据会保留。',
    'Show the report in the sidebar. You can still open it from playback history when hidden. History and statistics are kept.'
  ],
  recommendTabEnabled: [
    '在侧栏显示推荐首页。隐藏入口不会影响搜索和收藏。',
    'Show Discover in the sidebar. Search and favorites remain available when hidden.'
  ],
  rankTabEnabled: [
    '在侧栏直接打开榜单，优先使用支持该分类的上次推荐音源。',
    'Jump straight to charts on the last compatible Discover source.'
  ],
  playlistTabEnabled: [
    '从侧栏浏览在线精选歌单，不影响自己创建的歌单。',
    'Browse curated online playlists from the sidebar. Your own playlists are unchanged.'
  ],
  albumTabEnabled: ['从侧栏直接浏览最新专辑。', 'Open new album releases directly from the sidebar.'],
  artistTabEnabled: [
    '在侧栏添加热门歌手入口，点击歌手可查看作品。',
    'Browse popular artists and open their catalogs from the sidebar.'
  ],
  radioTabEnabled: [
    '从侧栏直接浏览热门电台。原音源不支持时使用网易云。',
    'Jump to popular radio stations. Use NetEase when the current source has no radio section.'
  ],
  mvTabEnabled: [
    '从侧栏直接浏览最新音乐视频和封面。',
    'Browse the latest music videos and their covers directly from the sidebar.'
  ],
  userTabEnabled: [
    '直接进入用户搜索，可按昵称查找公开主页。',
    'Open user search to find public profiles by name.'
  ],
  spectrumType: [
    '选择频谱的排列方式。预览随音乐变化，暂停时使用示例数据。',
    'Choose how frequency bands are arranged. The preview uses live audio during playback and sample data when paused.'
  ],
  spectrumMax: [
    '只绘制此频率以下的频谱。降低上限可以看清中低频变化。',
    'Show frequencies up to this limit. Lower it to focus on bass and midrange.'
  ],
  spectrumStep: [
    '调小可让频带排得更密，调大可让画面更简洁。',
    'Reduce spacing for denser bands or increase it for a simpler display.'
  ],
  spectrumPeak: [
    '短暂标记每个频带的峰值，便于观察鼓点。减少动效时暂时隐藏标记，原设置保留。',
    'Briefly mark peaks in each band to highlight drum hits. Reduced motion hides these markers without changing your preference.'
  ],
  spectrumAlpha: [
    '调整频谱与背景的混合程度。调低可减少对歌词阅读的干扰。',
    'Lower the opacity to let the background show through and keep lyrics easy to read.'
  ],
  spectrumFps: [
    '跟随屏幕可利用高刷新率。设置较低上限可减少绘制负载，节能和减少动画优先。',
    'Match the display for smooth motion or cap the frame rate to reduce load. Power saving and reduced motion take priority.'
  ],
  powerSave: [
    '将频谱限制在每秒 12 帧，Folia 动效限制在每秒 30 帧以内。关闭后恢复各自的帧率设置。',
    'Limit the spectrum to 12 FPS and Folia effects to at most 30 FPS. Turn off to restore their individual limits.'
  ],
  volume: [
    '调整轻音的播放音量，调节时会解除静音。开启视频独立音量后，这里只控制音乐。重启时按「常规」中的启动音量设置恢复。',
    'Adjusting the level unmutes playback. With separate video volume enabled, this controls music only. Startup volume in General determines the level on restart.'
  ],
  playQuality: [
    '主动选择低于无损的播放音质时，会同时关闭「播放时优先无损」。实际音质取决于曲目、音源和可用权限，不影响下载音质。',
    'Choosing a lower playback tier turns off Prefer lossless. Availability depends on the track, provider and access rights. Download quality is unchanged.'
  ],
  preferLossless: [
    '当播放偏好低于无损时，优先请求无损。已经选择更高档位时保留原偏好。',
    'Request lossless when the playback preference is lower. Higher preferences remain unchanged.'
  ],
  downloadQuality: [
    '下载时优先请求所选音质。部分来源在高档位不可用时会核对较低档位。实际格式和估算码率可在下载管理中查看。',
    'Request this audio quality first. Some providers also offer lower tiers. Check Downloads for the saved format and estimated bitrate.'
  ],
  mvQuality: [
    '优先播放不超过此上限的可用版本。B 站同组 DASH 档位可连续切换。实际尺寸可在「播放统计与循环」查看。',
    'Prefer available videos at or below this limit. Bilibili DASH tiers can switch during playback. Check the decoded size in playback stats.'
  ],
  mvDownloadQuality: [
    '仅影响下载画质。B 站允许下载的 DASH 视频会在本地合并音视频轨道，请预留临时文件空间。',
    'Set a separate download limit. Allow extra disk space for merging permitted Bilibili DASH tracks locally.'
  ],
  mute: [
    '音乐和视频共用静音开关。解除静音后恢复各自的音量，调节音量也会解除静音。',
    'Mute applies to music and video together. Unmute to restore the previous levels, or adjust either level to unmute.'
  ],
  mode: ['控制当前歌曲结束后如何从播放队列选择下一首。', 'Choose how the queue advances when a song ends.'],
  theme: [
    '单击主题立即切换并保存，双击还会关闭窗口。选择「复制并编辑」可自定义配色。已归档的主题只能预览，恢复后即可使用。',
    'Click a theme to apply and save it. Double-click to also close this window. Edit a copy to customize the colors. Restore archived themes to use them after previewing.'
  ],
  style: [
    '选择播放页歌词的布局和动画。没有同步歌词时，Folia 用歌名、歌手和专辑名展示所选效果。有未同步的文字时，点左上角的「阅读」可查看全文。',
    'Choose the lyric layout and animation. Without synced lyrics, Folia displays the title, artist and album. Select Read at the top left to see untimed text.'
  ],
  translation: [
    '有译文时在主歌词下方显示，可与罗马音同时开启。关闭只隐藏译文。',
    'Show a translation below the main lyrics when available. You can show romanization at the same time.'
  ],
  cardMode:['切换歌曲时显示曲名与歌手。按住卡片拖动可保存位置。','Show the current title and artist. Drag to remember a position.'],
  cardSeconds:['切歌后保留卡片的秒数，指针悬停时保持显示。','Seconds after a track change. Hover to keep the card visible.'],
  cardX:['在窗口可用宽度内水平定位。','Position within the available width.'],
  cardY:['在窗口可用高度内垂直定位。','Position within the available height.'],
  cardOnHome:['在曲库和浏览列表时显示。','Show over the library.'],
  cardInPlayer:['在音乐播放页显示。','Show over the music player.'],
  cardInObs:['将卡片显示在已启用曲目信息的 OBS 浏览器源中。','Show the card in OBS when track information is enabled.'],
  songThemeMode:['固定主题时，切歌不会套用已绑定的颜色、封面强调色或自动生成新主题。关闭时保留独立的封面取色偏好。自动生成优先用已有绑定，最多保留 256 首。','Fixed keeps the chosen theme and suspends bindings, cover accents and automatic theme creation. Off still allows cover accents. Generate uses existing bindings first. Up to 256 tracks are stored.'],
  songThemes:['仅记住本曲的主题编号或封面主色。移除关联会恢复基础配色。','Store the theme ID or cover color for this track. Remove to restore the base theme.'],
  lyricSegments:['保存当前歌曲的歌词分词边界，只影响本曲的歌词舞台与逐字视图。','Store lyric segmentation boundaries for the current track. Only its lyric stage and word view are affected.'],
  foliaAiEndpoint:['使用 HTTPS 地址，本机回环地址也可使用 HTTP。不要在地址中填写账号、密钥或查询参数。','Use HTTPS, or HTTP on a loopback address. Keep credentials and query parameters out of the URL.'],
  foliaAiModel:['Folia 远程服务使用的模型名称。','Model name used by the Folia remote service.'],
  foliaAiEnabled:['允许向所选服务发送当前歌曲的歌词或曲名。开关和服务配置会保留，密钥只在本次运行有效，重启后需重新输入。','Allow lyrics or the song title to be sent to the selected service. The switch and configuration are saved. Enter the API key again after restarting the app.'],
  foliaAiProvider:['选择远程 AI 协议。Gemini 与 Anthropic 使用各自的官方请求格式。','Choose the remote AI protocol. Gemini and Anthropic use their official request formats.'],
  foliaAiAutoSegmentation:['只在按词排版的样式中，自动发送包含足够中文或日文的同步歌词。已有分词会保留。','Automatically send timed Chinese or Japanese lyrics in word-based styles. Existing splits are kept.'],
  foliaAiAutoTheme:['仅在有同步歌词且未绑定主题时发送曲名与歌词节选，通过对比度检查后自动保存并绑定。','For unbound tracks with timed lyrics, send the title and an excerpt. Save and bind only after contrast checks.'],
  foliaAiDailyLimit:['可设为 1 至 1000 次，含试连和分批请求。重启保留计数，按 UTC 日重置。0 仅允许手动请求且不限次数。','Limit to 1–1,000 per UTC day, including tests and each batch. Counts survive restarts. Zero allows unlimited manual requests only.'],
  wallFollow:['切换歌曲时将当前封面滚到可视区域。','Scroll to the playing cover on track changes.'],
  wallRemember:['分开记住各列表的封面和索引。重启恢复遵循浏览记忆设置，保存关键词需开启「恢复页内筛选文字」。关闭此项或进入隐私播放会清除封面选歌记忆。','Remember covers and index views per list. Restart follows browsing settings. Enable Restore text filters for keywords. Turning this off or entering private playback clears cover browsing data.'],
  wallCard:['网格中在封面下方显示歌名，关闭后只显示封面。','Show song titles under grid covers. Turn off for artwork alone.'],
  wallSuite:['切换封面网格、布拉维信息缝、海报或电台。','Switch between grid, Bravais, poster and radio views.'],
  wallRadioHide:['电台只显示队列中截至当前项的歌曲。','Show the queue through the current occurrence.'],
  wallLook:['留窗会重新排列封面，保留所有曲目。','Leave gaps in the mosaic without losing any tracks.'],
  wallFinite:['关闭后，布拉维队列可循环浏览。搜索和指定歌单始终只展示一轮，不改变播放顺序。','Turn off to scroll the Bravais queue continuously. Search and playlists remain finite. Playback order stays unchanged.'],
  wallWindows:['每组中留空 1 至 6 格显示底景。','Reserve 1–6 slots per block for the backdrop.'],
  wallStack:['压叠两侧的封面，聚焦时抬起。','Overlap edge covers and raise the focused one.'],
  wallWide:['展开时为歌曲信息留出更多空间。','Allow extra room for track information.'],
  wallTilt:['让歌单封面交替倾斜。','Tilt alternating covers in a collection.'],
  wallDirection:['自动模式在竖屏时切换到横向。','Automatic uses a horizontal strip in portrait.'],
  wallClear:['透出背景并保留文字。','Keep the strip transparent.'],
  wallStyle:['在不透明时显示选定材质。','Choose the material for an opaque strip.'],
  wallLyrics:['在墙后显示当前歌词。','Show the current lyric behind the wall.'],
  wallBlur:['柔化墙后文字，前景歌词保持清晰。','Soften only the backdrop lyrics.'],
  wallBadge:['隐藏其他海报和电台卡片的序号。','Hide other badges in poster and radio views.'],
  wallVignette:['压暗海报和电台边缘，保留焦点提示。','Shade the edges of poster and radio views.'],
  wallTint:['使用主题色、背景色、自选颜色或原始封面。','Use accent, surface, a custom color or original artwork.'],
  wallColor:['海报和电台共用的封面叠色。','Overlay color for poster and radio covers.'],
  wallTintAmount:['调节海报叠色比例。','Set the poster overlay strength.'],
  wallBleed:['缩小卡片间距，让封面铺满网格。','Reduce gaps in the cover grid.'],
  wallSquare:['使用直角封面。','Use square corners.'],
  wallMinSize:['越靠近边缘，封面越接近此比例。','Scale covers near the edges to this percentage.'],
  wallMinOpacity:['降低边缘封面亮度，中心封面保持清晰。','Fade peripheral covers, keeping central ones clear.'],
  wallShortcut:['仅在封面选歌中启用，输入文字或打开弹窗时不生效。','Only in Cover browser. Suspended while typing or using dialogs.'],
  wallShortcutKey:['选择一个字母，按下时执行下方操作。','Choose one letter to trigger the selected action.'],
  wallAction:['在封面墙聚焦筛选框或打开命令面板。','Focus the wall filter or open the command palette.'],
  excludedLyrics:['仅管理跨源补查。歌曲所属平台仍按原有方式取词，关闭平台会停止当前补查。','Only affects secondary searches. Original lyrics remain available. Disabling a provider cancels the current lookup.'],
  lyricRulesPaused:['暂停显示过滤，可保留并重新使用已保存的规则。','Pause filtering without deleting your saved rules.'],
  wallGesture:['在封面墙空白处向左滑动以快速打开搜索或命令。','Swipe left on the empty wall to open search or commands.'],
  tipsMode:['按设置页面记录已读状态。关闭后仍保留普通提示。','Track viewed tips per settings page. Regular tooltips stay available.'],
  tipsTouch:['即使关闭自动提示，设置和音效页面也会保留帮助按钮。点按可查看当前分类的操作说明。','Keep the help button in Settings and Audio Effects even when automatic tips are off. Tap it for instructions for the current section.'],
  filteredQueue:['关闭后从原列表的同一位置继续播放。播放全部、批量加入和随机播放仍只处理筛选结果。','Turn off to continue from this occurrence in the original list. Bulk actions still use the results.'],
  startupPlayer:['恢复上次歌曲时进入播放页，是否出声由自动续播决定。','Open the restored track without changing autoplay.'],
  clickView:['只影响主动点歌，不会在自动切歌时打开播放页。','Only manual song choices change the view.'],
  lyricPreference:['优先读取排在前面的有效定时文件，故障时继续尝试其他格式。','Prefer the first valid timed file. Fall back if it fails.'],
  crossLyrics:['跨源时用曲名、歌手查找相同录音。联网匹配本地文件仍需要单独开启。','Search by title and artist for the same recording. Local tracks still require online matching permission.'],
  preferredLyrics:['在匹配到同一录音、时间轴质量相当时优先使用这个来源。','Prefer this source among matching recordings with comparable timing.'],
  keepWordLyrics:['原音源已有逐字时间轴时，跳过跨源查询。','Skip extra requests if the original has word timing.'],
  hideLyricCredits:['只过滤开头连续的署名行，保留歌词原件和时间标记。','Hide consecutive credits at the beginning without modifying the lyrics.'],
  lyricKeywords:['用逗号分隔。包含任一关键词的行会从阅读视图隐藏。','Hide lines containing any comma-separated term.'],
  lyricPattern:['支持行首、行尾、单个任意字符和分支，不允许重复、分组或转义。','Use anchors, single wildcards and alternatives. No repetition, groups or escapes.'],
  cursorMode:['仅在音乐播放页空闲时生效，移动指针即可恢复。','On the music page, move the pointer to reveal it again.'],
  hideAudioProgress:['播放页隐藏时间条。仍可使用快捷键定位。','Hide the audio timeline. Seek shortcuts remain available.'],
  hideAudioTools:['在播放页隐藏右侧工具，仍可从命令面板操作。','Hide the right tools in the player. Commands remain available.'],
  persistentTransport:['Folia 底栏自动收起时保留播放和切歌键。','Keep transport controls visible while the Folia bar fades.'],
  persistentBack:['关闭后返回按钮随 Folia 播放栏隐藏，移动指针或按 Esc 即可返回。','When off, Back fades with the Folia bar. Move the pointer to reveal it or press Esc to return.'],
  barLayout: [
    '拖动或用方向键排序。曲目快捷操作显示在歌名旁，其他工具按顺序排列在工具行。分隔项后的按钮在悬停或键盘聚焦所在区域时显示。',
    'Drag or use the arrow keys to reorder. Track shortcuts sit beside the title. Other tools stay in the tool row. Hover or focus each group to reveal items after the divider.'
  ],
  barLift:['也可拖动底栏上沿的手柄，或聚焦后按上、下键。最多上移半个窗口，Esc 取消拖动。','Drag the grip at the top of the bar or focus it and use Up and Down. Limited to half the window. Esc cancels.'],
  onlineLyrics: [
    '允许用歌名和歌手在线查找本地歌曲的歌词，仅在播放时显示。关闭后只读取同名歌词和内嵌歌词，在线歌曲不受影响。',
    'Use the title and artist to look up lyrics during local playback. Off uses only matching files and embedded lyrics. Online tracks are unaffected.'
  ],
  localLyricsPriority: [
    '本地优先会先读同名文件与内嵌歌词。在线优先会先匹配版本和时长，未命中时回到本地。手动打开的歌词优先保留。',
    'Local first checks sidecar files and embedded lyrics. Online first matches version and duration, then falls back to local lyrics. Manually opened lyrics take priority.'
  ],
  catalogWatch: [
    '开启后在启动和目录内容变化时检查新增或更改的媒体。关闭后仍可手动复扫。离线或无法监听时请重新连接设备，再点「重新连接」。',
    'Check for new or changed media on startup and when files change. You can always rescan manually. Reconnect an offline device, then use Reconnect.'
  ],
  catalogRules: [
    '每行一条，支持 *、? 和 **。末尾加 / 匹配目录，# 开头为注释，! 开头重新包含。已跳过的目录不会继续扫描。优先采用此处规则，保留磁盘上的 .foliaignore。',
    'One pattern per line. Use *, ? or **, a trailing / for directories, # for comments and ! to include again. Skipped folders are never opened. App rules take precedence over .foliaignore files on disk.'
  ],
  catalogIgnore: [
    '选定子目录后，该目录及下级内容将跳过扫描。恢复后可重新扫描。仅影响当前登记目录，不移除现有曲目。',
    'Skip the selected subfolder and its contents for this root. Restore and rescan to include it again. Existing tracks are kept.'
  ],
  fillOrder: ['按顺序查询分隔线前的音源。只有明确选择「使用更多音源」才会在本批次继续向后查询。至少保留一个首选音源。','Search in order before the divider. Choose Use more sources to include later providers for this batch. Keep at least one first choice.'],
  fillTitle: ['本地文件没有标题标签时，用匹配结果补全曲库显示的歌名。不会修改文件名。','Use a matched title when the title tag is missing. File names stay unchanged.'],
  fillArtist: ['缺少歌手时，尝试从「歌手 - 歌名」文件名提取线索。没有可靠线索的曲目会跳过。','For a missing artist, look for an Artist - Title file name. Skip ambiguous names.'],
  fillAlbum: ['只补充缺失的专辑名。同一录音可能有多个发行版本，补全后请核对。','Fill missing album names. The same recording can have multiple releases, so check the result.'],
  fillCover: ['只使用匹配来源提供的封面。已有封面优先，在线图片需要网络连接。','Use artwork from a matched result only if no local cover exists. Loading the picture requires a connection.'],
  fillLocal: ['选择字段后手动启动。仅发送歌名和歌手，核对版本与时长。结果保存在轻音曲库内。停止任务会保留已完成的结果。','Select fields and start manually. Only title and artist are sent. Matches are checked by version and duration. Stopping keeps completed results in the library.'],
  restoreLocal: ['清除本地曲库中的在线补全结果，恢复原标签或文件名显示。不会修改磁盘文件、歌词或播放记录。','Discard online additions and show original tags or file names again. Files, lyrics and playback history stay unchanged.'],
  furigana: [
    '在日语汉字上方显示平假名。优先使用原文注音和音源读音，缺失时用本地词典推断。可独立于罗马音显示，Folia 模式下使用假名副行。',
    'Show hiragana above kanji. Prefer supplied ruby and pronunciation tracks, then use the offline dictionary. Works independently of romanization. Folia uses a kana subtitle.'
  ],
  romaji: [
    '先显示已有读音。缺失时本地分析整首原文，为日语行补读音。可信的日语歌曲也会转换纯汉字行，跳过明显的中文歌词及译文。',
    'Keep supplied readings. Analyze original lyrics locally to fill missing Japanese readings, including kanji-only lines in likely Japanese songs. Skip Chinese lines and translations.'
  ],
  readingMode: [
    '自动结合整首歌词判断。日语可为缺少假名的歌曲补读音，仍会跳过明显的中文行。仅原有会暂停本曲的罗马音生成和修正，假名仍按自动模式判断。更改后点击保存读音。',
    'Auto checks the whole song. Japanese also handles songs without kana, skipping clear Chinese lines. Provided only stops romanization generation and corrections. Furigana still uses automatic detection. Select Save readings to apply.'
  ],
  traditionalLyric: [
    '将主歌词直接转换为繁体，保留译文和罗马音。关闭后恢复之前选择的字形。',
    'Display the main line in Traditional Chinese, keeping translation and romanization intact. Turn off to restore the previous script.'
  ],
  script: [
    '保留主歌词原有字形，或将繁体字转为简体。启用繁体歌词时优先显示繁体。',
    'Keep the original main line or convert it to Simplified Chinese. The Traditional Chinese switch takes precedence.'
  ],
  wordByWord: [
    '按歌词时间标记依次点亮文字。关闭后按整句高亮。',
    'Highlight words as their timestamps arrive. Turn off to highlight whole lines.'
  ],
  lyricAlign: [
    '调整常规歌词在播放页的水平位置，独立排版的样式可能忽略此项。',
    'Align regular lyrics horizontally. Styles with their own layout may override this setting.'
  ],
  fontSize: [
    '调整播放页常规歌词的字号。较大的字号会让长句更容易换行。',
    'Set the size of regular player lyrics. Larger text wraps long lines sooner.'
  ],
  uiFont: [
    '为菜单、列表和设置选择预设、系统或导入字体。缺少的字形由系统字体补足。',
    'Choose a preset, installed or imported font for menus, lists and settings. System fonts supply missing characters.'
  ],
  lyricFont: [
    '为歌词单独指定字体，或跟随界面字体。下方示例可预览中英文和数字。',
    'Choose a separate font for lyrics or follow the interface font. The sample previews text and numbers.'
  ],
  uiZoomEnabled: ['仅改变主窗口内的字号、间距和控件大小。关闭后回到 100%，保留上次选择。','Scale text, spacing and controls in the main window. Turning this off restores 100% and keeps the last preset.'],
  uiZoomStep: ['小窗口会限制放大比例，拉大窗口即可恢复。迷你窗口与桌面歌词保持原来的大小。','Small windows limit magnification. Enlarge the window to restore your selection. The mini player and floating lyrics keep their size.'],
  minimizeToTray: ['最小化时将主窗口收进托盘。双击托盘图标或选择「打开 LightMusic」即可返回。','Hide the main window in the tray when minimized. Double-click its icon or choose Open LightMusic to return.'],
  mainTop: ['保持主窗口位于其他普通窗口上方，独立于迷你窗口和任务栏图标。','Keep the main window above normal windows independently of the mini player and taskbar visibility.'],
  hideTaskbarIcon: ['隐藏主窗口的任务栏入口。最小化时自动收进托盘，未检测到托盘时保留任务栏入口。','Remove the main taskbar entry and minimize to the tray. The entry stays visible when no tray is available.'],
  titlebarSide: ['调整最小化、最大化和关闭按钮的位置，不改变侧栏方向。','Move minimize, maximize and close controls without moving the sidebar.'],
  mainCornerCompatibility: [
    '普通窗口仍是直角时开启，由应用裁出圆角，系统阴影可能减弱。关闭后恢复自动判断。最大化、全屏和分屏时保留直角。',
    'Turn on if the restored window still has square corners. App rounding may reduce the system shadow. Turn off for automatic detection. Maximized, full-screen and snapped windows stay square.'
  ],
  hideFullscreenButton: ['精简标题栏。仍可用已启用的全屏快捷键进入全屏，退出按钮在全屏时保留。','Simplify the title bar. The fullscreen shortcut still works when enabled and the exit button remains available in fullscreen.'],
  nativeMacTrafficLights: ['使用系统的红黄绿窗口按钮，位置由 macOS 决定。','Use the standard macOS traffic lights, positioned by the system.'],
  nativeMacFullscreen: ['轻音的全屏命令使用独立空间。关闭后在当前空间铺满屏幕，系统绿灯仍遵循 macOS 行为。','Use a separate Space for the app fullscreen command. Turn off to fill the current Space. The system green button keeps its macOS behavior.'],
  wallpaperMode: ['在桌面图标下显示当前歌曲，主窗口仍可独立使用。停止壁纸后恢复原桌面，不改写系统壁纸文件。','Show the current song behind desktop icons while keeping the player usable. Turning this off reveals your original wallpaper.'],
  wallpaperStyle: [
    '跟随播放页时沿用已选的 Folia 效果和参数，没有同步歌词时用歌曲信息占位。同步歌词模式显示当前行和译文或下一行，无时间轴时显示首行，无歌词时显示歌曲信息。',
    'Follow keeps the selected Folia effect and uses track details without synced lyrics. Lyrics shows the current line with a translation or the next line, the first untimed line, or track details if no lyrics are available.'
  ],
  wallpaperShade: ['调高后压暗整个壁纸画面，使桌面文件名更易辨认。','Darken the wallpaper to improve the contrast of desktop icon labels.'],
  wallpaperIdle: ['暂停时保留画面、淡化内容，或隐藏整个壁纸窗口。继续播放后自动恢复。','Keep the frame, dim the content or hide the entire wallpaper while paused. Playback restores it automatically.'],
  wallpaperDisplay: ['自动模式在 Windows 跟随主窗口，其他系统使用主屏幕。指定屏幕断开后暂用自动模式，接回时恢复。','Auto follows the window on Windows and uses the primary display elsewhere. Disconnected choices revert to Auto until they return.'],
  wallpaperMacDock: ['仅在壁纸可见并能使用托盘时隐藏轻音的 Dock 图标，不修改系统 Dock 偏好。','Hide only the LightMusic Dock icon while the wallpaper is visible and the tray is available. System Dock preferences are unchanged.'],
  desktop: [
    '在独立的浮动窗口显示当前歌词。可拖动到其他屏幕，用移回屏幕找回窗口。',
    'Show lyrics in a floating window. Drag it across displays or use Recenter to bring it back.'
  ],
  deskMode: [
    '单行只显示主歌词。双语显示已开启的罗马音和译文，跟唱会预告下一句。',
    'Single shows the main line. Bilingual adds enabled readings and translations. Next previews the upcoming line.'
  ],
  deskAlign: [
    '决定桌面歌词在浮窗内靠左、居中或靠右排列。',
    'Align text to the left, center or right of the desktop lyrics window.'
  ],
  deskBackground: [
    '透明只显示文字。柔和或高对比会添加底衬，方便在复杂背景上阅读。',
    'Clear shows text alone. Soft and Contrast add a backdrop for readability on busy desktops.'
  ],
  deskShade: [
    '调节文字背后底衬的深浅。透明背景下不显示底衬。',
    'Set how opaque the backdrop is behind the text. Clear mode has no backdrop.'
  ],
  deskSize: [
    '仅改变桌面歌词的字号。遇到长句时会根据浮窗宽度调整。',
    'Change text size in the desktop window. Long lines adapt to its available width.'
  ],
  opacity: [
    '调低会让桌面歌词更透明，便于看清下方的窗口。',
    'Lower the opacity to see more of the windows behind desktop lyrics.'
  ],
  desktopIndependent: [
    '为桌面歌词单独配色。关闭后重新跟随当前主题。',
    'Use custom desktop lyric colors. Turn off to follow the current theme again.'
  ],
  desktopText: [
    '选择桌面歌词未唱部分的文字颜色，建议与桌面背景保持足够对比。',
    'Choose the color of upcoming text. Use a color that contrasts with the desktop.'
  ],
  desktopAccent: [
    '选择已经唱到的文字颜色，与未唱部分区分开。',
    'Choose a highlight color that distinguishes sung words from upcoming text.'
  ],
  deskSimulate: [
    '桌面歌词缺少逐字时间时，根据整句时长估算进度。',
    'Estimate word progress in desktop lyrics when only line timing is available.'
  ],
  deskCountdown: [
    '在首句开始前显示倒计时提示，方便跟唱时掌握进入时机。',
    'Show a countdown before the first line so you can start singing on cue.'
  ],
  deskTitle: [
    '显示歌词时仍在浮窗中保留曲名和歌手信息。',
    'Keep the song title and artist visible above desktop lyrics.'
  ],
  hideDeskVideo: [
    '播放视频时暂时隐藏桌面歌词，避免遮挡画面和字幕。',
    'Temporarily hide desktop lyrics during video playback to keep subtitles visible.'
  ],
  deskTop: ['让歌词浮窗保持在其他普通窗口之上。', 'Keep desktop lyrics above other regular windows.'],
  lock: [
    '让鼠标点击穿过歌词浮窗。需要移动它时，可在歌词选项中解锁。',
    'Pass clicks through the lyrics window. Unlock it from Lyric options before moving it.'
  ],
  deskReturnMotion: [
    '移回屏幕时平滑移动歌词浮窗。关闭后直接回到目标位置。',
    'Animate the lyrics window when recentering. Turn off to move it immediately.'
  ],
  recursive: [
    '导入文件夹时一并扫描下级目录。大型音乐库首次扫描可能更久。',
    'Include subfolders when importing a folder. Large collections can take longer to scan.'
  ],
  compact: [
    '缩小歌曲列表的行高，在相同窗口内显示更多曲目。',
    'Reduce row height to fit more tracks in the same window.'
  ],
  language: [
    '跟随系统时按系统语言顺序选择中文或英文，无匹配时使用英文。歌曲信息和歌词保持原文。',
    'System uses the first supported system language, with English as a fallback. Song metadata and lyrics keep their own language.'
  ],
  languageSystem: ['按系统语言顺序选择中文或英文。手动选择语言会停止跟随系统。', 'Use the first supported system language. Choosing a language manually turns off system tracking.'],
  scratchHandle: [
    '在列表右侧显示速记簿。跨页暂存当前或选中曲目，打开「稍后再听」批量整理。关闭浮签或移出歌曲都保留笔记。',
    'Collect the current track or selection across pages. Open Listen later to organize tracks together. Hiding the handle or removing tracks keeps notes.'
  ],
  scratchPosition: ['调整浮签在内容区的高度，0 靠上、100 靠下。也可以在列表边缘上下拖动浮签。', 'Move the handle from the top (0) to the bottom (100). You can also drag it along the edge of the list.'],
  playerMaterial: [
    '只在展开音频播放页时改变窗口背景，返回曲库自动恢复主窗口材质。透明窗口需重启生效。',
    'Override the background on the audio player page. Returning restores the main material. Transparent windows require a restart.'
  ],
  miniClickThrough: [
    '点击会落到迷你窗口下方。可从托盘解锁，或回到主窗口后在命令面板解锁。托盘不可用时保持可点击。',
    'Clicks pass through the mini player. Unlock it from the tray or the command palette in the main window. Requires the tray.'
  ],
  miniSkipTaskbar: ['只隐藏迷你窗口图标。托盘不可用时保留任务栏入口。', 'Hide only the mini player icon. It stays visible if the tray is unavailable.'],
  miniNext: ['指针移出后显示下一句。播放到最后一句时自动收起。', 'Show the next line when idle. It disappears at the end of the lyrics.'],
  miniCurrentRow: ['没有所选内容时回到当前句原文。', 'Fall back to the current original line if unavailable.'],
  miniCurrentExtra: ['自动跟随歌词设置，优先译文，其次音译。仅显示一组时，缺失的自动副行可显示下一句。重复文字只显示一次。', 'Auto uses enabled translations, then romaji. With one pair, the next lyric can fill an empty Auto row. Duplicate text is hidden.'],
  miniNextRow: ['下一句的主要文字。没有所选内容时回到原文。', 'Main text for the upcoming line. Falls back to the original.'],
  miniNextExtra: ['自动跟随歌词设置，优先译文，其次音译。缺失或与主行重复时收起。', 'Auto uses enabled translations, then romaji. Missing or repeated text is hidden.'],
  miniTextShade: ['为闲置时的歌词增加深色底衬，提高亮色背景下的可读性。', 'Add a dark backing behind idle lyrics for contrast on bright artwork.'],
  miniExpandCover: ['移开指针后放大封面，指针移回或按 Tab 时恢复控制区。', 'Enlarge artwork when idle. Move the pointer back or press Tab to restore controls.'],
  showSongPlays: [
    '在搜索、推荐、详情列表、曲库和播放队列显示音源提供的歌曲播放量。没有统计时留空，歌曲信息页仍可查看已有数据。',
    'Show available song plays in search, recommendations, detail lists, the library and queue. Missing values stay blank. Track details always show available counts.'
  ],
  showTabText: [
    '在侧栏图标旁显示名称。关闭可为主内容留出更多宽度。',
    'Label sidebar icons with their names. Hide labels to give the main view more space.'
  ],
  remaining: [
    '在进度条旁显示距歌曲结束的时间，再次切换可查看总时长。',
    'Show the time left in the song instead of its total duration.'
  ],
  miniCompatibility: [
    '如果只出现任务栏图标，开启后重新进入迷你模式。小窗将使用不透明背景并关闭原生裁切动画，不改变主窗口的硬件加速设置。关闭后恢复自动选择。',
    'If only the taskbar icon appears, enable this and reopen the mini player. Uses an opaque window without native clipping. Hardware acceleration elsewhere is unchanged. Turn off for automatic selection.'
  ],
  miniTop: [
    '让迷你播放器浮在其他普通窗口上方，方便随时控制播放。',
    'Keep the mini player above regular windows for quick playback access.'
  ],
  miniEdge: [
    '记录迷你播放器停靠的屏幕边缘。拖离边缘即可自由摆放。',
    'Remember the edge where the mini player docks. Drag away to position it freely.'
  ],
  miniPosition: [
    '沿停靠边缘从左到右或从上到下调整。双击滑块回到 50% 居中，也可直接拖动窗口。',
    'Adjust along the edge from left to right or top to bottom. Double-click the slider to center, or drag the player directly.'
  ],
  islandRemember: [
    '只在本机记住播放条、横卡和竖卡的位置、方向、锁定和贴靠。重新打开仍从轻音开始。',
    'Keep the strip, both card positions, orientation, lock and docking on this device. Reopening starts with LightMusic.'
  ],
  islandLock: [
    '防止误拖播放条和卡片。仍能控制播放、找回或重置音乐岛。',
    'Prevent accidental moves. Playback, recovery and reset remain available.'
  ],
  islandLyricOnly: [
    '贴靠任务栏时隐藏封面、控制按钮和频谱，只保留当前歌词文字。点击歌词仍可展开音乐卡片，展开卡片的内容不变。',
    'When docked to the taskbar, hide the cover, controls and visualizer and keep only the current lyric text. Click the lyric to expand the Music Island card. The expanded card is unchanged.'
  ],
  islandLyricAlign: [
    '只影响任务栏歌词文字模式。选择文字在音乐岛内靠左、居中或靠右显示，展开音乐卡片后恢复卡片布局。',
    'Only affects lyrics-only taskbar mode. Align the lyric text left, center or right inside the strip. The expanded Music Island card keeps its own layout.'
  ],
  islandLyricBackground: [
    '控制任务栏歌词文字模式的圆角背景和边框。关闭后只保留歌词文字，展开音乐卡片后仍使用卡片背景。',
    'Controls the rounded background and border in lyrics-only taskbar mode. Turn it off to keep only the lyric text. The expanded Music Island card keeps its background.'
  ],
  islandLyricSize: [
    '只影响任务栏歌词文字模式。调整当前歌词的字号，范围为 11 至 22 像素，展开音乐卡片后恢复卡片字号。',
    'Only affects lyrics-only taskbar mode. Adjust the current lyric size from 11 to 22 pixels. The expanded Music Island card keeps its own type scale.'
  ],
  miniWidth: [
    '加宽迷你窗口可显示更长的曲名和歌词，缩窄可减少遮挡。',
    'Widen the mini player for longer titles and lyrics or narrow it to cover less of the screen.'
  ],
  showChorus: [
    '控制音源提供和自动识别的副歌。关闭后仍显示高潮和开唱。',
    'Show reported and estimated choruses. Highlights and vocal entries remain visible when disabled.'
  ],
  autoDetectChorus: [
    '没有副歌或高潮标记时，从带时间的重复歌词中寻找副歌。结果标注为推测，线索不足时留空。',
    'When no chorus or highlight is supplied, look for repeated passages in timed lyrics. Estimates are labeled and uncertain results are omitted.'
  ],
  chorusAudio: [
    '用声音的频谱和强弱变化校验重复歌词。缺少歌词时也能寻找重复乐段。关闭后只分析同步歌词。',
    'Use spectral patterns and dynamics to check repeated lyrics or find repeats without lyrics. Disable to use timed lyrics alone.'
  ],
  preAnalyzeChorus: [
    '在后台分析当前歌曲的本地文件或已写完的播放缓存，无需等到副歌重唱。不会额外下载。关闭后或文件不可用时，只分析已播放的音频。',
    'Analyze the current local file or complete playback cache in the background, before the chorus repeats. No extra downloads. When disabled or unavailable, only audio already played is analyzed.'
  ],
  showSectionSeek: [
    '歌曲有片段标记且进度条空间充足时显示跳转菜单。隐藏按钮后，标记仍会显示，聚焦进度条后仍可按 Shift + ← / → 跳转。',
    'Show a menu when a song has markers and the seek bar has room. Hiding it keeps the markers and Shift + ← / → shortcuts on the focused seek bar.'
  ],
  showSongSections: [
    '进度条内的渐变色段表示副歌或高潮。菱形表示仅有起点的片段或开唱。悬停查看时间，聚焦进度条后按 Shift + ← / → 跳转。关闭后停止补查。',
    'Gradients on the seek bar mark choruses and highlights. Diamonds mark single cues or vocal entries. Hover for times or focus the slider and use Shift + ← / → to jump. Turn off to stop lookups.'
  ],
  showSeekButtons: [
    '在播放控件中加入快退、快进按钮，每次移动的秒数由快进步长决定。',
    'Add rewind and forward buttons. Each press uses the configured seek step.'
  ],
  showSheetButton: [
    '在播放页和迷你窗口的「更多操作」中显示曲谱入口。仅对支持曲谱的来源和歌曲生效，视频不显示。关闭不会删除已收藏的曲谱。',
    'Show Sheet music under More actions in Now Playing and the mini player for supported songs. Videos are excluded. Hiding the shortcut keeps saved scores.'
  ],
  miniLyric: [
    '在迷你窗口中显示当前演唱的歌词，随播放进度更新。歌词没有时间轴时显示首行。',
    'Follow the current lyric line in the mini player. Untimed lyrics show the first line.'
  ],
  historyEnabled: ['关闭后暂停记录新播放和报告时长。已有记录保留，恢复后从下次播放开始。','Pause new records and report time. Saved history stays available. Recording resumes with the next play.'],
  historyReports: ['关闭后仍保留新播放明细，不再累计报告时长。视频不参与报告。','Keep recording plays without adding new listening time to reports. Videos are excluded.'],
  historyPrivate: ['重启后仍生效。暂停历史、报告和长音频进度记录。队列、收藏与主动添加的书签会保留。','Persists after restart. Pauses history, reports and progress saving. Queue, favorites and manual bookmarks are kept.'],
  historyDays: ['到期自动移除明细，保留听歌报告与无日期的旧记录。按本地日期计算，含今天。','Expire details by local day including today. Reports and undated legacy records are kept.'],
  historySkip: ['主动切换或停止前，实际播放不足此秒数会标为跳过。设为 0 关闭识别。','Manually changed or stopped before this much listening time counts as skipped. Zero disables detection.'],
  historyShowSkips: ['隐藏快速跳过的项目只影响默认列表，仍可用状态筛选查看。','Hide quick skips in the default view. The status filter can still show them.'],
  historyLimit: [
    '控制去重后的最近播放数量。设为 0 暂停记录，保留现有历史与报告。',
    'Limit distinct recent tracks. Zero pauses recording and keeps existing history and reports.'
  ],
  close: [
    '选择点击主窗口关闭按钮后的行为。托盘和迷你模式会保留播放，退出会关闭应用。',
    'Choose what the close button does. Tray and mini modes keep playback available. Quit closes the app.'
  ],
  material: [
    '启用后使用系统材质替代应用背景。可在下方调节通透度，模糊和背景细节由系统决定。',
    'Replace the app background with a system material. Adjust transparency below. The system controls blur and background detail.'
  ],
  glassTint: [
    '0% 显示纯主题底色，100% 最大程度透出系统材质。主窗和播放页的原生模糊共用此设置，文字、按钮和透明播放页不受影响。',
    '0% shows a solid theme color. 100% reveals as much of the system material as possible. This also applies to native player blur. Text, controls and the transparent player are unaffected.'
  ],
  barStyle: [
    '选择常规底栏和 Folia 紧凑底栏的背景。液态玻璃的折射、高光与阴影随背景变化。滑过相邻按钮时玻璃会短暂融合，按下时伸展，松开后回弹。弹窗沿用常规样式。进度和音量滑块会放大下方轨道。减少动效会关闭指针跟随和回弹，省电时仅保留柔化和静态高光。极光渐变跟随强调色，纯色完全遮住背景。封面下的侧栏控件保持透明。',
    'Style the full and compact Folia bars. Liquid glass adapts refraction, highlights and shadows to the backdrop. Glass joins briefly as you move between neighboring buttons, stretches on press and springs back on release. Popups keep their standard appearance. Seek and volume thumbs magnify the track. Reduced motion turns off pointer tracking and bounce. Power saver uses blur and static highlights. Aurora follows the accent. Solid blocks the background. Controls under the cover stay transparent.'
  ],
  barGlass: [
    '调整播放底栏的主题底色浓度。背景复杂时可选浓郁。纯色模式下此设置保留，切回其他样式后生效。',
    'Set the player bar tint. Dense improves contrast over busy artwork. Solid ignores the tint and keeps it for other styles.'
  ],
  readable: [
    '允许背景根据画面明暗调整可读性。可在各场景中单独控制自适应。',
    'Allow readability adjustments based on the background. Each scene can control adaptation separately.'
  ],
  spectrumColor: [
    '选择频谱从主题、封面还是固定色彩方案取色，独立于歌词配色。',
    'Choose a theme, cover or dedicated palette for the spectrum independently of lyric colors.'
  ],
  tuneCharacter: [
    '选择陪听角色和场景装饰。角色会根据低频起音和歌词做动作。',
    'Choose a companion and scenery accents. The character reacts to bass onsets and lyrics.'
  ],
  tuneScene: [
    '跟随歌曲会按曲目自动选择场景。固定场景后，切歌也会保留这一选择。',
    'Automatic picks a scene for each track. Choose a specific scene to keep it across tracks.'
  ],
  tuneKeywordColors: [
    '让调谐的像素歌词为指定词语着色。关闭后隐藏词表并保留已填的词语，再次开启即可继续编辑。',
    'Highlight selected words in Tune’s pixel lyrics. Turning this off hides the list and keeps your words for the next time you enable it.'
  ],
  tuneKeywords: [
    '用逗号或顿号分隔，最多采用前 16 个不同的词，每个词不超过 24 个字符。按输入顺序循环使用五种颜色。',
    'Separate words with commas. The first 16 distinct words of up to 24 characters use five colours in order.'
  ],
  foliaProfiles: ['分别预览和调整每种歌词效果。恢复默认只影响选中的效果。','Preview and tune each lyric effect independently. Reset only affects this effect.'],
  foliaSSAA: [
    '在歌词舞台内将低于两倍的画布采样提高到两倍，改善文字和贴图边缘。若超出像素预算则保留原比例。关闭后恢复原画质。',
    'Raise lyric canvas sampling to 2× for smoother text and textures. The native ratio is kept over budget and restored when disabled.'
  ],
  foliaSmooth: [
    '对至少 64 × 64 的 2D 歌词画布使用高质量插值，保留像素画的原始边缘和小尺寸取色结果。',
    'Use high quality interpolation on 2D lyric canvases of 64 × 64 or larger. Keep pixel art and small color samples intact.'
  ],
  foliaPauseExport: [
    '导出歌词视频时，临时暂停播放页舞台的超采样。完成或取消后恢复，导出文件的分辨率不变。',
    'Suspend playback SSAA during a lyric video export. It resumes on completion or cancellation. Export resolution stays the same.'
  ],
  foliaAutoReload: [
    '关闭后，采样改动等到切换样式、重开播放页或点击重新应用采样时生效。诊断只读取当前舞台。',
    'When off, changes wait for a style switch, reopening the page or Reapply sampling. Diagnostics read the active stage.'
  ],
  foliaMSAA: [
    '请求 WebGL 平滑几何图形边缘。是否可用取决于设备。与超采样同时开启会增加显存开销，切换时只重建歌词舞台。',
    'Request smoother WebGL geometry where supported. Combining this with supersampling uses more graphics memory. Only the lyric stage reloads.'
  ],
  foliaDisplay: [
    '背景按当前样式的支持范围显示。自定义副轨最多三行。切歌随机仅从选中的动效中抽取，恢复默认后使用全部动效。',
    'Backgrounds depend on the style. Choose up to three subtitle rows. Shuffle uses the selected effects. Reset to include all effects.'
  ],
  foliaRandom: [
    '使用 Folia 时，切歌按「智能歌词样式切换」中的策略选取效果。单曲固定优先，普通歌词暂停切换。',
    'Use the style switching strategy on track changes. Pinned styles take priority. Standard lyrics suspend switching.'
  ],
  foliaAutoHide: [
    '播放时停止操作片刻，底栏、左上角歌词状态和右下角播放选项会收起。可另选保留播放和切歌键。移动指针、按键或暂停即可恢复显示。',
    'When idle during playback, hide the bar, upper-left lyric status and lower-right playback options. You can keep the transport buttons visible separately. Move the pointer, press a key or pause to restore the controls.'
  ],
  foliaAnalysis: [
    '实时分析会在本机处理 12 秒至 8 分钟的本地歌曲或允许分析的完整播放缓存，不额外下载或上传音频。智能混音优先。只读缓存会停止整曲分析，仅复用最近 4 首本地歌曲的分析结果，不启动模型。关闭此项、进入隐私模式或退出时清空。在线歌曲仅用于本次播放。',
    'Analyze eligible local files or complete playback buffers from 12 seconds to 8 minutes. No extra downloads or uploads. AutoMix takes priority. Cached only stops full-track processing and reuses up to four local results without starting models. Off, private mode and exit clear them. Online results last only for the current playback.'
  ],
  foliaBeatPulse: [
    '复用当前歌曲的智能混音拍点增强 Folia 动效，不额外分析音频。有独立的 Folia 分析结果时优先使用该结果。无拍点或减少动效时保留原效果。',
    'Reuse AutoMix beats for the current track without running extra analysis. Folia’s own analysis takes priority when available. Reduced motion and tracks without beats keep the original effect.'
  ],
  foliaColor: [
    '选择 Folia 歌词的配色。原版保留样式默认颜色，封面取色随曲目变化。',
    'Choose the Folia lyric palette. Original uses the style defaults. Cover follows each track.'
  ],
  appearanceMode: [
    '跟随主题使用主题自带明暗。自动根据主题图片亮度调整，使用封面配色时参考封面。跟随系统会响应系统外观变化，也可固定浅色或深色。',
    'Use the theme default, adjust to the brightness of the theme image or album artwork, follow your system, or choose a fixed light or dark appearance.'
  ],
  blendCover: [
    '混合主题和封面强调色，保留主题底色。从命令面板开启时会同时启用封面取色，关闭融合后恢复封面模式。',
    'Mix the theme and cover accents over the theme background. Enabling this command also enables cover colors. Turning it off restores Cover mode.'
  ],
  followOS: [
    '让应用的深浅外观随系统变化。希望固定当前外观时请关闭。',
    'Follow the system light or dark appearance. Turn off to keep your chosen look.'
  ],
  coverAccent: [
    '封面模式从当前封面提取背景色和强调色。融合模式只混合强调色，保留主题底色。没有封面时沿用主题配色。',
    'Cover uses artwork for the background and accent. Blend mixes the accents and keeps the theme background. Missing artwork falls back to theme colors.'
  ],
  proxy: [
    '填写 HTTP 或 HTTPS 代理地址后点击应用代理。播客刷新和单集下载也使用此设置，代理失败时不会自动直连。留空并应用可恢复直连。不支持用户名或密码。',
    'Apply an HTTP or HTTPS proxy for online services. Podcast refreshes and downloads also use it and will not fall back to a direct connection. Clear and apply to connect directly. Credentials are not supported.'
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
    '关闭时在线音频沿用默认上限，容量与转码音频分开计算。开启后可输入 0 到 4096 MiB。降低上限会淘汰旧缓存，0 表示不缓存在线音频。',
    'Online audio has its own budget. Turn this on to override the default limit with 0–4096 MiB. Reducing it evicts older files. Zero disables online caching.'
  ],
  cachePolicy: [
    '按上限优先清理较旧的转码文件。超限清空只在退出时超过上限才全部清空。退出清空每次退出都清空。仅手动会停止自动清理转码文件。在线音频缓存始终受容量限制。',
    'Limit trims older converted files first. If over clears all converted files at exit only when above the limit. On exit always clears them. Manual disables automatic cleanup for converted files. Online audio remains bounded.'
  ],
  blur: [
    '柔化背景图细节。增强模糊能减少文字背后的杂乱纹理。',
    'Soften image details to reduce visual clutter behind text.'
  ],
  videoBackdrop: ['静音播放本地视频，与歌曲同步。视频较短时循环。选择的文件保留在原位置，移除只会忘记本机引用。', 'Play a muted local video in sync with the song. Short clips loop. Removing the reference keeps your original file.'],
  backdropFit: ['铺满会裁切边缘，完整显示会保留原始画幅。', 'Fill crops the edges. Fit preserves the entire frame.'],
  backdropOpacity: ['调整静音视频在原有背景上的覆盖程度。调低可减轻对歌词阅读的干扰。', 'Adjust how strongly the video covers the background. Lower it to improve lyric contrast.'],
  shade: [
    '在背景上叠加遮罩。提高强度可让前景文字和控件更突出。',
    'Increase the overlay to separate text and controls from the background.'
  ],
  device: [
    '选择系统共享模式的播放设备。选择默认设备可跟随系统输出。',
    'Select a playback device in shared mode. Choose the default to follow system output.'
  ],
  nativeDevice: [
    '为 WASAPI 输出指定音频设备。独占模式下设备支持的格式会影响能否播放。',
    'Choose the WASAPI endpoint. In exclusive mode, playback depends on formats supported by the device.'
  ],
  savePosition: [
    '记录当前曲目的播放位置，便于下次从中断处继续。',
    'Remember the current track position so you can continue where you left off.'
  ],
  sort: [
    '选择字段可临时调整显示顺序。要保留这个顺序，请在「更多」中选择「保存当前排序」。',
    'Sort the view by a field. Use More → Save current order to keep this order in the playlist.'
  ],
  desc: ['反转当前排序字段的排列方向。', 'Reverse the order of the current sort field.'],
  embedLyrics: [
    '下载新歌曲时，把原文写入音频标签。有时间轴时写入逐行 LRC。可单独开启，无需另存歌词文件。若不支持写入，保留音频并在下载列表中提示。',
    'Embed the original lyrics in new audio downloads, using line-timed LRC when available. Works without a separate lyric file. Unsupported files are kept with a warning in Downloads.'
  ],
  downloadLyrics: [
    '根据「保留逐字时间轴」的设置另存同名歌词，跳过已有文件。关闭此项仍会尝试写入歌名、歌手、专辑和封面。',
    'Save lyrics beside the song using the word timing preference. Existing files are skipped. Title, artist, album and cover tagging works independently.'
  ],
  downloadCompact:['缩小下载列表的封面与行间距。','Use smaller artwork and shorter rows.'],
  downloadPreview:['添加任务前核对音质、大小估算、保存位置和同名策略。','Review quality, estimated size, destination and conflicts before queueing.'],
  downloadLimit:['所有下载任务共用限速。设为 0 取消限制，已开始的下载也会生效。','All transfers share this limit. Set it to zero to remove the limit, including for active downloads.'],
  downloadReserve:['开始传输前检查磁盘剩余空间。','Check free space before each transfer.'],
  downloadAfter:['整个队列结束时通知一次或打开音频下载目录。若未看到横幅，请检查系统通知权限和勿扰模式。','Notify once or open the music download folder when the whole queue finishes. If no banner appears, check system notification permissions and Do Not Disturb.'],
  concurrency: [
    '限制同时进行的下载任务数。网络拥堵或下载频繁失败时可降低。',
    'Limit simultaneous downloads. Reduce this if your connection is busy or downloads often fail.'
  ],
  videoVolume: [
    '单独记住视频音量，画中画也使用这个值。关闭独立音量后改用音乐音量，再次开启会恢复上次的视频音量。',
    'Remember a separate level for video and picture-in-picture. Turn this off to share the music level. Turn it back on to restore the saved video level.'
  ],
  subtitleOffset: [
    '字幕慢了就调大，快了就调小。正值让视频字幕提前，负值让字幕延后。',
    'Increase if captions lag behind. Positive values show captions earlier, negative values later.'
  ],
  subtitleSize: [
    '改变播放器绘制的字幕大小。画面中自带的固定字幕无法调整。',
    'Resize captions rendered by the player. Text embedded in the picture is unaffected.'
  ],
  videoMode: [
    '视频播完后停止、重复当前视频，或在有后续视频时继续播放。',
    'Stop at the end, repeat the current video, or continue when another video is available.'
  ],
  resumeVideo: [
    '关闭临时打开的视频时回到原曲和原位置。开启后，原来正在播放的音乐会继续播放。关闭此项则保持暂停。此项不控制视频进度记忆。',
    'Closing a temporary video returns to the previous track and position. Enable to resume music that was playing, or disable to leave it paused. This does not control video progress.'
  ],
  videoSpeed: [
    '单独设置视频播放倍速。1× 为原速，音乐播放速度不受影响。',
    'Set the playback rate for videos independently of music. 1× plays at normal speed.'
  ],
  seekStep: [
    '设置音乐快退或快进一次移动的秒数，也用于对应的快捷键。',
    'Set the number of seconds moved by each music seek command, including shortcuts.'
  ],
  videoSeek: [
    '设置视频每次快退或快进的秒数，独立于音乐步长。',
    'Set seconds per video seek independently of the music seek step.'
  ],
  videoRemaining: [
    '在视频进度条上切换剩余时间和总时长。',
    'Switch the video time display between time remaining and total duration.'
  ],
  separateVideoVolume: [
    '让视频和音乐分别记住音量，切换播放内容时互不影响。',
    'Keep independent volume levels for music and videos.'
  ],
  videoHideMs: [
    '鼠标停止操作后等待多久隐藏视频控件。1000 毫秒为 1 秒，0 表示常显。',
    'Hide video controls after this much inactivity. 1000 ms equals one second. Zero keeps them visible.'
  ],
  pipLock: [
    '拖动边缘时保持视频宽高比，切换横竖视频时自动调整。也可以在小窗顶部切换为自由缩放。',
    'Keep the video proportions when resizing or switching videos. Toggle this in the window header to resize freely.'
  ],
  pipSnap: [
    '拖动小窗到屏幕边缘或角落，松手时自动贴合，避开任务栏。拖离边缘即可解除。',
    'Release near a screen edge or corner to align with the work area, clear of the taskbar. Drag away to detach.'
  ],
  rememberPip: [
    '再次打开画中画时恢复上次的屏幕、位置和大小。关闭此项会清除记录，下次从主窗口所在屏幕的右下角打开。',
    'Reopen on the last display at the saved position and size. Turn this off to forget the layout and start at the lower right of the main window’s display.'
  ],
  skipLimit: [
    '连续播放失败达到此次数后停止自动跳过，避免在不可用的队列中反复切歌。',
    'Stop skipping after this many consecutive failures to avoid cycling through unavailable songs.'
  ],
  startup: [
    '选择打开应用时显示主窗口、迷你播放器、仅驻留托盘，或恢复上次界面。',
    'Start with the main window, mini player or tray, or restore the last view.'
  ],
  volumeMode: [
    '沿用上次会保留音量和静音状态。固定音量会在启动时解除静音并应用指定音量。选择静音会保留原音量，启动时不出声。视频独立音量不受固定值影响。',
    'Last volume restores the level and mute state. Fixed starts unmuted at the chosen level. Muted keeps the previous level but starts silently. A separate video level is unaffected by the fixed value.'
  ],
  fixedVolume: [
    '指定启动时的初始音量，播放中仍可随时调节。',
    'Set the starting volume. You can still change it during playback.'
  ],
  rememberWindow: [
    '下次打开时恢复主窗口上次的位置和尺寸。',
    'Restore the last size and position of the main window at launch.'
  ],
  rememberSort: [
    '设置列表的初始排序，之后从列表菜单更改的排序也会记住。关闭后恢复导入顺序，临时排序仅在本次使用时有效。',
    'Remember the field and direction selected here or in the list menu. Turn off to restore import order and keep later changes for this session only.'
  ],
  hotSearch: [
    '搜索框为空时显示当前音源的热搜，点击词条即可搜索。超过五行时可展开或收起。选择全部音源时合并去重，各榜单交替排列。',
    'When the search box is empty, select a trending term to search. Expand or collapse charts longer than five rows. All sources interleaves the charts and removes duplicates.'
  ],
  hotSearchColumns: [
    '默认两列，收起时最多显示 10 条，三列最多显示 15 条。点击「显示全部热搜」查看完整榜单，排名从上到下、从左到右排列。',
    'Preview up to 10 terms in two columns (default) or 15 in three. Select “Show all trends” for the full chart. Rankings run down each column from left to right.'
  ],
  commandKeys: [
    '为命令面板和各项操作设置快捷键。全局按键在应用失去焦点后仍可使用，退格键解除绑定。',
    'Assign keys to the palette and its commands. Global bindings work while the app is in the background. Backspace clears a key.'
  ],
  queueKeepOpen: [
    '在命令面板的队列中切歌后保留当前筛选和焦点。按 Esc 返回命令列表。',
    'Keep the filtered queue and keyboard focus after picking a track in the palette. Press Esc to return to commands.'
  ],
  shortcutsOn: [
    '同时控制应用内和已勾选的全局快捷键。关闭后保留绑定，仍可从主菜单打开命令面板。',
    'Enable in-app and selected global shortcuts. Turning this off keeps your bindings and the main menu entry.'
  ],
  immersiveCover: [
    '在普通播放页铺开封面，将曲目信息和播放控件叠在封面下方。窄窗口可在封面和歌词之间切换。沉浸时暂停缩放和指针倾斜暂不生效。',
    'Fill the artwork area in the standard player and overlay track details and controls. Switch between artwork and lyrics in narrow windows. Pause scaling and pointer tilt are suspended in this layout.'
  ],
  coverBounce: [
    '暂停时略微缩小封面，恢复播放时回到原尺寸。',
    'Shrink the artwork slightly on pause and restore it when playback resumes.'
  ],
  coverTilt: [
    '让播放页封面随鼠标位置轻微倾斜，移开时复位。',
    'Tilt player artwork with the pointer and return it to rest when the pointer leaves.'
  ],
  shadow: [
    '为主窗口和迷你窗口边缘添加阴影。透明的桌面歌词窗口始终不使用系统阴影。',
    'Add a shadow around the main and mini windows. The transparent desktop lyrics window always stays shadow-free.'
  ],
  corners: [
    '选择界面元素的圆角幅度，影响按钮、卡片等控件的外观。',
    'Adjust corner rounding across interface elements such as buttons and cards.'
  ],
  wheelStep: [
    '设置每次滚动鼠标滚轮移动的像素数。调小便于逐行浏览，调大便于快速翻页。',
    'Set the distance moved per wheel step in pixels. Smaller values give finer control.'
  ],
  videoFocus: [
    '播放视频时收起主界面，保留视频控制栏。点击视频顶部的专注按钮即可恢复窗口工具。',
    'Hide the main interface during video playback. Use Focus in the video toolbar to restore it.'
  ],
  videoOnly: [
    '隐藏视频顶部的封面和歌曲资料，减少对画面的遮挡。',
    'Hide cover art and track details at the top of videos to leave more of the picture visible.'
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
  ],
  scene: [
    '先选要编辑的界面。未单独设置的场景沿用主界面背景。',
    'Select the view to edit. Scenes without overrides inherit the main background.'
  ],
  recipes: [
    '将一组背景参数应用到当前场景。可以继续微调，并在下方保存为个人预设。',
    'Apply a group of background settings to this scene. Fine-tune it and save your own preset below.'
  ],
  source: [
    '决定背景使用的图像或颜色。选择封面时，背景会随播放歌曲变化。',
    'Choose the image or color for the backdrop. Cover art follows the current track.'
  ],
  color: ['指定纯色背景的底色。', 'Choose the base color for a solid background.'],
  texture: [
    '选择如何处理背景素材。原图保留细节，取色与渐变强调色彩。',
    'Choose how the source is rendered. Original preserves detail, while sampled colors and gradients emphasize the palette.'
  ],
  motion: [
    '选择动态背景的运动方式。静态场景和减少动画模式会限制运动。',
    'Choose how the background moves. Static scenes and reduced motion limit animation.'
  ],
  adaptive: [
    '根据画面亮度调整文字与背景的对比度，需要同时启用全局可读性选项。',
    'Adapt contrast to the scene brightness. The global readability setting must also be on.'
  ],
  saturation: [
    '100 保留原色，调低趋近灰度，调高让色彩更鲜艳。',
    '100 keeps the original colors. Lower values approach grayscale, higher values intensify colors.'
  ],
  hue: [
    '沿色环旋转背景颜色。0 和 360 度均保留原来的色相。',
    'Rotate background colors around the color wheel. Both 0 and 360 degrees keep the original hue.'
  ],
  brightness: [
    '100 为原始亮度。调低让背景更暗，调高让暗部更明亮。',
    '100 keeps the original brightness. Lower it to darken the image or raise it to brighten shadows.'
  ],
  contrast: [
    '增加明暗差异可突出层次，降低差异能让背景更柔和。',
    'Increase the difference between light and dark areas or reduce it for a softer image.'
  ],
  temperature: [
    '改变背景的冷暖倾向。以 0 为中性，便于和当前主题配色协调。',
    'Shift the image toward cooler or warmer tones to match the theme. Zero is neutral.'
  ],
  vignette: [
    '压暗画面边缘，将视线引向中央。0 关闭暗角。',
    'Darken the edges to draw attention to the center. Zero removes the vignette.'
  ],
  grain: [
    '叠加细微颗粒，缓解大面积渐变过于平滑的观感。0 关闭颗粒。',
    'Add fine grain to smooth gradients. Set to zero for a clean image.'
  ],
  zoom: [
    '放大背景以突出主体，画面边缘会相应裁切。',
    'Magnify the background to emphasize its subject, cropping more from the edges.'
  ],
  motionSpeed: [
    '改变背景动画的快慢，100 为常速。仅影响背景运动。',
    'Set background animation speed. 100 is normal. Playback speed stays the same.'
  ],
  strength: [
    '改变背景运动的幅度。调低能减轻阅读歌词时的视觉干扰。',
    'Set how far background elements move. Lower it for less distraction behind lyrics.'
  ],
  motionFade: [
    '设置切换背景时的过渡时长。单位为毫秒，0 表示立即切换。',
    'Set the transition between backgrounds in milliseconds. Zero switches immediately.'
  ],
  fps: [
    '限制动态背景的刷新率。降低可减少资源占用，频谱帧率单独设置。',
    'Limit background frames per second to reduce load. The spectrum has its own limit.'
  ],
  destination: [
    '歌曲和歌词保存到此目录。点击路径可打开当前文件夹。',
    'Store songs and lyrics here. Select the path to open the current folder.'
  ],
  videoDestination: [
    '为 MV 单独选择目录，或跟随音频目录一起变更。',
    'Use a separate folder for music videos or follow the audio download location.'
  ],
  lxSource: [
    '从文件或原始脚本链接导入 LX 音源。脚本会请求第三方服务，请只使用可信来源。',
    'Import an LX provider from a file or a direct script link. Scripts contact external services, so use trusted sources only.'
  ],
  themeMode: [
    '指定主题适用的深浅外观，影响默认控件与文字的明暗。',
    "Set the light or dark appearance used for the theme's default controls and text."
  ],
  themeImage: [
    '保留原主题的背景图片。关闭后使用编辑后的底色。',
    'Keep the original background image or turn it off to use the edited base color.'
  ],
  background: [
    '选择主题底色，影响窗口背景和缺少背景图片时的显示。',
    'Choose the base color shown behind the window and when no image is available.'
  ],
  textPrimary: [
    '为主要文字选择与底色反差清晰的颜色。',
    'Choose a primary text color with strong contrast against the background.'
  ],
  accent: [
    '设置选中状态、按钮和进度等控件的强调颜色。',
    'Choose the accent for selections, buttons and progress indicators.'
  ],
  lyricHighlight: [
    '设置播放页当前演唱行的高亮颜色。部分歌词样式会使用自己的配色。',
    'Set the active lyric color. Some lyric styles use their own palette.'
  ],
  themeSpectrum: [
    '当频谱配色选择主题时，使用这里指定的颜色。',
    'Use this color when the spectrum palette is set to Theme.'
  ],
  themeContrast: [
    '比值越高，文字越容易与底色区分。AAA 要求正文至少达到 7:1，强调色至少达到 4.5:1。AA 的要求分别为 4.5:1 和 3:1。背景图片和动效可能改变实际对比度。',
    'Higher ratios make text easier to distinguish from the base color. AAA requires at least 7:1 for text and 4.5:1 for accents. AA requires 4.5:1 and 3:1 respectively. Background images and motion can change the contrast you see.'
  ]
}
