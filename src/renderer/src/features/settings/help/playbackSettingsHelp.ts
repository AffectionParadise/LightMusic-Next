import type { HelpSection } from './keys'

export const playbackSettingsHelp = {
  trackTools: [
    '工具跟随当前播放的曲目。查找 MV 会列出相关视频，曲谱入口只在支持的音源和曲目上显示。',
    'These tools follow the current track. Find music videos lists related videos. Sheet music appears for supported tracks and sources.'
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
  bufferMiB: [
    '在线直连音频与视频的预读队列目标上限。容量越大可吸收的网络波动越多，也会占用更多内存。新连接生效。',
    'Read-ahead budget for each direct media stream. Larger queues use more memory. Applies to new connections.'
  ],
  preloadSeconds: [
    '为下一首网络歌曲提前建立连接。通常为衔接多留 5 秒。智能混音或单曲循环换源后需要补做分析时，至少提前 80 秒，并为衔接多留 8 秒。按实际播放进度触发。当前歌曲缓冲不足或音频输出被占用时可能推迟。',
    'Load the next online track early. Normally allow 5 seconds beyond the transition. AutoMix and repeat transitions that need new analysis after a source switch allow at least 80 seconds or the transition plus 8 seconds, whichever is longer. Timing follows playback progress. Low buffer levels or a busy audio device may delay loading.'
  ],
  rememberLongMedia: [
    '按曲目记住达到时长门槛的节目，与启动时的播放进度分开。开头 3 秒内、最后 5 秒和隐私播放不续播。关闭后不再更新进度，已有位置仍保留。',
    'Keep individual positions for qualifying tracks separately from startup resume, except in private playback, before 3 seconds or in the final 5 seconds. Turning this off stops position updates and keeps existing bookmarks.'
  ],
  privateControls: [
    '隐藏系统媒体卡片中的曲目信息、进度与封面。仍可播放、暂停和切歌。不会关闭 OBS、Discord 或搜索记录。',
    'Hide system metadata, position and artwork without changing OBS, Discord or search history. Play, pause and track controls remain available.'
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
    '按码率估算预读时长，和容量限制取较小值。设为 0 时，点播 HLS 根据网速自动调整，其他媒体按容量控制。分段媒体按整段加载。设置值超过首段时，起播最多额外等待 2.5 秒准备下一段。浏览器还会单独缓冲。',
    'Target read-ahead based on bitrate, limited by the byte budget. At zero, on-demand HLS adapts to network speed and other media use the byte budget alone. HLS uses whole segments. A target longer than the first segment allows up to 2.5 s of extra startup buffering. Browser buffering is separate.'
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
    '加载失败后按所选间隔等待再切歌，连续跳过达到上限时停止。单曲循环、播完暂停或队列只有一首歌时不会跳过。',
    'Wait the selected time after a failure and stop at the skip limit. Repeat one, pause after track and single-track queues never skip.'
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
    'WASAPI 输出需要转换采样率时使用。数值越高，转换质量越高，处理器负载也越大。切换到系统共享后保留设置。',
    'Applies when WASAPI needs to resample. Higher values improve quality and use more CPU. System shared output keeps this setting for later.'
  ],
  lowLatency: [
    '请求 WASAPI 缩短音频缓冲以加快响应。实际延迟取决于设备，出现断音时可关闭此项。',
    'Ask WASAPI for a shorter buffer. Actual latency depends on the device. Turn this off if you hear dropouts.'
  ],
  depth: [
    '设备不支持所选位深时会尝试兼容格式。播放时可在音频输出栏查看实际格式，24 位音频也可能使用 32 位容器。',
    'Unsupported bit depths may fall back to a compatible format. Check the active format under Audio output during playback. A 32-bit container can hold 24-bit samples.'
  ],
  minimum: [
    '扫描时跳过短于此时长的音频。设为 0 可保留短音频和无法读取时长的文件。',
    'Skip shorter files during scanning. Set to 0 to include short files and files with unknown duration.'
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
  volume: [
    '调整轻音的播放音量，调节时会解除静音。开启视频独立音量后，这里只控制音乐。重启时按「常规」中的启动音量设置恢复。',
    'Adjusting the level unmutes playback. With separate video volume enabled, this controls music only. Startup volume in General determines the level on restart.'
  ],
  playQuality: [
    '优先播放所选音质。高解析、全景声或母带不可用时，选择候选中可播放的最高音质。选择低于无损的档位会关闭「播放时优先无损」。下载音质单独设置。',
    'Try your preferred quality first. If Hi-Res, Atmosphere or Master is unavailable, use the highest playable quality found. Choosing a lower tier than lossless turns off Prefer lossless. Download quality is set separately.'
  ],
  preferLossless: [
    '当播放偏好低于无损时，优先请求无损。已经选择更高档位时保留原偏好。',
    'Request lossless when the playback preference is lower. Higher preferences remain unchanged.'
  ],
  mvQuality: [
    '优先播放不超过此上限的可用版本。B 站同组 DASH 档位可连续切换。实际尺寸可在「播放统计与循环」查看。',
    'Prefer available videos at or below this limit. Bilibili DASH tiers can switch during playback. Check the decoded size in playback stats.'
  ],
  mute: [
    '音乐和视频共用静音开关。解除静音后恢复各自的音量，调节音量也会解除静音。',
    'Mute applies to music and video together. Unmute to restore the previous levels, or adjust either level to unmute.'
  ],
  mode: ['控制当前歌曲结束后如何从播放队列选择下一首。', 'Choose how the queue advances when a song ends.'],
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
  volumeMode: [
    '沿用上次会保留音量和静音状态。固定音量会在启动时解除静音并应用指定音量。选择静音会保留原音量，启动时不出声。视频独立音量不受固定值影响。',
    'Last volume restores the level and mute state. Fixed starts unmuted at the chosen level. Muted keeps the previous level but starts silently. A separate video level is unaffected by the fixed value.'
  ],
  fixedVolume: [
    '指定启动时的初始音量，播放中仍可随时调节。',
    'Set the starting volume. You can still change it during playback.'
  ],
  queueKeepOpen: [
    '在命令面板的队列中切歌后保留当前筛选和焦点。按 Esc 返回命令列表。',
    'Keep the filtered queue and keyboard focus after picking a track in the palette. Press Esc to return to commands.'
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
  ]
} satisfies HelpSection
