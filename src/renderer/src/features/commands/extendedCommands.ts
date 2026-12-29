import { toggleCommands } from './toggleCommands'
import { togglePool } from '../../../../shared/foliaDirector'
import { reapplySampling } from '../../../../shared/foliaPresentation'
import { collectionCommands } from './collectionCommands'
import { mediaCommands } from './mediaCommands'
import { active, timestamp } from '../../../../shared/model'
import { canSaveArtwork } from '../../../../shared/artwork'
import { canComment } from '../../../../shared/comments'
import { acceptsJob, canRequestDownload } from '../../../../shared/download'
import { supportsSheets } from '../../../../shared/sheets'
import { lyricSources } from '../../../../shared/sources'
import { settingsDestinations } from '../../../../shared/commandKeys'
import type { ToolCommand } from '../../../../shared/playbackTools'
import { settingsPages } from '../settings/settingsSections'
import type { IconName } from '../../ui/Controls'
import type { Action, PaletteContext } from './playerCommands'
import { searchArgument, searchModes } from './commandSyntax'
import { sourceName } from '../../../../shared/catalogue'
import { searchIcons, searchSources } from '../catalogue/searchOptions'
import { parameterName, type parseQuery } from './commandQuery'
import { addQueueCommands } from './queueCommands'
import { addListCommands } from './listCommands'

