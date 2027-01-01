import type { interactionOptions } from '../../../../../shared/interactionOptions'

export const interactionHelp: Record<keyof typeof interactionOptions, [string, string]> = {
  pauseSearchHistoryInPrivate: [
    '私密播放时不新增或置顶主动搜索的词。旧记录保留。若搜索历史上限为 0，所有模式都不记录。',
    'Do not add or reorder submitted queries in private playback. Existing history stays. A zero limit disables history in all modes.'
  ],
  pauseSuggestionsInPrivate: [
    '进入私密播放时取消尚未显示的建议。退出后下次编辑再请求。仍可主动搜索，也不会关闭热搜。',
    'Cancel pending suggestions in private playback. After leaving, edit again to request suggestions. Explicit searches and trending remain available.'
  ],
  volumeStepPercent: [
    '普通滚轮、音量命令和快捷键每次增减的百分点。拖动音量条、迷你模式和音乐岛有各自的操作方式。',
    'Percentage points per regular wheel or volume command. Sliders, Mini and Music Island have independent controls.'
  ],
  longMediaMinutes: [
    '从下次保存或读取位置开始判断，恰好达到所选时长也会记住。已有进度保留，不改变当前播放位置。',
    'Applies inclusively at the next position read or write. Keeps stored positions and current playback.'
  ],
  failedSkipSeconds: [
    '从下次符合跳过条件的播放失败开始计时。手动切歌会取消等待。网络超时和连续跳过上限另行控制。',
    'Delay before the next eligible automatic skip. Changing tracks cancels it. Network timeouts and skip limits are separate.'
  ],
  newFolderAudioOnly: [
    '仅为新导入草稿预选“仅导入音频文件”，本次仍可更改。不会重扫已有目录或移除视频。',
    'Preselect audio only for new imports. Override it for one import without rescanning folders or removing videos.'
  ],
  noticeDuration: [
    '只影响新提示。延长后普通通知从 3.5 秒增至 7 秒，较长提醒从 8 秒增至 16 秒。悬停或聚焦可暂停，撤销期限不变。',
    'New standard notices last 7 instead of 3.5 seconds and longer alerts last 16 instead of 8. Hover or focus to pause. Undo deadlines stay fixed.'
  ],
  searchExcludedSources: [
    '只影响下一次选择“全部”的搜索，按分类和已安装音源取交集。单独选择一个音源仍可搜索。',
    'Applies to new All searches, limited to installed sources supporting the category. Direct single-source search stays available.'
  ],
  searchAssistance: [
    '调整综合歌曲搜索的相关性排序。关闭辅助仍可能收到近似结果，单一音源和原始顺序不变。',
    'Tune relevance for combined song searches. Disabling assistance does not guarantee exact matches. Single-source and original order stay intact.'
  ],
  suggestionDelayMs: [
    '下次输入后等待这段时间再请求建议。组字、清空、切换音源或暂停建议时不会继续旧请求。',
    'Wait this long after the next edit. Composing, clearing, switching sources or pausing suggestions invalidates previous requests.'
  ],
  autoLoadNetworkPages: [
    '关闭后在列表末尾点击加载下一页。保留重试、显式定位和播放全部，不影响本地列表。',
    'Turn off to load the next page by button. Retry, explicit navigation, Play all and local lists still work.'
  ],
  browseRetentionDays: [
    '缩短前可查看受影响的浏览位置。清除后恢复较长时限也无法找回，不影响播放历史和搜索记录。',
    'Review affected browsing positions before shortening. Restoring a longer period cannot recover cleared positions. Listening and search history stay separate.'
  ],
  commandUsage: [
    '决定是否用最近使用和频次排序命令。仅本次的操作不写入磁盘，置顶单独保留。不会记录命令参数。',
    'Control recency and frequency ranking. Session usage stays in memory. Pins remain separate and command arguments are never logged.'
  ],
  discoveryRepeat: [
    '下次生成本地相似推荐时调整近期听过的歌曲权重。私密播放不使用近期记录。不会从曲库移除歌曲。',
    'Change the weight of recent plays in future local recommendations. Private playback ignores recents. Library tracks are never removed.'
  ],
  commentInitialOrder: [
    '仅用于新打开且支持切换排序的评论区。其他音源仍按其可用顺序显示。',
    'Initial sort for newly opened comment lists that support sorting. Other sources keep their available order.'
  ],
  reportInitialPeriod: [
    '打开报告时按本地日期计算周期。已指定的时间范围和返回位置优先。',
    'Calculate the report period from local time when opening. Explicit ranges and returning views take precedence.'
  ],
  resumeRewindSeconds: [
    '自动续播时从有效进度向前回听一次，最早从开头播放。不会改动书签或手动指定的起点。',
    'Rewind once from an automatically restored position, never before the start. Bookmarks and explicit seeks stay unchanged.'
  ],
  previousBehavior: [
    '可定位的轻音音频播放超过 3 秒时，先回到本曲开头。原本暂停时保持暂停。直播和外部播放器继续按原规则处理。',
    'Restart seekable LightMusic audio after 3 seconds, keeping pause state. Live streams and external players keep their controls.'
  ],
  queueInitialTab: [
    '无记忆时决定首次打开的标签。自动模式下抽屉显示接下来，整页显示全部。定位和已记住的标签优先。',
    'Initial tab when no remembered view exists. Auto uses Up next in the drawer and All on the full page. Navigation and memory take priority.'
  ],
  historyRepeatMinutes: [
    '仅在聚合时折叠间隔不超过所选时长的连续同曲记录，不修改收听数据或统计。',
    'Only group consecutive plays of the same track within this interval. Listening records and statistics stay unchanged.'
  ],
  wallDensity: [
    '调整封面选歌的目标尺寸，列数随布局和窗口宽度变化。不会改变选中的歌曲。',
    'Set the target cover size. Columns adapt to layout and width while keeping the selected track.'
  ],
  audioIdleMs: [
    '从下一次空闲开始计时。只影响会自动隐藏的音频控件或指针，视频有独立等待时间。',
    'Applies at the next idle period to auto-hiding audio controls or cursor. Video has its own delay.'
  ],
  outputPriority: [
    '仅在 Windows 原生输出手动指定采样率与位深时可用。下次协商先尝试保留所选参数，实际输出仍取决于设备。',
    'For manual rate and depth on native Windows output. Try to keep the selected property first at the next negotiation. Device support determines the result.'
  ],
  lyricCopyMode: [
    '默认复制原文、已有罗马音和启用的译文。按显示顺序复制时只使用当前可见的文字轨道。',
    'Default copies original, available romanization and enabled translation. Display order uses the visible text tracks.'
  ],
  lyricMouseSeek: [
    '调整鼠标点击有时间的歌词行时的操作。选择文字、触屏、时间戳和键盘定位不受影响。',
    'Change mouse seeking on timed lines. Text selection, touch, timestamp and keyboard controls remain available.'
  ],
  lyricPreviewStart: [
    '下次打开样式预览时生效。预览的临时播放和暂停不会改变主播放器。',
    'Applies when opening the next style preview. Preview controls never start or pause the main player.'
  ],
  islandWheelVolume: [
    '只控制轻音播放时的音乐岛滚轮，步长沿用迷你播放条。步长为 0 时两处都关闭。',
    'Use the Mini wheel step for LightMusic playback on Music Island. A step of zero disables both.'
  ],
  islandFocusHideMs: [
    '专注模式下，从下一次活动开始计算空闲时间。不会改变音乐岛置顶状态。',
    'Idle delay after the next interaction in focus mode. Does not change always-on-top behavior.'
  ],
  deskCountdownSeconds: [
    '首句开始前显示对应数量的倒计时圆点。需要开启首句前倒计时。',
    'Show a matching number of dots before the first line when countdown is enabled.'
  ],
  deskToolbarResponse: [
    '标准为移入 100、移出 340 毫秒。防误触延迟到 300 毫秒显示，易操作延长到 1 秒收起。锁定状态优先。',
    'Standard shows after 100 ms and hides after 340 ms. Deliberate waits 300 ms to show. Accessible waits 1 s to hide. Lock takes priority.'
  ],
  tooltipDelay: [
    '下一次鼠标首次移入时生效。连续移入、键盘焦点和表单错误提示使用各自的时机。',
    'Delay on the next first hover. Consecutive hints, keyboard focus and form errors keep their own timing.'
  ],
  annualAutoAdvance: ['决定下次打开沉浸回顾时是否自动翻页，仍可手动暂停。减少动效优先。', 'Start the next story automatically unless motion is reduced. Manual pause remains available.'],
  metadataIntervalMs: ['下一批在线补全使用所选曲间等待。连续失败时仍会延长等待，不增加并发。', 'Delay between tracks in the next online fill batch. Failures still back off. Concurrency stays fixed.'],
  embedDownloadCover: ['只影响新建的音频与 MP4 下载。关闭后不额外获取嵌图，保留已有封面、文字标签及独立歌词设置。重试沿用原选择。', 'Applies to new audio and MP4 jobs. Skip artwork requests while keeping existing images, tags and lyric choices. Retries keep their original policy.'],
  homeRefreshSeconds: ['仅在家庭设备页位于前台且连接支持遥控时刷新。关闭后可手动刷新，不会自动重发控制指令。', 'Refresh only on the visible Home devices page with remote control support. Manual refresh stays available. Never repeats a control command.'],
  movieDefaultCodec: ['下次打开时重新检测编码器，不保存音频授权。', 'Recheck encoders on open. Audio permission is never saved.'],
  movieDefaultPortrait: ['新导出草稿的画面方向，不改变当前文件。', 'Orientation for new exports. Existing files stay unchanged.'],
  movieDefaultSize: ['新导出草稿的画面分辨率。', 'Resolution for new exports.'],
  movieDefaultFps: ['新导出草稿每秒的画面帧数。', 'Frames per second for new exports.'],
  movieDefaultPlacement: ['新导出草稿的字幕位置，不保存选段。', 'Caption placement for new exports. Time ranges are not saved.'],
  sleepDefaultMinutes: ['仅预填新计划的分钟数，不自动启动或更改正在运行的计划。', 'Prefill new timers without starting one or changing a running plan.'],
  practiceDefaultBeats: ['下次开始练习前的预备拍数，不改变进行中的倒数。', 'Count-in beats for the next practice. Active count-ins stay unchanged.'],
  practiceDefaultBpm: ['曲目缺少速度时才使用，不会写回曲目标签。', 'Use when track tempo is unavailable. Does not write track tags.']
}
