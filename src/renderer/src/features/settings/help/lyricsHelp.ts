import type { HelpSection } from './keys'

export const lyricsHelp = {
  lyricMemory: [
    '暂存未登录来源的公开歌词，最多 24 首，每首 2 分钟。只在内存中保留，私密播放时暂停。关闭后立即清除，下载和本地歌词不受影响。',
    'Keep public lyrics from signed-out sources in memory for two minutes, up to 24 tracks. Paused during private playback. Turning this off clears cached copies without changing downloads or local lyrics.'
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
  normalLyricOffsets: [
    '普通歌词参数中的「本曲校时」以毫秒为单位，正值提前，负值延后。保存后仅对本曲当前歌词版本生效，与全局偏移相加。重置后保存可移除校时，最多保留 256 条。',
    'In regular lyrics, Track timing adds milliseconds to the global offset for this track and lyric version only. Positive values advance the lyrics and negative values delay them. Reset and save to remove a correction. Up to 256 are kept.'
  ],
  offset: [
    '歌词慢了就调大，快了就调小。正值提前，负值延后。设置页按毫秒预览，点「应用偏移」后保存。点「取消」保留原值。',
    'Positive values show lyrics earlier and negative values show them later. Preview in milliseconds in Settings. Choose Apply offset to save, or Cancel to keep the previous value.'
  ],
  follow: [
    '手动滚动歌词后，等待这段时间再回到当前行。设为 0 时，需手动恢复跟随。',
    'After scrolling, wait this long before returning to the current line. Set to 0 to resume manually.'
  ],
  style: [
    '选择播放页歌词的布局和动画。没有同步歌词时，Folia 用歌名、歌手和专辑名展示所选效果。有未同步的文字时，点左上角的「阅读」可查看全文。',
    'Choose the lyric layout and animation. Without synced lyrics, Folia displays the title, artist and album. Select Read at the top left to see untimed text.'
  ],
  translation: [
    '有译文时在主歌词下方显示，可与罗马音同时开启。关闭只隐藏译文。',
    'Show a translation below the main lyrics when available. You can show romanization at the same time.'
  ],
  lyricSegments:['保存当前歌曲的歌词分词边界，只影响本曲的歌词舞台与逐字视图。','Store lyric segmentation boundaries for the current track. Only its lyric stage and word view are affected.'],
  foliaAiEndpoint:['使用 HTTPS 地址，本机回环地址也可使用 HTTP。不要在地址中填写账号、密钥或查询参数。','Use HTTPS, or HTTP on a loopback address. Keep credentials and query parameters out of the URL.'],
  foliaAiModel:['Folia 远程服务使用的模型名称。','Model name used by the Folia remote service.'],
  foliaAiEnabled:['允许向所选服务发送当前歌曲的歌词或曲名。开关和服务配置会保留，密钥只在本次运行有效，重启后需重新输入。','Allow lyrics or the song title to be sent to the selected service. The switch and configuration are saved. Enter the API key again after restarting the app.'],
  foliaAiProvider:['选择远程 AI 协议。Gemini 与 Anthropic 使用各自的官方请求格式。','Choose the remote AI protocol. Gemini and Anthropic use their official request formats.'],
  foliaAiAutoSegmentation:['只在按词排版的样式中，自动发送包含足够中文或日文的同步歌词。已有分词会保留。','Automatically send timed Chinese or Japanese lyrics in word-based styles. Existing splits are kept.'],
  foliaAiAutoTheme:['仅在有同步歌词且未绑定主题时发送曲名与歌词节选，通过对比度检查后自动保存并绑定。','For unbound tracks with timed lyrics, send the title and an excerpt. Save and bind only after contrast checks.'],
  foliaAiDailyLimit:['可设为 1 至 1000 次，含试连和分批请求。重启保留计数，按 UTC 日重置。0 仅允许手动请求且不限次数。','Limit to 1–1,000 per UTC day, including tests and each batch. Counts survive restarts. Zero allows unlimited manual requests only.'],
  excludedLyrics:['仅管理跨源补查。歌曲所属平台仍按原有方式取词，关闭平台会停止当前补查。','Only affects secondary searches. Original lyrics remain available. Disabling a provider cancels the current lookup.'],
  lyricRulesPaused:['暂停显示过滤，可保留并重新使用已保存的规则。','Pause filtering without deleting your saved rules.'],
  lyricPreference:['优先读取排在前面的有效定时文件，故障时继续尝试其他格式。','Prefer the first valid timed file. Fall back if it fails.'],
  crossLyrics:['跨源时用曲名、歌手查找相同录音。联网匹配本地文件仍需要单独开启。','Search by title and artist for the same recording. Local tracks still require online matching permission.'],
  preferredLyrics:['在匹配到同一录音、时间轴质量相当时优先使用这个来源。','Prefer this source among matching recordings with comparable timing.'],
  keepWordLyrics:['原音源已有逐字时间轴时，跳过跨源查询。','Skip extra requests if the original has word timing.'],
  hideLyricCredits:['只过滤开头连续的署名行，保留歌词原件和时间标记。','Hide consecutive credits at the beginning without modifying the lyrics.'],
  lyricKeywords:['用逗号分隔。包含任一关键词的行会从阅读视图隐藏。','Hide lines containing any comma-separated term.'],
  lyricPattern:['支持行首、行尾、单个任意字符和分支，不允许重复、分组或转义。','Use anchors, single wildcards and alternatives. No repetition, groups or escapes.'],
  onlineLyrics: [
    '允许用歌名和歌手在线查找本地歌曲的歌词，仅在播放时显示。关闭后只读取同名歌词和内嵌歌词，在线歌曲不受影响。',
    'Use the title and artist to look up lyrics during local playback. Off uses only matching files and embedded lyrics. Online tracks are unaffected.'
  ],
  localLyricsPriority: [
    '本地优先会先读同名文件与内嵌歌词。在线优先会先匹配版本和时长，未命中时回到本地。手动打开的歌词优先保留。',
    'Local first checks sidecar files and embedded lyrics. Online first matches version and duration, then falls back to local lyrics. Manually opened lyrics take priority.'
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
    '柔和和高对比共用 1% 至 100% 的底衬不透明度。旧值 0 使用默认的 65%。选择「透明」会隐藏底衬，切回来仍保留上次的强度。',
    'Soft and Contrast share a backdrop opacity of 1% to 100%. A saved zero uses the default 65%. Clear hides the backdrop and keeps the last setting.'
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
    '只为桌面歌词设置文字和高亮色。关闭后跟随当前主题，重新开启会恢复上次的颜色。',
    'Customize text and highlights for desktop lyrics only. Turn off to follow the theme and turn back on to restore your colors.'
  ],
  desktopText: [
    '选择桌面歌词未唱部分的文字颜色。高对比背景会自动提亮较暗的文字，保留原选色。',
    'Set the color of upcoming text. Contrast brightens dark colors on screen without changing the saved color.'
  ],
  desktopAccent: [
    '设置已唱部分的高亮色。高对比背景会自动提亮较暗的高亮色，切回柔和或透明即可看到原选色。',
    'Set the highlight color of sung words. Contrast brightens dark highlights. Switch to Soft or Clear to see your original color.'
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
    '选择「轻音」时，共用背景的样式使用「背景 → Folia」的设置。独立场景保留原画。自定义副轨最多三行。切歌随机仅从选中的动效中抽取，恢复默认后使用全部动效。',
    'LightMusic uses Background → Folia for shared backgrounds. Other scenes keep their artwork. Choose up to three subtitle rows. Shuffle uses the selected effects. Reset to include all effects.'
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
    '实时分析会在本机处理 12 秒至 8 分钟的本地歌曲或允许分析的完整播放缓存，不额外下载或上传音频。拍点会轻微增强已开启频谱联动的背景。智能混音优先。只读缓存仅复用最近 4 首本地歌曲的分析结果，不启动模型。关闭此项、进入隐私模式或退出时清空。在线歌曲仅用于本次播放。',
    'Analyze eligible local files or complete playback buffers from 12 seconds to 8 minutes. No extra downloads or uploads. Beats add subtle accents to spectrum-linked backgrounds. AutoMix takes priority. Cached only reuses up to four local results without starting models. Off, private mode and exit clear them. Online results last only for the current playback.'
  ],
  foliaBeatPulse: [
    '复用当前歌曲的智能混音拍点，轻微增强 Folia 动效和已开启频谱联动的背景。优先使用整曲分析结果，不额外分析音频。背景预览、导出、节能或缺少拍点时保留基础效果。',
    'Reuse AutoMix beats for subtle accents in Folia and spectrum-linked backgrounds. Full-track analysis takes priority. No extra analysis runs. Background previews, exports, power saving and tracks without beats keep the base effect.'
  ],
  foliaColor: [
    '选择 Folia 歌词的配色。原版保留样式默认颜色，封面取色随曲目变化。',
    'Choose the Folia lyric palette. Original uses the style defaults. Cover follows each track.'
  ]
} satisfies HelpSection
