export const playbackHelp = {
  trackAnalysis: [
    '测量本地音频的响度和峰值，生成可点击跳转的波形。支持 0.4 秒到 15 分钟、128 MiB 以内的单声道或双声道文件。删除结果会一并清除单曲目标。',
    'Measure loudness and peaks and build a waveform you can click to seek. Use a local mono or stereo file, 0.4 seconds to 15 minutes, up to 128 MiB. Deleting results also clears the track target.'
  ],
  albumAnalysis: [
    '一起测量本地同歌手、同专辑的 2–100 首歌曲，保留曲目之间原有的音量差异。删除专辑分析会同时移除整组的目标和测量结果。',
    'Analyze 2–100 local songs with the same artist and album to preserve their relative levels. Removing the analysis clears the target and measurements for the whole group.'
  ],
  albumTarget: [
    '为整张专辑应用相同增益，优先于各曲目的设置。选择恢复单曲设置可取消专辑增益并保留测量结果。',
    'Apply one gain to the album, overriding individual tracks. Select “Use track settings” to restore individual levels and keep the measurement.'
  ],
  trackTarget: [
    '数值越接近 0，目标响度越高。选定目标后将替代 ReplayGain，并在均衡前预留 1 dB 峰值余量。跟随全局可取消单曲调整。',
    'A value closer to 0 targets louder playback. A track target replaces ReplayGain and reserves 1 dB of headroom before EQ. Default removes this adjustment.'
  ],
  speechModel: [
    '使用环境变量指定的 Whisper 模型，或下载并校验 Hugging Face 上的模型。下载完成后自动选用，移除会将模型移至回收站。',
    'Use the configured Whisper model or download and verify one from Hugging Face. Downloads are selected automatically. Remove moves the model to the trash.'
  ],
  voiceMode: [
    '普通转录将声音混为单声道。左右声道分别录制两人时可选双声道，识别说话轮次则需要 TDRZ 模型。',
    'Mono mixes the channels. Use stereo for separate speakers on the left and right. Turn detection needs a TDRZ model.'
  ],
  speechTranscribe: [
    '使用本机 FFmpeg 和 whisper-cli 识别两小时内的本地文件。结果载入为歌词或字幕，请及时另存。切换曲目会取消处理。',
    'Use local FFmpeg and whisper-cli on files up to two hours long. Export the resulting lyrics or captions to keep them. Changing tracks cancels processing.'
  ],
  speechStems: [
    '通过本机 FFmpeg 和 Demucs 分离不超过 15 分钟的音频，在所选目录下生成独立的人声与伴奏 WAV 文件。',
    'Use local FFmpeg and Demucs to split up to 15 minutes of audio into vocal and backing WAV files in the chosen folder.'
  ],
  speechOcr: [
    '选择位图主字幕后，使用本机 Tesseract 将图像识别为可校对和导出的文字轨道。',
    'Select a bitmap primary track and use local Tesseract to create a text track for review and export.'
  ],
  practiceLoop: [
    '播放到片段开头时点 A，至少再过 0.3 秒后点 B。重新设置 A 会清除 B 和章节暂停点，清除循环会移除两个标记。',
    'Set A at the start, then B at least 0.3 seconds later. Setting A again clears B and any chapter stop. Clear loop removes both points.'
  ],
  loopStart: [
    '在当前位置设置循环起点 A，重新标记会清除原来的终点。',
    'Set loop start A here. Setting it again removes the previous end point.'
  ],
  loopEnd: [
    '在当前位置设置终点 B 并开始循环。B 须比 A 晚至少 0.3 秒。',
    'Set end B here and repeat the selection. B must be at least 0.3 seconds after A.'
  ],
  loopClear: [
    '移除 A、B 两个标记，继续正常播放。',
    'Remove both loop points and continue normal playback.'
  ],
  practiceLine: [
    '按当前定时歌词的起止时间重复播放这一句。歌词没有时间轴或这句短于 0.3 秒时无法循环。',
    'Repeat the current synced lyric. The line must have timing and last at least 0.3 seconds.'
  ],
  practiceTempo: [
    '优先使用曲目速度。可输入 20–300 的整数并设为缺少速度时的默认值。倒数跟随播放速度，不修改歌曲标签。',
    'Track tempo takes precedence. Save a whole number from 20 to 300 as a fallback. The count-in follows playback speed and never edits tags.'
  ],
  practiceBeats: [
    '选择一小节要数几拍。例如四拍子的歌曲选 4 拍，三拍子的歌曲选 3 拍。',
    'Choose how many beats to count before starting. Use 4 for common time or 3 for a waltz.'
  ],
  practiceStart: [
    '先暂停并显示一小节倒数，有 A 点就从 A 点开始，否则从当前位置开始。切换标签或关闭窗口会取消倒数。',
    'Pause for a visual count-in, then play from A or the current position if A is unset. Changing tabs or closing the dialog cancels the count-in.'
  ],
  playbackMarks: [
    '保存当前时间，留空会自动命名。点击书签跳转，垃圾桶可删除书签。相距 0.1 秒以内的书签会被替换，每个文件最多 500 个。',
    'Save the current position with an optional name. Select a bookmark to jump or use the trash icon to remove it. Marks within 0.1 seconds are replaced. Each file holds up to 500.'
  ],
  playbackChapters: [
    '可导入 CUE、OGM、WebVTT、Matroska 章节 XML 或 FFmetadata。点击章节跳转到开头，前间隙可从该章之前的引入段开始。',
    'Import CUE, OGM, WebVTT, Matroska chapter XML or FFmetadata. Select a chapter to seek to its start or Pregap to include the lead-in.'
  ],
  chapterStop: [
    '在当前章节结束时暂停。没有下一章时在曲末暂停。开启后会清除 A–B 循环，再点一次可取消。',
    'Pause at the next chapter boundary or at the end of the track. This clears A–B looping. Select again to cancel.'
  ],
  chapterRepeat: [
    '从本章开头循环到下一章或曲末，同时取消章节暂停。再次点击可结束循环。',
    'Repeat from this chapter to the next one or to the end, canceling any chapter stop. Select again to stop looping.'
  ],
  similarTracks: [
    '按本地曲库中的标题、歌手、专辑、曲风、节拍、调性和响度匹配，最近听过的曲目会排后。选择曲目可插入下一首，文件保持独立。',
    'Match local titles, artists, albums, genres, tempo, key and loudness. Recent plays rank lower. Select a track to play it next. Files stay separate.'
  ],
  trackSpeed: [
    '本曲速度优先于全局速度。启用后，播放栏、迷你窗口和音效里的调速只影响本曲。在「播放工具 → 播放偏好」选“跟随全局”即可取消。',
    'A track speed overrides the default. The player bar, mini player and Effects then change only this track. Choose Default under Playback tools → Playback to remove the override.'
  ],
  sleepTimer: [
    '倒计时包含暂停和电脑睡眠时间。按曲数只计自然结束，手动切歌不扣次数。“到点后听完”只等当时那一首，切歌或到达最晚时刻会提前结束等待。默认暂停，选择退出轻音只对本次定时生效。',
    'Duration includes pauses and computer sleep. Skips do not count toward the track total. Finish track waits only for the current song, until it ends, you skip it or the cutoff arrives. The default is Pause. Quit applies to this timer only.'
  ],
  captionFiles: [
    '加载主字幕会替换已载入的轨道。添加副字幕可保留主轨，本地视频还可读取内嵌轨。清除会卸载所有轨道和本次校对记录。',
    'Loading a primary file replaces loaded tracks. Adding a secondary keeps the primary. Local videos can also use embedded tracks. Clear removes the loaded tracks and their edit history.'
  ],
  loadPrimary: [
    '选择一个字幕文件，替换本次已加载的字幕和校对记录。',
    'Open a file and replace the loaded captions and their edit history.'
  ],
  loadSecondary: [
    '保留已有轨道并追加字幕。已有主字幕时，新轨道会作为副字幕显示。',
    'Append a file without replacing existing tracks. If a primary track is active, the new one appears as secondary.'
  ],
  loadEmbedded: [
    '从当前本地视频中读取字幕轨道，再从主、副字幕列表中选择要显示的轨道。',
    'Read caption tracks from the local video and choose which to show in each slot.'
  ],
  clearCaptions: [
    '卸载所有字幕并清除校对记录。要保留修改，请先导出字幕。',
    'Unload all tracks and discard their edit history. Export first to keep your edits.'
  ],
  captionPrimary: [
    '选择主要显示的轨道。选“关闭”仅隐藏主字幕，仍可从列表重新启用。',
    'Choose the main caption track. None hides it without removing it from the list.'
  ],
  captionSecondary: [
    '同时显示另一条字幕，例如译文。主副字幕不能选同一轨，选中另一栏正在使用的轨道会关闭那一栏。',
    'Show a second track such as a translation. Choosing the same track in both slots turns off the other slot.'
  ],
  captionOffset: [
    '在全局偏移基础上同时调整两轨，范围为 ±600 秒。字幕出现太晚可填正数，太早可填负数。',
    'Shift both tracks by up to 600 seconds in addition to the global offset. Use positive values for late captions and negative values for early ones.'
  ],
  captionSecondaryOffset: [
    '只在副字幕上叠加此偏移，范围为 ±600 秒。正值提前，负值延后。',
    'Apply an extra shift of up to 600 seconds to the secondary track only. Positive moves it earlier, negative later.'
  ],
  captionScale: [
    '字幕越播越晚时调高倍率，越播越早时调低。1 表示原速，可设为 0.5–2。',
    'Increase the ratio if captions drift progressively later, or decrease it if they drift earlier. Use 1 for original timing. Range 0.5–2.'
  ],
  captionSafeArea: [
    '按画面高度抬高字幕，避免遮挡底部内容。自动模式保留支持的原始定位。ASS 动态排版使用脚本位置。',
    'Raise captions by a percentage of the picture height. Auto respects supported cue positions. Styled ASS uses its own positioning.'
  ],
  captionAnnounce: [
    '将当前字幕文字提供给屏幕阅读器。位图字幕需要先识别为文字。',
    'Announce current text cues to screen readers. Bitmap subtitles require text recognition first.'
  ],
  captionAss: [
    '按 ASS 或 SSA 脚本显示字体、位置和动画。高对比字幕开启时改用普通文字，关闭高对比后可恢复。',
    'Use ASS or SSA fonts, positions and animation. High contrast temporarily switches to plain text.'
  ],
  captionFrames: [
    '下次导入 PJS 或方括号时间码时，按帧数和导入帧率换算时间。关闭时每个单位是 0.1 秒。',
    'When importing PJS or bracketed timecodes, convert frames using the import FPS. When off, each unit is a tenth of a second.'
  ],
  captionDuration: [
    '下次导入时让每句显示相同的秒数（0.05–600）。填 0 保留原起止时间。',
    'Give each imported cue the same duration (0.05–600 seconds). Enter 0 to keep the original timing.'
  ],
  captionAnchor: [
    '固定时长大于 0 时，开启可保留原结束时间并倒推起点。关闭则保留原起点并推算终点。',
    'With a fixed duration, keep each original end and calculate the start backwards. Turn off to keep the start and calculate the end.'
  ],
  captionFps: [
    '为按帧计时的字幕指定每秒帧数（1–120），应与视频一致。例如 23.976 或 25。下次导入时生效。',
    'Match frame-based captions to the video frame rate, for example 23.976 or 25. Accepts 1–120 fps on the next import.'
  ],
  captionEncoding: [
    '导入后出现乱码时，选择文件实际使用的字符编码并重新加载。通常可用自动识别。',
    'If text appears garbled, choose the file’s character encoding and load it again. Auto works for most files.'
  ],
  captionAlignment: [
    '在两处对白分别输入对应的原字幕秒数。先标记首点，再到至少半秒后的第二处校准。复位会清除两轨偏移，并把倍率恢复为 1。',
    'Enter the original cue time at two matching lines. Mark the first, then align at a second line over half a second later. Reset clears both offsets and restores the ratio to 1.'
  ],
  cueStart: [
    '输入本句在原字幕中的开始秒数，允许小数。每次按箭头调整 0.1 秒。',
    'Enter the original cue start in seconds. Each arrow adjusts the time by 0.1 seconds.'
  ],
  cueEnd: [
    '输入本句在原字幕中的结束秒数，必须晚于起点。每次按箭头调整 0.1 秒。',
    'Enter an end time later than the start. Each arrow adjusts the time by 0.1 seconds.'
  ],
  captionReview: [
    '选择已启用的文字轨道并按正文查找，每页显示 10 句。撤销会按顺序还原最近的修改，两条轨道共用最多 100 步。',
    'Search an active text track, ten cues per page. Undo reverses the most recent edits across both tracks, up to 100 steps.'
  ],
  captionEdit: [
    '用原轨道的秒数编辑起止时间，结束时间须晚于开始。跳转可试听已保存的起点。应用后仅本次加载生效，请从字幕页另存。',
    'Edit source times in seconds, with the end after the start. Seek previews the saved start. Edits last for this session. Export from Subtitles to keep them.'
  ],
  timedExport: [
    'SRT、WebVTT 和 LRC 会写入校准后的时间。ASS 或 SSA 可保留脚本样式和原时基。请使用新文件名，位图需先转成文字。',
    'SRT, WebVTT and LRC use adjusted times. ASS or SSA can keep the original styles and timebase. Choose a new filename. Bitmap cues require OCR first.'
  ],
  lyricsExport: [
    '另存带时间轴的歌词，包含已有译文、音译和当前歌词偏移。LRC 适合音乐播放器，SRT 和 WebVTT 适合视频。',
    'Save timed lyrics with existing translations, phonetics and the current offset. Use LRC for music players or SRT and WebVTT for video.'
  ]
} satisfies Record<string, [string, string]>
