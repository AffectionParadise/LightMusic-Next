import { sorts } from '../../../../core/lists'
import { togglePool } from '../../../../shared/foliaDirector'
import { reapplySampling } from '../../../../shared/foliaPresentation'
import { collectionCommands } from './collectionCommands'
import { mediaCommands } from './mediaCommands'
import { active, timestamp, type Prefs } from '../../../../shared/model'
import { canSaveArtwork } from '../../../../shared/artwork'
import { canComment } from '../../../../shared/comments'
import { acceptsJob, canRequestDownload } from '../../../../shared/download'
import { supportsSheets } from '../../../../shared/sheets'
import { lyricSources } from '../../../../shared/sources'
import { settingsDestinations } from '../../../../shared/commandKeys'
import type { ToolCommand } from '../../../../shared/playbackTools'
import { askUser } from '../../ui/DecisionDialog'
import { settingsPages } from '../settings/SettingsPanel'
import type { IconName } from '../../ui/Controls'
import type { Action, PaletteContext } from './playerCommands'
import { searchArgument, searchModes } from './commandSyntax'
import { sourceName } from '../../../../shared/catalogue'
import { searchIcons, searchSources } from '../catalogue/SearchPanel'
import { parameterName, type parseQuery } from './commandQuery'

type ToggleKey = { [K in keyof Prefs]: Prefs[K] extends boolean ? K : never }[keyof Prefs]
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
  const needQueue = !s.queue.length ? tr('队列为空', 'Queue is empty') : undefined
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
  const needSelection = selection?.selected ? undefined : tr('先选择曲目', 'Select tracks first')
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
  const two = s.queue.length < 2 ? tr('队列至少需要两项', 'Needs two tracks') : undefined
  add(
    'shuffleQueue',
    'queueShuffle',
    '打乱队列顺序',
    'Shuffle queue order',
    () => {
      const ids = s.queue.map((e) => e.key)
      for (let i = ids.length - 1; i > 0; --i) {
        const j = Math.floor(Math.random() * (i + 1)),
          tmp = ids[i]
        ids[i] = ids[j]
        ids[j] = tmp
      }
      send({ type: 'reorder', ids })
    },
    two
  )
  add('reverse', 'reverse', '倒序排列队列', 'Reverse queue', () => send({ type: 'reverse' }), two)
  add('dedupe', 'deduplicate', '队列去重', 'Remove queue duplicates', () => send({type:'queueEdit',action:'dedupe',version:s.queueView?.version}), new Set(s.queue.map(e=>e.id)).size===s.queue.length?unavailable:undefined)
  add(
    'undo',
    'undoOrder',
    '撤销队列更改',
    'Undo queue edit',
    () => send({ type: 'undo' }),
    s.canUndo ? undefined : unavailable
  )
  add('redoQueue','redoOrder','重做队列修改','Redo queue edit',()=>send({type:'queueEdit',action:'redo',version:s.queueView?.version}),s.queueView?.canRedo?undefined:unavailable)
  add('clearUpcoming','keepCurrent','清空待播，保留当前','Clear upcoming',()=>send({type:'queueEdit',action:'keep',version:s.queueView?.version}),needQueue)
  add(
    'clearQueue',
    'queueClear',
    '清空播放队列',
    'Clear queue',
    async () => {
      const ok = await askUser({
        kind: 'remove',
        title: tr('清空播放队列？', 'Clear the queue?'),
        description: tr('将停止播放并移出 '+s.queue.length+' 项，保留本地文件。撤销后暂停。','Stop and remove '+s.queue.length+' entries. Files are kept. Undo restores paused playback.'),
        confirm: tr('清空', 'Clear')
      })
      if (ok === 'confirm') send({ type:'queueEdit',action:'clear',version:s.queueView?.version })
    },
    needQueue
  )
  for (const [id, icon, zh, english, flag] of [
    ['queueNext', 'queueMoveNext', '队列批量优先播放', 'Play matches next', 'next'],
    ['queueEnd', 'queueMoveEnd', '队列批量移至末尾', 'Move matches to the end', 'end'],
    ['queueRemove', 'queueRemove', '从队列批量移除', 'Remove queue matches', 'remove']
  ] as const)
    add(
      id,
      icon,
      zh,
      english,
      () => edit(prefix('queue') + '--' + flag + ' '),
      needQueue,
      '--' + flag,
      undefined,
      true
    )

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
  add(
    'localSearch',
    'searchLibrary',
    '搜索本地音乐',
    'Search local music',
    () => edit(prefix('localSearch')),
    undefined,
    tr('本地 歌名', 'local title'),
    '本地搜索',
    true
  )
  add(
    'filter',
    'listFilter',
    '页内筛选',
    'Filter this page',
    () => edit(prefix('filter')),
    needList,
    undefined,
    '过滤',
    true
  )
  const needPlaylist = !selection?.playlist
    ? tr('先打开本地音乐或歌单', 'Open local music or a playlist first')
    : undefined
  const clearFilter =
    needPlaylist || (selection?.filtered ? tr('请先清除筛选', 'Clear the filter first') : undefined)
  const sorted = clearFilter || (!p.sort ? tr('先选择排序字段', 'Select a sort field first') : undefined)
  const needsRows = needList || (!selection?.count ? tr('没有曲目', 'No tracks') : undefined)
  const visible = String(selection?.count ?? 0)
  add(
    'playVisible',
    'playAll',
    '播放当前列表中的曲目',
    'Play visible tracks',
    () => selection?.visible('play'),
    needsRows,
    visible
  )
  add(
    'enqueueVisible',
    'appendVisible',
    '追加当前列表到队尾',
    'Enqueue visible tracks',
    () => selection?.visible('append'),
    needsRows,
    visible
  )
  add(
    'insertVisible',
    'insertVisible',
    '下一首播放当前列表',
    'Play visible tracks next',
    () => selection?.visible('insert'),
    needsRows,
    visible
  )
  add(
    'sort-default',
    'resetSort',
    '恢复默认顺序',
    'Restore default order',
    () => set({ sort: '' }),
    clearFilter
  )
  for (const [id, , zh, english] of sorts) {
    add(
      'sort-' + id,
      'sortField',
      '按' + zh + '排序',
      'Sort by ' + english,
      () => set({ sort: id }),
      clearFilter,
      p.sort === id ? tr('当前', 'Current') : undefined
    )
  }
  add(
    'sortDirection',
    'switchSort',
    '切换排序方向',
    'Reverse sort direction',
    () => set({ desc: !p.desc }),
    sorted
  )
  add('sortAscending', 'sortAscending', '升序排列', 'Sort ascending', () => set({ desc: false }), sorted)
  add('sortDescending', 'sort', '降序排列', 'Sort descending', () => set({ desc: true }), sorted)
  add(
    'saveSort',
    'saveOrder',
    '保存当前歌单排序',
    'Save playlist order',
    async () => {
      if (
        (await askUser({
          kind: 'playlist',
          title: tr('保存当前顺序？', 'Save this order?'),
          description: tr(
            '将用当前排序更新「' + selection?.playlist + '」的原始顺序。',
            'Replace the original order in “' + selection?.playlist + '” with the current sort.'
          ),
          confirm: tr('保存', 'Save')
        })) === 'confirm'
      )
        selection?.saveSort()
    },
    sorted
  )
  add(
    'removeSelected',
    'listRemove',
    '从歌单移除所选曲目',
    'Remove selection from playlist',
    async () => {
      if (
        (await askUser({
          kind: 'remove',
          title: tr(
            '从「' + selection?.playlist + '」移除 ' + selection?.selected + ' 首曲目？',
            'Remove ' + selection?.selected + ' tracks from “' + selection?.playlist + '”?'
          ),
          description: tr('本地文件和其他歌单会保留。', 'Files and other playlists are kept.'),
          confirm: tr('移除', 'Remove')
        })) === 'confirm'
      )
        selection?.remove()
    },
    needPlaylist || needSelection
  )
  const selected = String(selection?.selected ?? 0)
  add(
    'listAll',
    'selectAll',
    '全选曲目',
    'Select all tracks',
    () => selection?.selectAll(),
    needList,
    String(selection?.count ?? 0)
  )
  add('listInvert', 'invertSelection', '反选曲目', 'Invert selection', () => selection?.invert(), needList)
  add('listClear', 'clearSelection', '取消选择', 'Clear selection', () => selection?.clear(), needSelection)
  add(
    'playSelected',
    'playSelection',
    '播放所选',
    'Play selection',
    () => selection?.play(),
    needSelection,
    selected
  )
  add(
    'appendSelected',
    'append',
    '所选曲目追加到队尾',
    'Enqueue selection',
    () => selection?.append(),
    needSelection,
    selected
  )
  add(
    'insertSelected',
    'playNext',
    '所选曲目下一首播放',
    'Play selection next',
    () => selection?.insert(),
    needSelection,
    selected
  )
  add(
    'likeSelected',
    'selectionLike',
    '切换所选曲目的收藏状态',
    'Toggle favorites for selection',
    () => selection?.like(),
    needSelection,
    selected
  )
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
  const toggles: [ToggleKey, IconName, string, string][] = [
    ['queueKeepOpen', 'keepPalette', '选歌后保留命令面板', 'Keep queue palette open'],
    ['keepEffects', 'effectsHold', '切歌时保留音效', 'Keep effects between tracks'],
    ['mono', 'mono', '单声道混音', 'Mono downmix'],
    ['limiter', 'limiter', '限幅器', 'Limiter'],
    ['compress', 'compress', '动态压缩', 'Dynamic compression'],
    ['fadeStop', 'fadeStop', '停止时淡出', 'Fade on stop'],
    ['mixRing', 'mixRing', '混音过渡圆环', 'Mix transition ring'],
    ['mixCard', 'mixCard', '混音过渡卡片', 'Mix transition card'],
    ['restoreOutput', 'restoreOutput', '恢复音频输出设备', 'Restore audio output'],
    ['pauseOnDisconnect', 'pauseOnDisconnect', '设备断开时暂停', 'Pause on disconnect'],
    ['resumeVideo', 'videoResume', '关闭视频后恢复原曲', 'Resume music after video'],
    ['highContrastCaptions', 'highContrastCaptions', '高对比度字幕', 'High contrast captions'],
    ['deskCountdown', 'deskCountdown', '桌面歌词倒计时', 'Desktop lyric countdown'],
    ['deskTitle', 'deskTitle', '桌面歌词显示曲名', 'Desktop lyric title'],
    ['coverBounce', 'coverBounce', '封面播放缩放', 'Cover scaling'],
    ['coverTilt', 'coverTilt', '封面指针倾斜', 'Cover tilt'],
    ['coverAccent', 'coverAccent', '封面取色', 'Cover accent'],
    ['blendCover', 'blendCover', '封面背景混色', 'Blend cover colors'],
    ['showSeekButtons', 'seekButtons', '显示快进与快退', 'Show seek buttons'],
    ['showSongSections', 'songSections', '显示歌曲段落', 'Show song sections'],
    ['showChorus', 'showChorus', '显示副歌', 'Show chorus'],
    ['showSheetButton', 'showSheetButton', '显示曲谱入口', 'Show sheet music entry'],
    ['translation', 'translate', '翻译歌词', 'Translation'],
    ['romaji', 'romaji', '罗马音', 'Romaji'],
    ['furigana', 'furigana', '日语注音', 'Furigana'],
    ['traditionalLyric', 'traditional', '繁体歌词', 'Traditional lyrics'],
    ['wordByWord', 'wordHighlight', '逐字高亮', 'Word highlighting'],
    ['simulateLyrics', 'simulatedWords', '模拟逐字', 'Simulate word timing'],
    ['onlineLyrics', 'onlineLyrics', '在线歌词', 'Online lyrics'],
    ['effectsOn', 'effectsOn', '启用音效', 'Audio effects enabled'],
    ['spectrum', 'showSpectrum', '显示频谱', 'Show spectrum'],
    ['spectrumPeak', 'spectrumPeak', '显示频谱峰值', 'Spectrum peak markers'],
    ['spectrumGradient', 'spectrumGradient', '频谱渐变色', 'Spectrum gradient'],
    ['adaptiveMix', 'adaptiveMix', '按节奏衔接', 'Beat-aware transitions'],
    ['preload', 'preload', '预读下一首', 'Preload next track'],
    ['smoothPause', 'smoothPause', '平滑暂停', 'Smooth pause'],
    ['autoSwitch', 'autoSwitch', '自动换源', 'Automatic source switching'],
    ['autoUpgrade', 'autoUpgrade', '自动升级音质', 'Automatic quality upgrade'],
    ['preferLossless', 'preferLossless', '优先无损', 'Prefer lossless'],
    ['skipFailed', 'skipFailed', '跳过播放失败曲目', 'Skip failed tracks'],
    ['shuffleRoundNoRepeat', 'shuffleRound', '随机播放整轮不重复', 'Shuffle without repeats'],
    ['separateVideoVolume', 'videoVolume', '独立视频音量', 'Separate video volume'],
    ['voiceInputPause', 'voiceInputPause', '语音输入时暂停', 'Pause during voice input'],
    ['preventDisplaySleep', 'keepAwake', '播放时防止屏幕休眠', 'Keep display awake'],
    ['immersiveCover', 'immersiveArt', '沉浸式封面', 'Immersive cover'],
    ['reduce', 'reduceMotion', '减少动态效果', 'Reduce motion'],
    ['compact', 'compact', '紧凑列表', 'Compact list'],
    ['powerSave', 'powerSave', '省电模式', 'Power saving'],
    ['remaining', 'remaining', '显示剩余时间', 'Remaining time'],
    ['miniTop', p.miniTop ? 'miniUnpin' : 'miniPin', '迷你窗口置顶', 'Mini player on top'],
    ['deskTop', p.deskTop ? 'unpinWindow' : 'pinWindow', '桌面歌词置顶', 'Desktop lyrics on top'],
    ['lock', p.lock ? 'unlock' : 'lock', p.lock ? '解锁桌面歌词' : '锁定桌面歌词', p.lock ? 'Unlock desktop lyrics' : 'Lock desktop lyrics']
  ]
  for (const [pref, icon, zh, english] of toggles) {
    const key = pref === 'remaining' && t?.video ? 'videoRemaining' : pref
    // The settings page exposes one choice (theme / cover / blend). Old
    // profiles can retain a blend flag while the cover source is disabled.
    const enabled = key === 'blendCover' ? p.coverAccent && p.blendCover : p[key]
    const toggle = () => {
      if (key === 'blendCover') return set({ coverAccent: true, blendCover: !enabled })
      if (key === 'coverAccent') return set({ coverAccent: !enabled, blendCover: false })
      set({ [key]: !enabled })
    }
    const id = pref === 'spectrum' ? 'spectrumOn' : pref === 'lock' ? 'desktopLock' : pref
    add(
      id,
      icon,
      zh,
      english,
      toggle,
      undefined,
      enabled ? tr('开 → 关', 'On → Off') : tr('关 → 开', 'Off → On'),
      '开关 toggle'
    )
  }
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
