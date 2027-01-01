import type { HelpSection } from './keys'

export const libraryHelp = {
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
  javaResolvers: [
    '默认开启。网易云、QQ 音乐和酷我可将曲目 ID 和音质发送给第三方，供播放、换源或已获准的下载使用。超时后暂停请求该服务 1 分钟，域名找不到时暂停 10 分钟。关闭后仍可用平台接口。酷狗直接使用平台接口。',
    'On by default. NetEase, QQ Music and Kuwo may share track IDs and quality with third parties for playback, source switching and permitted downloads. A timeout pauses that service for a minute, an unknown host for ten. Provider APIs remain available when disabled. KuGou uses its own endpoints.'
  ],
  autoSwitch: [
    '歌曲或点播节目拿不到完整音频时，包括仅限试听、要求登录或音轨受保护，会按标题、歌手或主播、版本、专辑和时长匹配其他来源。同等匹配下优先选择符合音质偏好的版本。下一首在线歌曲预读失败时，也会提前匹配同一录音，保留队列中的原曲。未匹配到时，支持原站播放的节目仍会尝试原站播放器。',
    'If a song or episode has no full stream, including previews, sign-in requirements and protected audio, look for a playable copy by title, artist or host, version, album and duration. Ties favour your preferred quality. If the next song fails to preload, try the same recording from another source and keep the original queue entry. If no match works, supported episodes fall back to the provider’s player.'
  ],
  autoUpgrade: [
    '默认开启。实际音质低于偏好时，核对歌名、歌手、专辑和时长，优先切换到同一录音的目标音质。缺档时也可从当前进度切换到实测更高的档位，例如偏好 SQ 时从 LQ 升到 HQ。手选音源和电台节目保持不变。',
    'On by default. If quality falls short, look for the same recording at your preferred quality. When that tier is unavailable, switch at the current position to a verified improvement, such as LQ to HQ with SQ selected. Manual selections and radio episodes stay on their current source.'
  ],
  downloadSwitch: [
    '单曲和批量下载无需先播放。原音源只有试听、要求登录、音轨受保护或无法下载时，查找其他来源允许下载的同版录音。原文件可用时，仅在音质低于偏好且找到更高音质时替换。取消或磁盘错误时停止。',
    'Works for single and batch downloads without prior playback. For previews, sign-in requirements, protected audio or failed downloads, look for an independently downloadable copy of the same recording. Replace a usable file below your target only for better quality. Stop on cancellation or disk errors.'
  ],
  downloadSwitchAudioOnly: [
    '自动换源或手动匹配下载时，优先保存原音源的歌词、翻译和罗马音。缺少副行时按原文和时间补齐，取不到正文时改用新音源。歌名、歌手、专辑和封面始终优先保留原曲信息。关闭后歌词跟随下载音源。',
    'For automatic and manual matches, prefer the original lyrics, translation and romanization. Fill missing lines by text and time. If lyrics are unavailable, use the matched source. Title, artist, album and cover always prefer the original track. Turn off to follow the audio source for lyrics.'
  ],
  pageSize: [
    '控制在线搜索和推荐列表每批展示的条数。原站分页较大时分批展示，滚动到底部继续加载，不改变歌单原有顺序。',
    'Limit each batch of search and discovery results. Larger provider pages appear in smaller batches as you scroll. Playlist order is preserved.'
  ],
  commentPageSize: [
    '每批显示的顶层评论数。折叠回复不计入。光标和原站页码会独立保存，避免加载下一批时漏掉评论。',
    'Top-level comments per batch, excluding replies. Provider cursors and page numbers are tracked independently.'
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
    '必须包含 {title}（标题）。还可用 {artist}（歌手）和 {id}（资源编号）。最多 100 个字符，不含路径分隔符，自动添加扩展名。回车或离开输入框保存，按 Esc 撤销编辑。',
    'Include {title}. You can also use {artist} and {id}. Use up to 100 characters without path separators. The extension is added automatically. Press Enter or leave the field to save. Esc discards edits.'
  ],
  downloadLyricTracks: [
    '音源单独提供翻译或罗马音时，分别保存同名的 .trans 和 .roma 文件。内嵌副轨保留在原文件内，转为逐行 LRC 时另存。',
    'Save separate translation and romanization tracks with .trans and .roma suffixes. Embedded tracks stay in their original file or are saved separately when converting to line-timed LRC.'
  ],
  lyricLrcCopy: [
    '保留逐字时间轴时，若原文件不是 LRC 且能提取行时间，会另存一份逐行 LRC。原文件已是 LRC、没有行时间或同名文件已存在时跳过。',
    'With word timing enabled, a non-LRC original gets an extra line-timed LRC when line times are available. Existing files are never overwritten.'
  ],
  defaultSource: [
    '选择歌曲搜索的起始音源。喜马拉雅和猫耳会直接进入节目搜索。开启音源记忆后，优先使用上次的选择。',
    'Choose the starting source for songs. Ximalaya and MissEvan open Shows. Remembered sources take priority.'
  ],
  suggest: [
    '输入时会向搜索服务发送关键词以获取建议。关闭后仍可手动搜索，热搜和历史记录不受影响。',
    'Send keywords to the search service as you type. Turning this off keeps manual search, trending searches and history available.'
  ],
  highlightSearchResults: [
    '在歌曲、歌词片段和各类搜索结果卡片中高亮匹配文字。关闭后按原样显示文字，结果排序和输入时的搜索建议不变。',
    'Highlight matches in songs, lyric excerpts and result cards. Turning this off leaves the text plain without changing result order or search suggestions.'
  ],
  searchLimit: [
    '各分类分别保留最近的关键词。调低上限会移除较早的记录。设为 0 会清空并停止记录搜索词。',
    'Each category keeps its own recent keywords. Lowering this limit removes older entries. Zero clears and disables search history.'
  ],
  downloadQuality: [
    '优先下载所选音质。高解析、全景声或母带不可用时，选择候选中可下载的最高音质。实际格式和估算码率可在下载管理中查看。',
    'Request your selected quality first. If Hi-Res, Atmosphere or Master is unavailable, use the highest downloadable quality found. Check Downloads for the saved format and estimated bitrate.'
  ],
  mvDownloadQuality: [
    '仅影响下载画质。B 站允许下载的 DASH 视频会在本地合并音视频轨道，请预留临时文件空间。',
    'Set a separate download limit. Allow extra disk space for merging permitted Bilibili DASH tracks locally.'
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
  recursive: [
    '导入文件夹时一并扫描下级目录。大型音乐库首次扫描可能更久。',
    'Include subfolders when importing a folder. Large collections can take longer to scan.'
  ],
  historyEnabled: ['关闭后暂停记录新播放和报告时长。已有记录保留，恢复后从下次播放开始。','Pause new records and report time. Saved history stays available. Recording resumes with the next play.'],
  historyReports: ['关闭后仍保留新播放明细，不再累计报告时长。视频不参与报告。','Keep recording plays without adding new listening time to reports. Videos are excluded.'],
  historyPrivate: ['重启后仍生效。暂停历史、报告和长音频进度记录。队列、收藏与主动添加的书签会保留。','Persists after restart. Pauses history, reports and progress saving. Queue, favorites and manual bookmarks are kept.'],
  historyDays: ['按本地日期计算，含今天。缩短保留时间并确认后，超期明细将被永久移除。听歌报告与无日期的旧记录保留。','Counts local calendar days including today. Confirming a shorter period permanently removes expired details. Reports and undated legacy records are kept.'],
  historySkip: ['主动切换或停止前，实际播放不足此秒数会标为跳过。设为 0 关闭识别。','Manually changed or stopped before this much listening time counts as skipped. Zero disables detection.'],
  historyShowSkips: ['隐藏快速跳过的项目只影响默认列表，仍可用状态筛选查看。','Hide quick skips in the default view. The status filter can still show them.'],
  historyLimit: [
    '控制去重后的最近播放数量。设为 0 暂停记录，保留现有历史与报告。',
    'Limit distinct recent tracks. Zero pauses recording and keeps existing history and reports.'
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
  downloadLimit:['所有下载任务共用限速，已开始的任务也会生效。输入 0 到 1048576 KiB/s，按回车确认。1024 KiB/s 约为每秒 1 MiB，0 表示不限速。','All transfers share this limit, including active downloads. Enter 0–1048576 KiB/s and press Enter. 1024 KiB/s equals 1 MiB/s. Zero removes the limit.'],
  downloadReserve:['在下载目录所在磁盘留出 0 到 102400 MiB。已知文件大小时，会同时检查剩余下载量和预留空间。空间不足时停止任务，设为 0 只取消额外预留。','Keep 0–102400 MiB free on the destination drive. When the file size is known, the check includes the remaining download. Insufficient space stops the job. Zero removes only the extra reserve.'],
  downloadAfter:['整个队列结束时通知一次或打开音频下载目录。若未看到横幅，请检查系统通知权限和勿扰模式。','Notify once or open the music download folder when the whole queue finishes. If no banner appears, check system notification permissions and Do Not Disturb.'],
  concurrency: [
    '限制同时进行的下载任务数。网络拥堵或下载频繁失败时可降低。',
    'Limit simultaneous downloads. Reduce this if your connection is busy or downloads often fail.'
  ],
  hotSearch: [
    '搜索框为空时显示当前音源的热搜，点击词条即可搜索。超过五行时可展开或收起。选择全部音源时合并去重，各榜单交替排列。',
    'When the search box is empty, select a trending term to search. Expand or collapse charts longer than five rows. All sources interleaves the charts and removes duplicates.'
  ],
  hotSearchColumns: [
    '默认两列，收起时最多显示 10 条，三列最多显示 15 条。点击「显示全部热搜」查看完整榜单，排名从上到下、从左到右排列。',
    'Preview up to 10 terms in two columns (default) or 15 in three. Select “Show all trends” for the full chart. Rankings run down each column from left to right.'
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
    '仅自动启用最后一个能与轻音匹配的解析器。导入不会改变搜索来源或下载权限。',
    'Only the last compatible resolver is activated. Importing leaves search settings and download permissions unchanged.'
  ]
} satisfies HelpSection
