import type { Prefs } from '../../../../shared/model'
import { playbackHelp } from '../player/playbackHelp'

export type SettingKey =
  | keyof Prefs
  | keyof typeof playbackHelp
  | 'cacheLocation'
  | 'readingMode'
  | 'effectPreset'
  | 'eqPreset'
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
  | 'legacyFolder'
  | 'legacy'
  | 'backup'
  | 'restore'
  | 'revertSettings'
  | 'resetShortcuts'
  | 'resetSpectrum'
  | 'resetEffects'
  | 'cacheUsage'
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

// Keep help complete when new preferences are added. Each entry is [Chinese, English].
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
    '恢复原速，重置均衡器、场景和设备调音，停用个人耳纹。已保存的耳纹和音效预设会保留。',
    'Restore normal speed, reset EQ, scenes and device tuning, and disable personal tuning. Saved curves and presets are kept.'
  ],
  cacheUsage: [
    '总量包含转码文件、图片、在线音频和其他缓存。转码和在线音频分别按设置限制容量，清理后图片仍会占用空间。',
    'The total includes converted audio, images, online audio and other cache files. The size limit applies separately to converted and online audio. Images remain after cleanup.'
  ],
  decoderCheck: [
    '检查当前 Chromium 对常见音频和视频格式的支持。MSE 表示可用于分段媒体。检测不读取本地文件，具体文件能否播放还取决于编码参数。',
    'Check formats reported by Chromium. MSE indicates Media Source Extensions support. No local files are opened. Actual playback also depends on the encoding profile.'
  ],
  engineLog: [
    '仅保留本次运行最近 30 条播放事件。展开「诊断详情」后可选中文字，用快捷键复制。报告包括引擎版本、输出路径、音效状态、已检测的格式和事件时间，不含曲名、文件路径和网址。',
    'Keep the latest 30 playback events in memory. Open Diagnostic details to select text and copy it with the keyboard. The report includes engine versions, routing, effects, checked formats and event times. Song titles, file paths and URLs are excluded.'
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
  autoCheckUpdates: [
    'Windows x64 便携版启动后向 GitHub 查询已签名的更新清单。有新版才提示，关闭后仍可在「关于」手动检查。',
    'The Windows x64 portable build checks the signed GitHub feed after startup. You can always check manually in About.'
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
    '默认开启。网易云、酷狗、QQ 音乐和酷我可将曲目 ID 或哈希值及音质发送给第三方。原有解析和平台取链失败时，播放、换源及允许下载的曲目可尝试 musicdl 备用接口。关闭后仅停用第三方解析，平台自身接口仍可用。',
    'Enabled by default. NetEase, KuGou, QQ Music and Kuwo may share a track ID or hash and quality with third-party resolvers. Backup APIs from musicdl can recover playback, source switches and permitted downloads. Provider APIs remain available when disabled.'
  ],
  autoSwitch: [
    '先按歌名、歌手、版本、专辑和时长匹配。匹配度相同时优先选择实际音质符合偏好的音源。全部失败后再尝试别名。节目音源明确拒绝播放或仅提供受保护音轨时，直接提示原站收听。',
    'Match title, artists, version, album and duration. Ties favour streams that deliver your preferred quality. Try alternate titles if all matches fail. Protected or unavailable episodes offer a link to the original site.'
  ],
  autoUpgrade: [
    '默认开启。实际音质低于偏好时，核对歌名、歌手、专辑和时长。确认是同一录音且新音源达到偏好后，从当前进度切换。手动选择的音源和电台节目保持不变。',
    'On by default. When quality falls short, check the title, artists, album and duration. Switch at the current position once the same recording meets your preference. Manual selections and radio episodes stay on their current source.'
  ],
  downloadSwitch: [
    '单曲和批量下载都生效，无需先播放。原源没有可下载版本或未达到下载偏好时，查找其他来源允许下载的同版录音。若原文件可用，只替换为实测档位更高的版本。地址失效或传输失败时也会尝试换源。取消或磁盘错误时停止。',
    'Works for individual and batch downloads without prior playback. If a download is unavailable or below your target, check other sources for the same recording. Replace a usable file only with a verified quality improvement. Also try another source on transfer failure. Stop on cancellation or disk errors.'
  ],
  followSystemMotion: ["系统要求减少动态效果时，暂停各区域的装饰动画。原有开关保留，系统恢复后继续使用。","Respect the system’s reduced motion preference without overwriting individual choices."],
  staticLyrics: ["歌词仍随歌曲逐行切换。简化逐字上浮、弹簧滚动及 Folia 场景，播放速度不变。","Keep lyrics in sync while simplifying word motion, scrolling and Folia scenes."],
  stillHome: ["曲库、搜索和推荐保留背景图，停止流动、视差和音乐律动。播放页仍可使用动态背景。","Freeze library, search and discovery backgrounds independently of Now Playing."],
  reduceBackground: ["停止各场景的背景运动和换图淡入。保留已选图片、颜色和纹理。","Freeze motion and artwork fades across scenes. Images, colors and textures are kept."],
  reduceOverlays: ["立即打开和收起播放页、菜单和对话框，取消缩放与进出场过渡。","Skip entrance, resizing and exit animations for Now Playing, menus and dialogs."],
  reduceCollections: ["关闭详情封面的移动过渡及封面浏览器跟随动画，跳转目标不变。减少列表动画也会关闭这些过渡。","Skip artwork transitions and cover browser movement. Reduce list motion also disables them."],
  reduceFeedback: ["按钮、选项卡和底栏直接切换状态。仍会显示悬停、选中和键盘焦点。","Switch buttons, tabs and the player bar immediately. Hover, selection and focus remain visible."],
  reduceSettingsScroll: ["切换设置分区或搜索定位时直接跳到目标，不平滑滚动或闪烁提示。","Jump to a setting immediately without smooth scrolling or a highlight pulse."],
  visualizerFps: ["限制 Folia 舞台每秒请求的画面数。实际帧率还取决于屏幕和样式。节能模式最多 30 FPS，背景与频谱另行设置。","Limit Folia frames. Display refresh and style also matter. Power saving caps at 30 FPS. Backgrounds and spectrum have separate limits."],
  lyricRenderScale: ["调整支持该选项的 Folia 画布像素密度，不改变字号。2× 的目标像素数约为 1× 的四倍。样式的单独设置优先。","Set pixel density, not font size, on compatible Folia canvases. 2× targets four times as many pixels. Per-style overrides take priority."],
  lyricAntialias: ["自动沿用各样式默认值。开启可平滑部分 WebGL 图形边缘，可能增加显存占用。单个样式的覆盖优先。","Auto uses each style’s default. Smoothing WebGL edges can use more graphics memory. Style overrides take priority."],
  glowQuantize: ["限制发光半径的变化，减轻部分系统长时间播放时的字形缓存压力。自动仅在 Linux 开启，边缘可能略有变化。","Limit changes to glow radii to reduce glyph cache pressure during long sessions. Auto enables this on Linux. Glow edges can change slightly."],
  backgroundThrottling: ["允许系统在主窗口隐藏或最小化时降低页面计时器和绘制频率。若后台播放或歌词更新不稳定，请关闭。","Allow timers and rendering to slow down while the main window is hidden or minimized. Turn off if background playback or lyrics are interrupted."],
  gpuPreference: ["选择下次启动时向 Windows 请求的图形处理器。请从托盘退出后重开。系统指定的显卡和启动参数可能优先。","Request a GPU on the next Windows launch. Quit from the tray and reopen. System graphics settings or launch flags can take priority."],
  reduceListMotion: [
    '跳过列表行和详情封面的过渡，保留歌词、背景及其他界面的动画。全局「减少动画」仍优先。',
    'Skip row and detail cover transitions without changing lyrics or backgrounds. Global Reduce motion takes priority.'
  ],
  reduce: [
    '减少界面过渡和动态背景的运动。需要更安静的画面时可以开启。',
    'Limit transitions and background motion for a steadier interface.'
  ],
  simulateLyrics: [
    '开启逐字高亮后，缺少逐字时间轴的歌词会按每行时长估算进度。已有逐字时间轴的歌词仍使用原始时间。',
    'With word highlighting on, line timing is used to estimate progress only when word timing is missing.'
  ],
  offset: [
    '歌词慢了就调大，快了就调小。正值让歌词提前显示，负值让歌词延后显示。',
    'Increase the value if lyrics lag behind the music. Positive values show lyrics earlier, negative values later.'
  ],
  follow: [
    '手动滚动歌词后，等待这段时间再回到当前行。设为 0 时，需手动恢复跟随。',
    'After scrolling, wait this long before returning to the current line. Set to 0 to resume manually.'
  ],
  miniHide: [
    '将迷你窗口拖到屏幕边缘，移开指针后窗口会收起。把指针移回边缘即可展开。',
    'Dock the mini player at the screen edge. It collapses when you move away and opens when you return.'
  ],
  doubleClick: [
    '跟随来源列表时，从当前列表开始播放，下载管理中只播放双击的曲目。插入下一首或追加到队尾会保留队列中的其他歌曲。',
    'Follow source plays the current list, or just the selected download. Insert and append keep other tracks in the queue.'
  ],
  transition: [
    '无缝播放提前解码下一首，交叉淡化会在曲尾混合两首歌。支持系统共享、WASAPI 共享与独占、可预读的点播音频分段流。视频、直播或预备失败时采用普通切歌。',
    'Gapless prepares the next track. Crossfade mixes it with the ending track. Works with Shared, both WASAPI modes and on-demand HLS audio. Video, live streams and unavailable tracks use normal transitions.'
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
    '无缝播放或交叉淡化时，提前为下一首网络歌曲建立连接。弱网可适当调大，过早准备可能增加流量。至少为淡化留出额外 5 秒。',
    'Start loading the next online track before a gapless transition or fade. Earlier loading costs data but helps slow links. Allows at least five extra seconds beyond the fade.'
  ],
  rememberLongMedia: [
    '为至少十分钟的媒体记忆上次播放位置，播放至末尾会清除。',
    'Resume media of ten minutes or longer unless finished.'
  ],
  privateControls: [
    '不向系统媒体面板提供曲名、专辑与歌手。',
    'Omit title, album and artist from system controls.'
  ],
  highContrastCaptions: [
    '给视频字幕加上不透明黑色底衬。',
    'Use a solid black background for video captions.'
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
  diskCache: [
    '在本次运行期间将完整的直连音频缓存到磁盘，用于重播和定位。每首最多 128 MiB，总量由缓存上限控制。关闭开关、清理缓存或退出会清除这些临时文件。视频和分段流不缓存。',
    'Cache complete direct audio streams during this session, up to 128 MiB each, within the configured cache limit. Disable, clear cache or quit to remove them. Excludes video and HLS.'
  ],
  preload: [
    '普通模式下提前读取下一首本地歌曲的元数据。无缝和交叉淡化模式会自动预备下一首。',
    'Read the next local track’s metadata in normal mode. Gapless and crossfade prepare the next song automatically.'
  ],
  autoResume: [
    '启动时自动播放上次的歌曲。开启「记住播放进度」可从上次停下的位置继续，否则从头播放。',
    'Play the last track on launch. Enable Remember position to continue where you stopped, or leave it off to start from the beginning.'
  ],
  skipFailed: [
    '加载失败后等待 2 秒再切歌，连续跳过达到上限时停止。单曲循环、播完暂停或队列只有一首歌时不会跳过。',
    'Wait two seconds after a failure and stop at the skip limit. Repeat one, pause after track and single-track queues never skip.'
  ],
  connectionRetries: [
    '网络连接失败后最多重试的次数。设为 0 可关闭自动重试。',
    'Maximum retries after a connection failure. Set to 0 to disable automatic retries.'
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
    '自动协商会选择设备支持的格式。提高输出位深无法恢复音源中缺失的细节。',
    'Negotiation selects a supported device format. Higher output bit depth cannot recover detail missing from the recording.'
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
    '音源单独提供翻译或罗马音时，分别保存同名的 .trans 和 .roma 文件。内嵌的副轨保留在原文件内。',
    'Save separate translation and romanization tracks with .trans and .roma suffixes. Embedded tracks stay in their original file.'
  ],
  lyricLrcCopy: [
    '主文件按音源原格式保存。另存一份只带行时间的 LRC，供其他播放器读取。已有同名文件时跳过。',
    'Keep the provider format and also write a line-timed LRC for other players. Existing files are left intact.'
  ],
  defaultSource: [
    '选择歌曲搜索的起始音源。喜马拉雅和猫耳会直接进入节目搜索。开启音源记忆后，优先使用上次的选择。',
    'Choose the starting source for songs. Ximalaya and MissEvan open Shows. Remembered sources take priority.'
  ],
  rememberLibraryPage: [
    '恢复上次的歌单、收藏分类或在线栏目。在线栏目会重新请求内容，不保存搜索框中的文本。',
    'Reopen the last playlist, favorites tab or online section. Online pages reload without saving the search box text.'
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
    '31 Hz 至 16 kHz 的十段增益。单独调节任一频段会保留其余设置。',
    'Ten gains from 31 Hz to 16 kHz. Editing one leaves the remaining bands intact.'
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
    '自然提升整体低频，醇低音+结合基频和泛音，低音炮聚焦目标频率下方。鼓点强调中心频率，谐波适合小扬声器。',
    'Natural lifts the bass shelf. Pure Bass+ blends fundamentals and overtones. Sub focuses below the selected frequency. Punch emphasizes the center. Harmonic suits small speakers.'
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
    '从中高频合成新的泛音，为偏暗的有损录音补充亮度。不能还原丢失的原始信号。若镲片刺耳，请降低强度。',
    'Synthesizes overtones from the upper mids to brighten dull recordings. Lost content cannot be recovered. Reduce it if cymbals sound harsh.'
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
    '关闭时旁路均衡器、混响等处理，保留参数。可来回切换对比试听。',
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
    '读取文件中的 ReplayGain 标签，减小不同曲目的响度差异。没有标签时保持原音量。',
    'Use ReplayGain tags to even out loudness across songs. Untagged tracks keep their original level.'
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
    '用一组系数对相邻采样加权，改变频率响应。启用前建议调低音量再试听。',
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
    '音频引擎每秒处理的样本数，重启生效。提高采样率会增加负载，无法补回音源缺失的细节。',
    'Set the processing rate after restart. Higher rates use more resources and cannot recover detail missing from the source.'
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
    '从「更多操作」停止播放时，声音在约 0.2 秒内淡出。停止会卸载当前歌曲并保留队列，暂停仍保留当前位置。',
    'Fade out for about 0.2 seconds when you choose Stop in More actions. Stopping unloads the song and keeps the queue. Pausing retains your position.'
  ],
  smoothPause: [
    '在系统共享输出下，音乐暂停和恢复时短暂淡出、淡入，减少突兀的音量变化。',
    'Briefly fade music out and in when pausing and resuming on the system shared output.'
  ],
  keepEffects: [
    '关闭后，切换歌曲会重置均衡器和音效参数。保留响度增益、输出设置、淡化时长与已保存的预设。',
    'Turn off to reset EQ and effect parameters when changing songs. Gain normalization, output, fades and saved presets are kept.'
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
    '短暂保留每个频带达到的峰值，便于观察鼓点等瞬间变化。',
    'Hold recent peaks briefly so short transients such as drum hits are easier to see.'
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
    '将频谱刷新上限降至 12 帧每秒，适合使用电池时开启。',
    'Limit the spectrum to 12 frames per second to save battery power.'
  ],
  volume: [
    '调整音乐的播放音量。使用独立音量时，视频有自己的音量设置。',
    'Adjust music loudness. Videos can use a separate volume level.'
  ],
  playQuality: [
    '在线播放时优先请求此档位。实际音质取决于歌曲、音源和可用权限。',
    'Request this quality first for online playback. Availability varies with the track, provider and access rights.'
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
    '播放 MV 时在可用画质中优先选择不超过此分辨率的版本。网络较慢时可调低。',
    'Prefer available videos at or below this resolution. Lower the limit on slower connections.'
  ],
  mvDownloadQuality: [
    '限制下载 MV 时优先选择的分辨率，单独设置，不影响在线播放。',
    'Choose a resolution ceiling for downloaded music videos independently of streaming.'
  ],
  mute: [
    '暂时关闭声音，解除静音后继续使用原有音量。',
    'Silence playback temporarily while retaining the volume level.'
  ],
  mode: ['控制当前歌曲结束后如何从播放队列选择下一首。', 'Choose how the queue advances when a song ends.'],
  theme: [
    '单击主题立即切换并保存，双击还会关闭窗口。选择「复制并编辑」可自定义配色。已归档的主题只能预览，恢复后即可使用。',
    'Click a theme to apply and save it. Double-click to also close this window. Edit a copy to customize the colors. Restore archived themes to use them after previewing.'
  ],
  style: [
    '切换播放页歌词的布局和动画。部分样式使用自己的排版规则。',
    'Choose a layout and animation for lyrics on the player page. Some styles use their own typography.'
  ],
  translation: [
    '有译文时在主歌词下方显示，可与罗马音同时开启。关闭只隐藏译文。',
    'Show a translation below the main lyrics when available. You can show romanization at the same time.'
  ],
  onlineLyrics: [
    '先读取同名歌词和歌曲内嵌歌词。都不可用时，用歌名和歌手在线搜索，核对版本和时长，仅在播放时显示结果。关闭后本地歌曲不再联网查词。',
    'Try matching files and embedded lyrics first. If none work, search by title and artist and check the version and duration. Matches are temporary. Turn off to keep lyric lookup offline for local tracks.'
  ],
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
    '切换应用菜单和提示的语言，保留歌曲信息和歌词的原始语言。',
    'Change the language of menus and prompts. Song metadata and lyrics keep their own language.'
  ],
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
  miniTop: [
    '让迷你播放器浮在其他普通窗口上方，方便随时控制播放。',
    'Keep the mini player above regular windows for quick playback access.'
  ],
  miniEdge: [
    '记录迷你播放器停靠的屏幕边缘。拖离边缘即可自由摆放。',
    'Remember the edge where the mini player docks. Drag away to position it freely.'
  ],
  miniPosition: [
    '记录迷你播放器沿屏幕边缘停靠的位置。',
    "Remember the mini player's position along the screen edge."
  ],
  miniWidth: [
    '加宽迷你窗口可显示更长的曲名和歌词，缩窄可减少遮挡。',
    'Widen the mini player for longer titles and lyrics or narrow it to cover less of the screen.'
  ],
  showSeekButtons: [
    '在播放控件中加入快退、快进按钮，每次移动的秒数由快进步长决定。',
    'Add rewind and forward buttons. Each press uses the configured seek step.'
  ],
  showSheetButton: [
    '在播放页的三点菜单内显示曲谱。仅支持提供曲谱的音乐来源。',
    'Show sheet music under More actions when the current source supports it.'
  ],
  miniLyric: [
    '在迷你窗口中显示当前演唱的歌词，随播放进度更新。',
    'Follow the current lyric line in the mini player as the track plays.'
  ],
  historyLimit: [
    '上限控制最近播放列表的长度。听歌报告独立保留在本机。设为 0 会清空并停用播放历史和所有听歌报告。',
    'This limits the recent list. Listening totals stay on this device. Zero clears and disables both history and all listening reports.'
  ],
  close: [
    '选择点击主窗口关闭按钮后的行为。托盘和迷你模式会保留播放，退出会关闭应用。',
    'Choose what the close button does. Tray and mini modes keep playback available. Quit closes the app.'
  ],
  material: [
    '使用系统提供的窗口背景效果。启用后会取代应用内背景，实际效果取决于系统支持。',
    'Use a system window backdrop in place of the app background. Availability depends on the system.'
  ],
  glassTint: [
    '调整叠在系统材质上的主题底色。调高会减少透出的背景细节。',
    'Adjust the theme tint over the system backdrop. A stronger tint shows less of the background.'
  ],
  barGlass: [
    '改变工具栏底色的浓度。背景复杂时可选浓郁，让按钮更清晰。',
    'Set the density of toolbar backgrounds. Dense helps controls stand out over busy images.'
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
    '让调谐的像素歌词为指定词语着色。关闭后所有文字沿用场景的基础墨色。',
    'Highlight selected words in Tune’s pixel lyrics. Turn off to use the base ink colour throughout.'
  ],
  tuneKeywords: [
    '用逗号或顿号分隔，最多采用前 16 个不同的词，每个词不超过 24 个字符。按输入顺序循环使用五种颜色。',
    'Separate words with commas. The first 16 distinct words of up to 24 characters use five colours in order.'
  ],
  foliaProfiles: ['分别预览和调整每种歌词效果。恢复默认只影响选中的效果。','Preview and tune each lyric effect independently. Reset only affects this effect.'],
  foliaColor: [
    '选择 Folia 歌词的配色。原版保留样式默认颜色，封面取色随曲目变化。',
    'Choose the Folia lyric palette. Original uses the style defaults. Cover follows each track.'
  ],
  appearanceMode: [
    '跟随主题使用主题自带明暗。自动根据主题图片亮度调整，使用封面配色时参考封面。跟随系统会响应系统外观变化，也可固定浅色或深色。',
    'Use the theme default, adjust to the brightness of the theme image or album artwork, follow your system, or choose a fixed light or dark appearance.'
  ],
  blendCover: [
    '混合主题和封面强调色，保留主题底色。',
    'Mix theme and cover accents while preserving the theme background.'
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
    '填写 HTTP 或 HTTPS 代理地址后点击应用。留空可恢复直连，不保存用户名或密码。',
    'Apply an HTTP or HTTPS proxy for online services. Clear to connect directly. Credentials are not stored.'
  ],
  cacheLocation: [
    '重启后在所选文件夹的 LightMusic Media Cache 子目录保存转码、在线音频和图片缓存。旧文件不会移动或删除。目录不可用时回到默认位置。',
    'After restart, store converted audio, streams and artwork in a LightMusic Media Cache subfolder. Old files stay in place. If unavailable, the default folder is used.'
  ],
  cacheLimit: [
    '可输入 0 到 4096 MiB，失焦或回车后应用。转码和在线音频分别使用此上限，0 表示不保留可清理的缓存。仅手动模式下，只有在线音频会按容量淘汰旧文件。图片不计入这两项。',
    'Enter 0–4096 MiB and press Enter or leave the field. Each audio cache uses this limit. Zero retains no eligible files. In manual mode it applies only to online audio. Artwork is excluded.'
  ],
  cachePolicy: [
    '按上限优先清理较旧的转码文件。超限清空只在退出时超过上限才全部清空。退出清空每次退出都清空。仅手动会停止自动清理转码文件。在线音频缓存始终受容量限制。',
    'Limit trims older converted files first. If over clears all converted files at exit only when above the limit. On exit always clears them. Manual disables automatic cleanup for converted files. Online audio remains bounded.'
  ],
  blur: [
    '柔化背景图细节。增强模糊能减少文字背后的杂乱纹理。',
    'Soften image details to reduce visual clutter behind text.'
  ],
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
  downloadLyrics: [
    '根据「保留逐字时间轴」的设置另存同名歌词，跳过已有文件。关闭此项仍会尝试写入歌名、歌手、专辑和封面。',
    'Save lyrics beside the song using the word timing preference. Existing files are skipped. Title, artist, album and cover tagging works independently.'
  ],
  concurrency: [
    '限制同时进行的下载任务数。网络拥堵或下载频繁失败时可降低。',
    'Limit simultaneous downloads. Reduce this if your connection is busy or downloads often fail.'
  ],
  videoVolume: [
    '启用视频独立音量后，单独记住观看视频时的音量。',
    'Remember a separate playback level when independent video volume is enabled.'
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
    '退出视频播放页后恢复观看前的音乐，方便临时查看 MV。',
    'Return to your previous music when you close a video.'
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
  skipLimit: [
    '连续播放失败达到此次数后停止自动跳过，避免在不可用的队列中反复切歌。',
    'Stop skipping after this many consecutive failures to avoid cycling through unavailable songs.'
  ],
  startup: [
    '选择打开应用时显示主窗口、迷你播放器、仅驻留托盘，或恢复上次界面。',
    'Start with the main window, mini player or tray, or restore the last view.'
  ],
  volumeMode: [
    '选择启动时沿用上次音量、使用指定音量或静音。',
    'Start with the previous volume, a fixed level or muted audio.'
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
    '在搜索面板展示热门搜索词，点击可快速发起搜索。',
    'Show trending terms in the search panel for quick searches.'
  ],
  shortcutsOn: [
    '启用应用窗口内的键盘操作。点选下方按键框可录入新组合，避免重复。',
    'Enable shortcuts while the app has focus. Select a key field to record a unique combination.'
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
    '为主窗口边缘增加阴影，使窗口与桌面背景更容易区分。',
    'Add a shadow around the main window to separate it from the desktop.'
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
  keyFull: ['观看视频时进入全屏，再按一次退出。', 'Enter or leave fullscreen while watching a video.'],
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
  ]
}
