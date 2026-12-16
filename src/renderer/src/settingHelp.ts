import type { Prefs } from '../../shared/model'

export type SettingKey =
  | keyof Prefs
  | 'effectPreset'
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

export function settingHelp(key: SettingKey, en: boolean) {
  return explanations[key][en ? 1 : 0]
}

// Keep help complete when new preferences are added. Each entry is [Chinese, English].
export const explanations: Record<SettingKey, [string, string]> = {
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
    '先按歌名、歌手、版本、专辑和时长匹配。匹配度相同时优先选择实际音质符合偏好的音源。全部失败后再尝试别名。',
    'Match title, artists, version, album and duration. Ties favour streams that deliver your preferred quality. Try alternate titles if all matches fail.'
  ],
  autoUpgrade: [
    '实际音质低于偏好时，在后台查找同一录音。确认新音源符合偏好后，从当前进度继续播放。手动选择的音源保持不变。',
    'If playback falls below your preferred quality, look for the same recording in the background. Switch at the current position only after confirming the quality. Manual source choices are preserved.'
  ],
  downloadSwitch: [
    '下载地址失效、传输中断或文件不完整时，从其他来源查找相同录音并从头下载。取消任务、来源明确拒绝下载或磁盘写入失败时不会换源。',
    'If a link or transfer fails, restart the same recording from another source. Cancellation, access denials and disk errors stop the job.'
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
  preload: [
    '播放当前歌曲时提前准备下一首本地音乐，缩短切歌时的等待。',
    'Prepare the next local track during playback to shorten the wait between songs.'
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
  rememberSources: [
    '歌曲、节目、歌手、专辑等分类分别记住音源。搜索框旁的快捷切换会优先保留当前音源。',
    'Songs, shows, artists and albums remember their sources separately. Quick switches keep the current source when supported.'
  ],
  suggest: [
    '输入时会向搜索服务发送关键词以获取建议。关闭后仍可手动搜索，热搜和历史记录不受影响。',
    'Send keywords to the search service as you type. Turning this off keeps manual search, trending searches and history available.'
  ],
  searchLimit: [
    '各分类分别保留最近的关键词。调低上限会移除较早的记录。',
    'Each category keeps its own recent keywords. Lowering this limit removes older entries.'
  ],
  mediaTimeout: [
    '加载在线媒体或下载时，连接长时间没有响应就会超时。网络较慢时可适当调大。',
    'Limit how long online playback and downloads wait for a response. Increase this on slower connections.'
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
    '模拟磁带变速。加速时音调升高，减速时音调降低，原速时听不出差别。',
    'Couple pitch to speed like a tape deck. Faster sounds higher, slower sounds lower. At 1× there is no change.'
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
    '减小强弱声之间的差距。开启后用压缩阈值和压缩比控制力度。',
    'Narrow the gap between loud and quiet passages. Use threshold and ratio to control the effect.'
  ],
  threshold: [
    '声音超过此电平才开始压缩。阈值越低，受压缩的片段越多。',
    'The compressor acts above this level. A lower threshold brings more of the music into compression.'
  ],
  ratio: [
    '控制超过阈值部分的压缩力度。设为 4 时，输入每增加 4 dB，输出约增加 1 dB。',
    'Set compression above the threshold. At 4, a 4 dB increase at the input adds about 1 dB to the output.'
  ],
  limiter: [
    '抑制突发峰值，减少多种音效叠加时的削波失真。频繁触发时可降低均衡器增益。',
    'Tame peaks to reduce clipping when effects stack. If it kicks in often, lower the EQ boosts.'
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
  taps: [
    '按顺序输入系数，用逗号或空格分隔，点击应用生效。单独输入 1 可恢复直通。',
    'Enter coefficients in order, separated by commas or spaces, then apply. A single 1 passes the signal through.'
  ],
  fade: [
    '在曲首逐渐提高音量、曲尾逐渐降低音量。单位为毫秒，0 表示关闭。',
    'Fade in at the start and out at the end of a track. Set the duration in milliseconds, or use 0 to turn it off.'
  ],
  autoRate: [
    '让音频引擎自动选择处理采样率。关闭后可指定固定值，重启应用生效。',
    'Let the audio engine choose its processing rate. Turn off to use a fixed rate. Restart to apply.'
  ],
  rate: [
    '音频引擎每秒处理的样本数，重启生效。提高采样率会增加负载，无法补回音源缺失的细节。',
    'Set the processing rate after restart. Higher rates use more resources and cannot recover detail missing from the source.'
  ],
  effectPreset: [
    '为当前音效组合命名并保存。点预设名即可载入，覆盖当前音效参数。',
    'Name and save the current effects. Select a saved preset to replace the active settings.'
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
    '选择音频下载优先请求的档位。更高音质通常需要更多流量和磁盘空间。',
    'Choose the preferred quality for downloaded audio. Higher quality generally uses more data and storage.'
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
    '单击主题可预览，点击应用或双击主题可保存选择。复制并编辑可自定义配色。',
    'Select a theme to preview it, then apply or double-click to keep it. Edit a copy to customize the colors.'
  ],
  style: [
    '切换播放页歌词的布局和动画。部分样式使用自己的排版规则。',
    'Choose a layout and animation for lyrics on the player page. Some styles use their own typography.'
  ],
  translation: [
    '有译文时在主歌词下方显示，可与罗马音同时开启。关闭只隐藏译文。',
    'Show a translation below the main lyrics when available. You can show romanization at the same time.'
  ],
  romaji: [
    '显示歌词自带的罗马音。日语歌词缺少注音时尝试自动生成，读音可能有误。',
    'Show romanization from the lyrics. For Japanese lyrics without readings, automatic readings may contain errors.'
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
    '改变应用内菜单、列表和设置的字体。缺少的字形由系统字体补足。',
    'Choose the font for menus, lists and settings. System fonts supply missing characters.'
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
    '显示曲谱入口，可为当前歌曲查找可用的曲谱。',
    'Show a shortcut to look up sheet music for the current song.'
  ],
  miniLyric: [
    '在迷你窗口中显示当前演唱的歌词，随播放进度更新。',
    'Follow the current lyric line in the mini player as the track plays.'
  ],
  historyLimit: [
    '限制保留的播放历史条数。超过上限时优先移除较早的记录。',
    'Limit the number of listening history entries. The oldest entries drop out first.'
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
  foliaColor: [
    '选择 Folia 歌词的配色。原版保留样式默认颜色，封面取色随曲目变化。',
    'Choose the Folia lyric palette. Original uses the style defaults. Cover follows each track.'
  ],
  followOS: [
    '让应用的深浅外观随系统变化。希望固定当前外观时请关闭。',
    'Follow the system light or dark appearance. Turn off to keep your chosen look.'
  ],
  coverAccent: [
    '从当前封面提取界面强调色。封面缺失时使用主题颜色。',
    'Pick an accent from the current artwork. The theme color is used when artwork is unavailable.'
  ],
  proxy: [
    '填写 HTTP 或 HTTPS 代理地址后点击应用。留空可恢复直连，不保存用户名或密码。',
    'Apply an HTTP or HTTPS proxy for online services. Clear to connect directly. Credentials are not stored.'
  ],
  cacheLimit: [
    '限制本地转码缓存占用的磁盘空间。较小的上限可能让旧歌曲需要重新转码。',
    'Limit disk space for converted audio. Smaller caches may require converting older tracks again.'
  ],
  cachePolicy: [
    '按上限会在启动和转码后优先清理较旧的转码文件。退出清空还会在关闭应用时清除转码缓存。仅手动会停止自动清理，磁盘占用可能持续增加。',
    'Limit removes older PCM files at startup and after conversion. Clear on exit also removes PCM files when the app quits. Manual turns off automatic cleanup and disk usage may grow.'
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
    '选择排序依据，例如曲名或歌手。可通过列表标题切换。',
    'Choose the field used to sort songs, such as title or artist, from the list header.'
  ],
  desc: ['反转当前排序字段的排列方向。', 'Reverse the order of the current sort field.'],
  downloadLyrics: [
    '下载歌曲时按实际音源的歌词格式保存同名文件，保留原始时间轴。已有同名文件时跳过。',
    'Save matching lyrics in the provider format alongside downloaded songs, retaining original timing and leaving existing files intact.'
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
    '保留上次选择的列表排序字段和顺序，方便下次沿用。',
    'Retain the last sort field and direction for later sessions.'
  ],
  hotSearch: [
    '在搜索面板展示热门搜索词，点击可快速发起搜索。',
    'Show trending terms in the search panel for quick searches.'
  ],
  shortcutsOn: [
    '启用应用窗口内的键盘操作。点选下方按键框可录入新组合，避免重复。',
    'Enable shortcuts while the app has focus. Select a key field to record a unique combination.'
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