export function extendedCommands(
  ctx: PaletteContext,
  parsed: ReturnType<typeof parseQuery>,
  edit: (q: string) => void
) {
  const { s, en, send, open, set, visit, time, total } = ctx
  const p = s.prefs,
    t = active(s)
  const tr = (zh: string, english: string) => (en ? english : zh)
  const unavailable = tr('当前不可用', 'Unavailable')
  const needTrack = !t ? tr('请先播放歌曲', 'Play a track first') : undefined
  const currentIndex = s.queue.findIndex(row => row.key === s.current)
  const upcoming = s.queueView ? s.queueView.upcoming : currentIndex >= 0 ? s.queue.slice(currentIndex + 1) : s.queue
  const needQueue = !upcoming.length ? tr('没有待播条目', 'No upcoming tracks') : undefined
  const needTools = needTrack || (!s.tools ? unavailable : undefined)
  const needTime = needTools || (!total ? unavailable : undefined)
  const needOnline = !t?.source ? tr('仅在线曲目', 'Online tracks only') : undefined
  const hidden = tr('请先在外观中启用入口', 'Enable in Appearance first')
  const list: Action[] = []
  function add(
    id: string,
    icon: IconName,
    zh: string,
    english: string,
    run: () => void,
    disabled?: string,
    detail?: string,
    aliases?: string,
    editing = false
  ) {
    list.push({ id, icon, zh, en: english, run, disabled, detail, aliases, editing })
  }
  const prefix = (id: Parameters<typeof parameterName>[0]) => parameterName(id, en) + ' '
  const text = parsed.text
  const tool = (action: ToolCommand['action'], value?: number, label?: string) =>
    send({ type: 'playbackTools', session: s.session, action, value, label })
  if (
    parsed.id &&
    [
      'visualizer',
      'colorTheme',
      'note',
      'openPlaylist',
      'playPlaylist',
      'enqueuePlaylist',
      'insertPlaylist'
    ].includes(parsed.id)
  )
    return collectionCommands(ctx, parsed, edit)
  if (parsed.id === 'presets' || parsed.id === 'bookmarks' || parsed.id === 'chapters')
    return mediaCommands(ctx, parsed, edit)
  if (parsed.id === 'addToPlaylist') {
    for (const l of s.lists) {
      if (l.id === 'local' || l.id === 'liked' || !l.title.toLowerCase().includes(text.toLowerCase()))
        continue
      add(
        l.id,
        'addToPlaylist',
        l.title,
        l.title,
        () => send({ type: 'addTo', list: l.id, ids: [t.id] }),
        needTrack || (l.ids.includes(t?.id) ? tr('已添加', 'Already added') : undefined)
      )
    }
    if (!list.length) add('create', 'newPlaylist', '新建歌单', 'New playlist', () => open('create'))
    return list
  }
  if (parsed.id === 'mark') {
    add(
      'mark',
      'bookmarkAdd',
      '添加书签 ' + text,
      'Bookmark ' + text,
      () => tool('mark', ctx.position?.() ?? time, text),
      needTime,
      timestamp(time)
    )
    return list
  }
  if (parsed.id === 'settingsFind') {
    add('settingsFind', 'settingsFind', '搜索设置 · ' + text, 'Search settings · ' + text, () =>
      open('settings:query:' + text)
    )
    return list
  }
  if (parsed.id === 'localSearch') {
    add('localSearch', 'searchLibrary', '筛选本地音乐 · ' + text, 'Filter local music · ' + text, () =>
      visit('local', text)
    )
    return list
  }
  const selection = ctx.selection?.()
  const needList = selection ? undefined : tr('先打开曲目列表', 'Open a track list first')
  if (parsed.id === 'filter') {
    add(
      'filter',
      'listFilter',
      text ? '筛选 · ' + text : '清除筛选',
      text ? 'Filter · ' + text : 'Clear filter',
      () => selection?.filter(text),
      needList
    )
    return list
  }
  for (const [id, [kind, zh, english, keyword]] of Object.entries(searchModes)) {
    if (id === 'search' && parsed.id !== 'search') continue
    const { source, query } = searchArgument(parsed.id === id ? text : '')
    const tail = query ? ' · ' + query : ''
    add(
      id,
      searchIcons[kind],
      zh + tail,
      english + tail,
      () => visit('search', query, kind, source),
      source && !searchSources(kind).includes(source)
        ? tr('该分类不支持此音源', 'Unsupported source for this search')
        : undefined,
      source ? sourceName(source) : keyword + ' …',
      keyword
    )
  }
  if (parsed.id) return list.filter((a) => a.id === parsed.id)
  add(
    'settingsFind',
    'settingsFind',
    '搜索设置',
    'Search settings',
    () => edit(prefix('settingsFind')),
    undefined,
    tr('设置 关键词', 'settings keyword'),
    '偏好查找',
    true
  )
  add(
    'execute',
    'commandExecute',
    '单键执行',
    'Execute mode',
    () => edit(':'),
    undefined,
    ':',
    '快捷 速记',
    true
  )
  add(
    'help',
    'settingsGuide',
    '首次使用指南',
    'Getting started',
    () => open('guide'),
    undefined,
    undefined,
    '帮助 help 快捷键'
  )
  add(
    'play',
    'play',
    '开始播放',
    'Start playback',
    () => send({ type: 'toggle' }),
    s.playing
      ? tr('正在播放', 'Already playing')
      : !s.queue.length && !s.lists[0]?.ids.length
        ? needQueue
        : undefined
  )
  add(
    'pause',
    'pause',
    '暂停播放',
    'Pause playback',
    () => send({ type: 'toggle' }),
    s.playing ? undefined : tr('已暂停', 'Paused')
  )
  const adjust = (direction: -1 | 1) => send({ type: 'volumeStep', direction })
  add('volumeUp', 'volumeUp', '增大音量', 'Volume up', () => adjust(1), undefined, '+5%')
  add('volumeDown', 'volumeDown', '减小音量', 'Volume down', () => adjust(-1), undefined, '−5%')
  add('loop', 'modeCycle', '切换循环模式', 'Cycle loop mode', () =>
    set({ mode: p.mode === 101 ? 103 : p.mode === 103 ? 102 : 101 })
  )
  add(
    'mark',
    'bookmarkAdd',
    '添加播放书签',
    'Add bookmark',
    () => tool('mark', ctx.position?.() ?? time, ''),
    needTime,
    timestamp(time),
    '标记 mark'
  )
  add(
    'loopStart',
    'flagA',
    '设置 A 点',
    'Set loop start',
    () => tool('a', ctx.position?.() ?? time),
    needTime,
    'A'
  )
  add(
    'loopEnd',
    'flagB',
    '设置 B 点',
    'Set loop end',
    () => tool('b', ctx.position?.() ?? time),
    needTime || (s.tools?.a == null ? tr('先设置 A 点', 'Set A first') : undefined),
    'B'
  )
  add('clearLoop', 'cancelLoop', '取消区间循环', 'Clear A–B loop', () => tool('clearLoop'), needTools)
  add(
    'repeatLine',
    'repeatLine',
    '复读当前歌词',
    'Repeat current line',
    () => tool('repeatLine'),
    needTime || (!s.lines.length ? unavailable : undefined)
  )
  add(
    'chapterEnd',
    'chapterEnd',
    '章节结束时停止',
    'Stop at chapter end',
    () => tool('chapterEnd'),
    needTime,
    s.tools?.stopAt ? tr('开启', 'On') : undefined
  )
  add('queuePage', 'expandQueue', '展开播放队列', 'Expand play queue', () => visit('queue'))
  add(
    'locate',
    'locatePlaying',
    '定位正在播放',
    'Locate playing track',
    () => visit('queue', undefined, 'locate'),
    needTrack
  )
  add(
    'saveQueue',
    'saveQueue',
    '将队列另存为歌单',
    'Save queue as playlist',
    () => open('saveQueue'),
    needQueue
  )
  addQueueCommands({ ctx, add, tr, edit, prefix, needQueue })
  add(
    'addToPlaylist',
    'addToPlaylist',
    '添加到歌单',
    'Add to playlist',
    () => edit(prefix('addToPlaylist')),
    needTrack,
    undefined,
    '加入歌单',
    true
  )
  add(
    'comments',
    'comment',
    '查看评论',
    'View comments',
    () => open('comments:' + t.id),
    t && canComment(t) ? undefined : unavailable
  )
  add(
    'sheets',
    'sheetMusic',
    '查看曲谱',
    'Sheet music',
    () => open('sheets'),
    t && supportsSheets(t) ? undefined : unavailable
  )
  const mv = t?.mvId && !t.video ? undefined : unavailable
  add(
    'linkedMv',
    'mvLink',
    '播放关联 MV',
    'Play linked MV',
    () => send({ type: 'playMv', id: t.id }),
    mv
  )
  add(
    'downloadMv',
    'mvDownload',
    '下载关联 MV',
    'Download linked MV',
    () => send({ type: 'downloadMv', id: t.id }),
    mv
  )
  const job = s.jobs.find((j) => j.id === t?.id && !j.matchOnly)
  add(
    'download',
    job && acceptsJob(job, 'retry') ? 'downloadAgain' : t?.video ? 'downloadVideo' : 'download',
    '下载当前曲目',
    'Download current track',
    () => send({ type: job && acceptsJob(job, 'retry') ? 'retry' : 'download', id: t.id }),
    needOnline || (!canRequestDownload(t) || (job && acceptsJob(job, 'cancel')) ? unavailable : undefined)
  )
  add(
    'downloadLyric',
    'lyricDownload',
    '下载歌词',
    'Download lyrics',
    () => send({ type: 'downloadLyric', id: t.id }),
    t?.source && !t.video && lyricSources.includes(t.source) ? undefined : unavailable
  )
  add(
    'sourcePage',
    'external',
    '打开来源网页',
    'Open source page',
    () => send({ type: 'sourcePage', id: t.id }),
    needOnline
  )
  add(
    'reveal',
    'locateFile',
    '显示所在文件夹',
    'Reveal file',
    () => send({ type: 'reveal', id: t.id }),
    needTrack || (t?.source ? unavailable : undefined)
  )
  add(
    'saveCover',
    'saveArt',
    '保存当前封面',
    'Save cover art',
    () => send({ type: 'saveImage', src: t.cover! }),
    canSaveArtwork(t?.cover) ? undefined : tr('当前封面无法导出', 'Cover unavailable for export')
  )
  addListCommands({ ctx, add, tr, edit, prefix, selection })
  for (const [id, page, zh, english, enabled] of [
    ['charts', 'discover:rank', '榜单', 'Charts', p.rankTabEnabled],
    ['playlists', 'discover:hot', '热门歌单', 'Playlists', p.playlistTabEnabled],
    ['albums', 'discover:newAlbum', '新专辑', 'New albums', p.albumTabEnabled],
    ['artists', 'discover:singers', '热门歌手', 'Popular artists', p.artistTabEnabled],
    ['radios', 'discover:hotRadio', '热门电台', 'Popular radio', p.radioTabEnabled],
    ['mvTop', 'discover:mvTop', '热门 MV', 'Top videos', p.mvTabEnabled],
    ['annual', 'annual', '听歌报告', 'Listening report', p.annualTabEnabled]
  ] as const)
    add(id, id, zh, english, () => visit(page), !enabled ? hidden : undefined)
  add('create', 'newPlaylist', '新建歌单', 'New playlist', () => open('create'))
  add('checkFiles', 'checkFiles', '检查本地文件', 'Check local files', () =>
    send({ type: 'checkFiles', list: 'local' })
  )
  add('style', 'style', '歌词样式', 'Lyric style', () => open('style'))
  add('styleDraw', 'styleDraw', '随机池＋ · 重抽一次', 'Random Pool+ · Draw again',
    () => send({ type: 'styleDirector', action: 'draw', session: s.session }),
    p.foliaDisplay.director?.emptyPool ? tr('请先选择随机范围','Select at least one style') : undefined)
  const bag = p.foliaRandom && p.foliaDisplay.director?.strategy === 'bag'
  add('stylePool', 'stylePool', bag ? '关闭随机池＋' : '启用随机池＋', bag ? 'Disable Random Pool+' : 'Enable Random Pool+',
    () => set(togglePool(p)))
  add('styleTempo', 'styleTempo', 'BPM 导演 · 打开设置', 'BPM Director · Open settings', () => open('style:director'))
  add('samplingRestart', 'samplingRestart', '超采样与 MSAA · 重新应用', 'SSAA and MSAA · Reapply',
    () => set(reapplySampling(p.foliaDisplay)))
  add('samplingReport', 'samplingReport', '超采样与 MSAA · 诊断', 'SSAA and MSAA · Diagnostics',
    () => open('settings:graphics:foliaSSAA'))
  add(
    'openLyrics',
    'lyricOpen',
    '打开本地歌词',
    'Load lyrics file',
    () => send({ type: 'openLyrics' }),
    needTrack
  )
  add('lyricFile', 'lyricFile', '查看歌词文件', 'View lyrics file', () => open('lyricFile'), needTrack)
  add('lyricMatch', 'lyricMatch', '歌词匹配设置', 'Lyric matching settings', () => open('settings:local:onlineLyrics'))
  const script = t?.video && s.tools ? s.tools.scriptFormats?.[s.tools.primary] : undefined
  const timed = t?.video ? (s.tools?.primary ?? -1) >= 0 : s.lines.some((line) => line.time >= 0)
  for (const fmt of ['Lrc', 'Srt', 'Vtt', 'Ass']) {
    const format = fmt === 'Ass' ? script : fmt.toLowerCase()
    const name = (format || fmt).toUpperCase()
    add(
      'export' + fmt,
      'exportLyrics',
      '导出歌词或字幕 · ' + name,
      'Export lyrics or subtitles · ' + name,
      () => tool('saveTranscript', 0, format),
      needTools || (!timed || !format ? unavailable : undefined)
    )
  }
  list.push(...collectionCommands(ctx, parsed, edit), ...mediaCommands(ctx, parsed, edit))
  list.push(...toggleCommands(ctx))
  add('home', 'hideDetails', '返回曲库', 'Back to library', () => visit('back'))
  add('main', 'mainWindow', '主窗口', 'Main window', () => send({ type: 'main' }))
  add('miniUnlock', 'miniUnlock', '解锁迷你窗口', 'Unlock mini player',
    () => set({ miniClickThrough: false }), p.miniClickThrough ? undefined : tr('迷你窗口未锁定', 'Mini player is unlocked'))
  const videoOpen = typeof document !== 'undefined' && !!document.querySelector('.video')
  const mediaFullscreen = typeof document !== 'undefined' && !!document.fullscreenElement
  const screenIcon = mediaFullscreen
    ? 'videoShrink'
    : videoOpen
      ? 'videoExpand'
      : s.windowing?.fullscreen
        ? 'toggleFullscreen'
        : 'fullscreen'
  const exiting = mediaFullscreen || (!videoOpen && s.windowing?.fullscreen)
  add('fullscreen', screenIcon, exiting ? '退出全屏' : '窗口或视频全屏', exiting ? 'Exit fullscreen' : 'Fullscreen', () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (document.querySelector('.video'))
      void document.querySelector<HTMLElement>('.video')?.requestFullscreen()
    else send({ type: 'fullscreen' })
  })
  add('minimize', 'minimize', '最小化窗口', 'Minimize', () => send({ type: 'min' }))
  add(
    'maximize',
    s.maximized ? 'restoreWindow' : 'maximize',
    s.maximized ? '还原窗口' : '最大化窗口',
    s.maximized ? 'Restore window' : 'Maximize',
    () => send({ type: 'max' })
  )
  add('zoomIn', 'zoomIn', '放大界面', 'Zoom in', () => send({ type: 'uiZoom', direction: 1 }))
  add('zoomOut', 'zoomOut', '缩小界面', 'Zoom out', () => send({ type: 'uiZoom', direction: -1 }))
  add('zoomReset', 'zoomReset', '重置界面缩放', 'Reset zoom', () => send({ type: 'uiZoom', direction: 0 }))
  add('appearance', 'appearance', '切换浅色或深色', 'Toggle light and dark', () =>
    set({ appearanceMode: document.querySelector('main.light') ? 'dark' : 'light', followOS: false })
  )
  add(
    'desktopRecenter',
    'recenter',
    '桌面歌词居中',
    'Recenter desktop lyrics',
    () => send({ type: 'recenter' }),
    s.desktop ? undefined : unavailable
  )
  for (const [id, icon, zh, english] of [
    ['downloadFolder', 'downloadFolder', '打开歌曲下载目录', 'Music download folder'],
    ['videoFolder', 'videoFolder', '打开视频下载目录', 'Video download folder'],
    ['openCacheFolder', 'cacheFolder', '打开缓存目录', 'Open cache folder'],
    ['themeFolder', 'themeFolder', '从目录导入主题', 'Import themes from folder'],
    ['importTheme', 'importTheme', '导入主题', 'Import theme'],
    ['exportTheme', 'exportTheme', '导出主题', 'Export theme'],
    ['backup', 'backupLibrary', '备份资料', 'Backup library'],
    ['retryJobs', 'retryUnfinished', '重试失败的下载', 'Retry failed downloads'],
    ['updates', 'updateApp', '检查更新', 'Check for updates']
  ] as const)
    add(id, icon, zh, english, () => send({ type: id }))
  for(const [id,op,icon,zh,english] of [
    ['pauseDownloads','pause','pauseDownloads','暂停全部下载','Pause all downloads'],
    ['resumeDownloads','resume','resumeDownloads','继续全部下载','Resume all downloads'],
    ['playDownloads','offline','playDownloads','播放已下载歌曲','Play downloaded music'],
    ['verifyDownloads','verify','downloadAudit','校验下载文件','Verify downloaded files'],
    ['undoDownloadRemoval','undo','undoRecord','撤销移除下载记录','Undo download record removal']
  ] as const)add(id,icon,zh,english,()=>send({type:'downloadCenter',operation:op}))
  for (const key of settingsDestinations) {
    const [icon, zh, english] = settingsPages[key]
    add(
      'settings-' + key,
      icon,
      '设置 · ' + zh,
      'Settings · ' + english,
      () => open('settings:' + key),
      undefined,
      undefined,
      zh + ' ' + english
    )
  }
  return list
}
